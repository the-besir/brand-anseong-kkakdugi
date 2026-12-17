package com.anseongkkakdugi.app

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import ai.picovoice.porcupine.PorcupineManager

/** 항상 듣기 엔진. 소리는 휴대폰 밖으로 나가지 않는다 */
interface WakeEngine {
    val name: String
    fun start()
    fun stop()
}

/**
 * Picovoice Porcupine: "깍두기야" 전용 호출어 모델. 배터리 · 정확도가 가장 좋다.
 * aos/wake.properties 의 picovoiceAccessKey 와 app/src/hq/assets/wake/ 의 키워드 · 한국어 모델 파일이 있어야 켜진다 (aos/README.md).
 */
class PorcupineEngine(private val ctx: Context, private val onHit: () -> Unit) : WakeEngine {
    override val name = "porcupine"
    private var m: PorcupineManager? = null

    override fun start() {
        if (m != null) return
        m = PorcupineManager.Builder()
            .setAccessKey(BuildConfig.PICOVOICE_ACCESS_KEY)
            .setKeywordPath(KEYWORD)
            .setModelPath(MODEL)
            .setSensitivity(0.6f)
            .build(ctx) { _ -> onHit() }
            .also { it.start() }
    }

    override fun stop() {
        m?.let {
            try { it.stop() } catch (_: Exception) {}
            it.delete()
        }
        m = null
    }

    companion object {
        const val KEYWORD = "wake/kkakdugi_ko_android.ppn"
        const val MODEL = "wake/porcupine_params_ko.pv"

        fun configured(ctx: Context): Boolean {
            if (BuildConfig.PICOVOICE_ACCESS_KEY.isBlank()) return false
            return try {
                ctx.assets.open(KEYWORD).close()
                ctx.assets.open(MODEL).close()
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}

/**
 * Porcupine 를 아직 안 넣었을 때: 휴대폰 안 음성 인식(Android 12+, 한국어 오프라인 언어 팩)으로 받아 적어 WakeWord 로 판정한다.
 * 인터넷으로 소리를 보내지 않는 '기기 안' 인식기만 쓴다. Porcupine 보다 배터리를 더 쓴다.
 */
class OnDeviceEngine(private val ctx: Context, private val onHit: () -> Unit, private val onProblem: (String) -> Unit) : WakeEngine {
    override val name = "ondevice"
    private val h = Handler(Looper.getMainLooper())
    private var sr: SpeechRecognizer? = null
    private var running = false
    private var fails = 0

    private val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR")
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)

    override fun start() {
        if (running) return
        running = true
        fails = 0
        listen()
    }

    override fun stop() {
        running = false
        h.removeCallbacksAndMessages(null)
        sr?.let {
            try { it.cancel() } catch (_: Exception) {}
            it.destroy()
        }
        sr = null
    }

    private fun again(ms: Long) {
        h.removeCallbacksAndMessages(null)
        if (running) h.postDelayed({ listen() }, ms)
    }

    private fun listen() {
        if (!running) return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
            onProblem("unsupported")
            return
        }
        val r = sr ?: SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx).also {
            it.setRecognitionListener(listener)
            sr = it
        }
        try {
            r.startListening(intent)
        } catch (_: Exception) {
            again(1500)
        }
    }

    private fun check(b: Bundle?): Boolean {
        val L = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return false
        if (L.none { WakeWord.match(it) }) return false
        running = false
        try { sr?.cancel() } catch (_: Exception) {}
        onHit()
        return true
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
        override fun onPartialResults(partialResults: Bundle?) { check(partialResults) }

        override fun onResults(results: Bundle?) {
            fails = 0
            if (!check(results)) again(100)
        }

        override fun onError(error: Int) {
            if (!running) return
            when (error) {
                // 한국어 오프라인 언어 팩이 없다
                SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
                    onProblem("model")
                    stop()
                }
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                    onProblem("mic")
                    stop()
                }
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> again(100)
                else -> {
                    // 바쁨 · 클라이언트 오류: 인식기를 새로 만들고 점점 천천히 다시
                    fails++
                    sr?.destroy()
                    sr = null
                    again(minOf(30_000L, 500L * fails * fails))
                }
            }
        }
    }

    companion object {
        /** 한국어 오프라인 언어 팩 내려받기 창 (Android 13+) */
        fun downloadModel(ctx: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
            val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
            try {
                r.triggerModelDownload(
                    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR"),
                )
            } catch (_: Exception) {
            } finally {
                Handler(Looper.getMainLooper()).postDelayed({ r.destroy() }, 5000)
            }
        }
    }
}

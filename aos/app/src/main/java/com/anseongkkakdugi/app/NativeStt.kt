package com.anseongkkakdugi.app

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONObject

/**
 * 휴대폰 자체 음성 인식 (bridge.js 9번 KKSpeechRecognition). 서버 받아쓰기 대신 깍두기 명령 · 받아쓰기에 쓴다.
 * 휴대폰 안 음성 인식(Android 12+, 한국어 음성 팩)을 먼저 쓰고, 없으면 휴대폰의 구글 음성 인식으로.
 * 결과는 window.__kkStt({ id, type: partial | final | error | end, text, error }). 웹 SpeechRecognition 의 오류 이름에 맞춘다
 */
object NativeStt {
    private var sr: SpeechRecognizer? = null
    private var cur = 0

    fun onMessage(a: MainActivity, o: JSONObject) {
        val id = o.optInt("id")
        when (o.optString("action")) {
            "start" -> start(a, id, o.optString("lang").ifBlank { "ko-KR" }, o.optBoolean("partial", true))
            "stop" -> if (id == cur) sr?.stopListening()
            "cancel" -> if (id == cur) finish(a, id, send = false)
        }
    }

    private fun emit(a: MainActivity, id: Int, m: JSONObject) {
        a.runJs("window.__kkStt && window.__kkStt(${m.put("id", id)})")
    }

    private fun fail(a: MainActivity, id: Int, error: String) {
        emit(a, id, JSONObject().put("type", "error").put("error", error))
        finish(a, id, send = true)
    }

    private fun start(a: MainActivity, id: Int, lang: String, partial: Boolean) {
        if (cur != 0) finish(a, cur, send = true)
        cur = id
        a.withPermission(Manifest.permission.RECORD_AUDIO) { ok ->
            if (id != cur) return@withPermission
            if (!ok) return@withPermission fail(a, id, "not-allowed")
            val onDevice = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(a)
            listen(a, id, lang, partial, onDevice)
        }
    }

    private fun listen(a: MainActivity, id: Int, lang: String, partial: Boolean, onDevice: Boolean) {
        if (!onDevice && !SpeechRecognizer.isRecognitionAvailable(a)) return fail(a, id, "service-not-allowed")
        val r = try {
            if (onDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) SpeechRecognizer.createOnDeviceSpeechRecognizer(a)
            else SpeechRecognizer.createSpeechRecognizer(a)
        } catch (e: Exception) {
            return fail(a, id, "service-not-allowed")
        }
        sr = r
        var heard = ""
        r.setRecognitionListener(object : RecognitionListener {
            private fun best(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()

            override fun onPartialResults(b: Bundle?) {
                if (id != cur) return
                val t = best(b)
                if (t.isEmpty()) return
                heard = t
                if (partial) emit(a, id, JSONObject().put("type", "partial").put("text", t))
            }

            override fun onResults(b: Bundle?) {
                if (id != cur) return
                val t = best(b).ifEmpty { heard }
                if (t.isEmpty()) emit(a, id, JSONObject().put("type", "error").put("error", "no-speech"))
                else emit(a, id, JSONObject().put("type", "final").put("text", t))
                finish(a, id, send = true)
            }

            override fun onError(code: Int) {
                if (id != cur) return
                // 휴대폰 안 음성 인식에 한국어가 없으면 구글 음성 인식으로 다시
                if (onDevice && (code == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || code == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE)) {
                    release()
                    return listen(a, id, lang, partial, onDevice = false)
                }
                if (heard.isNotEmpty() && (code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) {
                    emit(a, id, JSONObject().put("type", "final").put("text", heard))
                    return finish(a, id, send = true)
                }
                fail(a, id, when (code) {
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
                    SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "language-not-supported"
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY, SpeechRecognizer.ERROR_CLIENT -> "aborted"
                    else -> "service-not-allowed"
                })
            }

            override fun onReadyForSpeech(p: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(v: Float) {}
            override fun onBufferReceived(b: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(t: Int, p: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
        try {
            r.startListening(intent)
        } catch (e: Exception) {
            fail(a, id, "service-not-allowed")
        }
    }

    private fun release() {
        try {
            sr?.destroy()
        } catch (_: Exception) {}
        sr = null
    }

    private fun finish(a: MainActivity, id: Int, send: Boolean) {
        if (id != cur) return
        cur = 0
        try {
            sr?.cancel()
        } catch (_: Exception) {}
        release()
        if (send) emit(a, id, JSONObject().put("type", "end"))
    }
}

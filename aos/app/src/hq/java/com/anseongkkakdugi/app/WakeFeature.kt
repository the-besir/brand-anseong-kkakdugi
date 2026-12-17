package com.anseongkkakdugi.app

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject

/**
 * 웹(음성 설정 탭)과 항상 듣기 서비스를 잇는다. bridge.js 의 window.kkWakeApp(action) → { type: 'wake', action }.
 * 상태는 window.__kkWakeState({ supported, on, running, engine, overlay, mic, problem }) 로 돌려준다.
 * 점주 앱(owner)에는 빈 WakeFeature 가 들어간다.
 */
object WakeFeature {
    const val supported = true

    fun onMessage(a: MainActivity, o: JSONObject) {
        when (o.optString("action")) {
            "get" -> sendState(a)
            "on" -> enable(a)
            "off" -> {
                WakeService.disable(a)
                sendState(a)
            }
            // '다른 앱 위에 표시': 있으면 부르자마자 화면이 바로 열린다
            "overlay" -> a.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${a.packageName}")))
            "model" -> OnDeviceEngine.downloadModel(a)
            // 배터리 최적화 예외 (일부 제조사가 서비스를 꺼 버리는 것 막기)
            "battery" -> try {
                a.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {}
        }
    }

    private fun enable(a: MainActivity) {
        a.withPermission(Manifest.permission.RECORD_AUDIO) { mic ->
            if (!mic) return@withPermission sendState(a, "mic")
            val after = {
                WakeService.enable(a)
                a.window.decorView.postDelayed({ sendState(a) }, 800)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) a.withPermission(Manifest.permission.POST_NOTIFICATIONS) { after() }
            else after()
        }
    }

    fun sendState(a: MainActivity, problem: String? = null) {
        val j = JSONObject()
            .put("supported", true)
            .put("on", WakeService.enabled(a))
            .put("running", WakeService.running())
            .put("engine", WakeService.engineName(a))
            .put("overlay", Settings.canDrawOverlays(a))
            .put("mic", WakeService.micGranted(a))
            .put("problem", problem ?: WakeService.problem() ?: JSONObject.NULL)
        a.runJs("window.__kkWakeState && window.__kkWakeState($j)")
    }

    fun onVisible(a: MainActivity, v: Boolean) {
        WakeService.setAppVisible(a, v)
        if (v) a.window.decorView.postDelayed({ sendState(a) }, 600)
    }
}

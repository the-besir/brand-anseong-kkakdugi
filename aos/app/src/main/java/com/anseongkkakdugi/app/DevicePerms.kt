package com.anseongkkakdugi.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * 휴대폰 권한 (웹의 설정 › 휴대폰 권한). bridge.js 의 window.kkPerm(action, name) → { type: 'perm', action, name }.
 * 상태는 window.__kkPermState({ platform, items }) 로 돌려준다.
 * 값: 'granted' 허용 · 'ask' 앱이 물어볼 수 있음 · 'denied' 휴대폰 설정에서만 바꿀 수 있음.
 * 알림은 두 앱 모두, 마이크는 본사 앱, 다른 앱 위에 표시 · 배터리 최적화 제외는 항상 듣기가 있는 본사 앱만.
 */
object DevicePerms {
    private const val PREF = "kk.perms"

    fun onMessage(a: MainActivity, o: JSONObject) {
        val name = o.optString("name")
        when (o.optString("action")) {
            "request" -> request(a, name)
            "settings" -> openSettings(a, name)
            else -> send(a)
        }
    }

    fun send(a: MainActivity) {
        val j = JSONObject().put("platform", "android").put("items", state(a))
        a.runJs("window.__kkPermState && window.__kkPermState($j)")
    }

    private fun state(a: MainActivity): JSONObject {
        val items = JSONObject().put("notify", notifyState(a))
        if (BuildConfig.FLAVOR == "hq") items.put("mic", runtimeState(a, Manifest.permission.RECORD_AUDIO))
        if (WakeFeature.supported) {
            items.put("overlay", if (Settings.canDrawOverlays(a)) "granted" else "denied")
            val pm = a.getSystemService(PowerManager::class.java)
            items.put("battery", if (pm?.isIgnoringBatteryOptimizations(a.packageName) == true) "granted" else "denied")
        }
        return items
    }

    private fun notifyState(a: MainActivity): String {
        if (NotificationManagerCompat.from(a).areNotificationsEnabled()) return "granted"
        // Android 13 부터는 앱이 물을 수 있다. 그 전이거나 이미 거절했으면 설정에서만
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !granted(a, Manifest.permission.POST_NOTIFICATIONS))
            return runtimeState(a, Manifest.permission.POST_NOTIFICATIONS)
        return "denied"
    }

    private fun granted(c: Context, perm: String) = ContextCompat.checkSelfPermission(c, perm) == PackageManager.PERMISSION_GRANTED

    /** 물은 적이 있고, 다시 물어도 창이 안 뜨는 상태(두 번 거절 · 다시 묻지 않음)면 denied */
    private fun runtimeState(a: MainActivity, perm: String): String = when {
        granted(a, perm) -> "granted"
        asked(a, perm) && !a.shouldShowRequestPermissionRationale(perm) -> "denied"
        else -> "ask"
    }

    private fun asked(c: Context, perm: String) = c.getSharedPreferences(PREF, Context.MODE_PRIVATE).getBoolean(perm, false)

    /** 앱이 권한을 물을 때마다 표시해 둔다 (다시 물어도 창이 안 뜨는지 가리려고) */
    fun markAsked(c: Context, perm: String) {
        c.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit().putBoolean(perm, true).apply()
    }

    /** 물어볼 수 있으면 묻고, 아니면 설정의 그 화면을 연다 */
    private fun request(a: MainActivity, name: String) {
        val perm = when (name) {
            "mic" -> Manifest.permission.RECORD_AUDIO
            "notify" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) Manifest.permission.POST_NOTIFICATIONS else null
            else -> null
        }
        val now = state(a).optString(name)
        if (perm == null || now != "ask") return openSettings(a, name)
        val t = SystemClock.elapsedRealtime()
        a.withPermission(perm) { ok ->
            // 묻는 창 없이 바로 거절로 돌아오면(이미 '다시 묻지 않음') 설정으로
            if (!ok && SystemClock.elapsedRealtime() - t < 500) openSettings(a, name)
            if (ok && name == "notify") a.askPush()
            send(a)
        }
    }

    fun openSettings(a: MainActivity, name: String) {
        val pkg = Uri.parse("package:${a.packageName}")
        val i = when (name) {
            "notify" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.packageName)
            "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg)
            // 앱 하나만 바로 묻는 화면은 플레이 정책상 쓰지 않는다. 목록에서 이 앱을 '최적화 안 함'으로
            "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        }
        try {
            a.startActivity(i)
        } catch (_: Exception) {
            try {
                a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg))
            } catch (_: Exception) {}
        }
    }
}

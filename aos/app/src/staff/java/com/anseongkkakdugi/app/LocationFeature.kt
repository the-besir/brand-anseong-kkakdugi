package com.anseongkkakdugi.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.Granularity
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject

/**
 * 직원 앱만: 정확한 위치를 한 번 읽는다 (출근 · 퇴근).
 * bridge.js 의 window.kkLocation() → { type: 'location' } → window.__kkLocation({ lat, lng, acc, mock } 또는 { error })
 * mock 은 가짜 위치 앱이 만든 위치인지. 막는 판단은 서버가 한다.
 */
object LocationFeature {
    const val supported = true

    private const val DENIED = "위치 권한이 꺼져 있어요. 설정에서 '앱 사용 중 허용'으로 바꿔 주세요"
    private const val COARSE = "정확한 위치가 꺼져 있어요. 설정에서 '정확한 위치'를 켜 주세요"
    private const val SERVICE_OFF = "휴대폰의 위치(GPS)가 꺼져 있어요. 켜고 다시 해 주세요"
    private const val SLOW = "위치를 찾는 데 시간이 오래 걸려요. 창가나 밖에서 다시 해 주세요"
    private const val FAILED = "위치를 찾지 못했어요. 위치(GPS)가 켜져 있는지 확인해 주세요"

    private val PERMS = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

    /** 읽는 중인 화면. 읽는 중에 또 부르면 그 결과가 같이 간다 */
    private var busy: MainActivity? = null
    private var launcher: ActivityResultLauncher<Array<String>>? = null

    fun onMessage(a: MainActivity) {
        if (busy === a) return
        busy = a
        if (granted(a, Manifest.permission.ACCESS_FINE_LOCATION)) return read(a)
        launcher?.unregister()
        launcher = a.activityResultRegistry.register("kk.location", ActivityResultContracts.RequestMultiplePermissions()) {
            launcher?.unregister()
            launcher = null
            answered(a)
        }.also { it.launch(PERMS) }
    }

    private fun answered(a: MainActivity) {
        if (granted(a, Manifest.permission.ACCESS_FINE_LOCATION)) return read(a)
        val coarse = granted(a, Manifest.permission.ACCESS_COARSE_LOCATION)
        val message = if (coarse) COARSE else DENIED
        fail(a, message)
        // 다시 물어도 창이 안 뜨는 상태(영구 거부)면 설정 화면을 안내한다
        if (!a.shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)) {
            offer(a, message, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${a.packageName}")))
        }
    }

    @SuppressLint("MissingPermission")
    private fun read(a: MainActivity) {
        val lm = a.getSystemService(LocationManager::class.java)
        if (lm != null && !LocationManagerCompat.isLocationEnabled(lm)) {
            fail(a, SERVICE_OFF)
            return offer(a, SERVICE_OFF, Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
        }
        val request = CurrentLocationRequest.Builder()
            .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
            .setGranularity(Granularity.GRANULARITY_FINE)
            .setMaxUpdateAgeMillis(0)
            .setDurationMillis(20_000)
            .build()
        LocationServices.getFusedLocationProviderClient(a)
            .getCurrentLocation(request, null)
            .addOnSuccessListener { loc: Location? ->
                if (loc == null) {
                    fail(a, SLOW)
                } else {
                    send(
                        a,
                        JSONObject()
                            .put("lat", loc.latitude)
                            .put("lng", loc.longitude)
                            .put("acc", loc.accuracy.toDouble())
                            .put("mock", isMock(loc)),
                    )
                }
            }
            .addOnFailureListener { fail(a, FAILED) }
    }

    @Suppress("DEPRECATION")
    private fun isMock(loc: Location): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) loc.isMock else loc.isFromMockProvider

    private fun granted(a: MainActivity, perm: String) = ContextCompat.checkSelfPermission(a, perm) == PackageManager.PERMISSION_GRANTED

    private fun fail(a: MainActivity, message: String) = send(a, JSONObject().put("error", message))

    private fun send(a: MainActivity, o: JSONObject) {
        busy = null
        if (!a.isDestroyed) a.runJs("window.__kkLocation && window.__kkLocation($o)")
    }

    private fun offer(a: MainActivity, message: String, settings: Intent) {
        if (a.isFinishing || a.isDestroyed) return
        AlertDialog.Builder(a)
            .setTitle("위치를 쓸 수 없어요")
            .setMessage("$message.")
            .setNegativeButton(R.string.close, null)
            .setPositiveButton("설정 열기") { _, _ ->
                try {
                    a.startActivity(settings)
                } catch (_: Exception) {}
            }
            .show()
    }
}

package com.anseongkkakdugi.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * 앱이 꺼져 있어도 "깍두기야" 를 듣는 포그라운드 서비스 (본사 앱만).
 * - 알림창에 '깍두기가 듣고 있어요' 가 늘 떠 있다(안드로이드 규칙). 알림의 [끄기] 로 끈다.
 * - 앱 화면이 떠 있을 때는 쉬고(웹 화면이 직접 듣는다), 화면을 벗어나면 다시 듣는다.
 * - 들리면 앱을 열어 바로 듣기 화면(/ai?voice=1)을 띄운다. 잠겨 있으면 잠금 해제부터 묻는다(MainActivity).
 *   '다른 앱 위에 표시' 권한이 없으면 안드로이드가 뒤에서 화면을 못 띄우게 해서, 대신 눌러서 여는 알림을 띄운다.
 * - 안드로이드 14 부터 마이크 서비스는 앱을 보고 있을 때만 시작할 수 있어서, 켜고 끄기와 다시 시작은 앱 화면에서 한다.
 */
class WakeService : Service() {
    private val h = Handler(Looper.getMainLooper())
    private var engine: WakeEngine? = null
    private var problem: String? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            prefs(this).edit().putBoolean(KEY_ON, false).apply()
            stopSelf()
            return START_NOT_STICKY
        }
        if (!enabled(this) || !micGranted(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            ServiceCompat.startForeground(
                this, NOTE_ID, note(),
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0,
            )
        } catch (e: Exception) {
            // 뒤에서 시작하려 한 경우(안드로이드 14+) 등. 다음에 앱을 열 때 다시 켠다
            stopSelf()
            return START_NOT_STICKY
        }
        sync()
        return START_STICKY
    }

    override fun onDestroy() {
        engine?.stop()
        engine = null
        h.removeCallbacksAndMessages(null)
        if (instance === this) instance = null
        super.onDestroy()
    }

    /** 앱이 보이면 쉬고, 안 보이면 듣는다 */
    fun sync() {
        h.removeCallbacksAndMessages(null)
        if (appVisible || !micGranted(this)) {
            engine?.stop()
            return
        }
        val e = engine ?: makeEngine().also { engine = it }
        problem = null
        try {
            e.start()
        } catch (x: Exception) {
            problem = "engine"
            engine = null
        }
    }

    private fun makeEngine(): WakeEngine =
        if (PorcupineEngine.configured(this)) PorcupineEngine(this, ::onHit)
        else OnDeviceEngine(this, ::onHit) { p -> problem = p }

    private fun onHit() {
        h.post {
            engine?.stop()
            vibrate()
            val open = voiceIntent(this)
            if (Settings.canDrawOverlays(this)) {
                try { startActivity(open) } catch (_: Exception) { hitNote(open) }
            } else {
                hitNote(open)
            }
            // 화면이 안 열렸으면(알림을 안 눌렀으면) 조금 뒤 다시 듣는다
            h.postDelayed({ if (!appVisible) sync() }, 8000)
        }
    }

    private fun vibrate() {
        try {
            val v = getSystemService(Vibrator::class.java)
            v?.vibrate(VibrationEffect.createOneShot(40, VibrationEffect.DEFAULT_AMPLITUDE))
        } catch (_: Exception) {}
    }

    private fun note(): Notification {
        channels(this)
        val stop = PendingIntent.getService(
            this, 1, Intent(this, WakeService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val open = PendingIntent.getActivity(
            this, 2, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(this, CH_LISTEN)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(getString(R.string.wake_listening))
            .setContentText(getString(R.string.wake_listening_body))
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(open)
            .addAction(0, getString(R.string.wake_off), stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun hitNote(open: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        channels(this)
        val pi = PendingIntent.getActivity(this, 3, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(this, CH_HIT)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(getString(R.string.wake_hit))
            .setContentText(getString(R.string.wake_hit_body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setTimeoutAfter(15_000)
            .setContentIntent(pi)
            .build()
        NotificationManagerCompat.from(this).notify(HIT_ID, n)
    }

    companion object {
        const val ACTION_STOP = "kk.wake.stop"
        private const val KEY_ON = "on"
        private const val NOTE_ID = 7101
        private const val HIT_ID = 7102
        private const val CH_LISTEN = "wake"
        private const val CH_HIT = "wake_hit"

        @Volatile var instance: WakeService? = null
        @Volatile var appVisible = false

        private fun prefs(ctx: Context) = ctx.getSharedPreferences("kk.wake", Context.MODE_PRIVATE)
        fun enabled(ctx: Context) = prefs(ctx).getBoolean(KEY_ON, false)
        fun micGranted(ctx: Context) =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

        fun voiceIntent(ctx: Context) = Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            .putExtra(MainActivity.EXTRA_VOICE, true)

        /** 앱 화면에서 켠다 (마이크 권한을 받은 뒤) */
        fun enable(ctx: Context) {
            prefs(ctx).edit().putBoolean(KEY_ON, true).apply()
            start(ctx)
        }

        fun disable(ctx: Context) {
            prefs(ctx).edit().putBoolean(KEY_ON, false).apply()
            ctx.stopService(Intent(ctx, WakeService::class.java))
        }

        private fun start(ctx: Context) {
            if (!enabled(ctx) || !micGranted(ctx)) return
            try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, WakeService::class.java))
            } catch (_: Exception) {}
        }

        /** 앱 화면이 보이거나 사라질 때 (MainActivity onResume · onPause) */
        fun setAppVisible(ctx: Context, v: Boolean) {
            appVisible = v
            val s = instance
            if (s != null) s.sync() else if (v) start(ctx) // 꺼져 있었으면(재부팅 · 정리) 앱을 열 때 다시 켠다
        }

        fun engineName(ctx: Context) = when {
            PorcupineEngine.configured(ctx) -> "porcupine"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> "ondevice"
            else -> "none"
        }

        fun running() = instance != null
        fun problem() = instance?.problem

        fun channels(ctx: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CH_LISTEN) == null)
                nm.createNotificationChannel(NotificationChannel(CH_LISTEN, ctx.getString(R.string.wake_channel), NotificationManager.IMPORTANCE_LOW))
            if (nm.getNotificationChannel(CH_HIT) == null)
                nm.createNotificationChannel(NotificationChannel(CH_HIT, ctx.getString(R.string.wake_hit_channel), NotificationManager.IMPORTANCE_HIGH))
        }
    }
}

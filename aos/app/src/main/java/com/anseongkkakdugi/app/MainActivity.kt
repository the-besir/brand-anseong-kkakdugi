package com.anseongkkakdugi.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import kotlin.math.max

/**
 * 앱 화면 전체. admin(본사) 또는 portal(점주)을 웹뷰로 띄운다. iOS 의 WebViewController 와 같은 규칙.
 * - 앱 호스트(BuildConfig.HOSTS)는 앱 안에서, 다른 http(s) 주소는 Custom Tab 으로, tel: · mailto: 등은 해당 앱으로 연다
 * - window.open 으로 연 창(계약서 · 공지 미리보기)은 위에 덮는 화면으로 띄운다
 * - 파일 받기 · 인쇄 · 테마는 app-bridge/bridge.js 가 보내는 메시지로 처리한다
 */
class MainActivity : AppCompatActivity() {
    companion object {
        /** 깍두기 부르기로 열 때 (WakeService · 알림) */
        const val EXTRA_VOICE = "kk.voice"
    }

    private lateinit var root: FrameLayout
    private lateinit var webView: WebView
    private lateinit var errorView: LinearLayout
    private var popupView: LinearLayout? = null
    private var popupWebView: WebView? = null

    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraFile: File? = null
    private var cameraUri: Uri? = null

    private val hosts: Set<String> by lazy {
        (BuildConfig.HOSTS.split(",") + (Uri.parse(BuildConfig.START_URL).host ?: ""))
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
            .toSet()
    }
    private val bridgeJs: String by lazy { assets.open("bridge.js").bufferedReader().use { it.readText() } }
    private val fileAuthority get() = "$packageName.files"

    private val fileLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val cb = fileCallback ?: return@registerForActivityResult
        fileCallback = null
        var uris: Array<Uri>? = null
        if (r.resultCode == RESULT_OK) {
            val data = r.data
            val clip = data?.clipData
            uris = when {
                clip != null && clip.itemCount > 0 -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                data?.data != null -> arrayOf(data.data!!)
                cameraUri != null && (cameraFile?.length() ?: 0L) > 0L -> arrayOf(cameraUri!!)
                else -> null
            }
        }
        cb.onReceiveValue(uris)
    }

    /** 웹 화면이 마이크를 열려 할 때(깍두기 호출): 앱 마이크 권한을 물은 뒤 그 결과대로 허용 · 거절 */
    private var micRequest: PermissionRequest? = null
    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val r = micRequest ?: return@registerForActivityResult
        micRequest = null
        if (granted) r.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else r.deny()
    }

    /** 권한 하나 묻고 결과를 넘긴다 (깍두기 항상 듣기: 마이크 · 알림) */
    private var permCallback: ((Boolean) -> Unit)? = null
    private val permLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val cb = permCallback
        permCallback = null
        cb?.invoke(granted)
    }

    fun withPermission(perm: String, then: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED) return then(true)
        permCallback = then
        DevicePerms.markAsked(this, perm)
        permLauncher.launch(perm)
    }

    fun runJs(js: String) {
        if (::webView.isInitialized) webView.evaluateJavascript(js, null)
    }

    /** 알림 권한(Android 13+)을 허용하면 기기 토큰을 웹에 넘긴다 */
    private val notifyPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) sendPushToken()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.bg)) }
        // 상태바 · 내비게이션 바 · 키보드만큼 안쪽으로 둔다
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, max(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        CookieManager.getInstance().setAcceptCookie(true)
        webView = WebView(this)
        setUp(webView)
        root.addView(webView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))

        errorView = makeErrorView()
        root.addView(errorView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(root)
        applyTheme(false)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    popupView != null -> closePopup()
                    webView.canGoBack() -> webView.goBack()
                    else -> moveTaskToBack(true)
                }
            }
        })

        // 알림을 눌러 앱이 켜졌으면 그 화면부터. '깍두기야'로 켜졌으면 듣기 화면부터
        if (intent?.getBooleanExtra(EXTRA_VOICE, false) == true) {
            // 잠겨 있으면 첫 화면을 띄워 두고, 잠금을 풀면 그때 듣는다
            val locked = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true
            webView.loadUrl(if (locked) BuildConfig.START_URL else voiceUrl())
            handleVoice(intent, load = locked)
        } else {
            webView.loadUrl(linkOf(intent) ?: BuildConfig.START_URL)
        }
    }

    // ───────── 깍두기 부르기: 항상 듣기 서비스(WakeService) · 알림에서 EXTRA_VOICE 로 연다

    private fun voiceUrl(): String {
        val start = Uri.parse(BuildConfig.START_URL)
        return "${start.scheme}://${start.host}/ai?voice=1"
    }

    /** 잠겨 있으면 잠금 해제(지문 · 비밀번호)부터. 해제 전에는 화면 내용을 가린다 */
    private fun handleVoice(i: Intent?, load: Boolean = true) {
        i?.removeExtra(EXTRA_VOICE)
        val km = getSystemService(KeyguardManager::class.java)
        if (km == null || !km.isKeyguardLocked) {
            if (load) startVoice()
            return
        }
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        root.visibility = android.view.View.INVISIBLE
        km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() {
                setShowWhenLocked(false)
                root.visibility = android.view.View.VISIBLE
                if (load) startVoice()
            }

            override fun onDismissCancelled() = giveUp()
            override fun onDismissError() = giveUp()

            private fun giveUp() {
                setShowWhenLocked(false)
                root.visibility = android.view.View.VISIBLE
                moveTaskToBack(true)
            }
        })
    }

    /** 본사 화면이 떠 있으면 바로 듣기(window.kkWakeNow), 아니면 듣기 화면으로 */
    private fun startVoice() {
        closePopup()
        errorView.visibility = android.view.View.GONE
        val u = Uri.parse(webView.url ?: "")
        if (!isInternal(u) || webView.progress < 100) return webView.loadUrl(voiceUrl())
        webView.evaluateJavascript("window.kkWakeNow ? (window.kkWakeNow(), 1) : 0") { r ->
            if (r != "1") webView.loadUrl(voiceUrl())
        }
    }

    /** 앱이 켜져 있을 때 알림을 누르면 (singleTask) 그 화면으로 */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_VOICE, false)) return handleVoice(intent)
        linkOf(intent)?.let {
            closePopup()
            errorView.visibility = android.view.View.GONE
            webView.loadUrl(it)
        }
    }

    /** 알림의 link(앱 안 주소, "/..." ) → 전체 주소. 바깥 주소는 열지 않는다 */
    private fun linkOf(intent: Intent?): String? {
        val link = intent?.getStringExtra(PushService.EXTRA_LINK)?.takeIf { it.startsWith("/") } ?: return null
        intent.removeExtra(PushService.EXTRA_LINK)
        val start = Uri.parse(BuildConfig.START_URL)
        return "${start.scheme}://${start.host}$link"
    }

    // ───────── 푸시 알림: 로그인한 웹이 window.kkPush() 를 부르면 권한을 묻고 FCM 토큰을 돌려준다

    fun askPush() {
        // app/google-services.json 없이 만든 빌드는 푸시가 없다
        if (FirebaseApp.getApps(this).isEmpty()) return
        PushService.channel(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            DevicePerms.markAsked(this, Manifest.permission.POST_NOTIFICATIONS)
            notifyPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        sendPushToken()
    }

    private fun sendPushToken() {
        FirebaseMessaging.getInstance().token.addOnSuccessListener { t ->
            if (t.isNullOrEmpty()) return@addOnSuccessListener
            val json = JSONObject()
                .put("platform", "android")
                .put("token", t)
                .put("app", BuildConfig.FLAVOR)
                .put("sandbox", false)
            webView.evaluateJavascript("window.__kkPushToken && window.__kkPushToken($json)", null)
        }
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        // 앱을 보고 있을 때는 항상 듣기 서비스가 쉬고 웹 화면이 직접 듣는다
        WakeFeature.onVisible(this, true)
        // 휴대폰 설정에서 권한을 바꾸고 돌아오면 웹(설정 › 휴대폰 권한)에 새 상태를 알린다
        root.postDelayed({ DevicePerms.send(this) }, 500)
    }

    override fun onPause() {
        WakeFeature.onVisible(this, false)
        webView.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        popupWebView?.destroy()
        webView.destroy()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUp(w: WebView) {
        w.setBackgroundColor(Color.TRANSPARENT)
        // 앱처럼: 끝에서 당겨지는 효과 · 가로 스크롤바 · 확대를 끈다 (웹 쪽은 bridge.js 5번)
        w.overScrollMode = android.view.View.OVER_SCROLL_NEVER
        w.isHorizontalScrollBarEnabled = false
        w.settings.apply {
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            javaScriptEnabled = true
            domStorageEnabled = true
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            allowFileAccess = false
            // 읽어주기는 AI 목소리를 받아 온 뒤에 재생한다: 누른 순간이 지나도 소리가 나게
            mediaPlaybackRequiresUserGesture = false
            // 웹에서 앱인지 알 수 있게 붙인다. 예: "AnseongKkakdugi/hq Android/1.0.0"
            userAgentString = "$userAgentString AnseongKkakdugi/${BuildConfig.FLAVOR} Android/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, false)

        val origins = hosts.map { "https://$it" }.toSet()
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            // 앱 호스트 페이지에만 window.KKAndroid 를 넣는다
            WebViewCompat.addWebMessageListener(w, "KKAndroid", origins) { view, message, _, _, _ ->
                message.data?.let { onMessage(view, it) }
            }
        } else {
            w.addJavascriptInterface(Bridge(w), "KKAndroid")
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(w, bridgeJs, origins)
        }

        w.webViewClient = Client()
        w.webChromeClient = Chrome()
        w.setDownloadListener { url, userAgent, disposition, mime, _ -> download(url, userAgent, disposition, mime) }
    }

    /** WEB_MESSAGE_LISTENER 가 없는 오래된 웹뷰용. 앱 호스트 페이지일 때만 받는다 */
    inner class Bridge(private val w: WebView) {
        @JavascriptInterface
        fun postMessage(json: String) {
            runOnUiThread { if (isInternal(Uri.parse(w.url ?: ""))) onMessage(w, json) }
        }
    }

    private fun onMessage(view: WebView, json: String) {
        val o = try {
            JSONObject(json)
        } catch (e: JSONException) {
            return
        }
        when (o.optString("type")) {
            "download" -> share(o.optString("name"), o.optString("mime"), o.optString("data"))
            "print" -> printPage(popupWebView ?: view)
            "theme" -> if (view === webView) applyTheme(o.optString("value") == "dark")
            "push" -> if (view === webView) askPush()
            "wake" -> if (view === webView) WakeFeature.onMessage(this, o)
            "perm" -> if (view === webView) DevicePerms.onMessage(this, o)
            "stt" -> if (view === webView) NativeStt.onMessage(this, o)
            // 직원 앱만: 지금 위치 (bridge.js 의 window.kkLocation)
            "location" -> if (view === webView) LocationFeature.onMessage(this)
        }
    }

    private fun isInternal(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase()
        return (scheme == "https" || scheme == "http") && hosts.contains(uri.host?.lowercase() ?: "")
    }

    /** true 면 웹뷰가 열지 않는다 */
    private fun route(view: WebView, uri: Uri): Boolean {
        when (uri.scheme?.lowercase()) {
            "http", "https" -> {
                if (isInternal(uri)) return false
                openTab(uri)
                // 빈 미리보기 창이 바깥 주소로 가려던 것이면 창을 닫는다
                // (getUrl 은 이미 가려던 주소를 돌려주므로 방문 기록으로 판단한다)
                if (view === popupWebView && view.copyBackForwardList().size == 0) root.post { closePopup() }
                return true
            }
            "about", "blob", "data", "javascript" -> return false
            "intent" -> {
                try {
                    val intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
                    try {
                        startActivity(intent)
                    } catch (e: ActivityNotFoundException) {
                        val fallback = intent.getStringExtra("browser_fallback_url")
                        if (fallback != null) openTab(Uri.parse(fallback)) else toast(R.string.no_app)
                    }
                } catch (e: Exception) {
                    toast(R.string.no_app)
                }
                return true
            }
            else -> {
                // tel: · sms: · mailto: 등
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                } catch (e: ActivityNotFoundException) {
                    toast(R.string.no_app)
                }
                return true
            }
        }
    }

    private fun openTab(uri: Uri) {
        try {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, uri)
        } catch (e: ActivityNotFoundException) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (e2: ActivityNotFoundException) {
                toast(R.string.no_app)
            }
        }
    }

    private inner class Client : WebViewClient() {
        // 오류가 난 로드에도 기본 오류 페이지가 그려져 onPageCommitVisible 이 불린다. 그때 오류 화면을 숨기지 않게 한다
        private var failed = false

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            if (view === webView) failed = false
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!request.isForMainFrame) return false
            return route(view, request.url)
        }

        override fun onPageCommitVisible(view: WebView, url: String?) {
            if (view === webView && !failed) errorView.visibility = android.view.View.GONE
        }

        override fun onPageFinished(view: WebView, url: String?) {
            // DOCUMENT_START_SCRIPT 가 없는 웹뷰용. bridge.js 는 두 번 넣어도 한 번만 돈다
            if (isInternal(Uri.parse(url ?: ""))) view.evaluateJavascript(bridgeJs, null)
            CookieManager.getInstance().flush()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame && view === webView) {
                failed = true
                errorView.visibility = android.view.View.VISIBLE
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
            // 웹뷰 렌더러가 죽으면 화면을 새로 만든다 (웹뷰 정리는 onDestroy 에서)
            recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message): Boolean {
            val child = WebView(this@MainActivity)
            setUp(child)
            showPopup(child)
            (resultMsg.obj as WebView.WebViewTransport).webView = child
            resultMsg.sendToTarget()
            return true
        }

        // 앱 주소(본사 · 점주 화면)의 마이크 요청만 받는다. 카메라 등 다른 것은 거절
        override fun onPermissionRequest(request: PermissionRequest) {
            val host = request.origin.host?.lowercase()
            val audioOnly = request.resources.all { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
            if (!audioOnly || host == null || host !in hosts) {
                request.deny()
                return
            }
            root.post {
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    micRequest?.deny()
                    micRequest = request
                    DevicePerms.markAsked(this@MainActivity, Manifest.permission.RECORD_AUDIO)
                    micPermission.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        // 직원 앱: 위치는 앱(LocationFeature)이 읽는다. 웹이 직접 묻는 것은 창 없이 거절
        override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: android.webkit.GeolocationPermissions.Callback?) {
            if (LocationFeature.supported) callback?.invoke(origin, false, false) else super.onGeolocationPermissionsShowPrompt(origin, callback)
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (micRequest === request) micRequest = null
        }

        override fun onCloseWindow(window: WebView) {
            if (window === popupWebView) root.post { closePopup() }
        }

        // 기본 대화상자는 제목에 'The page at "주소" says:' 가 붙는다
        override fun onJsAlert(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity)
                .setMessage(message)
                .setPositiveButton(R.string.ok) { _, _ -> result.confirm() }
                .setOnCancelListener { result.confirm() }
                .show()
            return true
        }

        override fun onJsConfirm(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity)
                .setMessage(message)
                .setNegativeButton(R.string.cancel) { _, _ -> result.cancel() }
                .setPositiveButton(R.string.ok) { _, _ -> result.confirm() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsPrompt(view: WebView, url: String?, message: String?, defaultValue: String?, result: JsPromptResult): Boolean {
            val input = EditText(this@MainActivity).apply { setText(defaultValue) }
            AlertDialog.Builder(this@MainActivity)
                .setMessage(message)
                .setView(input)
                .setNegativeButton(R.string.cancel) { _, _ -> result.cancel() }
                .setPositiveButton(R.string.ok) { _, _ -> result.confirm(input.text.toString()) }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileCallback?.onReceiveValue(null)
            fileCallback = callback

            val pick = params.createIntent()
            if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)

            // 사진을 받는 칸이면 카메라로 찍기도 같이 보여 준다
            val accepts = params.acceptTypes.filter { it.isNotBlank() }
            val image = accepts.isEmpty() || accepts.any { it.startsWith("image") || it == "*/*" || it.startsWith(".") }
            val extras = mutableListOf<Intent>()
            cameraFile = null
            cameraUri = null
            if (image) {
                val dir = File(cacheDir, "camera").apply { mkdirs() }
                val f = File(dir, "photo_${System.currentTimeMillis()}.jpg")
                val uri = FileProvider.getUriForFile(this@MainActivity, fileAuthority, f)
                val cam = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (cam.resolveActivity(packageManager) != null) {
                    cameraFile = f
                    cameraUri = uri
                    extras += cam
                }
            }
            val chooser = Intent.createChooser(pick, getString(R.string.choose_file))
                .putExtra(Intent.EXTRA_INITIAL_INTENTS, extras.toTypedArray())
            try {
                fileLauncher.launch(chooser)
            } catch (e: ActivityNotFoundException) {
                fileCallback = null
                callback.onReceiveValue(null)
            }
            return true
        }
    }

    /** window.open 으로 연 창을 위에 덮는다. 위 막대에 닫기 · 인쇄 */
    private fun showPopup(child: WebView) {
        closePopup()
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.WHITE)
            addView(Button(context, null, android.R.attr.borderlessButtonStyle).apply {
                setText(R.string.close)
                setOnClickListener { closePopup() }
            })
            addView(android.view.View(context), LinearLayout.LayoutParams(0, 1, 1f))
            addView(Button(context, null, android.R.attr.borderlessButtonStyle).apply {
                setText(R.string.print)
                setOnClickListener { printPage(child) }
            })
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            isClickable = true
            addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(child, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        }
        root.addView(box, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        popupView = box
        popupWebView = child
    }

    private fun closePopup() {
        popupView?.let { root.removeView(it) }
        popupWebView?.destroy()
        popupView = null
        popupWebView = null
    }

    private fun printPage(target: WebView) {
        val pm = getSystemService(PrintManager::class.java) ?: return
        val name = target.title?.takeIf { it.isNotBlank() && it != "about:blank" } ?: getString(R.string.app_name)
        pm.print(name, target.createPrintDocumentAdapter(name), PrintAttributes.Builder().build())
    }

    /** bridge.js 가 보낸 파일(CSV 등)을 임시로 저장하고 공유 시트를 연다 (iOS 와 같게) */
    private fun share(name: String, mime: String, base64: String) {
        val bytes = try {
            Base64.decode(base64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            return
        }
        val dir = File(cacheDir, "shared/${System.currentTimeMillis()}").apply { mkdirs() }
        val safe = name.replace(Regex("[/\\\\:]"), "_").ifBlank { "download" }
        val file = File(dir, safe).apply { writeBytes(bytes) }
        val uri = FileProvider.getUriForFile(this, fileAuthority, file)
        val send = Intent(Intent.ACTION_SEND)
            .setType(mime.substringBefore(';').ifBlank { "application/octet-stream" })
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        startActivity(Intent.createChooser(send, getString(R.string.share_file)))
    }

    /** 서버가 첨부파일로 내려 주는 주소 (blob · data 는 bridge.js 가 처리) */
    private fun download(url: String, userAgent: String, disposition: String?, mime: String?) {
        if (!url.startsWith("http")) return
        val name = URLUtil.guessFileName(url, disposition, mime)
        val req = DownloadManager.Request(Uri.parse(url)).apply {
            CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
            addRequestHeader("User-Agent", userAgent)
            setMimeType(mime)
            setTitle(name)
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
            } else {
                setDestinationInExternalFilesDir(this@MainActivity, Environment.DIRECTORY_DOWNLOADS, name)
            }
        }
        getSystemService(DownloadManager::class.java)?.enqueue(req)
        toast(R.string.download_started)
    }

    private fun applyTheme(dark: Boolean) {
        root.setBackgroundColor(getColor(if (dark) R.color.bg_dark else R.color.bg))
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    private fun makeErrorView(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setBackgroundColor(getColor(R.color.bg))
        setPadding(64, 0, 64, 0)
        visibility = android.view.View.GONE
        isClickable = true
        addView(TextView(context).apply {
            setText(R.string.error_network)
            setTextColor(getColor(R.color.text_muted))
            textSize = 15f
            gravity = Gravity.CENTER
        })
        addView(Button(context).apply {
            setText(R.string.retry)
            setOnClickListener {
                errorView.visibility = android.view.View.GONE
                if (webView.url.isNullOrEmpty()) webView.loadUrl(BuildConfig.START_URL) else webView.reload()
            }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = 32 })
    }

    private fun toast(res: Int) = Toast.makeText(this, res, Toast.LENGTH_SHORT).show()
}

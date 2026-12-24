import AVFoundation
import SafariServices
import Speech
import UIKit
import UserNotifications
import WebKit

/// 앱 화면 전체. admin(본사) 또는 portal(점주)을 웹뷰로 띄운다.
/// - 앱 호스트(AppConfig.hosts)는 앱 안에서, 다른 http(s) 주소는 Safari 화면으로, tel: · mailto: 등은 해당 앱으로 연다
/// - window.open('', '_blank') 미리보기 창은 아래에서 올라오는 시트로 띄운다
/// - 파일 받기 · 인쇄 · 테마는 app-bridge/bridge.js 가 보내는 메시지로 처리한다
final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private let errorView = ErrorView()
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var theme: UIUserInterfaceStyle = .light

    private static let lightBg = UIColor(red: 0xf6 / 255, green: 0xf5 / 255, blue: 0xf3 / 255, alpha: 1)
    private static let darkBg = UIColor(red: 0x0a / 255, green: 0x0a / 255, blue: 0x0b / 255, alpha: 1)

    override var preferredStatusBarStyle: UIStatusBarStyle { theme == .dark ? .lightContent : .darkContent }

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        // 읽어주기는 AI 목소리를 받아 온 뒤에 재생한다: 누른 순간이 지나도 소리가 나게
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = "Mobile/15E148 \(AppConfig.userAgentSuffix)"
        config.preferences.javaScriptCanOpenWindowsAutomatically = true

        let controller = config.userContentController
        if let path = Bundle.main.path(forResource: "bridge", ofType: "js"), let source = try? String(contentsOfFile: path, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        controller.add(WeakMessageHandler(self), name: "kk")

        webView = makeWebView(config)
        // 앱처럼: 가장자리를 밀어 뒤로 가기(페이지 전체가 옆으로 끌려 움직인다) · 끝에서 튕김을 끈다. 이동은 웹 화면의 탭 · 버튼으로 한다
        webView.allowsBackForwardNavigationGestures = false
        webView.scrollView.bounces = false
        webView.scrollView.alwaysBounceHorizontal = false
        webView.scrollView.showsHorizontalScrollIndicator = false
        // 위쪽은 상태바(시계 영역) 아래부터 그린다. 아래쪽은 홈 바까지 그리고, 웹이 env(safe-area-inset-bottom) 으로 비운다
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        let root = UIView()
        root.backgroundColor = Self.lightBg
        webView.translatesAutoresizingMaskIntoConstraints = false
        errorView.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(webView)
        root.addSubview(errorView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: root.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            errorView.topAnchor.constraint(equalTo: root.topAnchor),
            errorView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            errorView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            errorView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
        ])
        errorView.isHidden = true
        errorView.onRetry = { [weak self] in self?.retry() }
        view = root
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        PushCenter.shared.web = self
        // 휴대폰 설정에서 권한을 바꾸고 돌아오면 웹(설정 › 휴대폰 권한)에 새 상태를 알린다
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.sendPerms()
        }
        // 알림을 눌러 앱이 켜졌으면 그 화면부터
        let first = PushCenter.shared.pendingLink ?? AppConfig.startURL
        PushCenter.shared.pendingLink = nil
        webView.load(URLRequest(url: first))
    }

    /// 알림을 눌렀을 때: 미리보기 창이 떠 있으면 닫고 그 주소를 연다
    func open(_ url: URL) {
        if presentedViewController != nil { dismiss(animated: false) }
        errorView.isHidden = true
        webView.load(URLRequest(url: url))
    }

    func runScript(_ js: String) {
        webView.evaluateJavaScript(js)
    }

    /// 깍두기 부르기 (VoiceLaunch): 본사 화면이 떠 있으면 바로 듣기, 아니면 듣기 화면으로 연다
    func startVoice() {
        if presentedViewController != nil { dismiss(animated: false) }
        guard let u = webView.url, AppConfig.isInternal(u), !webView.isLoading else {
            open(VoiceLaunch.url)
            return
        }
        webView.evaluateJavaScript("window.kkWakeNow ? (window.kkWakeNow(), 1) : 0") { [weak self] r, _ in
            if (r as? Int) != 1 { self?.open(VoiceLaunch.url) }
        }
    }

    fileprivate func makeWebView(_ config: WKWebViewConfiguration) -> WKWebView {
        let w = WKWebView(frame: .zero, configuration: config)
        w.navigationDelegate = self
        w.uiDelegate = self
        w.isOpaque = false
        w.backgroundColor = .clear
        #if DEBUG
            if #available(iOS 16.4, *) { w.isInspectable = true }
        #endif
        return w
    }

    private func retry() {
        errorView.isHidden = true
        if webView.url == nil || webView.url?.absoluteString == "about:blank" {
            webView.load(URLRequest(url: AppConfig.startURL))
        } else {
            webView.reload()
        }
    }

    /// 지금 가장 위에 떠 있는 화면 (알림창 · 공유 시트를 여기서 띄운다)
    private var top: UIViewController {
        var vc: UIViewController = self
        while let p = vc.presentedViewController, !p.isBeingDismissed { vc = p }
        return vc
    }

    private var popup: PopupViewController? {
        var vc: UIViewController? = presentedViewController
        var found: PopupViewController?
        while let c = vc {
            if let p = (c as? UINavigationController)?.viewControllers.first as? PopupViewController { found = p }
            vc = c.presentedViewController
        }
        return found
    }

    private func openSafari(_ url: URL) {
        let vc = SFSafariViewController(url: url)
        vc.dismissButtonStyle = .close
        top.present(vc, animated: true)
    }

    private func openExternal(_ url: URL) {
        UIApplication.shared.open(url) { [weak self] ok in
            guard !ok, let self else { return }
            let a = UIAlertController(title: nil, message: "이 링크를 열 수 있는 앱이 없습니다.", preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "확인", style: .default))
            self.top.present(a, animated: true)
        }
    }

    private func share(_ file: URL) {
        let vc = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        let host = top
        vc.popoverPresentationController?.sourceView = host.view
        vc.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 0, height: 0)
        vc.popoverPresentationController?.permittedArrowDirections = []
        host.present(vc, animated: true)
    }

    /// 임시 폴더에 원래 파일 이름 그대로 둘 자리를 만든다
    private func tempFile(_ name: String) -> URL {
        let safe = name.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_")
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(safe.isEmpty ? "download" : safe)
    }

    private func printPage(_ target: WKWebView) {
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = target.title?.isEmpty == false ? target.title! : "안성깍두기"
        let pc = UIPrintInteractionController.shared
        pc.printInfo = info
        pc.printFormatter = target.viewPrintFormatter()
        pc.present(animated: true)
    }

    private func applyTheme(_ value: String) {
        theme = value == "dark" ? .dark : .light
        view.backgroundColor = theme == .dark ? Self.darkBg : Self.lightBg
        setNeedsStatusBarAppearanceUpdate()
    }
}

// MARK: - 이동 규칙 · 오류 · 파일 받기

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.allow) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        switch scheme {
        case "http", "https":
            // 앱 호스트, 그리고 페이지 안의 iframe(지도 등)은 그대로 연다
            if AppConfig.isInternal(url) || action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
            decisionHandler(.cancel)
            openSafari(url)
            // 빈 미리보기 창이 바깥 주소로 가려던 것이면 창을 닫는다
            if webView !== self.webView, webView.url == nil || webView.url?.absoluteString == "about:blank" {
                closePopup(webView)
            }
        case "about", "blob", "data":
            decisionHandler(.allow)
        default:
            // tel: · sms: · mailto: · 카카오톡 등
            decisionHandler(.cancel)
            openExternal(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let attachment = (response.response as? HTTPURLResponse)?
            .value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") ?? false
        decisionHandler(attachment || !response.canShowMIMEType ? .download : .allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if webView === self.webView { errorView.isHidden = true }
    }

    #if DEBUG
        // 스토어 스크린샷 · 시험용: `simctl launch <앱> -kkScript '<js>'` 로 넘긴 스크립트를 페이지마다 실행한다. 릴리스 빌드에는 없다
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            if webView === self.webView, let js = UserDefaults.standard.string(forKey: "kkScript") {
                webView.evaluateJavaScript(js)
            }
        }
    #endif

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showError(webView, error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showError(webView, error)
    }

    private func showError(_ webView: WKWebView, _ error: Error) {
        let e = error as NSError
        // 취소(-999)와 다운로드로 바뀐 이동(102)은 오류가 아니다
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        guard webView === self.webView else { return }
        errorView.message = e.domain == NSURLErrorDomain ? "인터넷 연결을 확인한 뒤 다시 시도해 주세요." : "화면을 불러오지 못했습니다."
        errorView.isHidden = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

extension WebViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dest = tempFile(suggestedFilename)
        downloads[ObjectIdentifier(download)] = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        share(file)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
        let a = UIAlertController(title: nil, message: "파일을 받지 못했습니다.", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "확인", style: .default))
        top.present(a, animated: true)
    }
}

// MARK: - 새 창 · 알림창

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, let scheme = url.scheme?.lowercased() {
            if (scheme == "http" || scheme == "https") && !AppConfig.isInternal(url) {
                openSafari(url)
                return nil
            }
            if !["http", "https", "about", "blob", "data"].contains(scheme) {
                openExternal(url)
                return nil
            }
        }
        // 빈 창(미리보기 · 인쇄용), blob · data 주소, 앱 호스트 주소는 시트로 띄운다
        let child = makeWebView(configuration)
        let nav = UINavigationController(rootViewController: PopupViewController(webView: child))
        top.present(nav, animated: true)
        return child
    }

    func webViewDidClose(_ webView: WKWebView) {
        closePopup(webView)
    }

    /// 깍두기 호출(마이크): 앱 주소 화면이면 웹 쪽에서 다시 묻지 않는다. 앱 마이크 권한(NSMicrophoneUsageDescription)은 iOS 가 처음 한 번 묻는다
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let ok = type == .microphone && AppConfig.hosts.contains(origin.host.lowercased())
        decisionHandler(ok ? .grant : .deny)
    }

    fileprivate func closePopup(_ webView: WKWebView) {
        guard webView !== self.webView else { return }
        var vc: UIViewController? = presentedViewController
        while let c = vc {
            if let p = (c as? UINavigationController)?.viewControllers.first as? PopupViewController, p.webView === webView {
                c.presentingViewController?.dismiss(animated: true)
                return
            }
            vc = c.presentedViewController
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler() })
        top.present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler(true) })
        top.present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "확인", style: .default) { [weak a] _ in completionHandler(a?.textFields?.first?.text) })
        top.present(a, animated: true)
    }
}

// MARK: - bridge.js 메시지

extension WebViewController: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // 앱 호스트 페이지가 보낸 것만 받는다
        let origin = message.frameInfo.securityOrigin
        guard AppConfig.hosts.contains(origin.host.lowercased()) || origin.host.isEmpty else { return }
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "download":
            guard let b64 = body["data"] as? String, let data = Data(base64Encoded: b64) else { return }
            let file = tempFile(body["name"] as? String ?? "download")
            do {
                try data.write(to: file)
                share(file)
            } catch {}
        case "print":
            printPage(popup?.webView ?? message.webView ?? webView)
        case "theme":
            if message.webView === webView { applyTheme(body["value"] as? String ?? "light") }
        #if KK_STAFF
            // 직원 앱만: 지금 위치 (bridge.js 의 window.kkLocation)
            case "location":
                if message.webView === webView { StaffLocation.shared.request(from: self) }
        #else
            case "push":
                if message.webView === webView {
                    PushCenter.shared.web = self
                    PushCenter.shared.request()
                }
        #endif
        case "stt":
            guard message.webView === webView else { return }
            NativeStt.shared.web = self
            NativeStt.shared.handle(body)
        case "perm":
            guard message.webView === webView else { return }
            let name = body["name"] as? String ?? ""
            switch body["action"] as? String ?? "get" {
            case "request": DevicePerms.request(name) { [weak self] in self?.sendPerms() }
            case "settings": DevicePerms.openSettings(name)
            default: sendPerms()
            }
        default:
            break
        }
    }
}

extension WebViewController {
    /// 휴대폰 권한 상태를 웹에 보낸다 (bridge.js 의 window.__kkPermState)
    func sendPerms() {
        DevicePerms.state { items in
            let payload: [String: Any] = ["platform": "ios", "items": items]
            guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
            DispatchQueue.main.async { self.runScript("window.__kkPermState && window.__kkPermState(\(json))") }
        }
    }
}

/// 휴대폰 권한 (웹의 설정 › 휴대폰 권한). 알림은 두 앱 모두, 마이크 · 카메라는 본사 앱만 쓴다.
/// 'granted' 허용 · 'ask' 아직 안 물음(앱이 물을 수 있음) · 'denied' 거절함(iOS 설정에서만 바꿀 수 있음)
enum DevicePerms {
    static func state(_ done: @escaping ([String: String]) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            var r: [String: String] = [:]
            switch s.authorizationStatus {
            case .authorized, .provisional, .ephemeral: r["notify"] = "granted"
            case .denied: r["notify"] = "denied"
            default: r["notify"] = "ask"
            }
            if AppConfig.flavor == "hq" {
                r["mic"] = av(.audio)
                r["speech"] = speech()
                r["camera"] = av(.video)
            }
            done(r)
        }
    }

    private static func av(_ t: AVMediaType) -> String {
        switch AVCaptureDevice.authorizationStatus(for: t) {
        case .authorized: return "granted"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }

    private static func speech() -> String {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: return "granted"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }

    /// 물어볼 수 있으면 묻고, 이미 정해졌으면(허용 · 거절) iOS 설정의 이 앱 화면을 연다
    static func request(_ name: String, done: @escaping () -> Void) {
        state { s in
            DispatchQueue.main.async {
                guard s[name] == "ask" else {
                    openSettings(name)
                    return done()
                }
                switch name {
                case "notify":
                    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                        DispatchQueue.main.async {
                            #if !KK_STAFF
                                if granted { UIApplication.shared.registerForRemoteNotifications() }
                            #endif
                            done()
                        }
                    }
                case "mic": AVCaptureDevice.requestAccess(for: .audio) { _ in done() }
                case "speech": SFSpeechRecognizer.requestAuthorization { _ in DispatchQueue.main.async { done() } }
                case "camera": AVCaptureDevice.requestAccess(for: .video) { _ in done() }
                default: done()
                }
            }
        }
    }

    /// iOS 설정 › 이 앱 (알림은 iOS 16 부터 알림 설정 화면으로 바로)
    static func openSettings(_ name: String) {
        var link = UIApplication.openSettingsURLString
        if name == "notify", #available(iOS 16.0, *) { link = UIApplication.openNotificationSettingsURLString }
        guard let u = URL(string: link) else { return }
        UIApplication.shared.open(u)
    }
}

/// 휴대폰 자체 음성 인식 (bridge.js 9번 KKSpeechRecognition). 서버 받아쓰기 대신 깍두기 명령 · 받아쓰기에 쓴다.
/// 되면 휴대폰 안에서(requiresOnDeviceRecognition), 안 되는 기기는 Apple 음성 인식. 말이 1.2초 끊기면 끝, 길어도 20초.
/// 결과는 window.__kkStt({ id, type: partial | final | error | end, text, error })
final class NativeStt {
    static let shared = NativeStt()
    weak var web: WebViewController?
    private let engine = AVAudioEngine()
    private var req: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var cur = 0
    private var text = ""
    private var silence: Timer?
    private var cap: Timer?
    private var ended = false
    /// 계속 듣기 (깍두기가 대답을 읽는 동안 "깍두기야" 듣기): 말이 끊겨도 끝내지 않고, 문장이 끝나면 엔진은 그대로 두고 다음 인식을 이어 붙인다
    private var continuous = false
    /// 계속 듣기에서 서버 인식(잡음 · 섞인 소리에 강함)을 쓸지. 실패하면 이 휴대폰 안 인식으로 바꾼다
    private var useServer = true
    private var rec: SFSpeechRecognizer?

    func handle(_ body: [String: Any]) {
        let id = body["id"] as? Int ?? 0
        switch body["action"] as? String ?? "" {
        case "start": start(id, lang: body["lang"] as? String ?? "ko-KR", partial: body["partial"] as? Bool ?? true, continuous: body["continuous"] as? Bool ?? false)
        case "stop": if id == cur { endAudio() }
        case "cancel": if id == cur { finish(id, send: false) }
        default: break
        }
    }

    private func emit(_ id: Int, _ m: [String: Any]) {
        var p = m
        p["id"] = id
        guard let d = try? JSONSerialization.data(withJSONObject: p), let json = String(data: d, encoding: .utf8) else { return }
        web?.runScript("window.__kkStt && window.__kkStt(\(json))")
    }

    private func fail(_ id: Int, _ error: String) {
        emit(id, ["type": "error", "error": error])
        finish(id, send: true)
    }

    private func start(_ id: Int, lang: String, partial: Bool, continuous: Bool) {
        if cur != 0 { finish(cur, send: true) }
        self.continuous = continuous
        cur = id
        ended = false
        text = ""
        SFSpeechRecognizer.requestAuthorization { st in
            DispatchQueue.main.async {
                guard id == self.cur else { return }
                guard st == .authorized else { return self.fail(id, "not-allowed") }
                AVCaptureDevice.requestAccess(for: .audio) { ok in
                    DispatchQueue.main.async {
                        guard id == self.cur else { return }
                        ok ? self.begin(id, lang: lang, partial: partial) : self.fail(id, "not-allowed")
                    }
                }
            }
        }
    }

    private func begin(_ id: Int, lang: String, partial: Bool) {
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)), rec.isAvailable else {
            return fail(id, "service-not-allowed")
        }
        // 이미 녹음 겸용이면 다시 정하지 않는다: 읽어 주는 소리가 나오는 중에 바꾸면 소리가 끊긴다(버벅임)
        AppAudio.recordable()
        self.rec = rec
        let input = engine.inputNode
        input.removeTap(onBus: 0)
        // 대답을 읽는 중 듣기(계속 듣기): 휴대폰 음성 처리(에코 제거 · 잡음 줄이기)를 켜서 스피커에서 나오는 대답 소리보다
        // 내 목소리가 잘 들리게 한다. 다른 소리를 줄이는 것(ducking)은 가장 약하게. 보통 듣기는 끈다 (엔진이 멈춘 때만 바꿀 수 있다)
        if input.isVoiceProcessingEnabled != continuous { try? input.setVoiceProcessingEnabled(continuous) }
        if continuous, #available(iOS 17.0, *) {
            input.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min)
        }
        let fmt = input.outputFormat(forBus: 0)
        guard fmt.sampleRate > 0 else { return fail(id, "audio-capture") }
        input.installTap(onBus: 0, bufferSize: 1024, format: fmt) { [weak self] buf, _ in self?.req?.append(buf) }
        engine.prepare()
        do { try engine.start() } catch { return fail(id, "audio-capture") }
        recognize(id, partial: partial)
        cap = Timer.scheduledTimer(withTimeInterval: continuous ? 180 : 20, repeats: false) { [weak self] _ in self?.endAudio() }
    }

    /// 인식 한 번 (계속 듣기면 문장이 끝날 때마다 엔진은 둔 채 새로 붙인다)
    private func recognize(_ id: Int, partial: Bool) {
        guard let rec else { return }
        let r = SFSpeechAudioBufferRecognitionRequest()
        r.shouldReportPartialResults = true
        // 계속 듣기는 서버 인식이 섞인 소리에서 '깍두기야'를 더 잘 잡는다 (안 되면 휴대폰 안 인식)
        if rec.supportsOnDeviceRecognition { r.requiresOnDeviceRecognition = !(continuous && useServer) }
        r.addsPunctuation = false
        // 부르는 말을 먼저 떠올리게 한다
        r.contextualStrings = ["깍두기야", "깍두기", "깍두기 야"]
        let old = task
        req = r
        text = ""
        old?.cancel()
        task = rec.recognitionTask(with: r) { [weak self] res, err in
            DispatchQueue.main.async {
                // 바꿔 붙이기 전 인식의 늦은 결과 · 취소는 버린다
                guard let self, id == self.cur, r === self.req else { return }
                if let res {
                    self.text = res.bestTranscription.formattedString
                    if res.isFinal {
                        self.emit(id, ["type": "final", "text": self.text])
                        if self.continuous && !self.ended { return self.recognize(id, partial: partial) }
                        return self.finish(id, send: true)
                    }
                    if partial { self.emit(id, ["type": "partial", "text": self.text]) }
                    // 말이 끊기면 끝낸다 (계속 듣기는 끝내지 않는다)
                    self.silence?.invalidate()
                    if !self.continuous {
                        self.silence = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: false) { _ in self.endAudio() }
                    }
                }
                if err != nil {
                    // 계속 듣기: 인식이 끊겨도(말 없음 · 시간 제한) 엔진은 그대로 두고 다시 붙인다
                    if self.continuous && !self.ended && self.engine.isRunning {
                        // 서버 인식이 안 되면(인터넷 · 횟수) 휴대폰 안 인식으로
                        if !r.requiresOnDeviceRecognition, self.text.isEmpty { self.useServer = false }
                        self.req = nil
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                            if id == self.cur, !self.ended, self.engine.isRunning { self.recognize(id, partial: partial) }
                        }
                        return
                    }
                    // 끝낸 뒤 결과 없이 끝난 것 · 말이 없었던 것
                    if !self.text.isEmpty { self.emit(id, ["type": "final", "text": self.text]) } else { self.emit(id, ["type": "error", "error": "no-speech"]) }
                    self.finish(id, send: true)
                }
            }
        }
    }

    /// 듣기를 멈추고 마지막 결과를 기다린다 (1.5초 안에 안 오면 들은 데까지)
    private func endAudio() {
        guard cur != 0, !ended else { return }
        ended = true
        let id = cur
        silence?.invalidate()
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        req?.endAudio()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, id == self.cur else { return }
            if !self.text.isEmpty { self.emit(id, ["type": "final", "text": self.text]) } else { self.emit(id, ["type": "error", "error": "no-speech"]) }
            self.finish(id, send: true)
        }
    }

    private func finish(_ id: Int, send: Bool) {
        guard id == cur else { return }
        cur = 0
        continuous = false
        silence?.invalidate()
        cap?.invalidate()
        task?.cancel()
        task = nil
        req = nil
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        if send { emit(id, ["type": "end"]) }
    }
}

/// WKUserContentController 가 핸들러를 강하게 잡아 화면이 안 풀리는 것을 막는다
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

/// 연결 오류 화면
private final class ErrorView: UIView {
    var onRetry: (() -> Void)?
    private let label = UILabel()

    var message: String {
        get { label.text ?? "" }
        set { label.text = newValue }
    }

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(red: 0xf6 / 255, green: 0xf5 / 255, blue: 0xf3 / 255, alpha: 1)
        label.numberOfLines = 0
        label.textAlignment = .center
        label.textColor = UIColor(red: 0x6b / 255, green: 0x6b / 255, blue: 0x74 / 255, alpha: 1)
        label.font = .systemFont(ofSize: 15)
        let button = UIButton(type: .system)
        button.setTitle("다시 시도", for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        button.addAction(UIAction { [weak self] _ in self?.onRetry?() }, for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [label, button])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -32),
        ])
    }

    required init?(coder: NSCoder) { fatalError() }
}

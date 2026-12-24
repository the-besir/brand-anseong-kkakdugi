import UIKit
import UserNotifications

/// 푸시 알림. 로그인한 웹 화면이 bridge.js 의 window.kkPush() 를 부르면 권한을 묻고 APNs 기기 토큰을 받아 웹에 돌려준다.
/// 웹은 그 토큰을 서버(api/v1/push/devices)에 등록한다. 알림을 누르면 알림의 link(앱 안 주소)를 연다.
final class PushCenter: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PushCenter()

    /// 토큰을 돌려주고 링크를 열 화면
    weak var web: WebViewController?
    /// 앱이 꺼진 상태에서 알림을 눌러 켜졌을 때, 화면이 뜨면 열 주소
    var pendingLink: URL?
    private var token: String?

    /// Xcode 에서 바로 깐 개발 빌드는 APNs 시험 서버 토큰을 받는다
    private var sandbox: Bool {
        #if DEBUG
            true
        #else
            false
        #endif
    }

    func start() {
        UNUserNotificationCenter.current().delegate = self
    }

    /// 처음이면 권한을 묻는다. 이미 허용했으면 토큰만 다시 받는다(토큰은 바뀔 수 있다)
    func request() {
        if let token { deliver(token) }
        #if DEBUG
            // 녹화 · 스크린샷용: 실행 인자 -kkNoPushPrompt YES 면 권한 팝업을 띄우지 않는다
            if UserDefaults.standard.bool(forKey: "kkNoPushPrompt") { return }
        #endif
        #if !KK_STAFF // 직원 앱은 푸시가 없다 (엔타이틀먼트도 없다)
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                guard granted else { return }
                DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
            }
        #endif
    }

    func didRegister(_ deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        token = hex
        deliver(hex)
    }

    private func deliver(_ hex: String) {
        let payload: [String: Any] = ["platform": "ios", "token": hex, "app": AppConfig.flavor, "sandbox": sandbox]
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
        web?.runScript("window.__kkPushToken && window.__kkPushToken(\(json))")
    }

    /// 알림의 link 를 앱 주소로 바꾼다. 앱 호스트가 아닌 주소는 열지 않는다
    static func url(from info: [AnyHashable: Any]) -> URL? {
        guard let link = info["link"] as? String, !link.isEmpty, let u = URL(string: link, relativeTo: AppConfig.startURL)?.absoluteURL,
              AppConfig.isInternal(u) else { return nil }
        return u
    }

    // MARK: UNUserNotificationCenterDelegate

    /// 앱을 보고 있을 때도 배너로 보여 준다
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    /// 알림을 누르면 그 화면으로
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let u = Self.url(from: response.notification.request.content.userInfo) {
            DispatchQueue.main.async {
                if let web = self.web, web.isViewLoaded { web.open(u) } else { self.pendingLink = u }
            }
        }
        completionHandler()
    }
}

import AVFoundation
import UIKit

/// 앱 소리 설정 (한 곳에서): 녹음 겸용 재생 · 스피커로. 이미 그렇게 돼 있으면 건드리지 않는다
enum AppAudio {
    static func recordable() {
        let s = AVAudioSession.sharedInstance()
        let opts: AVAudioSession.CategoryOptions = [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .mixWithOthers]
        if s.category != .playAndRecord || s.mode != .default || s.categoryOptions != opts {
            try? s.setCategory(.playAndRecord, mode: .default, options: opts)
        }
        try? s.setActive(true)
    }
}

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        PushCenter.shared.start()
        // 읽어주기 · 깍두기 대답 소리: 기본(앰비언트)이면 무음 스위치를 켠 아이폰에서 웹 소리가 안 난다.
        // 처음부터 '녹음 겸용 재생'(스피커)으로 둔다: 대답을 읽는 중에 "깍두기야" 듣기를 켤 때 소리 종류를 바꾸면 읽던 소리가 끊겼다.
        // 다른 앱 음악은 끄지 않고 같이 난다. 마이크는 실제로 들을 때만 켜진다
        #if !KK_STAFF // 직원 앱은 소리를 쓰지 않는다
            AppAudio.recordable()
        #endif
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PushCenter.shared.didRegister(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {}

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
    }
}

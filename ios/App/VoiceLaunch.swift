import Foundation

/// 시리 · 제어 센터 · 잠금 화면 · 동작 버튼으로 '깍두기 부르기'를 했을 때: 앱 화면에서 바로 듣기를 시작한다.
/// 화면이 떠 있으면 웹의 window.kkWakeNow() 를 부르고, 아직 없으면(앱이 꺼져 있었으면) /ai?voice=1 로 연다.
enum VoiceLaunch {
    static var url: URL { URL(string: "/ai?voice=1", relativeTo: AppConfig.startURL)!.absoluteURL }

    @MainActor static func request() {
        if let web = PushCenter.shared.web, web.isViewLoaded {
            web.startVoice()
        } else {
            PushCenter.shared.pendingLink = url
        }
    }
}

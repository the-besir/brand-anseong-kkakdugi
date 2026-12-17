import AppIntents

/// '깍두기 부르기': 본사 앱을 열고 바로 말씀을 듣는다.
/// 시리("깍두기 본사에서 깍두기 불러줘") · 단축어 · 동작 버튼 · 제어 센터 / 잠금 화면 버튼(HqControls)이 같이 쓴다.
/// 제어 센터 버튼이 쓰려면 앱과 확장 두 타깃에 다 들어 있어야 한다. 실행은 앱에서 된다(openAppWhenRun).
struct CallKkakdugiIntent: AppIntent {
    static let title: LocalizedStringResource = "깍두기 부르기"
    static let description = IntentDescription("깍두기 본사 앱을 열고 바로 말씀을 들어요.")
    static let openAppWhenRun = true

    init() {}

    @MainActor
    func perform() async throws -> some IntentResult {
        #if !KK_EXTENSION
            VoiceLaunch.request()
        #endif
        return .result()
    }
}

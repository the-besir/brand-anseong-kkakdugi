import AppIntents

/// 시리가 따로 설정 없이 알아듣는 말. 앱 이름(.applicationName = 깍두기 본사)이 꼭 들어가야 한다.
/// 사용자가 단축어 앱에서 이 단축어 이름을 '깍두기'로 바꾸면 "시리야, 깍두기" 만으로도 된다.
struct KkShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CallKkakdugiIntent(),
            phrases: [
                "\(.applicationName)에서 깍두기 불러줘",
                "\(.applicationName) 깍두기",
                "\(.applicationName) 깍두기 불러",
                "\(.applicationName)로 깍두기 부르기",
                "\(.applicationName) 열고 말하기",
            ],
            shortTitle: "깍두기 부르기",
            systemImageName: "mic.fill"
        )
    }
}

import AppIntents
import SwiftUI
import WidgetKit

/// iOS 18 제어 센터 · 잠금 화면 버튼 '깍두기 부르기'. 누르면 본사 앱이 열리고 바로 말씀을 듣는다
@main
struct HqControlsBundle: WidgetBundle {
    var body: some Widget {
        CallKkakdugiControl()
    }
}

struct CallKkakdugiControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "kr.spectrify.anseongkkakdugi.hq.call") {
            ControlWidgetButton(action: CallKkakdugiIntent()) {
                Label("깍두기 부르기", systemImage: "mic.fill")
            }
        }
        .displayName("깍두기 부르기")
        .description("누르면 깍두기 본사 앱이 열리고 바로 말씀을 들어요.")
    }
}

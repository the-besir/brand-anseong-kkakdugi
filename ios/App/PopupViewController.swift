import UIKit
import WebKit

/// window.open 으로 연 창 (계약서 · 공지 미리보기 등). 위에 닫기 · 인쇄 버튼을 둔다.
final class PopupViewController: UIViewController {
    let webView: WKWebView

    init(webView: WKWebView) {
        self.webView = webView
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func loadView() {
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in
            self?.dismiss(animated: true)
        })
        navigationItem.rightBarButtonItem = UIBarButtonItem(image: UIImage(systemName: "printer"), primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            let pc = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = self.webView.title ?? "안성깍두기"
            pc.printInfo = info
            pc.printFormatter = self.webView.viewPrintFormatter()
            pc.present(animated: true)
        })
    }
}

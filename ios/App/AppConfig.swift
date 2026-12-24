import Foundation

/// 타깃(Hq · Owner · Staff)마다 다른 값. project.yml 의 KK_* 설정이 Info.plist 를 거쳐 들어온다.
enum AppConfig {
    private static func value(_ key: String) -> String {
        (Bundle.main.object(forInfoDictionaryKey: key) as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
    }

    /// hq(본사) · owner(점주) · staff(직원)
    static let flavor = value("KKFlavor")

    /// 앱이 처음 여는 주소
    static let startURL = URL(string: value("KKStartURL"))!

    /// 앱 안에서 여는 호스트. 나머지 http(s) 주소는 Safari 화면으로 연다
    static let hosts: Set<String> = {
        var s = Set(value("KKHosts").split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces).lowercased() })
        if let h = startURL.host?.lowercased() { s.insert(h) }
        return s
    }()

    static let version = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "0"

    /// 웹에서 앱인지 알 수 있게 User-Agent 끝에 붙인다. 예: "AnseongKkakdugi/hq iOS/1.0.0"
    static let userAgentSuffix = "AnseongKkakdugi/\(flavor) iOS/\(version)"

    static func isInternal(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return false }
        return hosts.contains(url.host?.lowercased() ?? "")
    }
}

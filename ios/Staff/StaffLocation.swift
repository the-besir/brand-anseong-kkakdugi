import CoreLocation
import UIKit

/// 직원 앱만: 지금 위치를 한 번 읽는다 (출근 · 퇴근).
/// bridge.js 의 window.kkLocation() → { type: 'location' } → window.__kkLocation({ lat, lng, acc, mock } 또는 { error })
/// mock 은 소프트웨어로 만든 위치(위치 조작 · Xcode 가짜 위치)인지. 막는 판단은 서버가 한다.
/// 본사 · 점주 앱에는 이 파일이 들어가지 않는다 (위치 API 를 참조하지 않게)
final class StaffLocation: NSObject, CLLocationManagerDelegate {
    static let shared = StaffLocation()

    private static let denied = "위치 권한이 꺼져 있어요. 설정에서 '앱 사용 중 허용'으로 바꿔 주세요"
    private static let serviceOff = "휴대폰의 위치 서비스가 꺼져 있어요. 설정 › 개인정보 보호 및 보안 › 위치 서비스를 켜 주세요"
    private static let reduced = "정확한 위치가 꺼져 있어요. 설정에서 '정확한 위치'를 켜 주세요"
    private static let slow = "위치를 찾는 데 시간이 오래 걸려요. 창가나 밖에서 다시 해 주세요"
    private static let failed = "위치를 찾지 못했어요. 위치(GPS)가 켜져 있는지 확인해 주세요"

    private let manager = CLLocationManager()
    private weak var web: WebViewController?
    private var waiting = false
    private var reading = false
    private var timeout: DispatchWorkItem?

    override private init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func request(from web: WebViewController) {
        self.web = web
        // 읽는 중이면 그 결과가 같이 간다
        guard !waiting else { return }
        waiting = true
        proceed()
    }

    /// 권한 상태에 따라: 처음이면 묻고, 거절이면 설정 안내, 허용이면 읽는다
    private func proceed() {
        guard waiting, !reading else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization() // 답하면 locationManagerDidChangeAuthorization
        case .denied, .restricted:
            DispatchQueue.global().async {
                let on = CLLocationManager.locationServicesEnabled()
                DispatchQueue.main.async {
                    let message = on ? Self.denied : Self.serviceOff
                    self.fail(message)
                    self.web?.offerSettings(message)
                }
            }
        default:
            if manager.accuracyAuthorization == .reducedAccuracy {
                reading = true
                manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "punch") { _ in
                    DispatchQueue.main.async {
                        self.reading = false
                        guard self.waiting else { return }
                        if self.manager.accuracyAuthorization == .reducedAccuracy {
                            self.fail(Self.reduced)
                            self.web?.offerSettings(Self.reduced)
                        } else {
                            self.read()
                        }
                    }
                }
            } else {
                read()
            }
        }
    }

    private func read() {
        guard waiting, !reading else { return }
        reading = true
        let t = DispatchWorkItem { [weak self] in self?.fail(Self.slow) }
        timeout = t
        DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: t)
        manager.requestLocation()
    }

    private func fail(_ message: String) {
        send(["error": message])
    }

    private func send(_ payload: [String: Any]) {
        guard waiting else { return }
        waiting = false
        reading = false
        timeout?.cancel()
        timeout = nil
        manager.stopUpdatingLocation()
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
        web?.runScript("window.__kkLocation && window.__kkLocation(\(json))")
    }

    // MARK: CLLocationManagerDelegate

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if waiting, manager.authorizationStatus != .notDetermined { proceed() }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard reading, let loc = locations.last, loc.horizontalAccuracy >= 0 else { return }
        var mock = loc.sourceInformation?.isSimulatedBySoftware ?? false
        #if DEBUG && targetEnvironment(simulator)
            // 시뮬레이터의 위치는 늘 '소프트웨어로 만든 위치'다. 정상 흐름을 시험할 때만 실행 인자 -kkAllowSimulated YES
            if UserDefaults.standard.bool(forKey: "kkAllowSimulated") { mock = false }
        #endif
        send([
            "lat": loc.coordinate.latitude,
            "lng": loc.coordinate.longitude,
            "acc": loc.horizontalAccuracy,
            "mock": mock,
        ])
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard reading else { return }
        if (error as? CLError)?.code == .denied { return fail(Self.denied) }
        fail(Self.failed)
    }
}

extension WebViewController {
    /// 거절해서 앱이 다시 물을 수 없을 때: 설정 화면을 열어 준다
    func offerSettings(_ message: String) {
        guard presentedViewController == nil else { return }
        let a = UIAlertController(title: "위치를 쓸 수 없어요", message: message + ".", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "닫기", style: .cancel))
        a.addAction(UIAlertAction(title: "설정 열기", style: .default) { _ in
            guard let u = URL(string: UIApplication.openSettingsURLString) else { return }
            UIApplication.shared.open(u)
        })
        present(a, animated: true)
    }
}

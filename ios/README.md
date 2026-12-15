# iOS

WebView 셸 하나로 앱 두 개를 만든다 (docs/PLAN.md 8장, 2026-12-15 결정).

| 타깃 · 스킴 | 앱 이름 | 번들 ID | 여는 주소 |
|---|---|---|---|
| Hq | 안성깍두기 본사 | com.anseongkkakdugi.hq | https://app.anseongkkakdugi.com |
| Owner | 안성깍두기 점주 | com.anseongkkakdugi.owner | https://owner.anseongkkakdugi.com |

이름 · 번들 ID · 주소는 `project.yml` 의 `KK_*` · `PRODUCT_BUNDLE_IDENTIFIER` 에서 바꾼다.
버전은 `MARKETING_VERSION`(1.0.0) · `CURRENT_PROJECT_VERSION`(빌드 번호, 올릴 때마다 +1).

## 열기
Xcode 프로젝트는 `project.yml` 로 만든다 (레포에 넣지 않는다).
```bash
brew install xcodegen
cd ios && xcodegen        # AnseongKkakdugi.xcodeproj 생성
open AnseongKkakdugi.xcodeproj
```
Xcode 26 이상이 필요하다 (App Store 는 iOS 26 SDK 로 만든 빌드만 받는다).

## 구성
| 파일 | 내용 |
|---|---|
| `App/WebViewController.swift` | 웹뷰. 앱 호스트는 앱 안에서, 다른 주소는 Safari 화면, tel: · mailto: 는 해당 앱. alert · confirm · prompt, 연결 오류 화면, 첨부파일 받기 |
| `App/PopupViewController.swift` | window.open 미리보기 창 (계약서 · 공지). 닫기 · 인쇄 |
| `../app-bridge/bridge.js` | Android 와 같이 쓰는 스크립트. CSV 받기 → 공유 시트, print() → 인쇄, 테마 → 상태바 색 |
| `Hq/`, `Owner/` | 타깃별 앱 아이콘 (1024px) |

웹에서 앱인지는 User-Agent 끝의 `AnseongKkakdugi/hq iOS/1.0.0` 으로 알 수 있다.

## 출시
docs/RELEASE.md

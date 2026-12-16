# iOS

WebView 셸 하나로 앱 두 개를 만든다 (docs/PLAN.md 8장, 2026-12-15 결정).

| 타깃 · 스킴 | 앱 이름 | 번들 ID | 여는 주소 |
|---|---|---|---|
| Hq | 안성깍두기 본사 | kr.spectrify.anseongkkakdugi.hq | https://hq.anseongkkakdugi.com |
| Owner | 안성깍두기 점주 | kr.spectrify.anseongkkakdugi.owner | https://ow.anseongkkakdugi.com |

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

## App Store Connect 에 바로 올리기

```bash
ios/scripts/upload.sh          # Hq | Owner | all(기본). CURRENT_PROJECT_VERSION 을 먼저 올린다
```

`ios/asc-api-key.p8`(App Store Connect API 키, 관리자 권한, 레포 제외)이 있으면 그 키로 서명하고 올린다. 없으면 Xcode → Settings → Accounts 에 로그인된 `DEVELOPMENT_TEAM` 팀 계정을 쓴다. 두 번들 ID 의 앱은 App Store Connect 에 먼저 만들어 둔다.

## 푸시 알림
`App/Push.swift`. 로그인한 웹 화면이 `window.kkPush()`(bridge.js)를 부르면 알림 권한을 묻고 APNs 기기 토큰을 웹에 돌려준다.
웹(packages/web `usePushDevice`)이 `api/v1/push/devices` 에 등록하고, 서버가 앱 안 알림함에 알림이 생길 때 같은 내용을 보낸다.
알림을 누르면 알림의 link(앱 안 주소)를 연다. `App/App.entitlements` 의 aps-environment 는 내보낼 때 Xcode 가 production 으로 바꾼다.

서버에 넣을 키: developer.apple.com → Keys → + → Apple Push Notifications service (APNs) → .p8 받기.
`APNS_KEY_ID`(키 ID) · `APNS_TEAM_ID`(43599V7UL7) · `APNS_KEY`(.p8 내용, base64 한 줄 가능). 키 하나로 두 앱(Hq · Owner) 모두 보낸다.

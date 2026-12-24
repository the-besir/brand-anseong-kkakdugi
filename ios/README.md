# iOS

WebView 셸 하나로 앱 세 개를 만든다 (docs/PLAN.md 8장, 2026-12-15 결정. 직원 앱은 2026-12-24).

| 타깃 · 스킴 | 앱 이름 | 번들 ID | 여는 주소 |
|---|---|---|---|
| Hq | 안성깍두기 본사 | kr.spectrify.anseongkkakdugi.hq | https://hq.anseongkkakdugi.com |
| Owner | 안성깍두기 점주 | kr.spectrify.anseongkkakdugi.owner | https://ow.anseongkkakdugi.com |
| Staff | 안성깍두기 직원 | kr.spectrify.anseongkkakdugi.staff | https://ow.anseongkkakdugi.com/work |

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
| `Hq/`, `Owner/`, `Staff/` | 타깃별 앱 아이콘 (1024px) |
| `Staff/StaffLocation.swift` · `Staff/Info.plist` | 직원 앱만: 위치 읽기(`window.kkLocation`, 가짜 위치 여부 포함)와 위치 권한 문구. `KK_STAFF` 조건으로만 컴파일된다 |

웹에서 앱인지는 User-Agent 끝의 `AnseongKkakdugi/hq iOS/1.0.0` 으로 알 수 있다.

## 출시
docs/RELEASE.md

## App Store Connect 에 바로 올리기

```bash
ios/scripts/upload.sh          # Hq | Owner | Staff | all(기본 = Hq · Owner). CURRENT_PROJECT_VERSION 을 먼저 올린다
ios/scripts/upload.sh Staff    # 직원 앱은 버전 · 빌드 번호를 따로 센다 (project.yml 의 Staff 타깃)
```

`ios/asc-api-key.p8`(App Store Connect API 키, 관리자 권한, 레포 제외)이 있으면 그 키로 서명하고 올린다. 없으면 Xcode → Settings → Accounts 에 로그인된 `DEVELOPMENT_TEAM` 팀 계정을 쓴다. 번들 ID 마다 App Store Connect 에 앱을 먼저 만들어 둔다.

## 푸시 알림
직원 앱은 푸시를 쓰지 않는다 (`Push` 틀 · 엔타이틀먼트 없음).
`App/Push.swift`. 로그인한 웹 화면이 `window.kkPush()`(bridge.js)를 부르면 알림 권한을 묻고 APNs 기기 토큰을 웹에 돌려준다.
웹(packages/web `usePushDevice`)이 `api/v1/push/devices` 에 등록하고, 서버가 앱 안 알림함에 알림이 생길 때 같은 내용을 보낸다.
알림을 누르면 알림의 link(앱 안 주소)를 연다. `App/App.entitlements` 의 aps-environment 는 내보낼 때 Xcode 가 production 으로 바꾼다.

서버에 넣을 키: developer.apple.com → Keys → + → Apple Push Notifications service (APNs) → .p8 받기.
`APNS_KEY_ID`(키 ID) · `APNS_TEAM_ID`(43599V7UL7) · `APNS_KEY`(.p8 내용, base64 한 줄 가능). 키 하나로 두 앱(Hq · Owner) 모두 보낸다.

## 깍두기 부르기 (본사 앱만)

아이폰은 다른 앱이 늘 마이크로 듣는 것을 막아서, 시리 · 버튼으로 부르면 앱이 열리고 바로 듣는다(`/ai?voice=1`, 이미 떠 있으면 `window.kkWakeNow()`).

- `HqShared/CallKkakdugiIntent.swift`: 앱 인텐트 '깍두기 부르기' (앱을 연다 → `App/VoiceLaunch.swift`)
- `Hq/KkShortcuts.swift`: 설정 없이 되는 시리 말 — "시리야, 깍두기 본사에서 깍두기 불러줘" · "시리야, 깍두기 본사 깍두기". 단축어 앱에서 이름을 '깍두기'로 바꾸면 "시리야, 깍두기"
- `HqControls/`: iOS 18 제어 센터 · 잠금 화면 · 동작 버튼 컨트롤 (앱 확장 `kr.spectrify.anseongkkakdugi.hq.controls`). 처음 올릴 때 App Store Connect · 개발자 사이트에 이 번들 ID 가 자동 서명으로 만들어지는지 확인

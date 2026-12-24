# Android

WebView 셸 하나로 앱 세 개를 만든다 (docs/PLAN.md 8장, 2026-12-15 결정. 직원 앱은 2026-12-24). productFlavor 세 개.

| flavor | 앱 이름 | applicationId | 여는 주소 |
|---|---|---|---|
| hq | 안성깍두기 본사 | com.anseongkkakdugi.hq | https://hq.anseongkkakdugi.com |
| owner | 안성깍두기 점주 | com.anseongkkakdugi.owner | https://ow.anseongkkakdugi.com |
| staff | 안성깍두기 직원 | com.anseongkkakdugi.staff | https://ow.anseongkkakdugi.com/work |

직원 앱(staff)
- 버전은 flavor 안에서 따로 센다.
- Firebase(푸시)를 쓰지 않는다: `google-services.json` 에 staff 가 없어도 빌드되게 GoogleServices 작업을 끄고, `app/src/staff/AndroidManifest.xml` 에서 알림 · 마이크 권한과 Firebase 구성 요소를 뺀다.
- 위치: `app/src/staff/java/.../LocationFeature.kt` (FusedLocationProvider, 가짜 위치 여부 포함). hq · owner 는 빈 것(`supported = false`).

이름 · ID · 주소 · 버전(versionCode, versionName)은 `app/build.gradle.kts` 에서 바꾼다. versionCode 는 올릴 때마다 +1.
AGP 8.13 · Gradle 8.14.3 · compileSdk/targetSdk 36 · minSdk 26.

## 열기
Android Studio 에서 `aos` 폴더를 연다. 명령줄은 `./gradlew` (JDK 는 Android Studio 내장 것을 쓰면 된다:
`export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`). SDK 위치는 `local.properties` 의 `sdk.dir`.

## 서명 · 빌드
```bash
cd aos
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
cp keystore.properties.example keystore.properties   # 비밀번호 채우기
./gradlew bundleHqRelease bundleOwnerRelease bundleStaffRelease
# → app/build/outputs/bundle/hqRelease/app-hq-release.aab, ownerRelease/app-owner-release.aab, staffRelease/app-staff-release.aab
```
업로드 키(`upload.jks`)와 `keystore.properties` 는 레포에 넣지 않는다. 잃어버리면 Play Console 에서 업로드 키 재설정을 요청해야 하니 1Password 등에 같이 보관한다.
앱 서명은 Play App Signing(Google 보관)을 쓴다.

## 구성
| 파일 | 내용 |
|---|---|
| `app/src/main/java/.../MainActivity.kt` | 웹뷰. 앱 호스트는 앱 안에서, 다른 주소는 Custom Tab, tel: · intent: 는 해당 앱. 사진 첨부(카메라 포함), 미리보기 창, 인쇄, 첨부파일 받기, 뒤로 가기, 연결 오류 화면 |
| `../app-bridge/bridge.js` | iOS 와 같이 쓰는 스크립트 (assets 로 들어간다) |
| `app/src/hq`, `app/src/owner`, `app/src/staff` | flavor 별 아이콘 |

웹에서 앱인지는 User-Agent 끝의 `AnseongKkakdugi/hq Android/1.0.0` 으로 알 수 있다.

## 출시
docs/RELEASE.md

## Play 에 바로 올리기

```bash
./gradlew bundleHqRelease bundleOwnerRelease      # versionCode 를 먼저 올린다
node scripts/play-upload.mjs all internal          # hq | owner | staff | all(= hq · owner), 트랙 기본 internal
./gradlew bundleStaffRelease && node scripts/play-upload.mjs staff internal   # 직원 앱
```

`aos/play-service-account.json`(레포 제외)이 필요하다. Google Cloud 에서 서비스 계정 키(JSON)를 만들고, Play Console → 사용자 및 권한 에 그 이메일을 초대해 두 앱의 출시 권한을 준다. 앱이 아직 초안이면 `PLAY_STATUS=draft` 로 올린다.

## 푸시 알림
`PushService.kt` + `MainActivity.askPush()`. Firebase(FCM)를 쓴다. `app/google-services.json` 이 있을 때만 켜진다(없으면 푸시 없이 빌드된다, 레포 제외).
1. Firebase 콘솔에서 프로젝트를 만들고 Android 앱 두 개(com.anseongkkakdugi.hq · com.anseongkkakdugi.owner)를 등록한다
2. google-services.json 을 받아 `aos/app/google-services.json` 에 둔다 (두 앱이 한 파일에 들어 있다)
3. 프로젝트 설정 → 서비스 계정 → 새 비공개 키(JSON) → 서버 `FCM_SERVICE_ACCOUNT` 에 넣는다

서버는 데이터 메시지(title · body · link)로 보내고 앱이 알림을 그린다. 알림을 누르면 link(앱 안 주소)를 연다. Android 13+ 는 처음에 알림 권한을 묻는다.

## 깍두기 항상 듣기 (본사 앱만)

AI 비서 › 음성 설정 › "앱이 꺼져 있어도 깍두기야 듣기"를 켜면 `WakeService`(포그라운드 서비스, 마이크)가 앱이 닫혀 있어도 "깍두기야"를 듣는다. 알림창에 "깍두기가 듣고 있어요"가 늘 떠 있고 거기서 끈다. 앱 화면이 보일 때는 쉬고(웹 화면이 직접 듣는다), 들리면 앱을 열어 `/ai?voice=1`(이미 떠 있으면 `window.kkWakeNow()`)로 바로 듣는다. 잠겨 있으면 잠금 해제부터 묻는다. '다른 앱 위에 표시' 권한이 없으면 화면을 바로 못 띄워 눌러서 여는 알림을 띄운다.

- 코드: `app/src/hq/` (WakeService · WakeEngine · WakeWord · WakeFeature, 매니페스트), 점주 앱은 `app/src/owner/java/.../WakeFeature.kt`(빈 것)
- 듣는 엔진
  - Porcupine(Picovoice, 호출어 전용, 배터리 적게): 아래 세 가지가 있으면 쓴다
    1. console.picovoice.ai 에서 AccessKey → `aos/wake.properties` 에 `picovoiceAccessKey=...` (레포에 넣지 않음)
    2. 같은 곳에서 한국어 · Android 로 "깍두기야" 키워드를 만들어 `app/src/hq/assets/wake/kkakdugi_ko_android.ppn`
    3. 한국어 모델 `porcupine_params_ko.pv`(github.com/Picovoice/porcupine `lib/common/`)를 `app/src/hq/assets/wake/` 에
  - 없으면 휴대폰 안 음성 인식(Android 12+, `createOnDeviceSpeechRecognizer`, 한국어 오프라인 팩 필요)으로 받아 적어 웹과 같은 규칙(`WakeWord`)으로 판정. 소리는 휴대폰 밖으로 보내지 않는다
- Play 심사: 앱 콘텐츠 › 포그라운드 서비스 권한에 '마이크'(사용자가 켠 호출어 듣기) 설명과 동영상, 데이터 보안의 '오디오'(기기 안에서만 처리, 수집 안 함)를 적어야 한다. 켤 때 앱이 눈에 띄는 고지를 띄운다

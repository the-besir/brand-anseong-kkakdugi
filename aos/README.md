# Android

WebView 셸 하나로 앱 두 개를 만든다 (docs/PLAN.md 8장, 2026-12-15 결정). productFlavor 두 개.

| flavor | 앱 이름 | applicationId | 여는 주소 |
|---|---|---|---|
| hq | 안성깍두기 본사 | com.anseongkkakdugi.hq | https://hq.anseong-kkakdugi.com |
| owner | 안성깍두기 점주 | com.anseongkkakdugi.owner | https://owner.anseong-kkakdugi.com |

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
./gradlew bundleHqRelease bundleOwnerRelease
# → app/build/outputs/bundle/hqRelease/app-hq-release.aab, ownerRelease/app-owner-release.aab
```
업로드 키(`upload.jks`)와 `keystore.properties` 는 레포에 넣지 않는다. 잃어버리면 Play Console 에서 업로드 키 재설정을 요청해야 하니 1Password 등에 같이 보관한다.
앱 서명은 Play App Signing(Google 보관)을 쓴다.

## 구성
| 파일 | 내용 |
|---|---|
| `app/src/main/java/.../MainActivity.kt` | 웹뷰. 앱 호스트는 앱 안에서, 다른 주소는 Custom Tab, tel: · intent: 는 해당 앱. 사진 첨부(카메라 포함), 미리보기 창, 인쇄, 첨부파일 받기, 뒤로 가기, 연결 오류 화면 |
| `../app-bridge/bridge.js` | iOS 와 같이 쓰는 스크립트 (assets 로 들어간다) |
| `app/src/hq`, `app/src/owner` | flavor 별 아이콘 |

웹에서 앱인지는 User-Agent 끝의 `AnseongKkakdugi/hq Android/1.0.0` 으로 알 수 있다.

## 출시
docs/RELEASE.md

## Play 에 바로 올리기

```bash
./gradlew bundleHqRelease bundleOwnerRelease      # versionCode 를 먼저 올린다
node scripts/play-upload.mjs all internal          # hq | owner | all, 트랙 기본 internal
```

`aos/play-service-account.json`(레포 제외)이 필요하다. Google Cloud 에서 서비스 계정 키(JSON)를 만들고, Play Console → 사용자 및 권한 에 그 이메일을 초대해 두 앱의 출시 권한을 준다. 앱이 아직 초안이면 `PLAY_STATUS=draft` 로 올린다.

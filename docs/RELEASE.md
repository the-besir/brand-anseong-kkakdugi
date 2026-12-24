# 앱 출시 (iOS · Android)

앱 두 개: **안성깍두기 본사**(admin)와 **안성깍두기 점주**(portal). 셸은 `ios/`, `aos/`, 두 플랫폼이 같이 쓰는 스크립트는 `app-bridge/bridge.js`.
앱은 웹 주소를 띄우는 셸이라 화면 · 기능을 고치면 앱을 다시 내지 않아도 바로 반영된다. 앱을 다시 내는 것은 셸 · 아이콘 · 이름 · 권한을 바꿀 때뿐이다.

## 1. 출시 전에 정할 것 (출시 후 바꾸기 어렵다)

| 항목 | 지금 값 | 비고 |
|---|---|---|
| 번들 ID · 패키지명 | iOS 본사 `kr.spectrify.anseongkkakdugi.hq`, 점주 `kr.spectrify.anseongkkakdugi.owner` (App Store Connect 앱 기준) · Android 본사 `com.anseongkkakdugi.hq`, 점주 `com.anseongkkakdugi.owner` | 스토어에 올린 뒤에는 바꿀 수 없다 |
| 스토어 앱 이름 | 안성깍두기 본사 / 안성깍두기 점주 | App Store 30자, Play 30자 |
| 여는 주소 | https://hq.anseongkkakdugi.com / https://ow.anseongkkakdugi.com | 새 admin · portal (2026-12-15 전환). 앱은 이 호스트만 앱 안에서 열고 나머지는 외부 브라우저로 연다 |
| 배포 방식 | 미정 | 아래 |
| 아이콘 | 문어 + 아래 띠 "본사"(검정) · "점주"(빨강), 1024px (2026-12-15) | 원본 문어가 512px 라 늘려 그렸다. 더 선명한 원본이 생기면 같은 모양으로 다시 만든다 |

**배포 방식.** 두 앱 모두 본사 직원 · 가맹점주만 쓰고, 계정은 본사가 만들어 준다.
- App Store 는 로그인만 있는 사내용 앱을 "특정 회사 전용"으로 보고 반려하는 일이 있다. **비공개(Unlisted) 배포**를 신청하면 검색에는 안 나오고 링크로만 설치된다. 본사 · 점주 앱 모두 이 방식을 권한다.
  (신청: developer.apple.com/contact/request/unlisted-app — 앱을 한 번 심사에 올린 뒤 신청)
- Google Play 는 공개로 올려도 되고, 검색에 안 나오게 하려면 Play Console 의 비공개 테스트 트랙을 그대로 쓰거나 Managed Google Play 비공개 앱으로 낸다.

## 2. 앱보다 먼저 되어 있어야 하는 것

- [x] **도메인**: 본사 `hq.anseongkkakdugi.com`, 점주 `ow.anseongkkakdugi.com`, 랜딩 `landing.anseongkkakdugi.com` (2026-12-15 확정). 앱 빌드 3부터 이 주소를 연다. 빌드 2는 잠깐 쓴 anseong-kkakdugi.com 주소였다.
- [x] **개인정보처리방침 페이지**: `homepage/privacy.html` → https://landing.anseongkkakdugi.com/privacy.html (보호책임자 대표 김영진). 홈페이지 배포 후 열리는지 확인. 대표 검토 필요: 상담 신청 보관 1년, 접속 기록 1년, Supabase 데이터 지역
- [x] **계정 삭제 경로**: 프로필 메뉴 → "계정 삭제 요청" → 승인함(`account.delete`) → 승인하면 개인정보를 지우고 로그인을 막는다 (`server/src/account`). 웹 안내: https://landing.anseongkkakdugi.com/account-delete.html
- [x] **심사용 계정** (2026-12-16): 본사 계정 1개, 점주 계정 1개를 "심사용 시험점"에 묶었다. 아이디 · 비밀번호는 심사 메모(App Store Connect · Play Console)에만 적고 레포 · 문서에는 두지 않는다. 구성은 아래 "심사용 계정 구성".

### 심사용 계정 구성

| | 본사 | 점주 |
|---|---|---|
| 로그인 | `appreview@anseongkkakdugi.com` (hq.anseongkkakdugi.com) | `appreview01` (ow.anseongkkakdugi.com) |
| 권한 | 직원(STAFF), 승인 권한 없음. 메뉴 보기: 마케팅 · 매장 점검 · 캘린더 · 점주 소통 · 상권 분석 · 경쟁 · 배달. 나머지(대시보드 · 매출 · 매장 · 설정 등)는 없음 | 점주. 연결된 시험점의 공지 · 요청만 본다 |
| 시험 매장 | "심사용 시험점" = 구분 **거래처(PARTNER)** | 같음 |

- **시험점을 PARTNER 로 둔 이유**: 대시보드 · 매출 · 마케팅 매장 목록 · 리뷰 수집 · 로열티 · 물류비 · 계약 만료 · 발주 알림 · 공지 "전체 매장"이 이미 PARTNER 를 뺀다. 코드를 안 고쳐도 통계에 안 섞인다. 매장 화면에서는 "거래처" 탭에 나온다.
- **PARTNER 시험점에 공지를 보내려면** 공지 쓰기 화면의 매장 목록이 PARTNER 를 숨기므로, 시험점을 잠시 가맹으로 바꿔 보낸 뒤 거래처로 되돌린다. 전체 매장 공지는 모든 점주에게 보이므로 쓰지 않는다 (2026-12-16 시험 공지 3건은 시험점만 대상).
- **본사 심사 계정은 실데이터를 완전히는 못 숨긴다** (매장 범위 제한이 없는 구조). 켜 둔 메뉴 중 마케팅(실제 손님 리뷰 · 매장 이름), 매장 점검 · 캘린더(실제 매장 이름)가 보인다. 매출 금액 · 점주 이름 · 연락처 · 사업자 정보는 안 보인다: 대시보드 · 매출 · 매장 메뉴를 끄고, 경쟁 · 배달의 "배달" 탭(매장별 매출)은 매출 메뉴 보기 권한이 있어야 열리게 했고, `GET /stores` 는 점주 연락처 · 사업자 정보를 매장 메뉴 수정 권한이 있어야 돌려준다.
- 대시보드 권한이 없는 계정은 첫 화면이 대시보드 대신 처음 보이는 메뉴로 넘어가고, 모바일 하단바 · 더보기도 권한 있는 메뉴만 보인다.
- 계정 삭제 요청 경로(프로필 → 계정 삭제 요청)는 두 계정 모두 보인다. 요청이 들어오면 승인함에서 승인하지 않는다 (승인하면 심사 계정이 지워진다).

## 3. 개발자 계정

| | Apple Developer Program | Google Play Console |
|---|---|---|
| 비용 | 연 99달러 | 1회 25달러 |
| 종류 | **조직**(회사 이름으로 표시). D-U-N-S 번호 필요 | **조직**. D-U-N-S 번호 필요 |
| 주의 | 개인 계정이면 판매자 이름이 개인 이름으로 나온다 | 2023-11 이후 만든 **개인** 계정은 새 앱마다 테스터 12명이 14일 동안 비공개 테스트를 해야 공개할 수 있다 |

**현재 (2026-12-15)**
- Apple: 개인 등록 계정(팀 ID `43599V7UL7`, `ios/project.yml` 의 `DEVELOPMENT_TEAM`)으로 먼저 올려 본다. 판매자 이름이 개인 이름으로 나오고, 회사 브랜드 앱이라 반려될 수 있다. 반려되면 주식회사 푸름에프엔비 조직 계정(D-U-N-S)을 만들어 옮긴다.
- Android: 업로드 키 생성 완료 (`aos/upload.jks`, `aos/keystore.properties`, 레포 밖에 보관). 인증서 SHA-256 `38:F4:D6:FC:41:44:AA:57:61:C5:29:47:9B:6E:28:A2:B7:6F:81:F9:48:AC:ED:2B:3B:22:6C:B6:51:AB:FE:75`. Play Console 앱 서명 화면의 업로드 키와 이 값이 같아야 한다.

## 4. 빌드

**iOS** (Xcode 26 이상, 맥)
```bash
brew install xcodegen
cd ios && xcodegen && open AnseongKkakdugi.xcodeproj
```
1. Xcode → Settings → Accounts 에 Apple ID 추가, 타깃 Hq · Owner 의 Signing 에서 팀 선택 (또는 `project.yml` 의 `DEVELOPMENT_TEAM`)
2. App Store Connect 에서 앱 두 개 등록 (번들 ID 위와 같게)
3. 스킴 Hq 선택 → 기기 "Any iOS Device" → Product → Archive → Distribute App → App Store Connect. Owner 도 같게
4. TestFlight 로 내부 테스트 → 심사 제출

**Android** (Android Studio)
1. `aos` 폴더를 연다. 업로드 키를 만들고 `keystore.properties` 채우기 (aos/README.md)
2. `./gradlew bundleHqRelease bundleOwnerRelease` → `.aab` 두 개
3. Play Console 에서 앱 두 개 만들기 → 내부 테스트 트랙에 `.aab` 업로드 → 프로덕션(또는 비공개) 출시

버전을 올릴 때: iOS `MARKETING_VERSION` · `CURRENT_PROJECT_VERSION`, Android `versionName` · `versionCode`. 빌드 번호 · versionCode 는 매번 +1.

## 5. 스토어 등록 자료 (앱마다)

붙여 넣을 문구 · 개인정보 라벨 · 데이터 보안 답변 · 심사 메모: `docs/STORE_LISTING.md`. Play 512px 아이콘: `docs/store/`.

| 항목 | App Store | Google Play |
|---|---|---|
| 아이콘 | 1024×1024 (앱 안에 들어감) | 512×512 |
| 스크린샷 | iPhone 6.9형 1320×2868, 3장 이상 (iPhone 전용 앱이라 iPad 는 없음) | 휴대폰 2장 이상, 그래픽 이미지 1024×500 |
| 설명 · 부제 · 키워드 | 필요 | 짧은 설명(80자) · 자세한 설명 |
| 카테고리 | 비즈니스 | 비즈니스 |
| 연령 등급 | 설문 (4+) | 콘텐츠 등급 설문 |
| 개인정보 | 앱 개인정보(수집 항목, 추적 없음) | 데이터 보안 양식, 계정 삭제 URL |
| 지원 URL · 개인정보처리방침 URL | 필요 | 필요 |
| 심사 정보 | 데모 계정, 연락처 | 앱 액세스(로그인 정보) |

수출 규정(암호화)은 HTTPS 만 써서 해당 없음으로 `Info.plist` 에 넣어 두었다 (`ITSAppUsesNonExemptEncryption = NO`).

## 6. 셸이 하는 일

| 기능 | iOS | Android |
|---|---|---|
| 앱 호스트 밖 링크 (네이버 플레이스, POS 관리자 등) | Safari 화면 | Custom Tab |
| tel: · mailto: · 카카오 등 | 해당 앱 | 해당 앱 (intent: 포함) |
| 사진 첨부 (점검 · 게시물) | 기본 (카메라 · 앨범) | 카메라 + 파일 선택 |
| CSV · GeoJSON 받기 (blob) | 공유 시트 | 공유 시트 |
| 계약서 · 공지 미리보기 (window.open) · 인쇄 | 시트 + 인쇄 | 덮는 화면 + 인쇄 |
| alert · confirm · prompt | 앱 알림창 | 기본 |
| 로그인 유지 | 쿠키 (WKWebsiteDataStore) | 쿠키 (CookieManager, 앱이 꺼질 때 저장) |
| 연결 오류 | 다시 시도 화면 | 다시 시도 화면 |
| 상태바 색 | 웹 테마(밝게 · 어둡게)를 따른다 | 같음 |

## 7. 아직 없는 것

- **푸시** (PLAN 8장: 본사 = 승인 요청 · 수집 실패 · 계약 만료, 점주 = 발주 마감 임박 · 공지 · 정산). Firebase 프로젝트, APNs 키, 기기 토큰 등록 API(`PushDevice` 테이블은 있다)와 발송이 필요하다. 첫 출시 뒤 업데이트로 붙여도 된다. 다만 App Store 심사는 웹을 그대로 띄운 앱을 반려(4.2 최소 기능)하기도 해서, 반려되면 푸시를 붙여 다시 낸다.
- **점주 앱 1차 심사 위험**: 1차(PHASE2 꺼짐)에서 점주 앱은 공지 · 요청 탭 두 개뿐이다. App Store 는 웹을 띄우는 얇은 앱을 4.2(최소 기능)로 반려하기도 한다. 비공개(Unlisted) 배포 신청을 같이 하고, 반려되면 공지 푸시 알림을 붙이거나 2차(발주 · 현황 · 정산)를 켠 뒤 다시 낸다. 본사 앱은 1차에서도 메뉴가 15개라 위험이 낮다.
- **확인 상태** (2026-12-15)
  - Android: 에뮬레이터(Android 16, API 36)에서 두 앱 설치 · 실행 확인. 셸 기능은 레포 코드와 같은 패턴의 시험 페이지로 확인했다 —
    CSV 받기 2종(클릭 직후 revoke 포함) → 공유 시트, 계약서 미리보기 창 · 안의 인쇄 버튼, 공지 자동 인쇄, 뒤로 가기로 창 닫기,
    테마 전환 → 상태바 색, 바깥 링크 → Custom Tab(빈 창 안 남음), tel: → 전화 앱, confirm(한국어 버튼), 카메라로 찍어 첨부, 비행기 모드 → 다시 시도 → 복구.
    `bundleHqRelease` · `bundleOwnerRelease` 성공, lint 오류 0.
  - iOS: Xcode 26.6 · iOS 26.5 시뮬레이터(iPhone 17 Pro)에서 두 앱 설치 · 실행 확인. 같은 시험 페이지로 CSV 받기 2종 → 공유 시트,
    미리보기 창 · 인쇄, 공지 자동 인쇄, 테마 → 상태바 색, 바깥 링크 → Safari 화면, confirm(한국어 버튼), 서버 끊김 → 다시 시도 화면 확인.
    tel: 은 시뮬레이터에 전화 앱이 없어 "열 수 있는 앱이 없습니다" 안내까지만 확인. 사진 첨부는 WebKit 기본 동작이라 실기기에서 확인한다.
    기기용 Release 빌드(서명 없이) 두 스킴 모두 성공, 경고 없음.
  - 미리보기 HTML(계약서 · 공지 · 손익표)에 viewport 가 없어 iOS 에서 글씨가 작게 나오던 것을 bridge.js 에서 고쳤다.
  - 새 admin · portal 로 로그인 유지는 도메인 전환(2번) 뒤 확인한다. 지금 두 주소는 기존 서비스를 띄운다.
- **실기기 확인 항목** (도메인 전환 뒤, 두 앱 · 두 플랫폼)
  - [ ] 로그인 → 앱 껐다 켜도 로그인 유지
  - [ ] 점검 사진 찍어 올리기 (카메라 · 앨범)
  - [ ] 발주 현황 · 물류 엑셀(CSV) 받기 → 공유 시트
  - [ ] 계약서 · 공지 미리보기 → 인쇄 / PDF 저장
  - [ ] 네이버 플레이스 링크 → 앱 밖 브라우저 화면, 닫으면 앱으로
  - [ ] 전화번호 링크 → 전화 앱
  - [ ] 비행기 모드로 켜기 → 다시 시도 화면
  - [ ] 테마를 어둡게 → 상태바 글자 흰색

## 8. 직원 앱 (안성깍두기 직원, 2026-12-24)

매장 직원(알바) 출퇴근 앱. 점주 웹의 `/work` 를 띄운다. 서버가 직원에게 알림을 보내지 않아 푸시는 없다.

| 항목 | 값 |
|---|---|
| 번들 ID · 패키지명 | iOS `kr.spectrify.anseongkkakdugi.staff`, Android `com.anseongkkakdugi.staff` |
| 첫 버전 | 1.0.0 (빌드 · versionCode 1) |
| App Store Connect | 앱 ID 6851528782. 한국만 배포, 무료, 비즈니스 |
| Play Console | 앱 ID 4974409764944000782 |
| 아이콘 | 안성깍두기 로고 + 아래 띠 "직원"(초록) |
| 개인정보 | 정확한 위치 · 이름 · 전화번호 · 사용자 ID · 사용자 콘텐츠, 앱 기능용, 사용자와 연결, 추적 없음 |
| 심사 계정 | 직원 "심사용 직원"(휴대폰 010-0000-0002, 매장 본점). 비밀번호는 콘솔 심사 정보에만. 심사 기간에는 퇴사 처리하지 않는다 |

- 위치는 출퇴근 화면을 열거나 버튼을 누를 때만 읽는다(앱 사용 중). 반경 · 오차(200m) · 가짜 위치 판단은 서버가 한다.
- 심사자는 매장에 있지 않으므로 출근 버튼을 누르면 "매장에서 OOm 떨어져 있어요" 안내가 나온다. 심사 메모에 적어 둔다.
- 개인정보처리방침(`homepage/privacy.html`)에 직원 앱 · 위치 항목을 넣었다. 심사에 내기 전에 홈페이지를 배포해야 스토어 신고 내용과 맞는다.

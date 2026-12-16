# 스토어 등록 문구

App Store Connect · Play Console 에 그대로 붙여 넣는 값. Play 의 이름 · 짧은 설명 · 설명 · 연락처 · 아이콘 · 그래픽 이미지는 2026-12-16 API 로 넣었다.
App Store 는 2026-12-16 API(키 N6QBRNT77C, `ios/asc-api-key.p8`)로 버전 1.0.0 + 빌드 4, 저작권, 부제, 설명, 키워드, 지원 · 마케팅 · 개인정보처리방침 URL, 카테고리 비즈니스, 연령 등급(전부 없음), 콘텐츠 권한(제3자 콘텐츠 없음), 심사 연락처(김영진, 1566-5875), 무료, 판매 국가 한국만을 넣었다.
2026-12-16: 심사용 계정(본사 appreview@…, 점주 appreview01 → 심사용 시험점)으로 먼저 스크린샷을 찍어 올렸으나, 본사 화면에 실제 매장 이름 · 손님 리뷰가 찍혔다(매장 · 마케팅 · 매장 점검 · 캘린더). 시험점을 거래처로 바꾸고 본사 심사 계정 권한을 줄인 뒤(docs/RELEASE.md "심사용 계정 구성") 아래 "스크린샷" 규칙으로 다시 찍는다. App Store 심사 정보의 데모 계정 · 메모에도 "What to check"에 매장(Stores) 메뉴가 들어 있으니 아래 심사 메모로 바꾼다.
남은 것: App Store 개인정보 라벨 · 앱 규정 준수, Play 앱 콘텐츠 설문 · 앱 액세스(콘솔에서만 입력 가능), 스크린샷 교체(심사 대기 중이면 "심사에서 이 버전을 삭제" 후 교체해야 한다). 1차(2차 기능 숨김, `packages/shared/src/menus.ts` PHASE2) 화면 기준이다. 2차를 켜면 설명에 발주 · 정산 · 계약을 더해 업데이트한다. 아이콘은 `docs/store/`, 앱 안 아이콘은 `ios/*/Assets.xcassets`, `aos/app/src/*/res`.

## 공통

| 항목 | 값 |
|---|---|
| 판매자 · 개발자 이름 | 주식회사 푸름에프엔비 |
| 카테고리 | 비즈니스 |
| 연령 등급 | 4+ (App Store) / 전체이용가 (Play, 설문에서 해당 없음만 고르면 나온다) |
| 개인정보처리방침 URL | https://landing.anseongkkakdugi.com/privacy.html |
| 계정 삭제 URL (Play) | https://landing.anseongkkakdugi.com/account-delete.html |
| 지원 URL | https://landing.anseongkkakdugi.com |
| 연락처 | 1566-5875, anseongkkakdugi@gmail.com |
| 가격 | 무료, 앱 내 구입 없음, 광고 없음 |
| 저작권 (App Store) | 2026 주식회사 푸름에프엔비 |

## 안성깍두기 본사 (iOS kr.spectrify.anseongkkakdugi.hq · Android com.anseongkkakdugi.hq)

**앱 이름** 안성깍두기 본사
**부제 (App Store, 30자)** 가맹 본사 운영을 한 곳에서
**짧은 설명 (Play, 80자)** 안성깍두기 가맹 본사 직원용 앱. 매출 · 매장 · 마케팅 · 점주 소통을 한 곳에서 봅니다.
**키워드 (App Store, 100바이트)** 안성깍두기,가맹본사,프랜차이즈,매출,리뷰관리,매장점검,가맹점관리

**설명**
```
안성깍두기 가맹 본사 직원이 쓰는 업무 앱입니다. 본사에서 발급한 계정으로 로그인합니다.

• 대시보드 · 오늘의 브리핑: 매출과 처리할 일을 한눈에
• 매출: 매장별 일매출 · 월매출, 기간 비교
• 매장: 직영 · 가맹 매장 정보와 점주
• 마케팅: 네이버 리뷰 · 인스타 · 스레드 댓글 확인, 답글 승인, 게시물 예약
• 매장 점검: QSC 점검표와 사진 기록
• 점주 소통: 공지, 필수품목 협의, 점주 요청 답변
• 가맹 개설 · 상권 분석 · 경쟁 매장
• 승인함 · 캘린더

계정은 본사 관리자가 만들어 드립니다. 문의: 1566-5875
```

## 안성깍두기 점주 (iOS kr.spectrify.anseongkkakdugi.owner · Android com.anseongkkakdugi.owner)

**앱 이름** 안성깍두기 점주
**부제 (App Store, 30자)** 본사 공지와 요청을 손안에
**짧은 설명 (Play, 80자)** 안성깍두기 가맹점주 전용 앱. 본사 공지 확인, 동의서 서명, 본사 요청을 앱으로 합니다.
**키워드 (App Store, 100바이트)** 안성깍두기,가맹점,점주,본사공지,동의서,가맹점주,쭈꾸미

**설명**
```
안성깍두기 가맹점주 전용 앱입니다. 본사에서 발급한 아이디로 로그인합니다.

• 공지: 본사 공지를 확인하고 읽음 표시, 안 읽은 공지 수 표시
• 필수품목 협의 · 동의서: 내용을 확인하고 앱에서 바로 서명
• 요청: 본사에 요청을 보내고 답변 확인

계정이 없거나 비밀번호를 잊었다면 로그인 화면에서 계정을 요청하세요. 문의: 1566-5875
```

## App Store 개인정보 (App Privacy)

추적: **안 함**. 아래는 모두 "앱 기능", "사용자와 연결됨", "추적에 사용 안 함".

| 데이터 유형 | 본사 | 점주 |
|---|---|---|
| 연락처 정보 · 이름 | O | O |
| 연락처 정보 · 이메일 주소 | O | |
| 연락처 정보 · 전화번호 | O (선택) | O |
| 사용자 콘텐츠 · 사진 또는 비디오 | O (점검 · 게시물 사진) | |
| 사용자 콘텐츠 · 기타 사용자 콘텐츠 | O (공지 · 답글 · 메모) | O (요청 · 서명) |
| 식별자 · 사용자 ID | O | O |
| 기타 데이터 (매출 · 매장 기록) | O | |

## Google Play 데이터 보안

- 데이터 수집: 예. 공유: 아니요 (처리 위탁은 공유가 아님). 전송 중 암호화: 예. 삭제 요청 방법: 앱 안 + 위 계정 삭제 URL.
- 수집 항목 (모두 "필수", 목적 "앱 기능 · 계정 관리"): 이름, 이메일 주소(본사), 사용자 ID, 전화번호, 사진(본사), 기타 사용자 생성 콘텐츠.
- 앱 액세스: "일부 기능은 로그인 필요" → 아래 심사용 계정을 적는다.
- 광고: 없음. 대상 연령: 18세 이상. 뉴스 앱 · 정부 앱 · 금융 기능: 아니요.

## 심사 메모

심사용 계정은 시험 매장("심사용 시험점", 거래처)에 묶었다. 구성과 한계는 docs/RELEASE.md "심사용 계정 구성". 비밀번호는 이 문서에 적지 않는다.

**App Store "App Review 정보 → 메모" / Play "앱 액세스 → 안내"**
```
This app is the internal business tool for Anseong Kkakdugi (a Korean restaurant franchise, 주식회사 푸름에프엔비).
Accounts are issued by the headquarters; there is no public sign-up.
Demo account (HQ app): email ____ / password ____
Demo account (Owner app): ID ____ / password ____
Both demo accounts are test accounts. The Owner account is linked to a test store ("심사용 시험점") that has no real data. The HQ account is a staff account with view-only permissions; it has no approval permission and cannot change data.
Account deletion: tap the profile button (top right) → "계정 삭제 요청" (Request account deletion).
The headquarters confirms the request and deletes the account. Web: https://landing.anseongkkakdugi.com/account-delete.html
```

## 스크린샷 (앱마다)

- App Store: iPhone 1206×2622 (2026-12-16 App Store Connect 업로드 화면이 "15.5cm 또는 15.9cm 디스플레이"용으로 받은 크기. 1179×2556, 2622×1206 도 됨. 1320×2868 은 오류), 3~5장
- Play: 휴대폰 1080×2400 이상 2~8장, 그래픽 이미지 1024×500 1장 (`docs/store/*-feature-1024x500.png`, 2026-12-16 Play 에 올림)
- 본사 (심사 계정 화면): 점주 소통(시험 공지 목록), 상권 분석(저장한 상권 관리), 경쟁 · 배달의 경쟁 브랜드, 캘린더 위쪽 달력
- 점주: 공지 목록, 요청 보내기, 내 계정 메뉴(계정 삭제 요청)
- 시험 매장 데이터로 찍는다. 실제 매장 이름 · 손님 리뷰 · 금액 · 점주 연락처가 나오면 안 된다. 본사 계정에서 마케팅(리뷰) · 매장 점검 · 캘린더 아래쪽 계약 목록 · 경쟁 · 배달의 "우리 매장 주변 경쟁점"은 실제 매장 이름이 나와 스크린샷에 쓰지 않는다.
- 1206×2622 로 찍으려면 뷰포트 603×1311, 배율 2, 페이지 `zoom: 1.3705` (브라우저 캡처가 2배율까지라서). 시뮬레이터 `xcrun simctl io booted screenshot` 도 된다 (기기 해상도가 1206×2622 인 iPhone 17 Pro 등).

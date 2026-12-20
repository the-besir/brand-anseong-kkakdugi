# 기존 본사앱과 재구축본 비교

> 작성 2026-12-14.
> - 기존: app.anseongkkakdugi.com **v12.27**. 화면과 로직이 `index.html` 한 파일에 있고, 백엔드는 Google Apps Script와 구글 시트다.
> - 계획(PLAN.md)의 기준 코드는 v12.25(`~/personal/프로젝트/더비서/kkakdugi_code_2026-12-11`)다.
> - 그 뒤로 바뀐 것은 **매출 → 고객 분석** 탭 하나다(v12.26 추가, v12.27 방문 횟수 분포 추가).
>
> 분석 방법:
> - 라이브 소스를 v12.25 스냅샷과 비교했다.
> - 로그인한 기존 앱의 메모리 데이터(D, ST)를 조회만 했다. 쓰기는 하지 않았다.
> - 우리 DB는 테이블별 건수만 조회했다.

## 1. 기존 메뉴 구조

사이드바 묶음(`GROUPS`):

| 묶음 | 메뉴 |
|---|---|
| (없음) | dash, brief, ai, cal |
| 운영 | sales, logi, mkt, sv, notice |
| 성장 | open, contract, area, comp |
| 관리 | acct, conn |

각 메뉴의 화면 함수, 하위 탭, 주요 동작, 쓰는 API는 아래와 같다.

| 키 | 제목 · 부제 | 하위 탭 · 영역 (함수) | 주요 동작 | API |
|---|---|---|---|---|
| dash | 브랜드 대시보드 · 직영 · 가맹 현황, 매출, 물류 발주를 한눈에 | **`dashTopM`**: 검색창, 바로가기 8개, 이번 달 누적(전월 · 전년 같은 기간 대비, 일별 막대, 월말 예상), 어제 매장 순위, 최근 리뷰<br>**`liveCard`**: 실시간 POS<br>**`viewDashBase` · `dashExtra`**: 직영 · 가맹 구성, 리뷰 감성 30일, 잘 팔리는 메뉴 TOP5, 매장별 전년 대비 히트맵, 월 추이, 오늘 발주, 매장별 이번 달, 챙길 일(`alertsList`) | 새로고침, 엑셀, 브리핑 듣기 | kkLive |
| brief | 오늘의 브리핑 · 매출 · 리뷰 · 발주 · 뉴스를 한 번에 · 듣기 | 오늘 · 이번 달 · 저번 달 (`buildDayBriefing`, `buildMonthBriefing`, `buildPrevMonthBriefing`), `socialBrief`, 뉴스, 축제, 일정 | TTS 듣기, SNS 숫자 입력(`saveSns`) | kkNews, kkFestival, calendarList, kkTts, asideQueue |
| ai | AI 비서 | chat · review · voice · done | 대화 · 승인 대기(실행 · 고치기 · 취소) · 예시 칩 · 이어 말하기 (2026-12-17, `admin/(console)/ai`, `server/src/chat`: 서버가 Claude 를 도구와 함께 부름 — 매출 · 브리핑 · 발주 · 리뷰 · 승인함 · 캘린더 · 뉴스 읽기, 웹 검색, 화면 열기. 발주 · 캘린더 일정은 승인 대기 → 실행). 깍두기 상담(2026-12-17, `components/consult-panel.tsx`, `server/src/consult`): 오른쪽 패널, 주제 7개 · 예시 질문 · 주제별 대화, 사진 · PDF · 텍스트 첨부(비공개 저장소 consult/, 6개 · 18MB), 계약서 위험도 표, 웹 검색 출처, 새 상담 · 다시 시도 · 복사. 사이드바 AI 비서를 펼쳐 '깍두기 문의' · '깍두기 상담'. 깍두기 호출(2026-12-17, `components/wake.tsx`, `server/src/ai/stt.*`): "깍두기야" 호출어 대기 · 큐브 화면 · 명령 듣기 → AI 비서 대화로 답 → 읽어주기, 승인 대기는 "네/아니"로 실행 · 취소, 오른쪽 아래 떠 있는 버튼(켜짐/꺼짐 · 눌러서 바로 말하기), AI 비서 입력창 🎙, 받아쓰기는 브라우저 또는 서버(Gemini, 기존 kkStt). 뺀 것: 음성 설정 탭, 내 목소리 호출어 등록(KWS) · 기기 안 Whisper · 빠른 대답(edgeTurn · kkTurn), 메일 초안 · 계약서 발송 · Aside 조사 | claude, kkStt, kkTts, kkConsult |
| sales | 매출 · 일매출 · 월매출 · 연매출 · 매출 순위 · 메뉴 판매 · 고객 분석 · POS 연동 | 아래 표 참고 | 엑셀(`exportModal`) | kkHours, appendRows, kkMenu, kkCust, kkGeocode |
| logi | 물류 · 발주 · 오후 3시 마감 · 취소도 3시 전 점주가 직접 | 마감 배너 + month · today · hist · prod · portal · api | 확정 · 출고 · 배송완료 · 반려, 대리 취소, 삭제, 본사 대리 발주, 품목 CRUD, 점주 PIN, 포털 안내 문구, 제때 연동 상태 | kkOrders, kkOrderSet, kkOrderDel, kkOrderHQ, kkSetPin, kkPins |
| contract | 계약서 · 본사 · 가맹점 계약서 작성, 전자서명 발송, 보관 | 목록 + 계약 만료 현황(`contractExpiry`) | 양식(`TPL_FRANCHISE`, `TPL_DISCLOSURE`) 채우기, 매장 정보 끌어오기, 숙려 기간 경고, 미리보기, 본사 서명, 카카오 · 문자 · 메일 발송, 인쇄, 폐기, 삭제, 기존 계약서 보관 | kkContracts, kkContract, kkContractSave, kkContractSend, kkContractVoid, kkContractDel, gmailDraft |
| (sign.html) | 서명자 페이지 | 공개 페이지 | 보기, 입력칸 채우고 서명, 거절 | kkpSignView, kkpSignSubmit, kkpSignReject |
| area | 상권 분석 · 주소 검색 · 주변 매출 · 상권(영업지역) 그리기 | **map** `viewArea`: 주소 검색, 반경, 주변 매출<br>**manage** `viewAreaManage`: 다각형 · 원 · 사각형 · 자유곡선 그리기, 목록, 복사, 숨기기, CSV, 겹침 경고, 영업지역 지정 | | kkGeocode, kkOpenub, asideQueue |
| mkt | 마케팅 · 네이버 플레이스 리뷰 · 인스타 · 스레드 · AI 댓글 관리 · 카카오톡 · Aside 자동 동기화 | naver · insta · threads · post · reply · kakao · acct · links | 리뷰 · 팔로워 추이, 동기화, 전 매장 게시물(AI 문구, 미디어, 예약, 승인, 재게시), 답글(초안, 말투, 승인), 매장 SNS 계정, 미팅 모드, 점주 동의서, 매장 링크 | kkMkt, kkMktSync, kkMktSet, kkMktCredSave, kkMktCredDel, kkPosts, kkPostSave, kkPostMediaPut, kkGenText, kkAcct, kkMeetSet, kkReviews |
| cal | 캘린더 · 구글 캘린더 + 계약 만료 · 로열티 납부일 | 월 · 주 · 일 · 목록 | 구글 일정 만들기 · 수정 · 삭제, 앱 일정(계약 만료, 로열티 납부일, 법정 일정) | calendarList, calendarCreate, calendarUpdate, calendarDelete |
| open | 가맹 개설 · 창업 문의부터 오픈까지 · 정보공개서 숙려 기간 · 오픈 준비 | 진행 중 · 전체 · 단계별, 법정 · 세무 일정(`lawCard`) | 리드 CRUD, 9단계(`LEAD_ST`), 숙려 기간(`leadWait`), 체크리스트, 상권 보기, 계약서 만들기 | (문서 D.leads) |
| sv | 매장 점검 · QSC 점검표 · 사진 · 개선 요청 | 매장 카드, 개선 요청 목록 | 점검표(`SV_ITEMS`, 약 20항목 0~2점), 사진, 점수, 개선 요청(기한 · 완료), 점주에게 보내기 | kkSvPhotoPut, kkSvPhotoGet |
| notice | 점주 소통 · 공지 · 필수품목 협의 · 점주 요청 | list · req, 점주 PIN(`pinCard`) | 공지 · 협의 작성, 결과 통지, 다시 알리기, 링크 공유, 협의 기록 인쇄, 요청 답변, 요청에서 PIN 발급 | kkNotices, kkNoticeSave, kkNoticeDel, kkRequestSet, kkSetPin |
| comp | 경쟁 · 배달 · 쭈꾸미 경쟁 브랜드 · 매장 주변 경쟁점 · 배달 현황 | brand · near · dlv | 브랜드 비교(월매출 중간값), 주변 경쟁점 스캔, 배달 비중 30일, 배달앱 평점 입력 | kkOpenub, kkOpenubBds |
| acct | 회계 · 본사 손익 · 로열티 · 물류 수익 · 청구와 입금 관리 | KPI 4 + pl · opl · royset · logiprof · roy · logi · open · ar · exp · tax · set | 본사 손익(인쇄), 가맹점 증감 시뮬레이션, 현금흐름, 점주 손익 · 창업 계산기, 로열티 설정 · 납부, 물류 수익, 청구서, 미수, 비용 입력, 세금계산서 CSV | gmailDraft (나머지는 문서) |
| conn | 연동 · Claude · Aside · 구글 시트 · 메일 · 캘린더 · POS · 물류 | 한 화면 | 대표 비밀번호, 6자리 연결 코드, 자동 로그인 링크, 전 기기 로그아웃, AI 키, 솔라피 설정 · 테스트, 바로가기, 시트 다시 읽기, Aside 상태 | setPassword, mintPair, logoutAll, setSecret, kkMsgCfgSet, kkMsgTest, kkLedger, asideStatus |

### 매출 하위 탭

| 탭 | 함수 | 내용 |
|---|---|---|
| daily | `salesDayView` | 달력 히트맵, 일 평균 · 최고일 · 요일 패턴<br>실시간 카드<br>시간대별(`hourCard`: 이 날 · 요일 평균 · 월 평균)<br>채널별(`ldCard`: 홀 · 배달 · 포장 · 점심 · 많이 팔린 메뉴)<br>일매출 직접 입력(`saveDaily`) |
| month | `salesMonthView` | 연도 이동, 매장 칩 필터, KPI 4개, 12개월 타일(전년 대비), 월별 매장 막대, 표 |
| year | `salesYearView` | 연도 카드(전년 같은 기간 대비) |
| rank | `salesRank` | 매장 · 메뉴 순위, 일 · 월 · 년 + 기간 이동, 매출순 · 수량순 |
| health | `salesHealth` | 매장 진단(위험 · 주의 · 양호, 발주/매출 비율) |
| menu | `salesMenu` | 메뉴그룹, TOP15, 채널별, 매장별, 월 추이, 매장 비교 |
| cust | `salesCust` | 재방문율, 단골, 방문 횟수 분포, 동행, 방문 목적, 영수증 단가, 카드 유형 (v12.26~27) |
| pos | `salesPos` | 키움 · 오케이포스 상태, 매장 등록 · POS 매장코드 |

## 2. 메뉴별 재구축 상태 (2026-12-15 기준)

> 발주 · 물류(logi), 계약서(contract), 회계 · 정산(acct), 점주 포털 발주 · 현황 · 정산 탭, 알림톡은 **2차 기능**으로 분리했다(PLAN.md 2장). 화면은 숨기고 코드는 둔다.

| 기존 | 상태 | 우리 쪽 | 빠진 것 |
|---|---|---|---|
| logi | 대부분 | `admin/(console)/logi`, `server/src/orders`, `server/src/jette` (제때 발주 수집은 2026-12-17 맥미니 수집기로: 제때가 서버 쪽 로그인을 HTTP 400 으로 막음, JETTE_VIA=server 로 되돌림) | 점주 PIN 대신 아이디 계정 |
| notice | 다 됨 (협의 기록 · 동의 현황 인쇄 · PDF 포함) | `admin/(console)/notice`, `server/src/notices` | — |
| contract · sign | 콘솔 · 서버 연결됨 (작성 · 저장 · 서명 요청 · 본사 서명 · 폐기 · 삭제 · 문구 복사 · 문자 · 메일) | `admin/(console)/contract`, `server/src/contracts`, `portal/sign/[token]` | 카카오 알림톡 자동 발송(솔라피). (종이 · PDF 보관 계약서: 2026-12-20 `contracts/archive`, 파일은 비공개 저장소 `contract/`, 가맹이면 매장 계약 기간도 맞춤) |
| open | 대부분 | `admin/(console)/open`, `server/src/leads` | (홈페이지 창업 문의 → 리드 자동 등록은 2026-12-16 완료) |
| sv | 대부분 | `admin/(console)/sv`, `server/src/inspections` | |
| acct | 대부분 | `admin/(console)/acct`, `server/src/billing`, `server/src/acct` | 알림톡 발송(2차). (청구서 인쇄 · PDF, 점주 앱 알림 다시 보내기 `bills/:id/send`, 문자 · 메일 앱으로 열기: 2026-12-20) |
| cal | 대부분 | `admin/(console)/cal`, `server/src/calendar` (구글 연동: 캘린더 화면 [구글 계정 연결] → 구글 로그인, 브랜드 캘린더 자동 고르기 · 직접 고르기 — 2026-12-16) | 서버에 OAuth 클라이언트(GOOGLE_OAUTH_CLIENT_ID · SECRET)를 넣어야 연결 버튼이 켜진다 |
| area | 대부분 | `admin/(console)/area`, `server/src/areas`, `server/src/geo` (주소 · 장소 검색: 네이버 지오코딩 → 네이버 지역 검색 → 카카오 로컬 순, 키 있는 것만 · 오픈업 매출 바로 조회 `geo/openub`: 위 검색으로 위치 → 맥미니 수집기(`openub.area`, 모든 브랜드 공용 오픈업 계정 프로필 `shared/openub`)가 로그인한 오픈업 화면에서 조회 → 건물 합계 추정 월매출 · 업종 · 요일 · 성별 · 160m 안 옆 건물. 오픈업이 로그인 없는 조회를 막아(401) 2026-12-16 바꿈) | (조회 기록은 2026-12-16 완료: 상권 화면 '최근 조회', 오픈업 조회 작업을 1년 보관 · 조회한 계정 · 누르면 그때 결과) |
| sales | 일부 | `admin/(console)/sales`, `server/src/sales` | (고객 분석 2026-12-16: 네이버 방문자 리뷰의 몇 번째 방문 · 동행 · 목적 · 예약 · 대기 + POS 평균 영수증 단가. 영수증 단가 분포 · 카드 유형 2026-12-17: 맥미니 수집기가 오케이포스 영수증별 상세(bill010) · 키움포스 영수증 목록 · 신용카드 승인 내역을 매일 모아 ReceiptDaily 에, 지난 1년은 'POS 영수증 채우기' 루틴. POS 수집 전체를 맥미니 수집기로 옮김(오케이포스가 브라우저 전용으로 바꿈, POS_VIA=server 로 되돌림)) |
| dash · brief | 대부분 | `admin/(console)/page.tsx`, `brief`, `server/src/dashboard` (`dashboard/insights`: 최근 리뷰 · 감성 · 답글 필요, 네이버 리뷰 · 인스타 · 스레드 · 카카오 숫자, 메뉴 TOP 5, 오늘 실시간, 챙길 일 · 챙길 매장, 브리핑 리뷰 문장 — 2026-12-16 · 뉴스(네이버 뉴스 '쭈꾸미' · '외식 프랜차이즈' 최근 7일) `api/v1/news` (매장 근처 축제는 코드만 있고 꺼 둠), 2026-12-16) | 브리핑 일정(캘린더), 깍두기 상담은 AI 앱 연결로(2026-12-16, 입력창 → Claude · ChatGPT, 브리핑에 AI 요약 카드) |
| mkt | 대부분 | `admin/(console)/mkt`, `server/src/mkt`, `server/src/files` | 연결: 네이버 리뷰 · 댓글 관리, 전 매장 게시물(미디어 저장소 · 임시 저장 · 승인 · 예약 · 인스타/스레드 올리기 · 다시 올리기 · AI 글), 인스타 · 스레드 분석(공식 API 수집, 댓글 → 수신함), 계정 · 로그인(아이디 · 비밀번호 · API 토큰), 매장 링크. 카카오톡 탭: 맥미니가 모은 채널 친구 수(합계 · 일간 · 주간 · 30일 · 14일 선, 본사 채널 포함) 2026-12-17. 남음: 매장별 카카오 채널 주소 입력. (인스타 위치 태그 2026-12-16: 계정마다 주소가 있는 페이스북 페이지, 기본은 연결된 페이지 주소 자동) |
| conn | 다름 | `admin/(console)/conn`, `server/src/connections` (바로가기: POS · 물류 · 리뷰 · SNS · 구글 관리 사이트, 2026-12-16) | 솔라피, 시트 재동기화 |
| comp | 대부분 | `admin/(console)/comp`, `server/src/comp` (주변 경쟁점: 맥미니 수집기 openub.comp 로 오픈업 반경 800m 건물의 쭈꾸미 · 낙지류 가게 + 건물 월매출 → CompetitorScan, 배달 비중: DailySales 30일 · 이전 30일, 배달앱 평점: Store.profile.dlvRating — 2026-12-16) | 경쟁 브랜드 표는 정보공개서 값을 화면에 고정 (1년에 한 번 갱신) |

**우리에만 있는 것**
- 매장 메뉴(기존엔 sales/pos 탭 안의 매장 등록)
- 승인함
- 설정(여러 본사 계정, 메뉴별 권한, 점주 계정, 계정 요청)
- 루틴 (`server/src/routines`: POS 일매출 · 실시간, 제때 수집, 계약 만료 알림, 기록 정리. 켜고 끄기 · 일정 · 지금 실행)
- 감사 기록

**공통 차이**

| 항목 | 기존 | 재구축본 |
|---|---|---|
| 로그인 | 대표 한 명. 비밀번호, 6자리 연결 코드, 자동 로그인 링크, 전 기기 로그아웃 | 이메일 + 비밀번호로 여러 계정 |
| 점주 로그인 | 매장 + PIN | 아이디 + 비밀번호 (2026-12-14 변경) |
| 메뉴 배지 | 메뉴마다 건수(`navBadge`) | 같음 (`api/v1/badges`, 권한 있는 메뉴만, 2026-12-16) |
| 모바일 하단바 | 홈 · 매출 · (가운데) AI · 발주 · 더보기 시트 | 홈 · 매출 · 승인함 · 발주 · 더보기 |
| 엑셀 | 일매출, 월매출, 채널별, 메뉴, 발주, 리뷰, 실시간 | 같음(.xlsx, 매출 · 대시보드 · 마케팅 화면의 '엑셀 다운로드'). 리뷰 · 댓글은 최근 5,000건. 발주 시트는 2차 기능을 켤 때만. 그 밖에 세금계산서 CSV, 포털 현황, 상권 CSV |
| 인쇄 | 손익 계산서, 청구서, 계약서, 협의 기록, 동의 현황 | 본사 월 정산서 · 협의 기록 · 동의 현황 됨. 청구서 · 계약서는 2차 |
| 알림 | 토스트, 배지, 솔라피 알림톡 · 문자 | 모델 · API만 있다. 화면과 솔라피 연동은 없다 |
| 데이터 원천 | 구글 시트 원장 + 문서 JSON + Aside 수집 | 시트에서 옮긴 정적 데이터. 수집기는 PLAN 4단계 |

## 3. 데이터 비교 (2026-12-14 조회)

| 데이터 | 기존 앱 | 우리 DB | 메모 |
|---|---|---|---|
| 매장 | 12곳 (s1~s11 + 마곡직영점 오픈준비) | 41곳 (폐업 · 거래처 포함) | 마곡직영점은 2026-12-16 매장 화면에서 추가(직영 · 오픈준비, 주소 · 전화는 기존 앱에도 없음) |
| 물류 품목 | 7개 (구입강제) | 39개 (제때 기록에서) | |
| 발주 | 479건 (2026-06-08 ~, 제때) | 10,084건 (전체 기록) | |
| 일매출 · 월매출 · 메뉴 판매 | 시트 원장 | DailySales 4,265 · MonthlySales 381 · MenuSales 5,732 | 시간대별은 HourlySales 4,409 |
| 리뷰 | 374건 (네이버, 2024-06 ~ 2026-12-15) | 2026-12-16 붙여넣기로 194건 추가, 수집분과 같은 164건은 건너뜀 → 483건 | 본문 없는 키워드 리뷰 16건은 못 넣음. 동탄점 · 진사리점은 수집분 0 |
| 상권 | 4개 | 4개 (2026-12-16 GeoJSON 가져오기) | 후보 '서구 한들로 상권'은 기존에도 점 하나(면적 0) |
| 공지 · 협의 | 2건 | 0 | 2건은 계정 사용 동의서(청주지웰시티점 · 진사리점). 동의는 받은 것으로 정해서 옮기지 않음 |
| 청구 · 로열티 납부 | 1건(취소) · 납부 기록 1 | 0 | |
| 주변 경쟁점 | 8개 매장 분 | 0 | |
| 계약서 · 가맹 문의 · 점검 | 0 · 0 · 0 | 0 · 1 · 0 | |
| 점주 PIN | 8개 매장 발급 | (폐지) | |

**데이터 모델이 없는 것**
- 고객 분석(kkCust)
- 비용(D.expenses, D.directCost)
- 배달 평점(D.dlvRating)
- 캘린더 일정
- 리뷰 요약
- 미팅 모드

**구조가 다른 것**
- Contract: 우리는 PDF 파일 방식이다. 기존은 텍스트 양식 + 입력값 + 본사 서명이다.

## 4. 진행 순서

**1단계: 화면을 기존과 같게 (2026-12-14)**
- 1차 완료. 기존 메뉴 13개(ai 제외)를 모두 기존 화면 함수를 따라 옮겼다.
  - 매장 점검은 서버 API(`inspections`)까지 붙였다.
  - 나머지 화면에서 서버가 없는 부분은 빈 상태다. 버튼은 "준비 중이에요"를 띄운다.
- 회계에서 직접 입력하는 값 일부는 서버가 없어서 브라우저(localStorage `kk.acct.*`)에만 저장된다. 직영 이익률, 시뮬레이션, 점주 비용, 물류 수수료율이 그렇다.
- 메뉴마다 기존 화면 함수의 배치와 클래스를 그대로 옮긴다. 기존 CSS는 `packages/ui/styles/kk.css`다.
- 서버 API가 있는 곳은 연결한다.
- 없는 곳은 빈 상태로 둔다. 버튼은 "준비 중" 안내를 띄운다.

**2단계: 기능을 차례로 붙인다**
1. 계약서 + 전자서명
2. 매출 탭 API(시간대별 · 메뉴 · 순위 · 실시간)
3. 대시보드 지표
4. 마케팅
5. 가맹 개설 · 매장 점검
6. 회계 나머지 탭(Expense 모델)
7. 캘린더 · 브리핑
8. 상권 분석
9. 경쟁 · 배달
10. 배지 · 엑셀 · 인쇄 · 알림톡

**정한 것 (2026-12-15)**
- 본사 로그인은 지금처럼 여러 계정으로 둔다.
- 앱은 "안성깍두기 본사" · "안성깍두기 점주" 두 개로 낸다.
- 점주 외부 계정(네이버 · 인스타 · 제때)은 동의를 받은 것으로 본다.
- 계약서는 양식형(본문 + 항목 + 서명)으로 바꿨다.

**확인 안 한 것**
- 고객 분석의 원천 데이터
- 채널별 일매출(`L.dayx`)이 DailySales의 어느 필드에 들어갔는지
- ~~`/office`가 실행 기록과 연결됐는지~~ → 2026-12-16 연결: 오늘의 루틴 실행 · 맥미니 답글 · 로그인 작업 · 승인함(`api/v1/office/feed`), 결재함 승인 · 수정 후 승인 · 반려는 승인함으로. 업무 지시 · 코멘트는 AI 작업 기능과 함께 → 2026-12-16 업무 지시 · 코멘트도 서버에 남기고 연결된 AI(MCP)가 처리 (📎 첨부 · 캡처도 2026-12-16 연결: 비공개 저장소, 7일짜리 서명 주소로 화면 · AI 에 보여 줌)

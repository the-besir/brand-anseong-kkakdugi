# 안성깍두기 (brand-anseong-kkakdugi) 개발 기획

> 작성 2026-12-12. 1차 범위는 AI 대화를 뺀 전부.
> 기준 자료: 기존 깍두기 코드(`~/personal/프로젝트/더비서/kkakdugi_code_2026-12-11`), demo.anseongkkakdugi.com 분석, 어사이드 루틴 ①~⑫.
> 더비서 전체 설계(브랜드별 레포·서버·DB 분리, AI 비용 구조)는 `the-besir/docs/PLAN.md`.
> 데이터·API·수집기·루틴 상세 설계는 `DESIGN.md`.

## 1. 이 레포의 위치

```
GitHub the-besir (Organization)
├─ brand-anseong-kkakdugi   ← 이 레포. 안성깍두기 전용 server·admin·portal·homepage·앱
├─ brand-<다음 브랜드>
├─ core                     (나중에) 두 번째 브랜드가 생기면 공통 코드를 여기로 분리
└─ the-besir-landing        더비서 랜딩
```

- 지금은 브랜드가 하나뿐이라 **공통 코드도 이 레포 `packages/` 안에 둔다.** 두 번째 브랜드를 시작할 때 `packages/`를 `core` 레포로 옮겨 GitHub Packages로 배포하고, 이 레포는 버전을 지정해 받아 쓴다.
- 그래서 처음부터 `packages/`는 안성깍두기 전용 내용을 넣지 않는다. 브랜드 전용 규칙은 `server`·`admin`·`portal` 안이나 `brand.config.ts`에 둔다.

## 2. 범위

### 1차에 만드는 것
- 기존 본사앱(app.anseongkkakdugi.com) 메뉴 중 `ai`를 뺀 14개
- 점주앱(owner.anseongkkakdugi.com) 기능 전부 (5장). 점주앱은 웹앱 그대로 iOS·Android 앱으로도 낸다
- 전자서명 페이지(기존 본사앱 `sign.html`)
- 브랜드 홈페이지(anseongkkakdugi.com): 우리가 관리한다. 창업 문의 신청서를 server 로 연결
- AI 오피스 화면(기존 office.anseongkkakdugi.com): 본사 콘솔 상단 `AI 본사` 탭(/office)으로 합친다. 기록은 server 실행 기록으로 바꾼다
- 승인함, 루틴 관리, 서버 수집(작업 처리기), iOS·Android 앱

### 2차로 미루는 것
AI 대화, 음성(TTS/STT), 화면 지시(어사이드 ②), AI 답글 초안, AI 모드 브라우저, MCP, 크레딧.
AI가 들어갈 자리(`server`의 ai 모듈)만 만들어 둔다. AI는 Claude만 쓰고 server가 브랜드 Claude Console API 키로 직접 부른다(DESIGN.md 7.5).

**AI 연결 (2026-12-16)**: 깍두기 상담(대화) · 브리핑 요약 · AI 본사 업무 지시는 브랜드 Claude · ChatGPT 계정(구독)에 우리 MCP 서버를 커넥터로 붙여 먼저 쓴다(DESIGN.md 7.6). 음성 · 답글 초안 · 무인 자동 실행은 그대로 2차.

**2차로 분리한 업무 기능 (2026-12-15 결정)**: 만들어 두었지만 본사가 아직 쓰지 않는 기능. 코드 · 데이터 · API 는 그대로 두고 화면과 루틴만 끈다.
- 본사 콘솔: 발주 · 물류(`logi`), 계약서 · 전자서명(`contract`), 회계 · 정산(`acct`: 손익 · 로열티 · 청구 · 입금)
- 점주 포털: 발주 · 현황(발주 기록) · 정산 탭. 포털 첫 화면은 공지 탭
- 루틴: 제때 주문 수집(`jette.orders`), 발주 마감 알림(`order.cutoff`), 로열티 청구 준비(`royalty.ready`), 미납 알림(`billing.overdue`)
- 대시보드 · 브리핑 · 캘린더의 발주 · 로열티 · 계약서 칸
- 알림톡 · 문자(솔라피): 아직 붙이지 않았다. 2차 기능을 켤 때 같이 붙인다
- 켜는 법: Vercel(admin · portal) `NEXT_PUBLIC_PHASE2=on`, Cloudtype(server) `PHASE2=on`. 목록은 `packages/shared/src/menus.ts` 의 `HQ_PHASE2` · `OWNER_PHASE2`

## 3. 레포 구조

baby-rang처럼 앱을 루트에 둔다. 다만 Turborepo를 쓴다.

```
brand-anseong-kkakdugi/
├─ server/          NestJS 11 + Prisma 7   API, 스케줄러(루틴), 수집기 작업 API
├─ admin/           Next.js 16             본사 콘솔 (대표·본사 직원, 더비서 운영자). 상단 탭: 관리자 · AI 본사(오피스 화면, public/office)
├─ portal/          Next.js 16             점주 포털 (모바일 우선, 앱에서 띄움)
├─ homepage/        정적 사이트            브랜드 홈페이지 (기존 그대로, 빌드 없음)
├─ packages/
│  ├─ shared/       타입, zod 스키마, 상수, 유틸 (server·admin·portal 공용)
│  ├─ web/          admin·portal 공용 /api 중계(BFF)·로그인 사용자
│  ├─ ui/           기존 본사앱 UI (CSS·아이콘·테마)를 React로 옮긴 것
│  └─ config/       eslint, tsconfig, tailwind 프리셋
├─ ios/             WebView 셸 (baby-rang 구조)
├─ aos/             WebView 셸 (baby-rang 구조)
├─ docs/
├─ turbo.json
├─ pnpm-workspace.yaml
└─ package.json
```

| 앱 | 로컬 포트 | 배포 | 도메인 (예시) |
|---|---|---|---|
| server | 14080 | Cloudtype | api.anseongkkakdugi.com |
| admin | 14001 | Vercel | app.anseongkkakdugi.com (기존 본사앱 주소) |
| portal | 14000 | Vercel | owner.anseongkkakdugi.com (기존 점주앱 주소) |
| homepage | - | Vercel (정적) | anseongkkakdugi.com |

- 포트는 baby-rang(18080·13000·13001)과 겹치지 않게 14000번대를 쓴다.
- Node 22, pnpm 10. 서버와 admin·portal은 Dockerfile도 같이 둔다(나중에 이동 대비).

### admin과 portal을 나눈 이유
기존 서비스도 본사앱과 점주앱이 따로다. 쓰는 사람, 화면 밀도, 권한 범위가 다르다.

| | admin (본사) | portal (점주) |
|---|---|---|
| 사용자 | 대표, 본사 직원, 더비서 운영자 | 가맹점주 |
| 데이터 범위 | 전 매장 | 자기 매장만 |
| 화면 | PC 우선, 모바일 대응 | 모바일 우선 |
| 로그인 | 이메일 + 비밀번호 | 아이디 + 비밀번호 (본사 발급, PIN 폐지) |

앱(iOS·Android)은 **"안성깍두기 본사"(admin)와 "안성깍두기 점주"(portal) 두 개로 따로 낸다** (2026-12-15 결정).
본사 로그인은 지금처럼 이메일 + 비밀번호로 여러 계정을 쓴다 (기존 대표 한 명 + 연결 코드 방식으로 돌아가지 않는다, 2026-12-15 결정).

## 4. 본사 콘솔 (admin) 메뉴

| 메뉴 | 기존 키 | 1차 기능 | 데이터 |
|---|---|---|---|
| 대시보드 | dash | 오늘 매출·발주·미승인·알림 요약 | 집계 |
| 매출 | sales | 매장별 일매출, 기간 비교, 휴무일 반영 | POS 수집, 일 집계만 저장 |
| 회계 | acct | 로열티(정률 2.2% 등) 계산·청구·입금 확인, 원장, 직영 마진(37%) | 우리 DB |
| 물류·발주 | logi | 발주 목록, 15시 마감, 본사 확정, 제때 연동 | 제때 수집 + 우리 DB |
| 계약 | contract | 계약 관리, 만료 알림, 전자서명 발송 | 우리 DB |
| 상권 | area | 지도(Leaflet)에 매장·영업지역·후보·관심 지역 | 우리 DB |
| 마케팅 | mkt | 게시물 기획·승인·예약 발행(IG·릴스·스토리·Threads), 리뷰·댓글 수신함, 답글 직접 작성 → 승인 | Meta API, 네이버·카카오 수집 |
| 캘린더 | cal | 본사 일정, Google 캘린더 연동 | Google API |
| 브리핑 | brief | 매일 아침 요약 (템플릿 문장) | 집계 |
| 가맹 개설 | open | 상담·리드 파이프라인, 개설 단계 | 우리 DB |
| 매장 점검 | sv | 점검표, 사진, 이력 | 우리 DB |
| 공지 | notice | 공지 작성, 점주 확인·동의 현황 | 우리 DB |
| 경쟁·배달 | comp | 주변 경쟁점, 배달앱 지표 | 수집, 캐시만 |
| 연결 | conn | 외부 계정 연결 상태, 자격증명(암호화) | 우리 DB |
| 승인함 | 신규 | 외부로 나가는 행동(발행·답글·문자) 승인 | 우리 DB |
| 루틴 | 신규 | 루틴 on/off, 실행 이력, 실패 알림 | 우리 DB |
| 설정 | settings | 계정·권한, 발주 마감, 로열티 기준일(5일), 답글 톤, 자동 발행 | 우리 DB |

## 5. 점주 포털 (portal)

기존 점주앱(owner.anseongkkakdugi.com, 2026-12-13 분석)을 그대로 옮긴다. 화면은 폭 640px 한 단, 위에 매장 이름과 새로고침·로그아웃, 그 아래 고정 탭 5개. 스타일은 기존 점주앱 CSS(`packages/ui/styles/kk-owner.css`).

| 탭 | 기존 기능 | 기존 API |
|---|---|---|
| 발주 | 발주 가능/마감 배너(오후 3시, 남은 시간, 배송일), 본사 안내 문구, "우리 매장 자주 시키는 품목" 먼저, 장바구니·메모, 제출·취소, 접수 시 알림톡, 말로 발주(음성, 2차) | kkpStoreData, kkpOrder, kkpCancel |
| 현황 | 내 매장 발주 기록 일별(30일)·월별 합계, 엑셀 받기 | kkpDash |
| 정산 | 월별 로열티(청구 전이면 매출 기준 예상액)·물류비·기타 청구, 입금 완료/청구됨, 미수금 | kkpSettle |
| 공지 | 본사 공지, 필수품목 협의, 동의서(서명 패드), 확인 표시, 안 읽은 수 배지 | kkpNotices, kkpNoticeAck |
| 요청 | 본사에 요청 보내기, 답변 확인 | kkpRequest |

- 로그인: 본사가 만들어 준 아이디 + 비밀번호(기존 점주앱의 매장 선택 + PIN 6자리는 2026-12-14 폐지). 계정이 없거나 비밀번호를 잊으면 매장·이름·휴대폰 번호로 계정 요청 → 본사가 아이디와 임시 비밀번호를 발급해 전달하고, 점주는 포털의 비밀번호 메뉴에서 바꾼다.
- 앱으로 넣은 발주는 본사 확인 후 제때로 들어간다(기존 안내 문구와 같음, DESIGN.md 6.1).
- 공지 종류는 공지·협의(필수품목)·동의 세 가지 → `NoticeType`에 `NEGOTIATION`을 더한다.
- 전자서명(`/sign/[링크]`)은 portal 의 로그인 없는 공개 페이지로 둔다.

## 6. 서버 (server) 모듈

| 구분 | 모듈 |
|---|---|
| 플랫폼 | auth, users(역할·메뉴 권한), audit(감사로그), approvals(승인함), notifications(푸시·문자·알림), files(S3), credentials(봉투 암호화), jobs(BullMQ) |
| 프랜차이즈 | stores, products, orders, billing(로열티·청구·입금·원장), contracts(서명), notices, areas, openings(리드·상담·개설 단계), inspections, calendar, sales(일매출), competitors |
| 마케팅 | posts, inbox(리뷰·댓글), publishing |
| 자동화 | routines(엔진·실행 기록), jobs(작업 대기열·처리기: 수집·입력), dashboard, briefing |
| 연동 | connectors: 키움POS, 오케이포스, 제때, 네이버 플레이스, 카카오, Instagram Graph, Threads, Google Calendar, Solapi |
| 더비서 연동 | ops(운영 API), control 상태 보고, 운영자 SSO. control이 생기기 전까지는 꺼 둔다. 더비서 어드민은 브랜드 DB에 직접 붙지 않고 이 경로만 쓴다 |
| 2차 | ai (인터페이스만) |

- Prisma 멀티 파일 스키마: `prisma/schema/{platform,franchise,marketing,automation}.prisma`.
- DB는 Supabase(Postgres) 하나. 이 브랜드 전용.
- 외부 원본 데이터는 일 집계 숫자만 저장하고, 나머지는 캐시로만 둔다.

### 주요 모델 (기존 필드 기준)
- **Store**: 이름, 유형, 상태(운영/폐점, 폐점 메모), 주소, 전화, 플레이스·인스타·블로그 주소, 영업시간, 점주(이름·전화·이메일), 계약 시작·종료, 로열티(정률/정액, 값, 기준), POS ID, 좌표, 지역, 메모
- **Product**: 이름, 분류(구입강제/부재료), 단위, 단가
- **Order / OrderItem**: 번호, 출처(제때), 주문일·배송일, 매장, 상태(확정/저장), 유형(일반주문/거래처주문반품), 공급가·부가세·합계, 수량·출고수량, 품목(이름·수량·금액·단가·단위·분류)
- **Billing / Payment / LedgerEntry**: 매장, 기간, 종류(royalty 등), 금액, 청구일·납부일, 상태
- **Contract / Signature**, **Notice / NoticeAck**(유형: 동의)
- **Area**: 상태(영업지역/후보/관심), 영역, 메모
- **Lead / Consult / OpeningStage**, **Inspection / InspectionItem**
- **Post**(채널 ig/reel/story/th, 상태, 예약 시각), **Review**, **InboxItem**
- **DailySales**(매장, 날짜, 금액, 건수, 출처), **CompetitorSnapshot**, **CalendarEvent**
- **Setting**: 발주 마감 15시, 로열티 기준일 5일, 직영 마진 37%, 답글 톤, 자동 발행, 자격증명 동의
- 플랫폼: User, Role, Permission, Session, AuditLog, Approval, Notification, File, Credential, Job, Routine, RoutineRun, AgentNode, AgentJob

기존 구글 시트 39개 탭 → 위 모델 매핑표는 이전 단계에서 작성한다.

## 7. 수집과 루틴

**수집 (서버 작업 처리기)** — 2026-12-14 결정으로 맥미니 없이 server 가 처리한다(DESIGN.md 7장)
- 로그인이 필요한 사이트는 Playwright 로 server 의 작업 처리기가 처리한다. 처음엔 API 서버 안에서 돌고, 브라우저 수집이 붙으면 같은 이미지로 worker 서비스를 따로 띄운다.
- 외부 계정 비밀번호는 서버 DB 에 암호화해 둔다. 점주 외부 계정(네이버 · 인스타 · 제때) 사용은 2026-12-15 대표 확인으로 동의를 받은 것으로 본다.
- 실패하면 스크린샷과 함께 본사에 알린다. 추가 인증(문자·캡차)을 요구하면 자동으로 넘기지 않는다.

**루틴 (어사이드 대체, AI 없이)**
| 기존 루틴 | 1차 구현 |
|---|---|
| ① 실시간 수집: 키움 4개점·오케이포스 3개점, 제때(8~18시 읽기), 네이버 리뷰·카카오, 팔로워 | 서버 작업 처리기(브라우저). 간격은 설정값 |
| ③ 마케팅 동기화 | 새 댓글·리뷰만 수신함에 적재, 중복 제거 |
| ④ POS 일매출 06:00, 09:00 백업. 휴무일 건너뜀(일: 오창 / 월: 구리갈매·진사리) | 그대로 |
| ⑧ 승인된 게시물 발행 10:25·10:55·17:55 | Meta 공식 API |
| ⑨ 내 게시물 댓글 응대 | 수신함 → 직접 답글 → 승인 → 발행. 모르는 내용 질문은 보고만 |
| ⑤⑥⑩⑪⑫ 브리핑·리포트 | 코드 집계 + 템플릿 문장 |
| ② 화면 지시 | 2차 |
| ⑦ 타깃 탐색·팔로우·좋아요 | 제외. 자동 팔로우·좋아요는 Meta 정책 위험 |

## 8. 앱 (ios, aos)

- baby-rang과 같은 네이티브 WebView 셸. **앱 두 개**: "안성깍두기 본사"는 admin URL, "안성깍두기 점주"는 portal URL을 띄운다 (2026-12-15 결정).
- 셸 코드는 하나로 두고 iOS 는 타깃 두 개, Android 는 productFlavor 두 개(hq · owner)로 이름 · 아이콘 · URL · 번들 ID 만 바꾼다.
- 푸시(APNs·FCM): 본사 앱은 승인 요청 · 수집 실패 · 계약 만료, 점주 앱은 발주 마감 임박 · 공지 · 정산.
- 번들 ID 는 출시 전에 정한다 (예: 본사 `com.anseongkkakdugi.hq`, 점주 `com.anseongkkakdugi.owner`).

## 9. 단계

| 단계 | 내용 | 완료 기준 |
|---|---|---|
| 0. 골격 | Turborepo, server·admin·portal·packages 뼈대, lint·tsconfig, Dockerfile, ios·aos 셸 | `pnpm dev`로 server·admin·portal이 뜬다 |
| 1. 플랫폼 | 인증(본사·점주), 권한, 감사로그, 승인함, 알림, 파일, 자격증명 암호화 | 역할별 로그인 → 메뉴 권한 → 승인 흐름 |
| 2. 기본 메뉴 | 매장·상품·공지·계약(서명)·상권·가맹 개설·점검·캘린더·설정 | 우리 DB 메뉴 전부 동작 |
| 3. 발주·정산 | 발주(15시 마감), 로열티·청구·원장, 점주 포털 발주·정산 | 한 달치 정산이 기존 시트와 일치 |
| 4. 수집·연동 | 서버 작업 처리기(Playwright, 별도 worker 서비스), POS·제때·네이버·카카오·Meta·Google 커넥터 | 매출·발주·리뷰가 자동으로 들어온다 |
| 5. 루틴·마케팅 | 루틴 엔진, 위 루틴 이식, 수신함, 예약 발행, 대시보드·브리핑 | 어사이드 없이 ①③④⑧⑨ 대체 |
| 6. 앱 | iOS·Android, 푸시 | 내부 테스트 배포 |
| 7. 이전 | 시트 데이터 이전, 병행 운영, 전환 | 실사용 전환 |

3단계와 4단계는 동시에 진행할 수 있다.

## 10. 필요한 자료

- Apps Script 코드, 구글 시트 접근(또는 데이터 내보내기)
- 점주앱 owner.anseongkkakdugi.com 분석 허락
- 제때 발주: 조회만 하는지, 입력도 하는지
- POS(키움·오케이포스) 접속 방식
- 도메인을 기존 anseongkkakdugi.com 하위로 쓸지, 더비서 도메인 하위로 쓸지
- 앱 이름·번들 ID

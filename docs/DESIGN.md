# 안성깍두기 시스템 설계

> 작성 2026-12-12. 범위와 단계는 `PLAN.md`. 이 문서는 구조·데이터·API·연동 설계.
> 근거: 기존 본사앱(v12.25)과 데모 데이터(v12.0-demo)의 실제 필드, 어사이드 루틴 ①~⑫, 점주 계정 사용 동의서.
> 가맹본부: 주식회사 푸름에프엔비.

---

## 1. 시스템 구성

```
 본사 (PC·앱)          점주 (앱·모바일웹)
     │                      │
  admin (Vercel)        portal (Vercel)
     └──────────┬───────────┘
                │ HTTPS (JWT)
          server (Cloudtype) ──── Supabase Postgres (이 브랜드 전용)
           │  │  │                Redis (BullMQ·캐시·OTP)
           │  │  └─ S3 호환 스토리지 (사진·계약서 PDF·게시물 미디어)
           │  └──── 외부 API: Meta(IG·Threads), Google Calendar, Solapi, 카카오 로컬
           │
           └─ 작업 처리기(JobWorker): 로그인이 필요한 사이트 수집·입력 (Playwright, 4단계)
                키움POS·오케이포스·제때·네이버 스마트플레이스·카카오채널·오픈업
                외부 계정 비밀번호는 DB 에 암호화 저장(7.4)

  (나중) 더비서 control ←→ server /ops API, 상태 보고, 운영자 SSO
```

| 구성 | 역할 | 기술 |
|---|---|---|
| server | API, 권한, 스케줄(루틴), 수집기 작업 배정, 외부 API 호출 | NestJS 11, Prisma 7, BullMQ, socket.io |
| admin | 본사 콘솔 | Next.js 16 (App Router), 기존 본사앱 UI (`packages/ui`) |
| portal | 점주 포털 | Next.js 16, 기존 UI, 모바일 우선 |
| server 작업 처리기 | 로그인이 필요한 사이트 수집·입력, 오래 걸리는 일 | server 와 같은 코드. 처음엔 API 서버 안에서, 브라우저 수집이 붙으면 별도 worker 서비스로 |
| ios / aos | WebView 셸, 푸시 | Swift / Kotlin (baby-rang 구조) |

### 원칙
1. **외부로 나가는 행동은 전부 승인함을 거친다.** 게시물 발행, 리뷰·댓글 답글, 제때 발주 입력, 문자·알림톡 발송. 루틴 설정에서 "자동 승인"을 켠 종류만 예외.
2. **수집·입력은 server 가 한다 (2026-12-14 결정, 맥미니 없음).** 외부 계정 비밀번호는 서버 DB 에 암호화해 두고 작업 처리기만 푼다(7.4). 기존 점주 동의서는 "본사 업무용 컴퓨터에서만"이라고 약속했으므로 **점주 계정을 쓰기 전에 동의서 문구를 바꿔 다시 동의를 받는다.**
3. **외부가 원본인 데이터는 집계만 저장한다.** POS는 일·시간대·메뉴별 집계, 리뷰·댓글은 본문과 답글 상태까지만.
4. **AI는 Claude 하나만 쓴다(7.5).** 2026-12-17부터 맥미니에서 브랜드 구독으로 로그인한 Claude Code 가 서버의 AI 작업 대기열을 가져가 처리한다(`AI_VIA=local`). 서버가 Claude API 를 직접 부르는 길은 예비로 남긴다.
5. **서버와 DB는 외부 서비스를 쓴다.** server(작업 처리기 포함)는 Cloudtype, DB는 Supabase, admin·portal·homepage는 Vercel.
6. **화면은 기존 본사앱 UI를 그대로 쓴다.** 기존 CSS·아이콘·테마(밝게·어둡게·자동)를 `packages/ui`로 옮겨 admin·portal이 같이 쓴다. 새 디자인 시스템(shadcn 등)은 쓰지 않는다.

---

## 2. 사용자·인증·권한

### 2.1 사용자 종류
| 종류 | 누구 | 로그인 | 들어가는 곳 |
|---|---|---|---|
| `OPERATOR` | 더비서 운영자 (우리) | 이메일+비밀번호, 나중에 control SSO | admin (전체 + 운영 메뉴) |
| `HQ` | 대표, 본사 직원 | 이메일+비밀번호 | admin (권한 메뉴만) |
| `OWNER` | 가맹점주, 직영점 점장 | 아이디 + 비밀번호 (본사가 발급) | portal (연결된 매장만) |

- 점주 한 명이 매장 여러 개를 가질 수 있다(`StoreMember`).
- 본사가 점주마다 아이디(`username`, 영문 소문자 4~20자)와 비밀번호를 만들어 준다. 기존 점주앱의 매장 선택 + PIN 6자리는 쓰지 않는다(2026-12-14 폐지, `pinHash` 삭제). 5회 틀리면 10분 잠금.
- 계정이 없거나 비밀번호를 잊으면 로그인 화면에서 매장·이름·휴대폰 번호로 계정 요청(`AccountRequest`) → 본사가 아이디·임시 비밀번호 발급 → 점주가 포털에서 비밀번호 변경. 앱에서는 refresh 토큰으로 로그인 유지.

### 2.2 토큰
- access JWT 15분, refresh 토큰 30일(회전, DB에 해시 저장, 기기별).
- 웹: 화면(vercel.app)과 server 주소가 달라서 admin·portal 의 `/api/*` 중계(BFF, `packages/web`)가 토큰을 자기 주소의 httpOnly 쿠키에 두고 server 에는 Authorization 헤더로 넘긴다. 브라우저 자바스크립트는 토큰을 볼 수 없다. 앱 WebView도 같은 쿠키를 쓴다.
- 갱신 토큰은 한 번 쓰면 바뀐다. 이미 쓴 토큰이 다시 오면 도난으로 보고 그 사용자의 로그인을 모두 끊는다.
- 서명 링크 등에 쓰는 휴대폰 인증번호: 6자리, 3분, Redis 저장, 번호당 하루 10회 제한.

### 2.3 본사 권한
`HQ` 사용자는 역할(`ADMIN` | `STAFF`) + 메뉴별 권한(`NONE` | `READ` | `WRITE`).
- `ADMIN`: 모든 메뉴 WRITE, 계정·권한 관리, 승인 가능.
- `STAFF`: 메뉴마다 지정. 예) 물류 담당 = 발주 WRITE, 매장 READ, 나머지 NONE.
- 승인 권한은 메뉴 WRITE와 별도 플래그(`canApprove`).

메뉴 키: `dash sales acct logi contract area mkt cal brief open sv notice comp conn approvals routines settings`

### 2.4 점주 권한
- 자기 매장(StoreMember) 데이터만. 서버 가드에서 `storeId` 범위를 강제한다.
- 할 수 있는 일: 발주 작성·취소(마감 전), 공지 확인·동의, 계약 서명, 매출·정산 조회, 점검 결과 조회, 요청 보내기.

---

## 3. 데이터 설계

Supabase Postgres 하나, Prisma 멀티 파일 스키마. 금액은 원 단위 `Int`, 시각은 `timestamptz`, 날짜는 `@db.Date`.
ID는 `String @id @default(uuid(7))`. 아래는 필드 설계이며 관계·인덱스는 구현 때 붙인다.

### 3.1 `platform.prisma`
```prisma
enum UserKind { OPERATOR HQ OWNER }
enum HqRole   { ADMIN STAFF }
enum Access   { NONE READ WRITE }

model User {
  id          String   @id @default(uuid(7))
  kind        UserKind
  name        String
  email       String?  @unique          // HQ·OPERATOR
  password    String?                   // argon2 해시
  phoneEnc    String?                   // 암호화 (baby-rang 방식)
  phoneHash   String?  @unique          // 로그인 조회용
  hqRole      HqRole?
  canApprove  Boolean  @default(false)
  active      Boolean  @default(true)
  lastLoginAt DateTime?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model MenuPermission { userId String; menu String; access Access   @@id([userId, menu]) }
model StoreMember    { userId String; storeId String; role String @default("owner") @@id([userId, storeId]) }

model RefreshToken {
  id String @id @default(uuid(7)); userId String; tokenHash String @unique
  device String?; expiresAt DateTime; revokedAt DateTime?; createdAt DateTime @default(now())
}

model AuditLog {              // 누가 무엇을 바꿨나. 운영자 행동 포함
  id String @id @default(uuid(7)); userId String?; actorKind UserKind?
  action String               // "store.update", "approval.approve" …
  target String?; targetId String?; diff Json?; ip String?; createdAt DateTime @default(now())
}

enum ApprovalStatus { PENDING APPROVED REJECTED EXPIRED EXECUTED FAILED }
model Approval {              // 외부로 나가는 행동 대기열
  id String @id @default(uuid(7))
  kind     String             // post.publish, review.reply, comment.reply, jette.order, message.send
  title    String
  payload  Json               // 실행에 필요한 데이터 (편집 가능)
  refType  String?; refId String?
  storeId  String?
  status   ApprovalStatus @default(PENDING)
  requestedBy String?         // userId 또는 "routine:<key>"
  decidedBy String?; decidedAt DateTime?; reason String?
  executeAt DateTime?         // 예약 실행 (예: 게시 시각)
  result   Json?; error String?
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}

model Notification {          // 앱 내 알림함
  id String @id @default(uuid(7)); userId String; kind String; title String; body String?
  link String?; readAt DateTime?; createdAt DateTime @default(now())
}
model PushDevice { id String @id @default(uuid(7)); userId String; platform String; token String @unique; updatedAt DateTime @updatedAt }

model FileObject {
  id String @id @default(uuid(7)); key String @unique; name String; mime String; size Int
  width Int?; height Int?; uploadedBy String?; createdAt DateTime @default(now())
}

model Setting { key String @id; value Json; updatedAt DateTime @updatedAt; updatedBy String? }

model ExternalAccount {       // 외부 계정 "연결 정보". 비밀번호 없음
  id String @id @default(uuid(7))
  kind     String             // naver_place, jette, kiwoom_pos, okpos, kakao_channel, instagram, threads, openub
  scope    String             // "hq" 또는 storeId
  username String?            // 화면 표시용 (일부 가림)
  secret   String?            // 비밀번호 (서버 키로 암호화, 응답·로그에 안 나감)
  status   String             // connected, login_failed, expired, revoked, not_set
  message  String?; checkedAt DateTime?
  consentNoticeId String?     // 동의서 공지 (점주 계정일 때 필수)
  oauth    Json?              // Meta 등 공식 API 토큰 (서버 키로 암호화)
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
  @@unique([kind, scope])
}
```

**설정 키(`Setting`)**: `order.cutoffHour`(15), `order.ownerNotice`, `royalty.dueDay`(5), `direct.margin`(37), `reply.tone`, `post.autoApprove`(false), `review.autoReply`(false), `hq.phone`, `links`(홈페이지·메일·캘린더·시트), `message.templates`(서명 요청·서명 완료·발주 알림톡 템플릿 ID), `message.sender`(발신번호·카카오 채널 ID).

### 3.2 `franchise.prisma`
```prisma
enum StoreType   { DIRECT FRANCHISE }          // 직영, 가맹
enum StoreStatus { PREPARING OPEN CLOSED }     // 오픈준비, 운영, 폐업
enum RoyaltyType { RATE FIXED NONE }           // 정률, 정액, 없음

model Store {
  id String @id @default(uuid(7))
  code         String  @unique                 // 기존 s1~s11 유지
  name         String                          // "경기광주점"
  type         StoreType
  status       StoreStatus
  closeNote    String?
  address      String?; lat Float?; lng Float?
  phone        String?
  hours        String?                         // "매일 11:30-22:00 (브레이크 15:00-17:00)"
  closedDays   Int[]                           // 정기 휴무 요일 0=일 (오창 [0], 구리갈매·진사리 [1])
  links        Json?                           // place, insta, threads, blog, kakao
  ownerName    String?; ownerPhoneEnc String?; ownerEmail String?
  contractStart DateTime? @db.Date; contractEnd DateTime? @db.Date
  royaltyType  RoyaltyType @default(NONE)
  royaltyValue Decimal?                        // 2.2 (%) 또는 정액(원)
  royaltySource String?                        // "계약서"
  posVendor    String?                         // kiwoom, okpos
  posStoreId   String?
  areaId       String?
  note         String?
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}

enum ProductCategory { REQUIRED SUPPLY }       // 구입강제, 부재료
model Product {
  id String @id @default(uuid(7))
  name String; unit String                     // "쭈꾸미 (L, 2L)", "5.4kg 1박스"
  category ProductCategory
  price Int                                    // 공급가(부가세 포함 여부는 vatIncluded)
  vatIncluded Boolean @default(true)
  cost Int?; costEstimated Boolean @default(false)
  supplier String?; jetteCode String?
  active Boolean @default(true); sort Int @default(0); note String?
}

enum OrderSource { JETTE DIRECT }               // 제때에서 수집 / 점주 포털 입력
enum OrderStatus { DRAFT SUBMITTED CONFIRMED CANCELED }   // 기존 "저장"=DRAFT, "확정"=CONFIRMED
enum OrderType   { NORMAL RETURN }              // 일반주문, 거래처주문반품
model Order {
  id String @id @default(uuid(7))
  no String?                                   // 제때 주문번호 "M0000010638289"
  source OrderSource; type OrderType @default(NORMAL)
  storeId String
  orderDate DateTime @db.Date; deliveryDate DateTime? @db.Date
  status OrderStatus
  supply Int; vat Int; total Int               // 기존 total / vat / gross
  qty Int; outQty Int?
  createdBy String?                            // userId 또는 "jette"
  jetteSyncedAt DateTime?                      // DIRECT 주문이 제때에 입력된 시각
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
  @@unique([source, no])
}
model OrderItem {
  id String @id @default(uuid(7)); orderId String; productId String?
  name String; category String?; unit String?; qty Int; price Int; amount Int
}

enum BillingKind   { ROYALTY SUPPLY ETC }
enum BillingStatus { DRAFT ISSUED PAID PARTIAL CANCELED OVERDUE }
model Billing {                                // 청구서. 번호 "R2611-001"
  id String @id @default(uuid(7)); no String @unique
  kind BillingKind; storeId String; period String   // "2026-10"
  amount Int; issuedAt DateTime? @db.Date; dueAt DateTime? @db.Date
  status BillingStatus @default(DRAFT); memo String?
  basis Json?                                  // 계산 근거 {sales: 41300000, rate: 2.2}
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}
model BillingItem { id String @id @default(uuid(7)); billingId String; name String; amount Int }
model Payment     { id String @id @default(uuid(7)); billingId String; amount Int; paidAt DateTime @db.Date; method String?; memo String?; confirmedBy String? }

enum ContractStatus { DRAFT SENT SIGNED EXPIRED CANCELED }
model Contract {
  id String @id @default(uuid(7)); storeId String?; leadId String?
  kind String                                  // 가맹계약, 갱신, 부속합의 …
  title String; fileId String?                 // 원본 PDF
  startsAt DateTime? @db.Date; endsAt DateTime? @db.Date
  status ContractStatus @default(DRAFT)
  signedFileId String?; signedAt DateTime?; hash String?   // 서명본 PDF와 SHA-256
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}
model ContractSigner {
  id String @id @default(uuid(7)); contractId String; name String; phoneEnc String
  tokenHash String @unique; sentAt DateTime?; viewedAt DateTime?; signedAt DateTime?
  signatureFileId String?; ip String?; userAgent String?
}

enum NoticeType { GENERAL CONSENT }            // 일반, 동의
model Notice {
  id String @id @default(uuid(7)); type NoticeType; title String; body String
  allStores Boolean @default(false)
  startsAt DateTime?; endsAt DateTime?
  status String @default("active"); createdBy String; createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}
model NoticeTarget { noticeId String; storeId String  @@id([noticeId, storeId]) }
model NoticeAck {
  noticeId String; storeId String; userId String
  readAt DateTime?; agreedAt DateTime?; revokedAt DateTime?; signatureFileId String?
  @@id([noticeId, storeId])
}

model OwnerRequest {                           // 점주 → 본사 요청 (동의 철회, 문의 등)
  id String @id @default(uuid(7)); storeId String; userId String
  kind String; body String; status String @default("open")
  answer String?; answeredBy String?; createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}

enum AreaStatus { TERRITORY CANDIDATE WATCH }  // 영업지역, 후보, 관심
model Area {
  id String @id @default(uuid(7)); name String; status AreaStatus
  shape Json                                   // {type: "rect"|"polygon", pts: [[lat,lng]…]}
  centerLat Float?; centerLng Float?; address String?
  color String?; tags String[]; memo String?
  research Json?                               // 오픈업 상권 매출 결과
  createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}

enum LeadStage { INQUIRY CONSULTING SITE_REVIEW CONTRACTING PREPARING OPENED DROPPED }
model Lead {                                   // 창업 문의 → 가맹 개설
  id String @id @default(uuid(7)); name String; phoneEnc String?; region String?
  budget String?; source String?; stage LeadStage @default(INQUIRY)
  areaId String?; storeId String?              // 개설되면 매장 연결
  assignee String?; memo String?; createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}
model LeadActivity { id String @id @default(uuid(7)); leadId String; kind String; body String; at DateTime; by String? }

model InspectionTemplate { id String @id @default(uuid(7)); name String; items Json; active Boolean @default(true) }
model Inspection {                             // 매장 점검 (SV)
  id String @id @default(uuid(7)); storeId String; templateId String?
  visitedAt DateTime; inspector String; score Int?
  results Json                                 // [{item, ok, note, photoIds[]}]
  summary String?; sharedAt DateTime?          // 점주에게 공개한 시각
  createdAt DateTime @default(now())
}
```

### 3.3 `sales.prisma` (POS 집계)
```prisma
model DailySales {                             // 기존 대표AI_일매출 + dayx
  storeId String; date DateTime @db.Date
  total Int; hall Int?; delivery Int?; takeout Int?; lunch Int?
  orders Int?; guests Int?
  source String                                // kiwoom, okpos, manual
  collectedAt DateTime
  @@id([storeId, date])
}
model HourlySales { storeId String; date DateTime @db.Date; hour Int; amount Int; orders Int  @@id([storeId, date, hour]) }

model MenuItem { id String @id @default(uuid(7)); name String @unique; group String; active Boolean @default(true) }
// group: 메인(쭈꾸미), 주류, 볶음밥, 사이드, 추가·사리, 음료, 배달료, 옵션(0원), 리뷰이벤트, 기타
model MenuSales {
  storeId String; date DateTime @db.Date; menuId String
  channel String                               // hall, lunch, takeout, delivery
  taste String @default("")                    // 보통맛, 매운맛, 순한맛
  qty Int; amount Int
  @@id([storeId, date, menuId, channel, taste])
}

model LiveSales {                              // 오늘 실시간 (매장당 1행, 덮어쓰기)
  storeId String @id; date DateTime @db.Date; at DateTime
  total Int; orders Int; guests Int?; hall Int?; delivery Int?; takeout Int?; lunch Int?
  openAmount Int?; openOrders Int?; tables Int?
  topMenus Json                                // [[메뉴, 수량, 금액]…]
}
```

### 3.4 `marketing.prisma`
```prisma
model SocialAccount {                          // 우리가 운영하는 채널
  id String @id @default(uuid(7))
  platform String                              // instagram, threads, naver_place, kakao_channel, blog
  handle String                                // ggagdugi.official
  name String                                  // "본사 공식 (본점 · 박달점)"
  storeIds String[]                            // 이 계정이 대표하는 매장
  externalAccountId String?
  active Boolean @default(true)
}
model SocialMetricDaily {                      // 기존 kkMkt.hist
  accountId String?; storeId String?; date DateTime @db.Date
  metrics Json                                 // {followers, posts, likes, comments, visitorReviews, blogReviews, rating, kakaoFriends …}
  @@unique([accountId, storeId, date])
}

enum PostStatus { DRAFT PENDING_APPROVAL SCHEDULED PUBLISHING DONE PARTIAL FAILED CANCELED }
model Post {
  id String @id @default(uuid(7)); title String
  body String                                  // 기본 문구 (base)
  tags String?
  channels String[]                            // ig, reel, story, th
  scheduledAt DateTime?; status PostStatus @default(DRAFT)
  approvalId String?; createdBy String; createdAt DateTime @default(now()); updatedAt DateTime @updatedAt
}
model PostMedia  { id String @id @default(uuid(7)); postId String; fileId String; slot String; sort Int }   // slot: feed, reel, story, th
model PostTarget {                             // 계정별 문구와 결과
  id String @id @default(uuid(7)); postId String; accountId String; channel String
  caption String; status String @default("pending")
  externalId String?; url String?; error String?; publishedAt DateTime?
}

model Review {                                 // 네이버 플레이스 등 리뷰
  id String @id @default(uuid(7)); storeId String; source String  // naver_place
  externalId String                            // nid
  author String?; rating Int?; body String; visitedAt DateTime? @db.Date; writtenAt DateTime?
  replyBody String?; repliedAt DateTime?; replyStatus String @default("none")  // none, drafting, pending, posted, failed
  firstSeenAt DateTime @default(now())
  @@unique([source, externalId])
}
model Comment {                                // 우리 IG·Threads 게시물에 달린 댓글
  id String @id @default(uuid(7)); accountId String; channel String   // ig, th
  postExternalId String; externalId String; author String?; body String; writtenAt DateTime
  url String?; replyBody String?; repliedAt DateTime?; replyStatus String @default("none")
  needsHq Boolean @default(false)              // 모르는 사실 질문 → 본사 확인 필요
  @@unique([channel, externalId])
}

model CompetitorScan {                         // 기존 compNear
  id String @id @default(uuid(7)); storeId String; radius Int; scanned Int; at DateTime
  places Json                                  // [{name, category, distance, address, menuCount, direct}]
}
```

### 3.5 `automation.prisma`
```prisma
model Routine {                                // 정의는 코드, 여기는 운영 상태
  key String @id                               // "pos.daily-sales"
  enabled Boolean @default(true)
  schedule String?                             // 코드 기본값 덮어쓰기 (cron)
  options Json?                                // 간격, 대상 매장, 자동 승인 여부 …
  lastRunAt DateTime?; lastStatus String?
}
model RoutineRun {
  id String @id @default(uuid(7)); routineKey String; trigger String   // cron, manual, event
  startedAt DateTime; finishedAt DateTime?; status String               // running, ok, partial, failed, skipped
  summary Json?; error String?
}

model Job {                                    // 서버 작업 대기열 (7장)
  id String @id @default(uuid(7))
  kind String                                  // 7.2 표
  scope String?                                // storeId 또는 "hq"
  params Json
  dedupeKey String? @unique                    // 같은 작업 중복 방지
  priority Int @default(5)
  status JobStatus @default(QUEUED)            // QUEUED LEASED RUNNING DONE FAILED CANCELED
  worker String?; leaseUntil DateTime?; attempts Int @default(0); maxAttempts Int @default(3)
  runAfter DateTime @default(now())
  result Json?; error String?; artifacts String[]   // 실패 스크린샷 fileId
  routineRunId String?; approvalId String?
  createdAt DateTime @default(now()); startedAt DateTime?; finishedAt DateTime?
}
```

---

## 4. API (server)

REST, 접두어 `/api/v1`. 응답은 `packages/shared`의 zod 스키마로 검증·타입 공유. 목록은 `?cursor&limit`.

| 모듈 | 주요 엔드포인트 |
|---|---|
| auth | `POST /auth/login` (이메일) · `POST /auth/otp/request` · `POST /auth/otp/verify` (점주) · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/sso` (운영자, 나중) |
| users | `GET/POST/PATCH /users` · `PUT /users/:id/permissions` · `PUT /users/:id/stores` |
| stores | `GET/POST/PATCH /stores` · `GET /stores/:id/summary` |
| products | `GET/POST/PATCH /products` |
| orders | `GET /orders?storeId&from&to&status` · `POST /orders` (점주) · `PATCH /orders/:id` · `POST /orders/:id/submit` · `POST /orders/:id/cancel` · `POST /orders/:id/confirm` (본사) · `GET /orders/cutoff` |
| billing | `GET /billings` · `POST /billings/generate?period=` (로열티 일괄 생성) · `PATCH /billings/:id` · `POST /billings/:id/issue` · `POST /billings/:id/payments` · `GET /ledger?period=` |
| contracts | `GET/POST/PATCH /contracts` · `POST /contracts/:id/send` · 공개: `GET /sign/:token` · `POST /sign/:token` |
| notices | `GET/POST/PATCH /notices` · `GET /notices/:id/acks` · `POST /notices/:id/ack` (점주) · `POST /notices/:id/remind` |
| requests | `GET/POST /requests` · `PATCH /requests/:id` |
| areas | `GET/POST/PATCH/DELETE /areas` · `POST /areas/:id/research` (오픈업 조사 작업 생성) |
| leads | `GET/POST/PATCH /leads` · `POST /leads/:id/activities` |
| inspections | `GET/POST /inspections` · `GET/POST /inspection-templates` · `POST /inspections/:id/share` |
| sales | `GET /sales/daily?storeId&from&to` · `GET /sales/hourly` · `GET /sales/menu` · `GET /sales/live` · `POST /sales/daily` (수기 입력) |
| marketing | `GET/POST/PATCH /posts` · `POST /posts/:id/request-approval` · `GET /reviews?replyStatus` · `POST /reviews/:id/reply` · `GET /comments` · `POST /comments/:id/reply` · `GET /social/metrics` |
| competitors | `GET /competitors?storeId` · `POST /competitors/scan` |
| calendar | `GET /calendar/events?from&to` · `POST /calendar/events` |
| connections | `GET /connections` · `POST /connections/:kind/:scope/credential` (7.4) · `POST /connections/:id/check` · `DELETE /connections/:id` · Meta OAuth `GET /connections/meta/start`, `/callback` |
| approvals | `GET /approvals?status` · `PATCH /approvals/:id` (payload 수정) · `POST /approvals/:id/approve` · `POST /approvals/:id/reject` |
| routines | `GET /routines` · `PATCH /routines/:key` · `POST /routines/:key/run` · `GET /routines/:key/runs` |
| dashboard | `GET /dashboard` · `GET /briefing/today` |
| files | `POST /files/presign` · `POST /files/complete` |
| settings | `GET/PATCH /settings` |
| notifications | `GET /notifications` · `POST /notifications/read` · `POST /push/devices` |
| ops | 9장 |

실시간: socket.io 네임스페이스 `/live` — `sales.live`, `approval.created`, `order.updated`, `job.failed`.

---

## 5. 화면

### 5.1 admin (본사)
| 메뉴 | 화면 |
|---|---|
| 대시보드 | 오늘 실시간 매출(매장별 카드), 어제 대비, 발주 마감까지 남은 시간·미제출 매장, 승인 대기 수, 새 리뷰·댓글, 수집 실패 |
| 매출 | 기간·매장 필터 일매출 표·그래프, 채널(홀·배달·포장·점심) 비중, 시간대 히트맵, 메뉴 판매 순위(그룹·맛), 휴무일 표시 |
| 회계 | 월별 로열티 청구 생성(매출 × 2.2%, 계산 근거 표시) → 검토 → 발행, 입금 확인, 미납, 월 매출 현황, 직영 손익(매출·원가·마진 37%) |
| 물류·발주 | 오늘 발주 현황(매장 × 품목), 마감 15:00 카운트다운, 점주 발주 → 확정 → 제때 입력 상태, 기간 조회, 품목 관리 |
| 계약 | 매장별 계약 목록·만료 임박, 새 계약(PDF 업로드) → 서명 요청 발송 → 진행 상태 |
| 상권 | 지도에 매장 핀·영업지역·후보·관심 영역 그리기(사각형·다각형), 영역별 메모·오픈업 조사 결과 |
| 마케팅 | 게시물 달력, 작성(기본 문구 → 계정별 문구, 채널 선택, 미디어, 예약 시각) → 승인 요청, 수신함(리뷰·댓글 통합, 매장 필터, 답글 작성 → 승인), 채널 지표 추이 |
| 캘린더 | 본사 일정(Google 캘린더) 월·주 보기 |
| 브리핑 | 오늘 아침 요약: 어제 매출·순위, 발주, 리뷰, 미납, 계약 만료, 실패한 작업 |
| 가맹 개설 | 리드 칸반(문의 → 상담 → 입지 검토 → 계약 → 오픈 준비 → 오픈), 상담 기록 |
| 매장 점검 | 점검표 작성(모바일), 사진, 점수, 이력, 점주에게 공개 |
| 공지 | 공지·동의서 작성, 대상 매장, 확인·동의 현황, 미확인 매장 다시 알림 |
| 경쟁·배달 | 매장 반경 800m 경쟁점 목록·거리, 스캔 이력 |
| 연결 | 외부 계정별 연결 상태(본사·매장), 비밀번호 등록·변경, 연결 확인, Meta 연결 |
| 승인함 | 대기 목록(종류·매장 필터), 내용 수정 후 승인·반려, 실행 결과 |
| 루틴 | 루틴 목록(켜기·끄기·다음 실행), 실행 이력, 실패 로그와 스크린샷, 수동 실행 |
| 설정 | 계정·권한, 발주 마감·안내 문구, 로열티 납부일, 문자 발신 정보, 링크 |

### 5.2 portal (점주)
하단 탭: **홈 · 발주 · 매출 · 소식 · 더보기**
- 홈: 오늘 매출, 발주 마감 안내, 확인할 공지·서명, 미납 청구
- 발주: 품목 선택(구입강제 먼저) → 수량 → 제출, 마감 전 수정·취소, 내역
- 매출: 일·월 매출, 채널 비중
- 소식: 공지 확인·동의, 계약 서명
- 더보기: 정산 내역, 점검 결과, 요청 보내기, 계정 연결 동의 관리, 로그아웃

---

## 6. 업무 규칙

### 6.1 발주
- 마감: 매일 `order.cutoffHour`(15시). 마감 전 주문은 다음 날 배송, 점주가 마감 전까지 수정·취소 가능.
- 흐름: 점주 포털 작성(DRAFT) → 제출(SUBMITTED) → 마감 시각에 일괄 확정(CONFIRMED) → **제때 입력 승인 요청** → 승인되면 작업 처리기가 제때에 입력 → `jetteSyncedAt` 기록.
- 제때에서 직접 들어온 주문은 `JETTE_ORDERS` 수집으로 `source=JETTE`로 들어온다. DIRECT 주문과 같은 건은 주문번호로 연결.
- 휴무일(`closedDays`) 매장은 마감 알림에서 제외.

### 6.2 로열티
- 매월 1일 루틴이 전월 매출(`DailySales` 합계)로 가맹점별 청구서 초안 생성: `매출 × royaltyValue%`, 1원 단위 버림.
- 본사가 검토 후 발행 → 점주 포털·알림톡 안내 → 납부일(`royalty.dueDay`) 지나면 `OVERDUE`.
- 계산 근거(`basis`)를 청구서에 저장해 나중에 매출이 수정돼도 발행분은 변하지 않는다.

### 6.3 계약 서명
- 본사가 PDF 업로드 → 서명자 지정 → 알림톡으로 서명 링크(토큰, 7일 유효) 발송.
- 서명 페이지: 휴대폰 인증 → 문서 보기 → 서명 그리기 → 서명본 PDF 생성(서명 이미지 + 일시·IP 페이지 추가) → SHA-256 저장 → 완료 알림톡.

### 6.4 동의서 공지
- `CONSENT` 공지는 동의 기록(일시·서명)을 남긴다. 외부 계정 사용 동의는 이 공지와 연결해, **동의하지 않은 매장 계정은 작업 처리기가 쓰지 않는다.**
- 점주가 요청으로 철회하면 그 매장의 연결 정보와 암호화된 비밀번호를 바로 지운다.

---

## 7. 작업 처리기 (수집·입력, server)

2026-12-14 결정: 맥미니 없이 server 가 직접 처리한다.

### 7.1 동작
- 시간이 걸리거나 밖과 주고받는 일은 `Job` 으로 만들고, 작업 처리기(`server/src/jobs/job-worker.ts`)가 가져가 처리한다.
- 작업은 리스(5분) 방식. 실행 중 1분마다 연장하고, 처리기가 죽어 리스가 끝나면 다시 대기열로 돌린다. 최대 3회, 1·4·9분 간격으로 재시도. 같은 작업은 `dedupeKey` 로 한 번만 만든다.
- 처음에는 API 서버 안에서 같이 돈다(동시 2개, `JOB_CONCURRENCY`).
- 브라우저 수집(Playwright, 4단계)이 붙으면 Chromium 때문에 메모리가 1GB 이상 필요하다. 그때 **같은 이미지로 Cloudtype 서비스를 하나 더 띄워 `node dist/worker` 로 실행**하고 API 서버에는 `JOB_WORKER=off` 를 넣는다. 코드는 그대로다.
- 사이트·계정별 브라우저 세션(쿠키)은 DB 에 암호화해 두고 재사용한다. 만료되면 저장된 비밀번호로 다시 로그인한다.
- 실패하면 스크린샷을 남기고, 같은 작업이 3번 실패하면 본사에 알림을 보낸다.
- 클라우드 서버 IP 에서 로그인하면 사이트가 추가 인증(문자·캡차)을 요구할 수 있다. 이 경우 자동으로 넘기지 않고 실패로 남겨 본사가 확인하게 한다.

### 7.2 작업 종류
| kind | 대상 | 방식 | 결과 저장 | 외부 쓰기 |
|---|---|---|---|---|
| `pos.live` | 키움POS·오케이포스 매장별 | 브라우저 | LiveSales, HourlySales | - |
| `pos.daily` | 매장별 전일 | 브라우저 | DailySales, MenuSales, HourlySales | - |
| `jette.orders` | 제때 (8~18시) | 브라우저, 읽기 | Order(JETTE) | - |
| `jette.submit` | 제때 | 브라우저, 입력 | Order.jetteSyncedAt | 승인 필요 |
| `naver.reviews` | 스마트플레이스 매장별 | 브라우저 | Review (새 것만) | - |
| `naver.review-reply` | 스마트플레이스 | 브라우저, 입력 | Review.replyStatus | 승인 필요 |
| `naver.place-stats` | 플레이스 지표 | 브라우저 | SocialMetricDaily | - |
| `kakao.channel-stats` | 카카오채널 관리자센터 | 브라우저 | SocialMetricDaily | - |
| `openub.area` | 오픈업 상권 매출 | 브라우저 | Area.research | - |
| `account.check` | 모든 연결 계정 | 로그인 확인 | ExternalAccount.status | - |

공식 API로 되는 것은 브라우저를 쓰지 않고 바로 호출한다: Instagram·Threads 게시·지표·댓글·답글(Meta Graph API), Google Calendar, 경쟁점 검색(카카오 로컬 API 반경 검색), Solapi.

### 7.4 외부 계정 비밀번호
- 본사가 admin `연동` 화면에서 입력하면 server 가 `encryptField`(AES-256-GCM, `DATA_ENCRYPTION_KEY`)로 암호화해 `ExternalAccount.secret` 에 둔다.
- 비밀번호는 응답·로그·감사로그에 절대 내보내지 않는다. 화면에는 아이디(일부 가림)와 연결 상태만 보인다.
- 작업 처리기만 로그인할 때 풀어서 쓴다.
- 점주 계정은 바뀐 동의서에 동의한 매장만 쓴다. 동의를 철회하면 바로 지운다.
- Meta OAuth 토큰처럼 공식 API 토큰은 `ExternalAccount.oauth` 에 같은 방식으로 암호화해 둔다.

### 7.5 AI 실행 (Claude, 2026-12-17 결정: 맥미니 구독 AI)
- **기본은 맥미니 구독 AI(`AI_VIA=local`).** 쓴 만큼 내는 API 대신 브랜드 구독으로 비용을 고정한다. 서버는 Claude 를 부르지 않고, 할 일을 작업 대기열에 `ai.*` 작업으로 쌓는다.
  - `ai.chat`(AI 비서 대화) · `ai.text`(게시물 AI 글쓰기처럼 한 번 묻고 답 받기, 화면은 55초까지 기다림: 콘솔 /api 중계가 60초에 끊는다) · `ai.consult`(깍두기 상담, 첨부 포함) · `ai.office`(AI 본사 업무 지시). 처리 순서도 이 순서다(priority).
  - 맥미니의 로컬 AI 작업자(`the-besir-collector` 의 `pnpm ai`)가 1~3초마다 `POST /api/v1/collector/ai/lease` 로 가져간다. 그리고 **브랜드 구독으로 로그인한 Claude Code**(`claude -p`)로 처리해 `ai/jobs/:id/done` 으로 답을 돌려준다. 키는 수집기와 같은 `COLLECTOR_TOKEN`. 규격은 `the-besir-collector/docs/CONTRACT.md` 'AI 작업'.
  - 본사 데이터는 작업자가 `ai/jobs/:id/tool` 로 묻는다. 서버가 **그 일을 시킨 계정의 메뉴 권한으로** AI 비서 도구(`server/src/chat/chat.tools.ts`)를 실행한다. 발주 · 일정 제안은 대화 줄에 바로 남아 승인 대기로 간다. 업무 지시에서는 제안 도구를 빼고 읽는 도구만 쓴다.
  - 서버 코드: `server/src/ai/local-ai.service.ts`(대기열 · 작업 종류별 처리) · `local-ai.controller.ts`. 각 기능(chat · consult · AiService)이 자기 일 종류를 등록한다.
  - 화면은 그대로다. 대화 · 상담은 원래도 '쓰는 중'으로 저장하고 몇 초마다 다시 읽는다.
  - 맥미니가 꺼져 있으면 대화는 5분(상담 10분) 뒤 '끊겼어요'로 바뀌고, 글쓰기는 55초 뒤 '맥미니 AI 가 답하지 않았어요'를 띄운다. 구독 한도에 걸리면 작업자가 10분 쉬고, 그동안 대화는 실패로 알린다.
  - 사용량은 `AiUsage`(executor `local`, 모델 · 토큰)에 그대로 남는다.
  - 브랜드마다 서버 1 : 구독 1 : 맥미니(또는 맥 사용자 계정) 1. 구독은 구독자 본인 사용이 기준이라, 점주 대화까지 열기 전에 Anthropic 약관을 확인한다.
- **서버 AI 작업자(2026-12-21, `AI_VIA=local` 이고 `CLAUDE_CODE_OAUTH_TOKEN` 이 있으면 돈다).** 맥미니 작업자와 같은 일을 서버 안에서 한다(`server/src/ai/server-ai.runner.ts`). 같은 대기열에서 일을 빌려 가 이미지에 깔린 Claude Code(`claude -p`)로 처리하고, 구독 로그인은 `CLAUDE_CODE_OAUTH_TOKEN`(맥에서 `claude setup-token`). 본사 데이터 도구는 작업마다 띄우는 `server/bin/ai-mcp-proxy.mjs` 가 작업자 창구(127.0.0.1, 띄울 때마다 바뀌는 비밀값)로 넘긴다. Claude Code 에는 PATH · HOME · 토큰만 넘기고 서버 비밀값은 넘기지 않는다. 맥미니 작업자와 같이 켜도 겹치지 않는다(대기열이 하나씩 빌려 줌). 사용 기록은 맥미니와 같이 executor `local`, 작업자 이름은 `server-<호스트>-ai`.
- `AI_VIA` 를 비우면 예전처럼 server 의 `AiService` · `ClaudeClient` 가 Claude API 를 직접 부른다(예비 경로). 인증은 브랜드 Claude Console 조직의 API 키(`ANTHROPIC_API_KEY`). 모델은 `AI_MODEL`(기본 claude-opus-5-5) · 대화만 `AI_CHAT_MODEL`.
- 구독 로그인 토큰(`claude setup-token`, `CLAUDE_CODE_OAUTH_TOKEN`)을 **클라우드 서버**에 넣어 부르는 방식은 쓰지 않는다. 구독 AI 는 브랜드 맥미니에서만 돈다.
- 7.6 의 MCP 커넥터(브랜드가 자기 Claude 앱에 붙여 쓰기)는 쓰지 않는다. 같은 도구를 로컬 AI 작업자가 쓴다.
- **목소리(읽어주기·받아쓰기)만 예외.** Claude 에는 음성 기능이 없어서 Gemini 또는 OpenAI 를 쓴다(기존 본사앱도 목소리는 Gemini).
  - 화면은 공급자를 모른다. 읽어주기 팝업(`admin/src/app/(console)/_dash/voice.tsx`)은 `POST /tts` 에서 WAV 만 받는다.
  - 서버 `TtsService` 가 `TTS_PROVIDER`(gemini | openai)로 공급자를 고른다. 비우면 키가 있는 쪽(Gemini 먼저). 공급자 코드는 `server/src/ai/tts.providers.ts`.
  - 목소리는 기존 본사앱 이름(Autonoe 등)으로 받고 공급자마다 가까운 목소리로 바꾼다. 키가 없거나 실패하면 기기 목소리로 읽는다.
  - **깍두기 호출 (2026-12-17)**: "깍두기야" 하고 부르면 큐브 화면이 뜨고 "네, 대표님!" → 명령 듣기 → AI 비서 대화(`POST ai/chat`, 위 `ai.chat`)로 보내 답을 기다려 읽어 준다. 발주 · 일정처럼 승인 대기로 온 답은 "네"면 `ai/chat/:id/run`, "아니"면 지운다. 인사 · 감사 · "닫아" · "다시 말해 줘"는 AI 를 부르지 않는다. 화면 코드 `admin/src/components/wake.tsx` · 규칙 `admin/src/lib/wake-rules.ts`(호출어 판정 · 잡담) · 녹음 `admin/src/lib/wake-audio.ts`.
    - 받아쓰기: 크롬 · 엣지 · 안드로이드 크롬은 브라우저 받아쓰기(무료). 아이폰 · 앱 안 · 파이어폭스는 말소리 구간만 녹음해(16kHz WAV, 호출 대기 5.5초 · 명령 20초까지) `POST /ai/stt`(`server/src/ai/stt.service.ts`, Gemini `GEMINI_STT_MODEL` 기본 gemini-2.5-flash, 같은 `GEMINI_API_KEY`)로 보낸다. 이 경우 호출을 켜 두면 말소리가 날 때마다 받아쓰기를 한 번 부르므로 Gemini 사용량이 는다.
    - 화면 위치는 기존 본사앱과 같다: 오른쪽 아래 떠 있는 버튼(누르면 깍두기 상담, 🎙 은 바로 말하기, 켜져 있으면 '“깍두기” 대기 중'), AI 비서 머리의 켜기/끄기 스위치와 상태 문구, AI 비서 탭 대화 · 승인 대기 · 음성 설정(목소리 · 속도 · 밝은 톤 · 대답 빠르게/AI 목소리 · 음성 보정 사전 · 최근 음성 인식 기록), 모바일 하단바 가운데 깍두기 구슬(홈 · 매출 · 구슬 · 발주 · 더보기, 승인함은 더보기로), 홈 질문창 🎙 · 구슬은 AI 비서로 가서 바로 말하기, AI 비서 입력창 🎙 은 받아 적어 보내기, 깍두기 상담 입력창 🎙. 켜고 끄기 · 음성 설정 · 보정 사전 · 기록은 기기마다(localStorage `kk.wake` · `kk.voiceFix` · `kk.voiceLog`).
    - 앱: iOS 는 웹뷰 마이크 요청을 앱 주소에만 허용(`requestMediaCapturePermissionFor`), Android 는 `RECORD_AUDIO` 와 `onPermissionRequest`(앱 주소 · 마이크만). 둘 다 다음 앱 빌드부터.
    - 음성 기록 (2026-12-17, `VoiceLog`, `server/src/voice`): 화면이 호출어로 부름(wake) · 버튼으로 부름(tap) · 명령(cmd) · 입력창 받아쓰기(dictate) · 못 들음(empty) · "잘못 불렀어 · 닫아"(close) · "다시 말해 줘"(again) · 사람이 고침(fix, 정답과 글자 오류율) · 인식률 시험(test)을 받아쓰기 방식(sr · stt) · 기기(`deviceTag`)와 함께 모아 `POST ai/voice-log` 로 보낸다(3초 · 20개마다, 화면을 떠날 때 keepalive). `GET ai/voice-log/summary?days=` 는 기기 · 방식별 실사용 비율과 시험 묶음별 정답률 · 글자 오류율, `GET ai/voice-log?days=` 는 내보내기. 대표 · 운영자는 모든 계정, 그 밖에는 내 기록만.
    - 인식률 시험: AI 비서 › 음성 설정 아래 '인식률 시험'. 문장 목록(기본 20줄, "깍두기야"만 있는 줄은 호출 시험)을 차례로 읽으면 받아 적은 말을 채점한다. 정답 = 띄어쓰기 · 문장부호를 빼고 보정 사전을 거친 말이 문장과 같음, 글자 오류율(CER) = 편집 거리 ÷ 문장 글자 수(원문 · 보정 뒤). 브라우저 받아쓰기가 되는 기기는 '서버 Gemini 로 고정'으로 두 방식을 비교한다. 결과는 CSV 와 서버 '시험 기록'(`admin/(console)/ai/voice-test.tsx` · `voice-stats.tsx`, 채점 `admin/src/lib/voice-metrics.ts`).
    - 앱 밖에서 부르기 (2026-12-17): 안드로이드 본사 앱은 음성 설정에서 켜면 앱이 꺼져 있어도 "깍두기야"를 듣는다(포그라운드 서비스, 알림창에 늘 표시, Porcupine 또는 휴대폰 안 음성 인식, `aos/README.md`). 아이폰 본사 앱은 시리 · 제어 센터 · 잠금 화면 · 동작 버튼의 '깍두기 부르기'(`ios/README.md`). 둘 다 앱을 열어 `window.kkWakeNow()` 또는 `/ai?voice=1`(WakeLayer 가 주소를 지우고 바로 듣는다)로 이어진다. 웹 ↔ 안드로이드는 `bridge.js` 의 `kkWakeApp(action)` · `__kkWakeState` · 'kk-wake' 이벤트, 화면은 `ai/voice-app.tsx`.
    - 내 목소리 등록 (2026-12-17, `admin/src/lib/kws.ts` · `ai/voice-enroll.tsx`): 녹음 + 서버 받아쓰기로 듣는 곳(아이폰 · 앱 안)에서 음성 설정 › "깍두기야" 5번 녹음 → 소리 모양(MFCC 12, 평균 · 분산 맞춤)을 이 기기 localStorage(`kk.wakeTpl`)에 견본으로 둔다(녹음이 정말 "깍두기야"인지 서버 받아쓰기로 확인, 서로 너무 다른 녹음은 뺌). 깍두기 대기가 말소리 구간을 잡으면 앞부분을 견본과 DTW(시작 고정 · 끝 자유, 길이 세 가지)로 비교해 거리 ≤ 기준이면 바로 부른 것(뒤에 명령이 이어졌으면 그 부분만 받아쓰기), 기준의 2.2배까지는 서버 받아쓰기로 확인(맞으면 그 소리를 배워 최근 4개까지 견본에 더함), 그보다 멀면 서버로 보내지 않는다. 기준 = 견본끼리 거리 평균 + 1.5 표준편차 × 알아듣는 정도(1.25 · 1.08 · 0.92). 기록은 raw 에 '내 목소리 거리 / 기준'. 앱에서는 깍두기 대기를 한 번도 끈 적이 없으면 켜진 것으로 본다.
    - 기존 앱에서 아직 안 옮긴 것: 내 목소리 호출어 등록(KWS), 기기 안 Whisper, Cloudflare 빠른 대답(edgeTurn), 화면 맥락 기반 즉답(wkTurn).

### 7.6 AI 연결 (MCP 커넥터, 2026-12-16 · 쓰지 않음)
> 2026-12-17: 쓰지 않는다. AI 는 7.5 의 맥미니 구독 AI 로 돈다. 아래는 코드에 남아 있는 커넥터 설명이다.

- 브랜드가 자기 Claude · ChatGPT 계정(구독)에 `안성깍두기 본사` 커넥터를 붙인다. 커넥터 주소는 `${MCP_URL}/mcp`. 대화는 그 AI 앱에서, 브랜드 구독으로 돈다. 서버는 AI 를 부르지 않는다.
  - 서버에 구독 로그인 토큰을 넣어 대신 부르는 방식은 쓰지 않는다(7.5). 이 방식은 브랜드가 자기 AI 앱에서 직접 쓰는 것이다.
- 서버가 OAuth 인가 서버를 겸한다(`server/src/mcp`, MCP SDK `mcpAuthRouter`): 동적 등록(`/register`) → `/authorize` 가 서버 로그인 화면 → 본사 계정(이메일 + 비밀번호, 점주 불가)으로 로그인(`/oauth/login`) → 코드(5분, 한 번) → `/token`(PKCE). 접근 토큰 1시간, 연결(갱신 토큰) 90일 · 쓸 때마다 바꿈.
  - 토큰은 `JWT_SECRET + ':mcp'` 로 서명해 콘솔 API 에는 못 쓴다. 로그인 잠금은 콘솔과 같은 `ThrottleService`(`mcp:<이메일>`). 연결하면 감사 기록 `mcp.connect`.
  - OAuth 오류 문구는 영어(헤더 `WWW-Authenticate` 에 한글 불가).
- `/mcp` 는 상태 없는 Streamable HTTP(POST 만). 요청마다 로그인 계정으로 도구를 만들고, 도구마다 콘솔과 같은 메뉴 권한(READ · WRITE)을 확인한다.
- 도구: `stores_list` · `dashboard_summary` · `briefing_data` · `sales_daily|monthly|days|hourly|menu|live` · `reviews_inbox` · `marketing_summary` · `approvals_list` · `office_feed` · `office_work` · `office_report` · `office_answer` · `note_save` · `notes_list`.
  - 바깥으로 나가는 일(게시 · 답글 · 문자)은 도구로 열지 않는다. 지금처럼 승인함을 거친다.
- 화면
  - 대시보드 '깍두기에게 물어보세요' · 추천 질문 · 상담 버튼: Claude(`claude.ai/new?q=`) 또는 ChatGPT(`chatgpt.com/?q=`, admin `NEXT_PUBLIC_AI_APP=chatgpt`)를 질문과 함께 연다.
  - AI 본사(/office) 업무 지시 · 코멘트 → `OfficeTask` · `OfficeComment`. AI 가 `office_work` 로 가져가 `office_report` 로 상태 · 결과를 남기면 오피스 화면에 보인다(QUEUED→queued, RUNNING→working, REVIEW→check, DONE→done). 첨부파일은 아직 없다.
  - 오늘의 브리핑: AI 가 `note_save` 로 남긴 요약(`AiNote`, brief.day · brief.month)을 맨 위 카드로 보여 준다. 없으면 'AI에게 부탁하기'.
  - 연동 화면 'AI 연결': 커넥터 주소 복사, 내 계정으로 연결된 AI 목록 · 끊기.
- 한계: 아무도 AI 앱을 열지 않으면 아무 일도 일어나지 않는다. 매일 아침 자동 브리핑은 AI 앱의 예약 작업(예: Claude 예약 작업)으로 '브리핑 써서 남겨줘'를 돌린다.
- 켜는 법: server 에 `MCP_URL`(이 서버의 바깥 https 주소)을 넣는다. 없으면 꺼진다.
- 2026-12-16 결정: 지금은 쓰지 않는다. 화면(질문창이 AI 앱 열기 · 브리핑 AI 요약 · 연동 화면 AI 연결 카드)은 admin `NEXT_PUBLIC_AI_CONNECT=on` 일 때만 보인다(기본 꺼짐, 질문창은 '준비 중'). 업무 지시 · 코멘트는 그대로 서버에 남는다.

## 8. 루틴

루틴 정의는 각 기능 모듈이 `RoutinesService.define({ key, label, desc, schedule, run })` 으로 붙인다(`server/src/routines`). DB의 `Routine`은 켜기·끄기, 일정 덮어쓰기만 가진다.
- 1분마다 cron 식(한국 시간)을 확인한다. 실행 기록 id 를 `키@예정 시각`으로 써서 서버가 여러 대여도 한 번만 돈다. 30분 안에 놓친 실행은 한 번 따라잡는다.
- 작업 처리기가 도는 프로세스에서만 돈다(`JOB_WORKER` 가 off 가 아닌 곳). `ROUTINES=off` 로 모두 끈다.
- 실패로 바뀌면 본사 관리자에게 알림(계속 실패해도 한 번). 본사 콘솔 › 루틴에서 켜고 끄기 · 일정 · 지금 실행 · 실행 기록.
- 2026-12-15 구현: `pos.daily`, `pos.live`, `jette.orders`, `contract.expiry`, `housekeeping.cleanup`. 아래 표의 나머지는 기능이 붙을 때 더한다.

```ts
defineRoutine({
  key: 'pos.daily-sales',
  schedule: '0 6 * * *',
  steps: [
    forEachStore({ where: { status: 'OPEN' }, skipClosedDay: true }),
    job('pos.daily', ({ store, date }) => ({ storeId: store.id, date: yesterday(date) })),
    notifyOnFailure('hq'),
  ],
})
```

| key | 일정 | 내용 | 기존 |
|---|---|---|---|
| `pos.live` | 08~24시, 키움 10분·오케이포스 20분 | 오늘 매출 갱신 | ① |
| `pos.daily-sales` | 06:00, 09:00 재시도(빠진 매장만) | 전일 매출·메뉴·시간대 확정 | ④ |
| `jette.orders` | 08~18시 30분마다 | 제때 주문 수집 | ① |
| `order.cutoff` | 매일 14:00 알림, 15:00 확정 | 미제출 매장 알림, 마감 확정, 제때 입력 승인 요청 | 신규 |
| `reviews.collect` | 2시간마다 | 새 리뷰 수집 → 수신함 | ①③ |
| `social.comments` | 11:30·14:00·16:00·20:00 | IG·Threads 새 댓글 수집 → 수신함 | ⑨ |
| `social.metrics` | 매일 23:30 | 팔로워·리뷰 수·평점 일 지표 | ① |
| `posts.publish` | 1분마다 | 승인된 예약 게시물 발행 (기본 10:30 · 16:50). 예약 시각에 모든 매장 계정을 5곳씩 동시에 바로 올린다. '승인하고 올리기'를 누른 본사 사용자가 승인자(감사 기록) | ⑧ |
| `sns.collect` | 1시간마다 | 인스타(본사 페이스북 토큰) · 스레드(계정별 토큰) 숫자 · 최근 게시물 · 새 댓글 수집 | ⑧ |
| `approvals.execute` | 1분마다 | 승인된 외부 행동 실행 | 신규 |
| `briefing.morning` | 07:30 | 어제 매출(지난주 같은 요일 대비 · 1위 · 최하) · 리뷰 · 승인 대기를 정해진 문장으로 본사 푸시 + 알림함(AI 없음, 받는 사람은 브리핑 메뉴 권한자, 링크 /brief) | ⑤⑥ |
| `report.evening` | 21:00 | 오늘 실시간 매출(POS) · 지난주 같은 요일 대비 · 오늘 리뷰 · 승인 대기 푸시(AI 없음) | ⑩⑪ |
| `report.weekly` | 월 10:30 | 지난주(월~일) 매출 · 그 전 주 대비 · 10% 넘게 오르내린 매장 · 리뷰 푸시(AI 없음). 발주는 PHASE2=on 일 때만 문장에 들어감 | ⑫ |
| `royalty.generate` | 매월 1일 07:00 | 로열티 청구서 초안 | 신규 |
| `billing.overdue` | 매일 09:00 | 미납 표시·알림 | 신규 |
| `contracts.expiry` | 매일 09:00 | 만료 60·30·7일 전 알림 | 신규 |
| `accounts.check` | 매일 07:00 | 외부 계정 로그인 확인 | 신규 |
| `competitors.scan` | 매월 1일 | 매장별 반경 800m 경쟁점 | comp |

빠진 것: ② 화면 지시(2차), ⑦ 타깃 탐색·팔로우·좋아요(제외).

브리핑·리포트 문장은 템플릿이다. 예) `어제 전체 매출 {total}원, 전주 같은 요일보다 {diff}%. 1위 {top.store} {top.amount}원.`

---

## 9. 더비서 control 연동 (나중을 위한 준비)

| | 내용 |
|---|---|
| 상태 보고 | `CONTROL_URL`이 있으면 5분마다 `POST {control}/v1/reports`: 버전, DB·Redis 상태, 루틴 최근 결과, 작업 대기열 상태, 매장 수, 사용량(문자·알림톡·AI). 없으면 꺼짐 |
| 운영 API | `/ops/v1/health`, `/ops/v1/summary`, `POST /ops/v1/routines/:key/(enable|disable|run)`, `POST /ops/v1/jobs/:id/retry`. control 서비스 토큰으로 인증 |
| 운영자 SSO | control이 서명한 1분짜리 티켓 → `POST /auth/sso` → OPERATOR 세션. 모든 행동은 감사로그에 운영자로 남는다 |

요청·응답 타입은 `packages/shared/ops`에 정의해 다른 브랜드가 그대로 쓴다.

---

## 10. 보안

- 개인정보: 휴대폰 번호는 암호화 + 조회용 해시(baby-rang과 같은 방식). 화면에서는 가운데 가림.
- 외부 계정 비밀번호: 서버 DB 에 암호화, 응답·로그에 안 나감(7.4).
- 서버 비밀 값(JWT 키, 마스터 키, Meta 앱 시크릿 등)은 환경변수. 코드·로그에 남기지 않는다.
- 감사로그: 로그인, 권한 변경, 승인·반려, 청구 발행, 계약 발송, 연결 변경, 운영자 행동.
- 점주 데이터 범위 가드: 모든 점주 API에 `storeId ∈ 내 매장` 검사. e2e 테스트로 고정.
- 서명 링크·SSO 티켓은 해시만 저장, 1회용.

---

## 11. 환경변수 (키 이름만)

설정은 직접 해 주셔야 한다(Cloudtype·Vercel).

| 앱 | 키 |
|---|---|
| server (1단계부터 필수) | `DATABASE_URL` `DIRECT_URL` `JWT_SECRET` `DATA_ENCRYPTION_KEY`(32바이트 base64) `PHONE_HASH_SECRET` `ADMIN_URL` `PORTAL_URL`. 필수 값이 없으면 서버가 뜨지 않는다(`src/common/env.ts`) |
| server (단계별 추가) | `REDIS_URL` `S3_ENDPOINT` `S3_BUCKET` `S3_ACCESS_KEY` `S3_SECRET_KEY` `SOLAPI_API_KEY` `SOLAPI_API_SECRET` `META_APP_ID` `META_APP_SECRET` `GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET` `NAVER_MAP_CLIENT_ID` `NAVER_MAP_CLIENT_SECRET`(주소 → 좌표, NCP 지오코딩) `NAVER_HUB_CLIENT_ID` `NAVER_HUB_CLIENT_SECRET`(매장 이름 → 좌표, NAVER API HUB 지역 검색) `NAVER_SEARCH_CLIENT_ID` `NAVER_SEARCH_CLIENT_SECRET`(예전 개발자센터 키, 2027-06-30 까지) `KAKAO_REST_API_KEY`(대안 · 주변 경쟁점, 카카오맵 사용 설정 필요) `FCM_SERVICE_ACCOUNT` `APNS_KEY` `JOB_WORKER` `JOB_CONCURRENCY` `AI_MODEL` `ANTHROPIC_API_KEY` `TTS_PROVIDER` `GEMINI_API_KEY` `GEMINI_STT_MODEL`(선택, 호출 받아쓰기) `OPENAI_API_KEY` `CONTROL_URL`(선택) `CONTROL_PUBLIC_KEY`(선택) |
| admin | `API_URL` (server 주소. 브라우저가 아니라 admin 의 /api 중계가 쓴다) |
| portal | `API_URL` |

---

## 12. 기존 데이터 이전

| 기존 | 새 모델 | 비고 |
|---|---|---|
| doc.stores (s1~s11) | Store (code 유지) | 로열티 `{정률, 2.2}` → RATE 2.2 |
| doc.products | Product | 구입강제→REQUIRED, 부재료→SUPPLY |
| kkOrders (제때) | Order(JETTE), OrderItem | 저장→DRAFT, 확정→CONFIRMED |
| 시트 대표AI_일매출 (+백업) | DailySales | 2023-08부터, 단위 만원 → 원 |
| 시트 대표AI_일별상세 (dayx) | DailySales 채널 분리, MenuSales(TOP) | |
| 시트 대표AI_시간대매출 | HourlySales | |
| 시트 메뉴판매_데이터 (kkMenu) | MenuItem, MenuSales | 월 단위 → 월 1일자로 넣고 `granularity` 표시 필요 시 컬럼 추가 |
| doc.billing, royaltyPaid | Billing, Payment | |
| kkNotices | Notice, NoticeTarget, NoticeAck | |
| doc.areas | Area | pts·shape 그대로 |
| doc.reviews, kkMkt.reviews | Review | nid → externalId |
| kkMkt.igComments | Comment | |
| kkMkt.hist | SocialMetricDaily | |
| kkPosts | Post, PostMedia, PostTarget | |
| kkMkt.acct, creds | ExternalAccount | 비밀번호는 옮기지 않고 다시 등록 |
| doc.compNear | CompetitorScan | |
| doc.settings | Setting | |
| doc.leads, consult, sv | Lead, Inspection | 데모에는 비어 있음, 실데이터 확인 |
| 시트 매뉴얼류 (01~05, 03-x) | 옮기지 않음 | 2차 AI 참고 자료 후보 |

이전 스크립트: `server/scripts/migrate-legacy.ts` — doc JSON 내보내기와 시트 CSV를 읽어 넣는다. 매장 code 기준으로 연결하고, 두 번 돌려도 같은 결과(upsert).

---

## 13. 결정 필요

| 항목 | 기본안 |
|---|---|
| 도메인 | 기존 anseongkkakdugi.com 하위 (app., owner., api.) |
| 점주 발주를 제때에 넣는 방식 | 마감 후 일괄 승인 → 작업 처리기가 제때에 입력 (동의서 문구 갱신 필요) |
| 앱 | 더비서 앱 하나, 역할별로 admin·portal |
| 지도 | Leaflet + OSM 타일 (기존과 동일). 네이버 지도 필요하면 키 발급 |
| 문자·알림톡 | Solapi (기존 설정 항목과 동일) |
| 점주 로그인 | 아이디 + 비밀번호 (본사 발급, 기존 PIN 폐지) |

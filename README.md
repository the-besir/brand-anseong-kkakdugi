# brand-anseong-kkakdugi
안성깍두기 프랜차이즈

더비서(the-besir)의 안성깍두기 전용 레포. 기획은 `docs/PLAN.md`, 설계는 `docs/DESIGN.md`.

| 폴더 | 내용 | 로컬 포트 | 배포 |
|---|---|---|---|
| `server` | NestJS + Prisma API | 14080 | Cloudtype (`server/Dockerfile`, 빌드 컨텍스트는 레포 루트) |
| `admin` | 본사 콘솔 (Next.js) | 14001 | Vercel |
| `portal` | 점주 포털 (Next.js) | 14000 | Vercel |
| `packages/shared` | 공용 타입·상수 | | |
| `packages/ui` | 기존 본사앱·점주앱 UI (CSS·아이콘·테마) | | |
| `packages/web` | admin·portal 공용 /api 중계(BFF)·로그인 사용자 | | |
| `ios`, `aos` | WebView 앱 두 개: 안성깍두기 본사(admin) · 점주(portal) | | App Store · Google Play (`docs/RELEASE.md`) |
| `app-bridge` | iOS · Android 가 같이 쓰는 웹뷰 스크립트 (파일 받기 · 인쇄 · 테마) | | |

DB는 Supabase(Postgres)를 쓴다.

## 시작
```bash
nvm use            # Node 22
pnpm install
cp server/.env.example server/.env   # DATABASE_URL 등 채우기
pnpm db:generate
pnpm db:migrate    # 마이그레이션 적용
pnpm --filter server db:seed-stores      # 매장 11곳 (기존 s1~s11)
pnpm --filter server user:create-admin   # 대표 계정 (비밀번호는 화면에 안 보이게 입력)
pnpm --filter server db:seed-products    # 물류 품목 초안 (제때 발주 기록에서, 없는 품목만 추가. --dry 로 미리보기)
pnpm dev           # server + admin + portal (admin·portal 은 API_URL 로 server 를 찾는다, 기본 localhost:14080)
```

수집·입력 작업은 server 안의 작업 처리기가 처리한다(`server/src/jobs`). 브라우저 수집이 붙으면
같은 이미지로 Cloudtype 서비스를 하나 더 만들어 `node dist/worker` 로 실행하고, API 서버에는 `JOB_WORKER=off` 를 넣는다.

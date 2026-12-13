# brand-anseong-kkakdugi
안성깍두기 프랜차이즈

더비서(the-besir)의 안성깍두기 전용 레포. 기획은 `docs/PLAN.md`, 설계는 `docs/DESIGN.md`.

| 폴더 | 내용 | 로컬 포트 | 배포 |
|---|---|---|---|
| `server` | NestJS + Prisma API | 14080 | Cloudtype (`server/Dockerfile`, 빌드 컨텍스트는 레포 루트) |
| `admin` | 본사 콘솔 (Next.js) | 14001 | Vercel |
| `portal` | 점주 포털 (Next.js) | 14000 | Vercel |
| `agent` | 맥미니 실행기 (수집·입력·AI) | - | 맥미니 launchd |
| `packages/shared` | 공용 타입·상수 | | |
| `packages/ui` | 기존 본사앱 UI (CSS·아이콘·테마) | | |
| `ios`, `aos` | WebView 앱 (6단계) | | |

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
pnpm dev           # server + admin + portal (admin·portal 은 API_URL 로 server 를 찾는다, 기본 localhost:14080)
```

맥미니 실행기:
```bash
pnpm --filter server agent:create -- mac-mini   # 토큰 발급 (한 번만 보임)
cp agent/.env.example agent/.env                 # AGENT_TOKEN 넣기
pnpm dev:agent
```

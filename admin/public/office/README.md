# 안성깍두기 AI 오피스 화면 (office.anseongkkakdugi.com)

기존 `office.html` 을 `index.html` 로 옮긴 것. 본사 콘솔 상단 `AI 본사` 탭(/office)에서 이 파일을 띄운다. AI 직원들이 실제 지시받은 업무를 처리하는 모습을 보여 주는 라이브 화면이다.

- `live.js`(실제 업무 데이터)와 `office_token.js`(기록 서버 토큰)는 레포에 넣지 않는다(.gitignore). 형식은 `office_token.example.js` 참고.
- 콘솔(/office) 안에서 열면 `bridge.js` 가 기록 서버(Apps Script)로 가는 요청을 콘솔로 돌린다. 콘솔은 server `api/v1/office/feed`
  (오늘의 루틴 실행 · 맥미니 답글 · 로그인 작업 · 승인함)를 주고, 결재함의 승인 · 수정 후 승인 · 반려는 승인함 API 로 처리한다.
  업무 지시 · 코멘트 · 파일 올리기는 AI 작업 기능이 붙을 때 연결한다(지금은 '준비 중').
- 팀 이름은 index.html 의 CONFIG.teams 와 server `src/office/office-rules.ts` 가 같아야 한다.
- 기존 Cloudflare `_headers` 설정(noindex, no-cache)은 `admin/vercel.json` 의 `/office/` 헤더로 옮겼다.

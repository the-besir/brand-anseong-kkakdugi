# 안성깍두기 AI 오피스 화면 (office.anseongkkakdugi.com)

기존 `office.html` 을 `index.html` 로 옮긴 것. 본사 콘솔 상단 `AI 본사` 탭(/office)에서 이 파일을 띄운다. AI 직원들이 실제 지시받은 업무를 처리하는 모습을 보여 주는 라이브 화면이다.

- `live.js`(실제 업무 데이터)와 `office_token.js`(기록 서버 토큰)는 레포에 넣지 않는다(.gitignore). 형식은 `office_token.example.js` 참고.
- 지금 기록 서버는 Google Apps Script "안성깍두기 오피스 기록"이다. 이후 server 의 루틴 실행·수집기 작업·승인 기록을
  읽어 보여 주도록 바꾼다(AI 기능과 함께).
- 기존 Cloudflare `_headers` 설정(noindex, no-cache)은 `admin/vercel.json` 의 `/office/` 헤더로 옮겼다.

# 안성깍두기 홈페이지 (anseongkkakdugi.com)

기존 Cloudflare Pages `anseongkkakdugi` 프로젝트의 정적 사이트를 그대로 옮긴 것(2026-12-11 라이브 기준).
빌드 없이 이 폴더를 그대로 배포한다.

- 창업 문의 신청서(`#applyForm`)는 `/api/inquiry` 로 보낸다. `vercel.json` 의 rewrite 가 본사 콘솔 중계
  (`hq.anseongkkakdugi.com/api/public/inquiry`)로 넘기고, server `POST /api/v1/public/inquiry`(로그인 없음)가
  가맹 개설 리드(창업 문의 단계)를 만들고 대표에게 알림을 남긴다. 창업 형태 · 점포 · 이메일은 리드 메모, 문의 내용은 상담 기록.
  - 같은 접속 주소 10분에 5건까지, 같은 번호를 10분 안에 다시 보내면 새로 만들지 않는다. 숨은 칸(`website`)이 채워지면 버린다.
  - 병행 운영: 기존 구글 시트(Apps Script, `SHEET`)에도 같이 보낸다. 서버가 실패해도 시트에 들어가면 접수로 본다.
    본사가 가맹 개설 메뉴로 옮겨 오면 `SHEET` 전송을 지운다.
  - 이 폴더가 배포되는 곳은 landing.anseongkkakdugi.com 이다. anseongkkakdugi.com(맨 앞 주소)은 아직 기존 Cloudflare Pages 라 시트로만 간다.
- `naver*.html` 은 네이버 서치어드바이저 소유 확인 파일이라 지우면 안 된다.

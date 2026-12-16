const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

/**
 * AI 커넥터 로그인 화면 (서버가 바로 그린다. 바깥 파일을 부르지 않는다).
 * req 가 없으면 오류만 보여 준다.
 */
export function loginPage(o: {
  req?: string;
  client?: string;
  email?: string;
  error?: string;
}) {
  const client = esc(o.client ?? 'AI');
  const form = o.req
    ? `<p class="lead"><b>${client}</b> 이(가) 안성깍두기 본사 데이터에 연결하려고 해요.</p>
    <ul>
      <li>본사 계정의 메뉴 권한 안에서 매출 · 리뷰 · 대시보드 · 브리핑을 읽어요.</li>
      <li>AI 본사 업무 지시를 가져가 결과를 남기고, 브리핑 요약을 저장해요.</li>
      <li>게시 · 답글 같은 바깥으로 나가는 일은 하지 않아요. 지금처럼 승인함을 거쳐요.</li>
    </ul>
    <form method="post" action="/oauth/login" autocomplete="on">
      <input type="hidden" name="req" value="${esc(o.req)}">
      <label>이메일<input name="email" type="email" required value="${esc(o.email ?? '')}" autocomplete="username"></label>
      <label>비밀번호<input name="password" type="password" required autocomplete="current-password"></label>
      ${o.error ? `<p class="err">${esc(o.error)}</p>` : ''}
      <button type="submit" name="action" value="allow">로그인하고 연결</button>
      <button type="submit" name="action" value="deny" class="ghost" formnovalidate>연결 안 함</button>
    </form>`
    : `<p class="err">${esc(o.error ?? '잘못된 요청이에요.')}</p>`;
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>안성깍두기 본사 · AI 연결</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;background:#f5f6f8;color:#1f2430}
main{max-width:420px;margin:40px auto;padding:28px;background:#fff;border-radius:16px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
h1{font-size:20px;margin:0 0 14px}.lead{margin:0 0 10px;line-height:1.5}
ul{margin:0 0 18px;padding-left:18px;color:#5b6475;font-size:14px;line-height:1.6}
label{display:block;font-size:14px;font-weight:600;margin-bottom:12px}
input{display:block;width:100%;margin-top:6px;padding:11px 12px;border:1px solid #d6dae1;border-radius:10px;font-size:16px}
button{display:block;width:100%;margin-top:10px;padding:12px;border:0;border-radius:10px;background:#ef4a2f;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
button.ghost{background:none;color:#5b6475;font-weight:500}
.err{color:#d12f1f;font-size:14px;margin:4px 0 0}
</style></head>
<body><main><h1>안성깍두기 본사 · AI 연결</h1>${form}</main></body></html>`;
}

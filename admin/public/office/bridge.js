/*
 * 본사 콘솔 연결: 이 화면이 콘솔(/office) 안에 떠 있으면, 기존 '오피스 기록'(Apps Script) 대신
 * 콘솔이 서버(api/v1/office/feed · 승인함)에서 받아 준다. 로그인은 콘솔 로그인을 그대로 쓴다.
 * 화면 코드(index.html)는 그대로 두고, 기록 서버로 가는 fetch 만 콘솔로 돌린다.
 */
(function () {
  if (window.parent === window) return;
  var LEGACY = 'https://script.google.com/macros/s/';
  var seq = 0, waits = {};
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.office === 'me' && e.data.name) { try { localStorage.setItem('officeWho', e.data.name); } catch (err) { } return; }
    if (e.data.office !== 'reply') return;
    var w = waits[e.data.id]; if (!w) return; delete waits[e.data.id];
    w(e.data.body);
  });
  function ask(action, body) {
    return new Promise(function (res) {
      var id = ++seq; waits[id] = res;
      window.parent.postMessage({ office: 'ask', id: id, action: action, body: body }, location.origin);
      setTimeout(function () { if (waits[id]) { delete waits[id]; res({ ok: false, error: '콘솔 응답 없음' }); } }, action === 'upload' ? 180000 : 20000);
    });
  }
  // 콘솔 로그인이 곧 권한: 보기 전용 막힘을 풀고, 승인하는 사람은 로그인한 사람
  window.OFFICE_TOKEN = 'console';
  ask('me').then(function (o) { try { if (o && o.name) localStorage.setItem('officeWho', o.name); } catch (err) { } });
  var orig = window.fetch.bind(window);
  window.fetch = function (url, init) {
    var u = String(url && url.url ? url.url : url);
    if (u.indexOf(LEGACY) !== 0) return orig(url, init);
    var m = /[?&]action=([a-z]+)/.exec(u), action = m ? m[1] : 'feed', body = null;
    try { body = init && init.body ? JSON.parse(init.body) : null; } catch (err) { }
    return ask(action, body).then(function (o) {
      return new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  };
})();

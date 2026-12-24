/*
 * 앱(WebView)에서 admin · portal 페이지에 넣는 스크립트. iOS · Android 가 같이 쓴다.
 * 웹뷰에서 그대로는 안 되는 세 가지를 앱으로 넘긴다.
 *  1. 파일 받기: <a download href="blob:..."> → 앱이 파일로 저장하고 공유 시트를 연다 (CSV · GeoJSON)
 *  2. 인쇄: window.print() → 앱의 인쇄 화면 (계약서 · 공지 미리보기의 "PDF로 저장 / 인쇄")
 *  3. window.open('', '_blank') 로 연 미리보기 창의 print() 도 같은 길로 보낸다
 *  4. 화면 테마가 바뀌면 알려서 앱이 상태바 글자색을 맞춘다
 *  5. 앱처럼 보이게: 확대 · 좌우 밀림 · 끝에서 튕김 · 탭할 때 회색 번쩍임을 막는다. <html> 에 kk-app 클래스를 붙인다
 *  6. 푸시 알림: 로그인한 화면이 window.kkPush() 를 부르면 앱이 알림 권한을 묻고 기기 토큰을 받아
 *     window.__kkPushToken({ platform, token, app, sandbox }) 로 돌려준다 → 'kk-push' 이벤트 (웹이 서버에 등록)
 *  7. 깍두기 항상 듣기(안드로이드 본사 앱): window.kkWakeApp('get' | 'on' | 'off' | 'overlay' | 'model' | 'battery') → 앱이
 *     window.__kkWakeState({ supported, on, running, engine, overlay, mic, problem }) 로 돌려준다 → 'kk-wake' 이벤트
 *     앱이 "깍두기야"를 듣거나 시리 · 제어 센터로 부르면 웹의 window.kkWakeNow() 를 부른다(없으면 /ai?voice=1 로 연다)
 *  8. 휴대폰 권한(설정 › 휴대폰 권한): window.kkPerm('get' | 'request' | 'settings', name?) → 앱이
 *     window.__kkPermState({ platform, items: { notify, mic, camera, overlay, battery } }) 로 돌려준다 → 'kk-perm' 이벤트.
 *     값은 'granted'(허용) | 'ask'(앱이 물어볼 수 있음) | 'denied'(휴대폰 설정에서만 바꿀 수 있음). 앱에 없는 권한은 빠진다.
 *     request 는 물어볼 수 있으면 묻고, 이미 거절했거나 설정에서만 바뀌는 것이면 휴대폰 설정의 그 화면을 연다. settings 는 바로 설정을 연다.
 *     앱으로 돌아오면(설정에서 바꾸고 온 때) 앱이 상태를 다시 보낸다
 *  9. 휴대폰 음성 인식(받아쓰기): window.KKSpeechRecognition — 브라우저 SpeechRecognition 과 같은 모양(start · stop · abort,
 *     onresult · onerror · onend). 앱이 휴대폰 안 음성 인식(아이폰 Apple 음성 인식 · 안드로이드 음성 인식)으로 받아 적고
 *     window.__kkStt({ id, type: 'partial' | 'final' | 'error' | 'end', text, error }) 로 돌려준다. 서버 받아쓰기 대신 쓴다(무료 · 횟수 제한 없음)
 * 10. 위치 (직원 앱만, User-Agent AnseongKkakdugi/staff): window.kkLocation() → Promise<{ lat, lng, acc, mock }>. 앱이 정확한 위치를 한 번
 *     읽어 window.__kkLocation({ lat, lng, acc, mock } 또는 { error }) 로 돌려준다. 실패하면 한국어 메시지로 reject.
 *     웹뷰가 따로 위치 허용 창을 띄우지 않게 navigator.geolocation 도 같은 길로 보낸다
 * 앱에 보내는 메시지: { type: 'download', name, mime, data(base64) } | { type: 'print' } | { type: 'theme', value: 'light' | 'dark' } | { type: 'push' } | { type: 'wake', action } | { type: 'perm', action, name } | { type: 'stt', action: 'start' | 'stop' | 'cancel', id, lang, partial, continuous } | { type: 'location' }
 */
(function () {
  if (window.__kkApp) return;
  window.__kkApp = true;

  function post(m) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.kk) {
        window.webkit.messageHandlers.kk.postMessage(m);
      } else if (window.KKAndroid) {
        window.KKAndroid.postMessage(JSON.stringify(m));
      }
    } catch (e) {}
  }

  // createObjectURL 로 만든 Blob 을 기억해 둔다. 페이지가 click() 직후 revoke 해도 읽을 수 있게 한다.
  var blobs = {};
  var create = URL.createObjectURL;
  var revoke = URL.revokeObjectURL;
  URL.createObjectURL = function (o) {
    var u = create.call(URL, o);
    if (o instanceof Blob) blobs[u] = o;
    return u;
  };
  URL.revokeObjectURL = function (u) {
    setTimeout(function () {
      delete blobs[u];
      revoke.call(URL, u);
    }, 60000);
  };

  function save(name, blob) {
    var r = new FileReader();
    r.onload = function () {
      var s = String(r.result);
      post({ type: 'download', name: name, mime: blob.type || 'application/octet-stream', data: s.slice(s.indexOf(',') + 1) });
    };
    r.readAsDataURL(blob);
  }

  function download(a) {
    if (!a || !a.hasAttribute('download')) return false;
    var href = a.href || '';
    var name = a.getAttribute('download') || 'download';
    if (blobs[href]) {
      save(name, blobs[href]);
      return true;
    }
    if (href.indexOf('data:') === 0 || href.indexOf('blob:') === 0) {
      fetch(href)
        .then(function (r) {
          return r.blob();
        })
        .then(function (b) {
          save(name, b);
        });
      return true;
    }
    return false;
  }

  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!download(this)) click.call(this);
  };
  document.addEventListener(
    'click',
    function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
      if (a && download(a)) e.preventDefault();
    },
    true,
  );

  // 6. 푸시 알림
  window.kkPush = function () {
    post({ type: 'push' });
  };
  window.__kkPushToken = function (t) {
    window.__kkPushLast = t;
    try {
      window.dispatchEvent(new CustomEvent('kk-push', { detail: t }));
    } catch (e) {}
  };

  // 7. 깍두기 항상 듣기
  window.kkWakeApp = function (action) {
    post({ type: 'wake', action: action || 'get' });
  };
  window.__kkWakeState = function (s) {
    window.__kkWakeLast = s;
    try {
      window.dispatchEvent(new CustomEvent('kk-wake', { detail: s }));
    } catch (e) {}
  };

  // 8. 휴대폰 권한
  window.kkPerm = function (action, name) {
    post({ type: 'perm', action: action || 'get', name: name || '' });
  };
  window.__kkPermState = function (s) {
    window.__kkPermLast = s;
    try {
      window.dispatchEvent(new CustomEvent('kk-perm', { detail: s }));
    } catch (e) {}
  };

  // 9. 휴대폰 음성 인식 (한 번에 하나)
  var sttSeq = 0;
  var sttCur = null;
  function KKRec() {
    this.lang = 'ko-KR';
    this.continuous = false;
    this.interimResults = true;
    this.maxAlternatives = 1;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    this._id = 0;
    this._done = true;
  }
  KKRec.prototype.start = function () {
    if (sttCur && sttCur !== this) sttCur.abort();
    sttCur = this;
    this._id = ++sttSeq;
    this._done = false;
    post({ type: 'stt', action: 'start', id: this._id, lang: this.lang || 'ko-KR', partial: !!this.interimResults, continuous: !!this.continuous });
  };
  KKRec.prototype.stop = function () {
    if (sttCur === this && !this._done) post({ type: 'stt', action: 'stop', id: this._id });
  };
  KKRec.prototype.abort = function () {
    if (sttCur !== this || this._done) return;
    post({ type: 'stt', action: 'cancel', id: this._id });
    this._finish();
  };
  KKRec.prototype._finish = function () {
    if (this._done) return;
    this._done = true;
    if (sttCur === this) sttCur = null;
    var r = this;
    setTimeout(function () {
      if (r.onend) r.onend();
    }, 0);
  };
  window.__kkStt = function (m) {
    var r = sttCur;
    if (!r || !m || m.id !== r._id) return;
    if (m.type === 'partial' || m.type === 'final') {
      var res = [{ transcript: m.text || '', confidence: 1 }];
      res.isFinal = m.type === 'final';
      if (r.onresult) r.onresult({ resultIndex: 0, results: [res] });
    } else if (m.type === 'error') {
      if (r.onerror) r.onerror({ error: m.error || 'aborted' });
    } else if (m.type === 'end') {
      r._finish();
    }
  };
  window.KKSpeechRecognition = KKRec;

  // 10. 위치 (직원 앱만)
  if (/AnseongKkakdugi\/staff /.test(navigator.userAgent)) {
    var locWait = [];
    var locTimer = 0;
    window.kkLocation = function () {
      return new Promise(function (ok, no) {
        locWait.push({ ok: ok, no: no });
        // 읽는 중이면 그 결과를 같이 받는다
        if (locWait.length > 1) return;
        // 앱이 답이 없을 때 버튼이 멈춰 있지 않게 (권한 창에 답하는 시간을 넣어 넉넉히)
        locTimer = setTimeout(function () {
          window.__kkLocation({ error: '위치를 찾는 데 시간이 오래 걸려요. 창가나 밖에서 다시 해 주세요' });
        }, 90000);
        post({ type: 'location' });
      });
    };
    window.__kkLocation = function (r) {
      var waiting = locWait;
      locWait = [];
      clearTimeout(locTimer);
      waiting.forEach(function (p) {
        if (r && !r.error) p.ok({ lat: r.lat, lng: r.lng, acc: r.acc, mock: !!r.mock });
        else p.no(new Error((r && r.error) || '위치를 찾지 못했어요. 위치(GPS)가 켜져 있는지 확인해 주세요'));
      });
    };
    if (navigator.geolocation) {
      var geo = function (ok, no) {
        window.kkLocation().then(
          function (f) {
            ok({ coords: { latitude: f.lat, longitude: f.lng, accuracy: f.acc }, timestamp: Date.now() });
          },
          function (e) {
            if (no) no({ code: 2, message: e.message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
          },
        );
      };
      navigator.geolocation.getCurrentPosition = geo;
      navigator.geolocation.watchPosition = function (ok, no) {
        geo(ok, no);
        return 0;
      };
    }
  }

  function print() {
    post({ type: 'print' });
  }
  window.print = print;

  // 화면 테마(밝게 · 어둡게)를 앱에 알려 상태바 글자색을 맞춘다
  var theme = '';
  function sendTheme() {
    var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    if (t !== theme) post({ type: 'theme', value: (theme = t) });
  }
  sendTheme();
  new MutationObserver(sendTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  var open = window.open;
  window.open = function (url) {
    var w = open.apply(window, arguments);
    if (w && (!url || url === 'about:blank')) {
      try {
        w.print = print;
        // 미리보기 HTML(계약서 · 공지 · 손익표)에 viewport 가 없어 iOS 가 PC 폭으로 작게 그린다. close() 때 넣어 준다
        var d = w.document;
        var close = d.close;
        d.close = function () {
          close.call(d);
          if (d.head && !d.querySelector('meta[name="viewport"]')) {
            var m = d.createElement('meta');
            m.name = 'viewport';
            m.content = 'width=device-width,initial-scale=1';
            d.head.appendChild(m);
          }
        };
      } catch (e) {}
    }
    return w;
  };

  // 5. 앱처럼 보이게
  var VIEWPORT = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
  var APP_CSS =
    // 페이지 끝에서 튕기거나 당겨지지 않게, 화면보다 넓은 요소가 있어도 페이지 전체가 좌우로 밀리지 않게
    'html,body{overscroll-behavior:none;overflow-x:clip;max-width:100%}' +
    'html{-webkit-text-size-adjust:100%;touch-action:manipulation}' +
    '*{-webkit-tap-highlight-color:transparent}' +
    'a,img{-webkit-touch-callout:none;-webkit-user-drag:none}';
  function appify() {
    var d = document;
    d.documentElement.classList.add('kk-app');
    if (!d.head) return;
    if (!d.getElementById('kk-app-css')) {
      var s = d.createElement('style');
      s.id = 'kk-app-css';
      s.textContent = APP_CSS;
      d.head.appendChild(s);
    }
    var m = d.querySelector('meta[name="viewport"]');
    if (!m) {
      m = d.createElement('meta');
      m.name = 'viewport';
      d.head.appendChild(m);
    }
    if (m.content !== VIEWPORT) m.content = VIEWPORT;
  }
  if (document.head) appify();
  document.addEventListener('DOMContentLoaded', function () {
    appify();
    // 화면 이동 때 Next.js 가 <head> 를 다시 쓰면 다시 맞춘다
    new MutationObserver(appify).observe(document.head, { childList: true });
  });
})();

'use client';

import { useRef, useState } from 'react';
import { SyncBar, igHandle, openStores, soon, today, type Store } from './common';

/* 전 매장 게시물 (기존 mktPost + pstSlotHtml + pstList). 매장별 글 만들기는 화면 안에서만 하고, 저장 · 올리기 API 는 아직 없다. */

type Slot = 'post' | 'reel' | 'story' | 'th';
interface Md {
  url: string;
  type: 'image' | 'video';
}
interface Target {
  key: string;
  handle: string;
  stores: Store[];
  hq: boolean;
  name: string;
}

const HQ = 'ggagdugi.official';
const PST_LOC: Record<string, [string, string[]]> = {
  본점: ['안성', ['아양동', '안성시내']],
  경기광주점: ['경기광주', ['역동', '광주역']],
  오창점: ['오창', ['오창호수공원', '청주']],
  청주지웰시티점: ['청주', ['지웰시티', '복대동']],
  구리갈매점: ['갈매', ['구리', '갈매지구']],
  박달점: ['안양', ['박달동', '만안구']],
  동탄점: ['동탄', ['동탄신도시', '화성']],
  진사리점: ['공도', ['안성', '평택']],
};
const PST_BASE =
  '{지역} 오늘 점심 뭐 먹을지 고민이면 쭈꾸미 어때요 🐙\n철판에서 지글지글 볶다가 불향 올라올 때 한 입, 마지막엔 깍두기볶음밥까지 꼭이에요.\n{동네} 근처면 가볍게 들르기 좋아요.\n\n📍 {매장}\n⏰ {영업시간}';
const PST_TAGS = '#{지역}맛집 #{지역}쭈꾸미맛집 #{지역}점심맛집 #{지역}저녁맛집 #{지역}웨이팅맛집 #{지역}맘 #{지역}맘카페 #{동네}맛집 #{동네2}맛집 #안성깍두기 #쭈꾸미';
const PST_SLOT: Record<Slot, [string, string, 'image' | 'video' | 'any', number]> = {
  post: ['인스타 게시물', '사진 최대 10장 · 4:5 또는 1:1 추천', 'image', 10],
  reel: ['인스타 릴스', '세로 영상 1개 · 9:16 · 60MB까지', 'video', 1],
  story: ['인스타 스토리', '사진이나 영상 1개 · 9:16 세로 · 24시간 노출', 'any', 1],
  th: ['스레드', '사진 10장이나 영상 1개 · 비워 두면 아래 설정대로', 'any', 10],
};
const PST_VAR = {
  hook: [
    '{지역} 오늘 점심 뭐 먹을지 고민이면 쭈꾸미 어때요 🐙',
    '{지역} 퇴근길에 매콤한 거 당기는 날 있잖아요',
    '{지역}에서 쭈꾸미 생각나면 여기예요',
    '오늘 같은 날은 철판 쭈꾸미죠, {지역}',
    '{동네} 근처 사시는 분들, 저녁 메뉴 정하셨어요?',
    '{지역} 점심 메뉴 고민 끝, 오늘은 쭈꾸미요',
    '날 쌀쌀해지니까 {지역}에서 매콤한 쭈꾸미 생각나요',
    '{지역} 맘님들 오늘 저녁은 쉬어 가세요 🐙',
  ],
  body: [
    '철판에서 지글지글 볶다가 불향 올라올 때 한 입, 마지막엔 깍두기볶음밥까지 꼭이에요.',
    '쫄깃한 쭈꾸미에 매콤한 양념, 남은 양념에 볶음밥 비비면 그게 진짜예요.',
    '철판 위에서 바로 볶아 드려서 불향이 살아 있어요. 볶음밥은 안 드시면 서운해요.',
    '매운 거 잘 못 드시면 순한맛도 돼요. 아이들은 계란찜이랑 볶음밥 좋아해요.',
    '한 판 시켜서 나눠 먹고, 마무리 볶음밥까지 하면 딱 배불러요.',
  ],
  cta: ['{동네} 근처면 가볍게 들르기 좋아요.', '오늘 저녁 어때요?', '퇴근하고 한 판 하러 오세요.', '점심시간에 가볍게 들러 주세요.', '친구랑, 가족이랑 오셔도 좋아요.'],
};

const pstArea = (s?: Store) => {
  if (!s) return '안성';
  if (PST_LOC[s.name]) return PST_LOC[s.name][0];
  const c = String(s.address || '')
    .split(/\s+/)
    .find((x) => /[시군]$/.test(x) && x.length > 1);
  return c ? c.replace(/[시군]$/, '') : '안성';
};
/** 올릴 계정: 인스타 계정 기준으로 묶음 (같은 계정을 쓰는 매장은 한 번만 올림) */
function pstTargets(open: Store[]): Target[] {
  const L: Target[] = [];
  const add = (handle: string, s: Store | null) => {
    if (!handle) return;
    let t = L.find((x) => x.key === handle);
    if (!t) L.push((t = { key: handle, handle, stores: [], hq: handle === HQ, name: '' }));
    if (s) t.stores.push(s);
  };
  add(HQ, null);
  open.forEach((s) => add(igHandle(s.links?.insta), s));
  L.forEach((t) => (t.name = t.hq ? '본사 공식' + (t.stores.length ? ` (${t.stores.map((s) => s.name).join(' · ')})` : '') : t.stores.map((s) => s.name).join(' · ')));
  return L;
}
type Vars = Record<'매장' | '지역' | '동네' | '동네2' | '영업시간', string>;
function pstVars(t: Target): Vars {
  const s0 = t.hq ? t.stores.find((x) => x.name === '본점') || t.stores[0] : t.stores[0];
  const L = (s0 && PST_LOC[s0.name]) || [pstArea(s0), []];
  return {
    매장: '안성깍두기 ' + (t.hq ? '본점' : t.stores.map((x) => x.name).join(' · ')),
    지역: L[0],
    동네: L[1][0] || L[0],
    동네2: L[1][1] || '',
    영업시간: String(s0?.hours || '').trim(),
  };
}
const pstFill = (tpl: string, v: Vars) =>
  String(tpl || '')
    .replace(/\{(매장|지역|동네2|동네|영업시간)\}/g, (_m, k: keyof Vars) => v[k] || '')
    .split('\n')
    .filter((l) => !/^\s*(⏰|📍|영업시간\s*[:|]?)\s*$/.test(l))
    .join('\n')
    .replace(/#맛집(?=\s|$)/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/ {2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
const pstHash = (str: string) => {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
function pstVaried(base: string, v: Vars, key: string, i: number) {
  if (String(base).trim() !== PST_BASE.trim()) return pstFill(base, v);
  const x = pstHash(key) + i * 3;
  const pick = (a: string[], k: number) => a[(x + k) % a.length];
  return pstFill(`${pick(PST_VAR.hook, 0)}\n${pick(PST_VAR.body, 1)}\n${pick(PST_VAR.cta, 2)}\n\n📍 {매장}\n⏰ {영업시간}`, v);
}
const pstThFrom = (ig: string, v: Vars) => {
  const lines = String(ig || '')
    .split('\n')
    .filter((l) => l.trim() && !/^#/.test(l.trim()) && !/^(📍|⏰)/.test(l.trim()));
  return `${lines.slice(0, 2).join('\n')}\n${v.매장}${v.영업시간 ? ` · ${v.영업시간}` : ''}\n\n#${v.지역 || '안성'}맛집`.slice(0, 480);
};
const pstNextSlot = () => {
  const n = new Date();
  for (const [hh, mm] of [
    [10, 30],
    [16, 50],
  ]) {
    const d = new Date(n);
    d.setHours(hh, mm, 0, 0);
    if (d > n) return d;
  }
  const d = new Date(n);
  d.setDate(d.getDate() + 1);
  d.setHours(10, 30, 0, 0);
  return d;
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function PostTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const open = openStores(rows);
  const T = pstTargets(open);
  const no = open.filter((s) => !igHandle(s.links?.insta));
  const [md, setMd] = useState<Record<Slot, Md[]>>({ post: [], reel: [], story: [], th: [] });
  const [thOn, setThOn] = useState(true);
  const [thUseIg, setThUseIg] = useState(true);
  const [title, setTitle] = useState('');
  const [base, setBase] = useState(PST_BASE);
  const [tags, setTags] = useState(PST_TAGS);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [when, setWhen] = useState<'next' | 'at'>('next');
  const [whenAt, setWhenAt] = useState('');
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [thCaps, setThCaps] = useState<Record<string, string>>({});
  const baseRef = useRef<HTMLTextAreaElement>(null);

  const selT = T.filter((t) => sel[t.key]);
  const selN = selT.length;
  const chs = { ig: md.post.length > 0, reel: md.reel.length > 0, story: md.story.length > 0, th: thOn };
  const firstImg = md.post[0] || md.reel[0] || md.story[0] || md.th[0] || null;
  const nMd = md.post.length + md.reel.length + md.story.length + md.th.length;

  const pick = (k: Slot, files: FileList | null) => {
    if (!files) return;
    const max = PST_SLOT[k][3];
    const add = Array.from(files).map((f) => ({ url: URL.createObjectURL(f), type: f.type.startsWith('video') ? ('video' as const) : ('image' as const) }));
    setMd((m) => {
      const cur = m[k].concat(add);
      const v = cur.find((x) => x.type === 'video');
      return { ...m, [k]: v ? [v] : cur.slice(0, max) };
    });
  };
  const mv = (k: Slot, i: number, d: number) =>
    setMd((m) => {
      const a = m[k].slice();
      const j = i + d;
      if (j < 0 || j >= a.length) return m;
      [a[i], a[j]] = [a[j], a[i]];
      return { ...m, [k]: a };
    });
  const rm = (k: Slot, i: number) => setMd((m) => ({ ...m, [k]: m[k].filter((_, x) => x !== i) }));
  const ins = (t: string) => {
    const el = baseRef.current;
    if (!el) return;
    const a = el.selectionStart || el.value.length;
    const v = el.value.slice(0, a) + t + el.value.slice(el.selectionEnd || a);
    setBase(v);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = a + t.length;
    });
  };
  /** 기존 pstMake: 매장별로 기본 글을 동네에 맞게 바꿔 채움 */
  const make = () => {
    const c: Record<string, string> = { ...caps };
    const tc: Record<string, string> = { ...thCaps };
    selT.forEach((t, i) => {
      const v = pstVars(t);
      c[t.key] = `${pstVaried(base, v, t.key, i)}\n\n${pstFill(tags, v)}`;
      tc[t.key] = pstThFrom(c[t.key], v);
    });
    setCaps(c);
    setThCaps(tc);
  };

  const step = (n: number, t: string, d?: string) => (
    <div className="pst-h">
      <span className="pst-n">{n}</span>
      <b>{t}</b>
      {d && <span className="xs mut">{d}</span>}
    </div>
  );
  const slot = (k: Slot) => {
    const [nm, hint, kind, max] = PST_SLOT[k];
    const M = md[k];
    const canAdd = M.length < max && !M.some((m) => m.type === 'video');
    const acc =
      kind === 'image' ? 'image/jpeg,image/png,image/webp,image/heic' : kind === 'video' ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime';
    const on = k === 'th' ? thOn : M.length > 0;
    return (
      <div key={k} className={`pst-slot${on ? ' on' : ''}`}>
        <div className="row wrap" style={{ gap: 8, marginBottom: 8 }}>
          <b className="sm">{nm}</b>
          <span className="xs mut">{hint}</span>
          <span className="grow" />
          {on ? <span className="tag grn">올림</span> : <span className="tag">안 올림</span>}
        </div>
        <div className="pst-media">
          {M.map((m, i) => (
            <div key={m.url} className="pst-th">
              {m.type === 'video' ? <video src={m.url} muted playsInline /> : <img src={m.url} alt="" />}
              <span className="pst-i">{i + 1}</span>
              <div className="pst-ctl">
                {i > 0 && (
                  <button onClick={() => mv(k, i, -1)} title="앞으로">
                    ‹
                  </button>
                )}
                {i < M.length - 1 && (
                  <button onClick={() => mv(k, i, 1)} title="뒤로">
                    ›
                  </button>
                )}
                <button onClick={() => rm(k, i)} title="빼기">
                  ✕
                </button>
              </div>
            </div>
          ))}
          {canAdd && (
            <label className="pst-add">
              <input type="file" multiple={max > 1} accept={acc} onChange={(e) => (pick(k, e.target.files), (e.target.value = ''))} hidden />
              <span style={{ fontSize: 26, lineHeight: 1 }}>+</span>
              <span className="xs">{kind === 'video' ? '영상' : kind === 'image' ? '사진' : '사진 · 영상'}</span>
            </label>
          )}
        </div>
        {k === 'th' && (
          <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
            <button className={`pst-chip ${thOn ? 'on' : ''}`} onClick={() => setThOn(!thOn)}>
              스레드에도 올리기
            </button>
            {thOn && !M.length && (
              <button className={`pst-chip ${thUseIg ? 'on' : ''}`} onClick={() => setThUseIg(!thUseIg)}>
                {thUseIg ? '인스타 게시물 사진 같이 쓰기' : '글만 올리기'}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };
  const nx = pstNextSlot();

  return (
    <>
      <SyncBar />
      <div className="card pst-wrap">
        <h3 style={{ marginBottom: 4 }}>전 매장 게시물 </h3>
        <div className="xs mut" style={{ marginBottom: 14 }}>
          인스타 게시물 · 릴스 · 스토리와 스레드를 칸마다 따로 넣고, 매장 계정마다 동네에 맞춘 글로 한 번에 올려요.
        </div>
        {step(1, '올릴 것 넣기', '게시물 · 릴스 · 스토리 · 스레드 칸마다 따로 넣어요')}
        <div className="pst-slots">{(['post', 'reel', 'story', 'th'] as Slot[]).map(slot)}</div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          넣은 칸만 올라가요. 게시물 · 릴스 글은 아래 매장별 글을 같이 쓰고, 스토리는 사진 · 영상만 올라가요
        </div>
        {step(2, '글 쓰기')}
        <label className="xs mut">게시물 이름 (앱에서만 보여요)</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 12월 첫째 주 철판 쭈꾸미" style={{ width: '100%', margin: '4px 0 10px' }} />
        <label className="xs mut">기본 글 · 아래 단어를 넣으면 매장마다 자동으로 바뀌어요</label>
        <div className="row wrap" style={{ gap: 6, margin: '6px 0' }}>
          {['매장', '지역', '동네', '영업시간'].map((k) => (
            <button key={k} className="btn sm" onClick={() => ins(`{${k}}`)}>
              {`{${k}}`}
            </button>
          ))}
        </div>
        <textarea ref={baseRef} rows={7} style={{ width: '100%' }} value={base} onChange={(e) => setBase(e.target.value)} />
        <label className="xs mut" style={{ display: 'block', marginTop: 8 }}>
          해시태그
        </label>
        <input value={tags} onChange={(e) => setTags(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
        {step(3, '어느 매장에 올릴까요')}
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="sm b">매장 계정</span>
          {T.map((t) => (
            <button key={t.key} className={`pst-chip ${sel[t.key] ? 'on' : ''}`} onClick={() => setSel({ ...sel, [t.key]: !sel[t.key] })}>
              {t.name}{' '}
              <span className="xs" style={{ opacity: 0.7 }}>
                @{t.handle}
              </span>
            </button>
          ))}
          <button className="btn sm ghost" onClick={() => setSel(Object.fromEntries(T.map((t) => [t.key, selN < T.length])))}>
            {selN < T.length ? '전체 선택' : '전체 해제'}
          </button>
        </div>
        {no.length > 0 && (
          <div className="xs" style={{ marginTop: 10, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,138,61,.12)', color: '#c2410c' }}>
            인스타 계정이 아직 없는 매장: {no.map((s) => s.name).join(', ')} ·{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), onTab('acct'))} style={{ color: 'inherit', textDecoration: 'underline' }}>
              계정 · 로그인
            </a>
            에서 넣으면 여기 나타나요
          </div>
        )}
        {step(4, '언제 올릴까요')}
        <div className="row wrap" style={{ gap: 8 }}>
          <button className={`pst-chip ${when === 'next' ? 'on' : ''}`} onClick={() => setWhen('next')}>
            다음 매장 시간 ({ymd(nx) === today() ? '오늘' : '내일'} {hm(nx)})
          </button>
          <button className={`pst-chip ${when === 'at' ? 'on' : ''}`} onClick={() => setWhen('at')}>
            날짜 · 시간 정하기
          </button>
          {when === 'at' && <input type="datetime-local" value={whenAt} onChange={(e) => setWhenAt(e.target.value)} />}
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          Aside가 매일 <b>점심 전 10:30</b>, <b>저녁 전 16:50</b>에 올려요. 동네 사람들이 오늘 뭐 먹을지 고민하는 시간이에요
        </div>
        {step(5, '매장별 미리보기', '글을 눌러 바로 고칠 수 있어요')}
        <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
          <button className="btn pri" onClick={make}>
            매장별 글 만들기
          </button>
          <button className="btn" onClick={soon}>
            AI로 매장마다 새로 쓰기
          </button>
        </div>
        {selT.length ? (
          <div className="pst-pv">
            {selT.map((t) => {
              const c = caps[t.key] ?? '';
              return (
                <div key={t.key} className="pst-card">
                  <div className="pst-ch">
                    <span className="pst-av">{t.handle.slice(0, 1).toUpperCase()}</span>
                    <div>
                      <b className="sm">{t.handle}</b>
                      <div className="xs mut">{t.name}</div>
                    </div>
                  </div>
                  <div className="pst-img">
                    {firstImg ? (
                      firstImg.type === 'video' ? (
                        <video src={firstImg.url} muted playsInline />
                      ) : (
                        <img src={firstImg.url} alt="" />
                      )
                    ) : (
                      <span className="xs mut">{nMd ? `저장된 미디어 ${nMd}개` : '사진을 넣으면 보여요'}</span>
                    )}
                    {md.post.length > 1 && <span className="pst-cnt">1/{md.post.length}</span>}
                  </div>
                  <textarea rows={8} placeholder="위에서 '매장별 글 만들기'를 누르세요" value={c} onChange={(e) => setCaps({ ...caps, [t.key]: e.target.value })} />
                  <div className="xs mut" style={{ marginTop: 4 }}>
                    {c.length}자{c.length > 500 ? ' · 스레드는 500자까지만 올라가요' : ''} · 인스타{' '}
                    {['게시물', '릴스'].filter((_, x) => [chs.ig, chs.reel][x]).join(' · ') || '글 안 씀'}
                  </div>
                  {chs.th && (
                    <>
                      <label className="xs mut" style={{ display: 'block', marginTop: 8 }}>
                        스레드 글
                      </label>
                      <textarea rows={4} style={{ width: '100%' }} value={thCaps[t.key] || ''} onChange={(e) => setThCaps({ ...thCaps, [t.key]: e.target.value })} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty" style={{ padding: '18px 0' }}>
            위에서 매장 계정을 고르면 매장별 미리보기가 나와요
          </div>
        )}
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={soon}>
              임시 저장
            </button>
            <button className="btn acc" style={{ padding: '11px 20px' }} onClick={soon}>
              승인하고 올리기
            </button>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          게시물 목록{' '}
          <span className="r">
            <button className="btn sm ghost" onClick={soon}>
              새로고침
            </button>
          </span>
        </h3>
        <div className="empty">아직 만든 게시물이 없어요</div>
      </div>
      <div className="note" style={{ marginTop: 14 }}>
        승인하면 Aside가 점심 전(10:30)이나 저녁 전(16:50)에 계정을 하나씩 바꿔 가며 올리고, 인스타에는 매장 위치도 태그해서 동네 사람들에게 더 잘 보이게 하고, 올라간 글 링크를
        목록에 보여드려요. 같은 시간에 몰리지 않게 계정 사이에 몇 분씩 띄워요. 로그인이 안 된 계정은 <b>실패 · 로그인 필요</b>로 표시되니 계정 · 로그인에서 넣고{' '}
        <b>실패한 곳 다시 올리기</b>를 누르세요.
      </div>
    </>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { igHandle, openStores, today, type Store } from './common';

/* 전 매장 게시물 (기존 mktPost + pstSlotHtml + pstList).
 * 사진 · 영상은 files/upload 로 받은 주소에 브라우저가 바로 올리고(Supabase Storage), 게시물은 api/v1/mkt/posts.
 * 승인하면 서버 루틴(posts.publish)이 예약 시각에 인스타 · 스레드에 올린다. */

export type Slot = 'post' | 'reel' | 'story' | 'th';
export interface Md {
  url: string;
  type: 'image' | 'video';
  /** 저장소에 올라간 파일 id (올리는 중이면 없음) */
  fileId?: string;
}
export type PStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'SCHEDULED' | 'PUBLISHING' | 'DONE' | 'PARTIAL' | 'FAILED' | 'CANCELED';
export interface PostRow {
  id: string;
  title: string;
  body: string;
  tags: string | null;
  status: PStatus;
  scheduledAt: string | null;
  createdAt: string;
  media: { fileId: string; slot: Slot; sort: number; url: string | null; type: 'image' | 'video' }[];
  targets: { id: string; handle: string; name: string; channel: 'ig' | 'reel' | 'story' | 'th'; caption: string; status: string; url: string | null; error: string | null; publishedAt: string | null }[];
}
const P_ST: Record<PStatus, [string, string]> = {
  DRAFT: ['임시 저장', ''],
  PENDING_APPROVAL: ['승인 대기', 'yel'],
  SCHEDULED: ['예약', 'blu'],
  PUBLISHING: ['올리는 중', 'blu'],
  DONE: ['완료', 'grn'],
  PARTIAL: ['일부 실패', 'yel'],
  FAILED: ['실패', 'red'],
  CANCELED: ['취소', ''],
};
export const T_ST: Record<string, [string, string]> = {
  pending: ['대기', ''],
  publishing: ['올리는 중', 'blu'],
  posted: ['올라감', 'grn'],
  failed: ['실패', 'red'],
  canceled: ['취소', ''],
  skipped: ['건너뜀', ''],
};
export const CH_KO = { ig: '게시물', reel: '릴스', story: '스토리', th: '스레드' } as const;
export const dtKo = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '';
/** 인스타 게시물 사진 비율 맞추기: 세로 4:5 ~ 가로 1.91:1 밖이면 가운데를 잘라 맞춘다 (Meta 가 그 밖은 거절) */
export async function fitFeed(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.type === 'image/gif') return f;
  try {
    const bm = await createImageBitmap(f);
    const { width: w, height: h } = bm;
    const r = w / h;
    const to = r < 0.8 ? 0.8 : r > 1.91 ? 1.91 : 0;
    if (!to) {
      bm.close();
      return f;
    }
    const cw = to < r ? Math.round(h * to) : w;
    const ch = to < r ? h : Math.round(w / to);
    const k = Math.min(1, 1440 / cw);
    const c = document.createElement('canvas');
    c.width = Math.round(cw * k);
    c.height = Math.round(ch * k);
    c.getContext('2d')!.drawImage(bm, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height);
    bm.close();
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
    return b ? new File([b], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch {
    return f;
  }
}

/** 사진 · 영상 하나를 저장소에 올린다: 서버에서 올릴 주소를 받고 브라우저가 바로 올림 */
export async function uploadFile(f: File) {
  const r = await api<{ id: string; uploadUrl: string; url: string }>('files/upload', { body: { name: f.name, mime: f.type, size: f.size } });
  const fd = new FormData();
  fd.append('cacheControl', '3600');
  fd.append('', f);
  const up = await fetch(r.uploadUrl, { method: 'PUT', body: fd });
  if (!up.ok) throw new Error(`올리지 못했어요 (${up.status})`);
  return r;
}
export interface Target {
  key: string;
  handle: string;
  stores: Store[];
  hq: boolean;
  name: string;
}

export const HQ = 'ggagdugi.official';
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
export const PST_BASE =
  '{지역} 오늘 점심 뭐 먹을지 고민이면 쭈꾸미 어때요 🐙\n철판에서 지글지글 볶다가 불향 올라올 때 한 입, 마지막엔 깍두기볶음밥까지 꼭이에요.\n{동네} 근처면 가볍게 들르기 좋아요.\n\n📍 {매장}\n⏰ {영업시간}';
/** 인스타는 게시물 하나에 해시태그를 5개까지만 받는다 */
export const PST_TAG_MAX = 5;
export const PST_TAGS = '#{지역}맛집 #{지역}쭈꾸미맛집 #{지역}점심맛집 #{동네}맛집 #안성깍두기';
/** '#a #b' 글 → ['a', 'b'] (# 없이, 겹치는 것 빼고) */
export const pstTagList = (s: string | null | undefined): string[] => [
  ...new Set(
    String(s ?? '')
      .split(/[\s,]+/)
      .map((x) => x.replace(/^#+/, '').trim())
      .filter(Boolean),
  ),
];
/** 태그 목록 → 매장 글 끝에 붙일 '#a #b' 줄 ({지역} 같은 단어는 매장 것으로) */
export const pstTagLine = (tags: string[], v?: Vars) => {
  const line = tags.map((t) => `#${t}`).join(' ');
  return v ? pstFill(line, v) : line;
};
/** 글 안 해시태그 개수 */
export const pstTagCount = (s: string) => (String(s).match(/(^|\s)#[^\s#]+/g) ?? []).length;
export const PST_SLOT: Record<Slot, [string, string, 'image' | 'video' | 'any', number]> = {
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
  if (s.region?.trim()) return s.region.trim();
  if (PST_LOC[s.name]) return PST_LOC[s.name][0];
  const c = String(s.address || '')
    .split(/\s+/)
    .find((x) => /[시군]$/.test(x) && x.length > 1);
  return c ? c.replace(/[시군]$/, '') : '안성';
};
/** 올릴 계정: 인스타 계정 기준으로 묶음 (같은 계정을 쓰는 매장은 한 번만 올림) */
export function pstTargets(open: Store[]): Target[] {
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
export type Vars = Record<'매장' | '지역' | '동네' | '동네2' | '영업시간', string>;
export function pstVars(t: Target): Vars {
  const s0 = t.hq ? t.stores.find((x) => x.name === '본점') || t.stores[0] : t.stores[0];
  // 매장 관리에 적은 지역 · 동네가 먼저, 없으면 예전에 정해 둔 값(PST_LOC) · 주소의 시 · 군
  const old = (s0 && PST_LOC[s0.name]) || [pstArea(s0), []];
  const hoods = String(s0?.hoods ?? '')
    .split(/[,，]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const L: [string, string[]] = [s0?.region?.trim() || old[0], hoods.length ? hoods : old[1]];
  return {
    매장: '안성깍두기 ' + (t.hq ? '본점' : t.stores.map((x) => x.name).join(' · ')),
    지역: L[0],
    동네: L[1][0] || L[0],
    동네2: L[1][1] || '',
    영업시간: String(s0?.hours || '').trim(),
  };
}
export const pstFill = (tpl: string, v: Vars) =>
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
export function pstVaried(base: string, v: Vars, key: string, i: number) {
  if (String(base).trim() !== PST_BASE.trim()) return pstFill(base, v);
  const x = pstHash(key) + i * 3;
  const pick = (a: string[], k: number) => a[(x + k) % a.length];
  return pstFill(`${pick(PST_VAR.hook, 0)}\n${pick(PST_VAR.body, 1)}\n${pick(PST_VAR.cta, 2)}\n\n📍 {매장}\n⏰ {영업시간}`, v);
}
export const pstThFrom = (ig: string, v: Vars) => {
  const lines = String(ig || '')
    .split('\n')
    .filter((l) => l.trim() && !/^#/.test(l.trim()) && !/^(📍|⏰)/.test(l.trim()));
  return `${lines.slice(0, 2).join('\n')}\n${v.매장}${v.영업시간 ? ` · ${v.영업시간}` : ''}\n\n#${v.지역 || '안성'}맛집`.slice(0, 480);
};
export const pstNextSlot = () => {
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
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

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
  const [when, setWhen] = useState<'now' | 'next' | 'at'>('next');
  const [whenAt, setWhenAt] = useState('');
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [thCaps, setThCaps] = useState<Record<string, string>>({});
  const baseRef = useRef<HTMLTextAreaElement>(null);
  const [pid, setPid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(0);
  const [posts, setPosts] = useState<PostRow[] | null>(null);
  const [storage, setStorage] = useState<boolean | null>(null);
  const load = useCallback(() => {
    api<PostRow[]>('mkt/posts')
      .then(setPosts)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    load();
    api<{ enabled: boolean }>('files/status')
      .then((r) => setStorage(r.enabled))
      .catch(() => setStorage(null));
  }, [load]);

  const selT = T.filter((t) => sel[t.key]);
  const selN = selT.length;
  const chs = { ig: md.post.length > 0, reel: md.reel.length > 0, story: md.story.length > 0, th: thOn };
  const firstImg = md.post[0] || md.reel[0] || md.story[0] || md.th[0] || null;
  const nMd = md.post.length + md.reel.length + md.story.length + md.th.length;

  const pick = async (k: Slot, files: File[] | null) => {
    if (!files) return;
    const max = PST_SLOT[k][3];
    // 인스타 게시물 칸은 비율을 미리 맞춘다 (미리보기도 잘린 모양으로)
    const raw = files;
    const list = k === 'post' ? await Promise.all(raw.map(fitFeed)) : raw;
    if (list.some((f, i) => f !== raw[i])) toast('인스타 게시물 비율(세로 4:5 ~ 가로 1.91:1)에 맞게 가운데를 잘랐어요');
    const add = list.map((f) => ({ url: URL.createObjectURL(f), type: f.type.startsWith('video') ? ('video' as const) : ('image' as const) }));
    setMd((m) => {
      const cur = m[k].concat(add);
      const v = cur.find((x) => x.type === 'video');
      return { ...m, [k]: v ? [v] : cur.slice(0, max) };
    });
    // 저장소에 올리고 파일 id 를 붙인다. 실패하면 칸에서 뺀다
    list.forEach((f, i) => {
      const local = add[i].url;
      setUp((n) => n + 1);
      uploadFile(f)
        .then((r) => setMd((m) => ({ ...m, [k]: m[k].map((x) => (x.url === local ? { ...x, fileId: r.id } : x)) })))
        .catch((e: Error) => {
          toast(`${f.name}: ${e.message}`);
          setMd((m) => ({ ...m, [k]: m[k].filter((x) => x.url !== local) }));
        })
        .finally(() => setUp((n) => n - 1));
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

  /** AI 로 매장마다 새로 쓰기 (서버 mkt/posts/captions → Claude) */
  const aiWrite = async () => {
    if (!selT.length) return toast('먼저 올릴 매장 계정을 골라 주세요');
    setBusy(true);
    try {
      const r = await api<Record<string, string>>('mkt/posts/captions', {
        body: { base, tags, targets: selT.map((t) => ({ key: t.key, vars: pstVars(t) })) },
      });
      const c = { ...caps };
      const tc = { ...thCaps };
      selT.forEach((t) => {
        if (!r[t.key]) return;
        const v = pstVars(t);
        c[t.key] = `${pstFill(r[t.key], v)}\n\n${pstFill(tags, v)}`;
        tc[t.key] = pstThFrom(c[t.key], v);
      });
      setCaps(c);
      setThCaps(tc);
      toast(`${Object.keys(r).length}곳 글을 새로 썼어요`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPid(null);
    setMd({ post: [], reel: [], story: [], th: [] });
    setTitle('');
    setBase(PST_BASE);
    setTags(PST_TAGS);
    setSel({});
    setCaps({});
    setThCaps({});
    setWhen('next');
    setWhenAt('');
  };
  /** 화면 → 저장 요청 */
  const dto = () => {
    const thMd = thOn && !md.th.length && thUseIg ? md.post : md.th;
    const slots: [Slot, Md[]][] = [
      ['post', md.post],
      ['reel', md.reel],
      ['story', md.story],
      ['th', thOn ? thMd : []],
    ];
    const media = slots.flatMap(([slot, M]) => M.map((m, sort) => ({ fileId: m.fileId!, slot, sort })));
    const targets = selT.flatMap((t) => {
      const base = { handle: t.handle, name: t.name, hq: t.hq, storeIds: t.stores.map((x) => x.id) };
      const L: { channel: 'ig' | 'reel' | 'story' | 'th'; caption: string }[] = [];
      if (chs.ig) L.push({ channel: 'ig', caption: caps[t.key] ?? '' });
      if (chs.reel) L.push({ channel: 'reel', caption: caps[t.key] ?? '' });
      if (chs.story) L.push({ channel: 'story', caption: '' });
      if (chs.th) L.push({ channel: 'th', caption: (thCaps[t.key] ?? '').slice(0, 500) });
      return L.map((x) => ({ ...base, ...x }));
    });
    const at = when === 'now' ? new Date() : when === 'at' && whenAt ? new Date(whenAt) : nx;
    return { title: title.trim() || `${ymd(new Date())} 게시물`, body: base, tags, scheduledAt: at.toISOString(), media, targets };
  };
  const save = async (approve: boolean) => {
    if (up > 0) return toast('사진 · 영상을 아직 올리는 중이에요. 잠시 뒤에 눌러 주세요');
    if (!selN) return toast('올릴 매장 계정을 골라 주세요');
    if (!chs.ig && !chs.reel && !chs.story && !chs.th) return toast('올릴 것을 하나 이상 넣어 주세요');
    if ((chs.ig || chs.reel) && selT.some((t) => !(caps[t.key] ?? '').trim())) return toast("'매장별 글 만들기'를 먼저 눌러 주세요");
    if (when === 'at' && !whenAt) return toast('올릴 날짜 · 시간을 정해 주세요');
    const d = dto();
    if (approve) {
      const n = new Set(d.targets.map((x) => x.handle)).size;
      if (!confirm(when === 'now' ? `${n}개 계정에 지금 바로 올릴까요?` : `${n}개 계정에 ${dtKo(d.scheduledAt)}부터 올릴까요?`)) return;
    }
    setBusy(true);
    try {
      const r = await api<PostRow>(pid ? `mkt/posts/${pid}` : 'mkt/posts', { method: pid ? 'PUT' : 'POST', body: d });
      if (approve) {
        await api(`mkt/posts/${r.id}/schedule`, { body: when === 'now' ? { now: true } : { scheduledAt: d.scheduledAt } });
        toast(when === 'now' ? '올리기 시작했어요. 잠시 뒤 목록에 링크가 보여요' : '승인했어요. 예약 시각에 차례로 올라가요');
        reset();
        if (when === 'now') [6000, 20000].forEach((ms) => setTimeout(load, ms));
      } else {
        setPid(r.id);
        toast('임시 저장했어요');
      }
      load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** 목록의 게시물을 위 작성 칸으로 불러오기 (임시 저장 · 취소된 것) */
  const edit = (p: PostRow) => {
    const M = (slot: Slot) => p.media.filter((m) => m.slot === slot && m.url).map((m) => ({ url: m.url!, type: m.type, fileId: m.fileId }));
    setPid(p.id);
    setMd({ post: M('post'), reel: M('reel'), story: M('story'), th: M('th') });
    setThOn(p.targets.some((t) => t.channel === 'th'));
    setThUseIg(false);
    setTitle(p.title);
    setBase(p.body);
    setTags(p.tags ?? '');
    const keys = new Set(p.targets.map((t) => t.handle));
    setSel(Object.fromEntries(T.filter((t) => keys.has(t.handle)).map((t) => [t.key, true])));
    setCaps(Object.fromEntries(p.targets.filter((t) => t.channel === 'ig' || t.channel === 'reel').map((t) => [t.handle, t.caption])));
    setThCaps(Object.fromEntries(p.targets.filter((t) => t.channel === 'th').map((t) => [t.handle, t.caption])));
    if (p.scheduledAt) {
      setWhen('at');
      const d = new Date(new Date(p.scheduledAt).getTime() + 9 * 3600e3).toISOString().slice(0, 16);
      setWhenAt(d);
    }
    window.scrollTo(0, 0);
  };
  const act = async (p: PostRow, a: 'cancel' | 'retry' | 'delete' | 'now') => {
    if (a === 'now' && !confirm(`"${p.title}" 게시물을 예약 시각을 기다리지 않고 지금 바로 올릴까요?`)) return;
    if (a === 'delete' && !confirm(`"${p.title}" 게시물을 지울까요? 이미 올라간 인스타 · 스레드 글은 지워지지 않아요.`)) return;
    try {
      await api(a === 'delete' ? `mkt/posts/${p.id}` : `mkt/posts/${p.id}/${a}`, { method: a === 'delete' ? 'DELETE' : 'POST', body: a === 'delete' ? undefined : {} });
      toast(a === 'cancel' ? '예약을 취소했어요' : a === 'retry' ? '다시 올리기 시작했어요' : a === 'now' ? '올리기 시작했어요' : '지웠어요');
      if (a === 'delete' && pid === p.id) reset();
      load();
      // 바로 올리기는 뒤에서 도니 몇 초 뒤 한 번 더 읽어 결과를 보여 준다
      if (a === 'now' || a === 'retry') [6000, 20000].forEach((ms) => setTimeout(load, ms));
    } catch (e) {
      toast((e as Error).message);
    }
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
              <input type="file" multiple={max > 1} accept={acc} onChange={(e) => (void pick(k, e.target.files ? Array.from(e.target.files) : null), (e.target.value = ''))} hidden />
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
      <div className="card pst-wrap">
        <h3 style={{ marginBottom: 4 }}>전 매장 게시물 </h3>
        <div className="xs mut" style={{ marginBottom: 14 }}>
          인스타 게시물 · 릴스 · 스토리와 스레드를 칸마다 따로 넣고, 매장 계정마다 동네에 맞춘 글로 한 번에 올려요.
          {pid && (
            <>
              {' '}
              <b>· 불러온 게시물을 고치는 중</b>{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), reset())}>
                새로 쓰기
              </a>
            </>
          )}
        </div>
        {storage === false && (
          <div className="banner no" style={{ marginBottom: 10 }}>
            <div className="sm">사진 · 영상 저장소가 아직 설정되지 않았어요. 서버 환경 변수 SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 를 넣으면 올릴 수 있어요.</div>
          </div>
        )}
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
          <div className="xs note-or" style={{ marginTop: 10, padding: '8px 10px', borderRadius: 10 }}>
            인스타 계정이 아직 없는 매장: {no.map((s) => s.name).join(', ')} ·{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), onTab('acct'))} style={{ color: 'inherit', textDecoration: 'underline' }}>
              계정 · 로그인
            </a>
            에서 넣으면 여기 나타나요
          </div>
        )}
        {step(4, '언제 올릴까요')}
        <div className="row wrap" style={{ gap: 8 }}>
          <button className={`pst-chip ${when === 'now' ? 'on' : ''}`} onClick={() => setWhen('now')}>
            지금 바로
          </button>
          <button className={`pst-chip ${when === 'next' ? 'on' : ''}`} onClick={() => setWhen('next')}>
            다음 매장 시간 ({ymd(nx) === today() ? '오늘' : '내일'} {hm(nx)})
          </button>
          <button className={`pst-chip ${when === 'at' ? 'on' : ''}`} onClick={() => setWhen('at')}>
            날짜 · 시간 정하기
          </button>
          {when === 'at' && <input type="datetime-local" value={whenAt} onChange={(e) => setWhenAt(e.target.value)} />}
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          기본은 <b>점심 전 10:30</b>, <b>저녁 전 16:50</b> 중 다가오는 시각이에요. 동네 사람들이 오늘 뭐 먹을지 고민하는 시간이에요
        </div>
        {step(5, '매장별 미리보기', '글을 눌러 바로 고칠 수 있어요')}
        <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
          <button className="btn pri" onClick={make}>
            매장별 글 만들기
          </button>
          <button className="btn" onClick={aiWrite} disabled={busy}>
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
            {up > 0 && <span className="sm mut">사진 · 영상 {up}개 올리는 중…</span>}
            <button className="btn" onClick={() => save(false)} disabled={busy}>
              임시 저장
            </button>
            <button className="btn acc" style={{ padding: '11px 20px' }} onClick={() => save(true)} disabled={busy}>
              {when === 'now' ? '승인하고 지금 올리기' : '승인하고 올리기'}
            </button>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          게시물 목록{' '}
          <span className="r">
            <button className="btn sm ghost" onClick={load}>
              새로고침
            </button>
          </span>
        </h3>
        {posts == null ? (
          <SkList rows={4} title={false} card={false} />
        ) : !posts.length ? (
          <div className="empty">아직 만든 게시물이 없어요</div>
        ) : (
          posts.map((p) => {
            const [stl, stc] = P_ST[p.status];
            const failed = p.targets.filter((t) => t.status === 'failed' || t.status === 'canceled').length;
            const done = p.targets.filter((t) => t.status === 'posted').length;
            return (
              <div key={p.id} className="task">
                <div className="row wrap">
                  <span className={`tag ${stc}`}>
                    <span className="d" />
                    {stl}
                  </span>
                  <span className="t">{p.title}</span>
                  {p.media[0]?.url && <span className="xs mut">미디어 {p.media.length}</span>}
                  <span className="grow" />
                  <span className="xs mut">
                    {p.scheduledAt ? `${dtKo(p.scheduledAt)} 예약` : ''} · {done}/{p.targets.length} 올라감
                  </span>
                  {(p.status === 'DRAFT' || p.status === 'CANCELED' || (p.status === 'FAILED' && done === 0)) && (
                    <button className="btn sm" onClick={() => edit(p)}>
                      불러오기
                    </button>
                  )}
                  {p.status === 'SCHEDULED' && (
                    <button className="btn sm" onClick={() => act(p, 'now')}>
                      지금 올리기
                    </button>
                  )}
                  {(p.status === 'SCHEDULED' || p.status === 'PUBLISHING') && (
                    <button className="btn sm ghost" onClick={() => act(p, 'cancel')}>
                      취소
                    </button>
                  )}
                  {failed > 0 && p.status !== 'PUBLISHING' && (
                    <button className="btn sm acc" onClick={() => act(p, 'retry')}>
                      실패한 곳 다시 올리기
                    </button>
                  )}
                  {p.status !== 'PUBLISHING' && (
                    <button className="btn sm ghost dan" onClick={() => act(p, 'delete')}>
                      지우기
                    </button>
                  )}
                </div>
                <div className="meta">
                  {p.targets.map((t) => {
                    const [tl, tc] = T_ST[t.status] ?? [t.status, ''];
                    const label = `@${t.handle} ${CH_KO[t.channel]} · ${tl}`;
                    return t.url ? (
                      <a key={t.id} className={`tag ${tc}`} href={t.url} target="_blank" rel="noreferrer">
                        {label} ↗
                      </a>
                    ) : (
                      <span key={t.id} className={`tag ${tc}`} title={t.error ?? undefined}>
                        {label}
                      </span>
                    );
                  })}
                </div>
                {p.targets.some((t) => t.error) && (
                  <div className="xs red" style={{ marginTop: 4 }}>
                    {[...new Set(p.targets.map((t) => t.error).filter(Boolean))].slice(0, 3).join(' · ')}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <div className="note" style={{ marginTop: 14 }}>
        승인하면 서버가 예약 시각부터 5분마다 몇 계정씩 나눠 올리고, 올라간 글 링크를 목록에 보여드려요. 인스타는 본사 페이스북 페이지에 연결된 비즈니스 계정만, 스레드는
        계정마다 연결한 토큰이 있어야 올라가요. 로그인이 안 된 계정은 <b>실패 · 로그인 필요</b>로 표시되니 계정 · 로그인에서 넣고{' '}
        <b>실패한 곳 다시 올리기</b>를 누르세요.
      </div>
    </>
  );
}

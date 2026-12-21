'use client';

import { useMemo, useState } from 'react';
import { Icon, TbPanel, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { phoneChange } from '@/lib/phone';
import { Face, Field, Lv, SetDialog, StorePicker } from './parts';
import { LOGIN_NAME, ago, errMsg, fullTime, loginOf, toUsername, type Login, type StoreRow, type Tab, type UserPatch, type UserRow } from './model';

/* =====================================================================
 * 점주 계정 탭 2차: "모든 매장 점주가 계정을 갖고, 실제로 들어오고 있나"
 *   ① 윗부분 왼쪽: 사용 중인 점주 계정 수(큰 숫자) · 확인할 곳 · 매장 연결 · 로그인 전 · 7일 넘게 · 중지 · 아이디 없음
 *      윗부분 오른쪽(선택지 settings_owner): A 매장 판 · B 로그인 구간 · C 확인할 일
 *   ② 점주 계정 목록: 칩(전체 · 로그인 전 · 7일 넘게 · 중지) + 찾기. 매장 칸을 누르면 매장 바꾸기
 *   팝업: 점주 추가 · 아이디 · 비밀번호 · 매장 바꾸기 (옛 OwnerUsers 와 같은 API)
 * ===================================================================== */

type PatchUser = (u: UserRow, body: UserPatch, msg?: string) => Promise<UserRow | null>;
type ResetPw = (u: UserRow, pw: string) => Promise<boolean>;
type SaveStores = (u: UserRow, ids: string[]) => Promise<boolean>;
type Tone = '' | 'ok' | 'warn' | 'risk';

/** 매장 한 곳의 계정 상태 */
type St = 'none' | 'off' | 'never' | 'prep' | 'old' | 'ok' | 'closed';
const ST: Record<St, [string, Tone]> = {
  none: ['계정 없음', 'risk'],
  off: ['계정 중지', 'warn'],
  never: ['로그인 전', 'warn'],
  old: ['7일 넘게', 'warn'],
  prep: ['오픈 준비', ''],
  ok: ['', ''],
  closed: ['폐업', ''],
};
const ORDER: St[] = ['none', 'off', 'never', 'old', 'prep', 'ok', 'closed'];

function model(rows: UserRow[], stores: StoreRow[]) {
  const brand = stores.filter((s) => s.type !== 'PARTNER');
  const tiles = brand
    .map((s) => {
      const os = rows.filter((u) => u.stores.some((x) => x.id === s.id));
      const o = os.find((u) => u.active) ?? os[0] ?? null;
      let st: St = 'ok';
      if (s.status === 'CLOSED') st = 'closed';
      else if (!o) st = 'none';
      else if (!o.active) st = 'off';
      else {
        const l = loginOf(o);
        if (l === 'never') st = s.status === 'PREPARING' ? 'prep' : 'never';
        else if (l === 'old') st = 'old';
      }
      return { s, o, st };
    })
    .sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st));
  const live = rows.filter((u) => u.active);
  const by = (l: Login) => rows.filter((u) => loginOf(u) === l);
  const open = brand.filter((s) => s.status !== 'CLOSED');
  const covered = open.filter((s) => live.some((u) => u.stores.some((x) => x.id === s.id)));
  return { tiles, live, by, open, covered, noId: live.filter((u) => !u.username) };
}
type M = ReturnType<typeof model>;

export function OwnerTab({
  rows,
  stores,
  reqOpen,
  onGo,
  adding,
  onAdding,
  onAdded,
  patchUser,
  resetPassword,
  saveStores,
}: {
  rows: UserRow[];
  stores: StoreRow[];
  reqOpen: number;
  onGo: (t: Tab) => void;
  adding: boolean;
  onAdding: (v: boolean) => void;
  onAdded: (u: UserRow) => void;
  patchUser: PatchUser;
  resetPassword: ResetPw;
  saveStores: SaveStores;
}) {
  const v = useOption('settings_owner');
  const m = useMemo(() => model(rows, stores), [rows, stores]);
  const [preset, setPreset] = useState<string | null>(null);
  const [login, setLogin] = useState<UserRow | null>(null);
  const [edit, setEdit] = useState<UserRow | null>(null);
  const cur = (u: UserRow | null) => (u ? (rows.find((x) => x.id === u.id) ?? u) : null);
  const addFor = (storeId: string | null) => {
    setPreset(storeId);
    onAdding(true);
  };
  const toggle = (u: UserRow) => void patchUser(u, { active: !u.active }, u.active ? `${u.name} 점주 계정을 중지했어요.` : `${u.name} 점주 계정을 다시 켰어요.`);

  return (
    <div className="tb-stack tb-settings-x">
      <TbPanel className="tb-hero">
        <OwnerK m={m} reqOpen={reqOpen} onGo={onGo} />
        <div className="tb-hero-c">
          {v === 'b' ? (
            <Buckets rows={rows} />
          ) : v === 'c' ? (
            <Todo m={m} reqOpen={reqOpen} onGo={onGo} onAdd={addFor} onLogin={setLogin} onToggle={toggle} />
          ) : (
            <Board m={m} onAdd={addFor} />
          )}
        </div>
      </TbPanel>

      <OwnerList rows={rows} onLogin={setLogin} onStores={setEdit} onToggle={toggle} onAdd={() => addFor(null)} />

      {adding ? (
        <NewOwner
          stores={stores}
          preset={preset}
          onClose={() => onAdding(false)}
          onDone={(u) => {
            onAdding(false);
            onAdded(u);
          }}
        />
      ) : null}
      {login ? <LoginDialog u={cur(login)!} onClose={() => setLogin(null)} patchUser={patchUser} resetPassword={resetPassword} /> : null}
      {edit ? <StoresDialog u={cur(edit)!} stores={stores} onClose={() => setEdit(null)} saveStores={saveStores} /> : null}
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function OwnerK({ m, reqOpen, onGo }: { m: M; reqOpen: number; onGo: (t: Tab) => void }) {
  const bad = m.tiles.filter((t) => ST[t.st][1] === 'warn' || ST[t.st][1] === 'risk').length;
  const never = m.by('never');
  const old = m.by('old');
  const off = m.by('off');
  const nm = (l: UserRow[]) => (l.length > 2 ? `${l.slice(0, 2).map((u) => u.name).join(' · ')} 외 ${l.length - 2}` : l.map((u) => u.name).join(' · '));
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">사용 중인 점주 계정</p>
      <p className="tb-hero-v">
        {m.live.length}
        <span className="tb-u">명</span>
      </p>
      <p className="tb-hero-d">
        {bad ? <TbTag tone="warn">{bad}곳 확인 필요</TbTag> : <TbTag tone="info">확인할 곳 없어요</TbTag>}
        <span>
          매장 {m.covered.length}/{m.open.length}곳에 계정이 있어요
        </span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>로그인 전</dt>
          <dd>
            {never.length ? <span>{nm(never)}</span> : null}
            {never.length}명
          </dd>
        </div>
        <div>
          <dt>7일 넘게 안 들어옴</dt>
          <dd>
            {old.length ? <span>{nm(old)}</span> : null}
            {old.length}명
          </dd>
        </div>
        <div>
          <dt>중지</dt>
          <dd>
            {off.length ? <span>{nm(off)}</span> : null}
            {off.length}명
          </dd>
        </div>
        <div>
          <dt>아이디 없음</dt>
          <dd>
            {m.noId.length ? <span>{nm(m.noId)}</span> : null}
            {m.noId.length}명
          </dd>
        </div>
      </dl>
      {reqOpen ? (
        <div className="tb-settings-k-foot">
          <p>
            점주 계정 요청 <b>{reqOpen}건</b>이 기다려요{' '}
            <button type="button" className="tb-link" onClick={() => onGo('request')}>
              계정 요청 보기
            </button>
          </p>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- A 매장 판 ---------- */
function Board({ m, onAdd }: { m: M; onAdd: (storeId: string) => void }) {
  return (
    <>
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>확인할 곳 먼저 · 매장마다 점주와 최근 로그인</p>
      </header>
      <div className="tb-hboard tb-settings-board">
        {m.tiles.map(({ s, o, st }) => {
          const [l, tone] = ST[st];
          return (
            <div key={s.id} className={`tb-hboard-c ${tone ? `is-${tone}` : ''} ${st === 'closed' ? 'is-closed' : ''}`}>
              <p className="n">
                {storeShort(s.name)}
                {l && st !== 'prep' ? <Lv tone={tone}>{l}</Lv> : null}
              </p>
              <p className="s">
                {o ? (
                  <>
                    <span>
                      {o.name} · {o.username ?? '아이디 없음'}
                    </span>
                    <span title={fullTime(o.lastLoginAt)}>
                      {!o.active ? '로그인 못 해요' : o.lastLoginAt ? `${ago(o.lastLoginAt)} 로그인` : st === 'prep' ? '오픈 준비 · 로그인 전' : '아직 로그인 전'}
                    </span>
                  </>
                ) : (
                  <button type="button" className="tb-link" onClick={() => onAdd(s.id)}>
                    점주 추가
                  </button>
                )}
              </p>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------- B 로그인 구간 ---------- */
const BUCKETS: Login[] = ['today', 'd3', 'd7', 'old', 'never', 'off'];
function Buckets({ rows }: { rows: UserRow[] }) {
  const max = Math.max(1, ...BUCKETS.map((b) => rows.filter((u) => loginOf(u) === b).length));
  return (
    <>
      <header className="tb-sec-h">
        <h2>최근 로그인</h2>
        <p>점주가 마지막으로 들어온 때 · 칸 하나 = 한 구간</p>
      </header>
      <div className="tb-settings-bk">
        {BUCKETS.map((b) => {
          const us = rows.filter((u) => loginOf(u) === b);
          const tone = (b === 'old' || b === 'never') && us.length ? 'warn' : b === 'off' ? 'off' : '';
          return (
            <section key={b} className={`tb-settings-bk-c ${tone ? `is-${tone}` : ''}`}>
              <header>
                <h4>{LOGIN_NAME[b]}</h4>
                <span className="n">{us.length}명</span>
              </header>
              <span className="bar" aria-hidden="true">
                <i style={{ width: `${(us.length / max) * 100}%` }} />
              </span>
              <ul>
                {us.map((u) => (
                  <li key={u.id} title={fullTime(u.lastLoginAt)}>
                    <b>{u.name}</b>
                    <span>{u.stores.map((s) => storeShort(s.name)).join(' · ')}</span>
                  </li>
                ))}
                {!us.length ? <li className="e">없어요</li> : null}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

/* ---------- C 확인할 일 ---------- */
function Todo({
  m,
  reqOpen,
  onGo,
  onAdd,
  onLogin,
  onToggle,
}: {
  m: M;
  reqOpen: number;
  onGo: (t: Tab) => void;
  onAdd: (storeId: string) => void;
  onLogin: (u: UserRow) => void;
  onToggle: (u: UserRow) => void;
}) {
  type It = { k: string; tag: [string, Tone]; t: string; d: string; act?: [string, () => void] };
  const items: It[] = [];
  for (const { s, o, st } of m.tiles) {
    const n = storeShort(s.name);
    if (st === 'none') items.push({ k: s.id, tag: ['계정 없음', 'risk'], t: `${n} · 점주 계정이 없어요`, d: '점주를 추가하고 아이디 · 비밀번호를 전달해 주세요', act: ['점주 추가', () => onAdd(s.id)] });
    if (!o) continue;
    if (st === 'never') items.push({ k: s.id, tag: ['로그인 전', 'warn'], t: `${n} · ${o.name} 점주님이 아직 로그인하지 않았어요`, d: `아이디 ${o.username ?? '없음'} · 비밀번호를 전달했는지 확인해 주세요`, act: ['아이디 · 비밀번호', () => onLogin(o)] });
    if (st === 'prep') items.push({ k: s.id, tag: ['오픈 준비', ''], t: `${n} · 오픈 전에 ${o.name} 점주님 로그인을 안내해요`, d: `아이디 ${o.username ?? '없음'} · 발주는 포털에서 해요`, act: ['아이디 · 비밀번호', () => onLogin(o)] });
    if (st === 'old') items.push({ k: s.id, tag: ['7일 넘게', 'warn'], t: `${n} · ${o.name} 점주님이 ${ago(o.lastLoginAt)} 마지막으로 들어왔어요`, d: `${o.phone ?? ''} · 포털 공지 · 발주를 못 보고 있을 수 있어요` });
    if (st === 'off') items.push({ k: s.id, tag: ['계정 중지', 'warn'], t: `${n} · ${o.name} 점주 계정이 중지돼 있어요`, d: '영업 중인 매장이에요. 다시 켜야 로그인할 수 있어요', act: ['다시 사용', () => onToggle(o)] });
  }
  for (const u of m.noId) items.push({ k: `id-${u.id}`, tag: ['아이디 없음', 'warn'], t: `${u.name} 점주님 아이디가 없어요`, d: '아이디를 만들어야 포털에 들어올 수 있어요', act: ['아이디 만들기', () => onLogin(u)] });
  if (reqOpen) items.push({ k: 'req', tag: ['요청', ''], t: `점주 계정 요청 ${reqOpen}건이 기다려요`, d: '로그인 화면에서 점주가 남긴 요청이에요', act: ['계정 요청', () => onGo('request')] });
  const closed = m.tiles.filter((t) => t.st === 'closed');
  return (
    <>
      <header className="tb-sec-h">
        <h2>확인할 일</h2>
        <p>{items.length ? `${items.length}건` : '없어요'}</p>
      </header>
      {items.length ? (
        <ul className="tb-ptodo tb-settings-todo">
          {items.map((x) => (
            <li key={x.k}>
              <div>
                <Lv tone={x.tag[1]}>{x.tag[0]}</Lv>
                <p className="t">{x.t}</p>
                <p className="d">{x.d}</p>
              </div>
              {x.act ? (
                <button type="button" className="tb-btn" onClick={x.act[1]}>
                  {x.act[0]}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">모든 매장 점주가 계정을 갖고 최근 7일 안에 들어왔어요</p>
      )}
      {closed.length ? <p className="tb-foot">폐업 {closed.map((t) => storeShort(t.s.name)).join(' · ')}은 계정을 중지해 두었어요.</p> : null}
    </>
  );
}

/* ---------- 점주 계정 목록 ---------- */
type Chip = 'all' | 'never' | 'old' | 'off';
function OwnerList({
  rows,
  onLogin,
  onStores,
  onToggle,
  onAdd,
}: {
  rows: UserRow[];
  onLogin: (u: UserRow) => void;
  onStores: (u: UserRow) => void;
  onToggle: (u: UserRow) => void;
  onAdd: () => void;
}) {
  const [chip, setChip] = useState<Chip>('all');
  const [q, setQ] = useState('');
  const cnt = (c: Chip) => (c === 'all' ? rows.length : rows.filter((u) => loginOf(u) === c).length);
  const chips: [Chip, string][] = [
    ['all', '전체'],
    ['never', '로그인 전'],
    ['old', '7일 넘게'],
    ['off', '중지'],
  ];
  const qq = q.trim().toLowerCase();
  const list = rows
    .filter((u) => chip === 'all' || loginOf(u) === chip)
    .filter((u) => !qq || [u.name, u.username ?? '', u.phone ?? '', ...u.stores.map((s) => s.name)].some((x) => x.toLowerCase().includes(qq)));
  const live = list.filter((u) => u.active);
  const off = list.filter((u) => !u.active);
  const row = (u: UserRow) => {
    const l = loginOf(u);
    return (
      <div key={u.id} role="row" className={`tb-settings-ol-r ${u.active ? '' : 'is-off'}`}>
        <span role="cell" className="n">
          <Face name={u.name} off={!u.active} />
          <span>
            <b>{u.name}</b>
            <span className="s">
              {u.phone ?? '휴대폰 없음'}
              <span className="idn"> · {u.username ?? '아이디 없음'}</span>
            </span>
          </span>
        </span>
        <span role="cell">
          <button type="button" className="tb-settings-stores" onClick={() => onStores(u)} title="매장 바꾸기">
            {u.stores.length ? u.stores.map((s) => storeShort(s.name)).join(' · ') : '매장 없음'}
            <Icon name="chevR" size={14} />
          </button>
        </span>
        <span role="cell" className={u.username ? 'id' : 'id is-none'}>
          {u.username ?? '아이디 없음'}
        </span>
        <span role="cell" className="v" title={fullTime(u.lastLoginAt)}>
          {l === 'never' ? <Lv tone="warn">로그인 전</Lv> : l === 'old' ? <Lv tone="warn">{ago(u.lastLoginAt)}</Lv> : u.lastLoginAt ? ago(u.lastLoginAt) : '–'}
        </span>
        <span role="cell" className="a">
          <button type="button" className={u.username ? 'tb-btn tb-btn-text' : 'tb-btn'} onClick={() => onLogin(u)}>
            {u.username ? '아이디 · 비밀번호' : '아이디 만들기'}
          </button>
          <button type="button" className="tb-btn tb-btn-text" onClick={() => onToggle(u)}>
            {u.active ? '중지' : '다시 사용'}
          </button>
        </span>
      </div>
    );
  };
  return (
    <TbPanel
      title="점주 계정"
      note={`${rows.length}명 · 매장 칸을 누르면 매장을 바꿔요`}
      actions={
        <label className="tb-settings-q">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 · 매장 · 아이디 찾기" aria-label="점주 찾기" />
        </label>
      }
    >
      <div className="tb-chips tb-settings-chips" role="group" aria-label="점주 거르기">
        {chips.map(([c, l]) => (
          <button key={c} type="button" className="tb-chip" aria-pressed={chip === c} onClick={() => setChip(c)}>
            {l} {cnt(c)}
          </button>
        ))}
      </div>
      {rows.length ? (
        <div className="tb-settings-ol" role="table" aria-label="점주 계정">
          <div className="tb-settings-ol-h" role="row">
            <span role="columnheader">점주</span>
            <span role="columnheader">매장</span>
            <span role="columnheader">아이디</span>
            <span role="columnheader">최근 로그인</span>
            <span role="columnheader" />
          </div>
          {live.map(row)}
          {off.length ? (
            <p className="tb-settings-ul-gh" role="row">
              <span role="rowheader">
                중지한 계정 <em>{off.length}</em>
              </span>
            </p>
          ) : null}
          {off.map(row)}
          {!list.length ? (
            <p className="tb-empty">
              {qq
                ? `'${q.trim()}'에 맞는 점주가 없어요.`
                : chip === 'never'
                  ? '로그인 전인 점주가 없어요.'
                  : chip === 'old'
                    ? '7일 넘게 안 들어온 점주가 없어요.'
                    : chip === 'off'
                      ? '중지한 점주 계정이 없어요.'
                      : '찾는 점주가 없어요.'}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="tb-settings-empty">
          <p>아직 점주 계정이 없어요. 점주를 추가하고 아이디 · 비밀번호를 전달해 주세요.</p>
          <button type="button" className="tb-btn tb-btn-pri" onClick={onAdd}>
            점주 추가
          </button>
        </div>
      )}
    </TbPanel>
  );
}

/* ---------- 점주 추가 팝업 (옛 화면과 같은 users/owner) ---------- */
function NewOwner({ stores, preset, onClose, onDone }: { stores: StoreRow[]; preset: string | null; onClose: () => void; onDone: (u: UserRow) => void }) {
  const [f, setF] = useState({ name: '', username: '', password: '', phone: '', storeIds: preset ? [preset] : ([] as string[]) });
  const [busy, setBusy] = useState(false);
  const ok = f.name && f.username.length >= 4 && f.password.length >= 6 && f.storeIds.length;
  const create = async () => {
    setBusy(true);
    try {
      const u = await api<UserRow>('users/owner', { body: { ...f, phone: f.phone || undefined } });
      toast(`${u.name} 점주 계정을 만들었어요. 아이디와 비밀번호를 직접 전달해 주세요.`, 3500);
      onDone(u);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SetDialog
      size="m"
      title="점주 추가"
      note="만든 뒤 아이디와 비밀번호를 점주님께 직접 전달해 주세요"
      persist={!!(f.name || f.username || f.password)}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={!ok || busy} onClick={() => void create()}>
            만들기
          </button>
        </>
      }
    >
      <div className="tb-settings-fg">
        <Field label="점주 이름">
          <input className="tb-in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="휴대폰 번호" hint="선택">
          <input className="tb-in" inputMode="tel" maxLength={13} placeholder="010-0000-0000" value={f.phone} onChange={(e) => setF({ ...f, phone: phoneChange(e, f.phone) })} />
        </Field>
        <Field label="아이디" hint="영문 소문자 · 숫자 4~20자">
          <input className="tb-in" autoComplete="off" autoCapitalize="none" placeholder="예: anseong01" value={f.username} onChange={(e) => setF({ ...f, username: toUsername(e.target.value) })} />
        </Field>
        <Field label="처음 비밀번호" hint="6자 이상">
          <input className="tb-in" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
      </div>
      <section className="tb-settings-sec">
        <h3>
          매장 <span className="tb-settings-mut">{f.storeIds.length ? `${f.storeIds.length}곳 고름` : '한 곳 이상 골라 주세요'}</span>
        </h3>
        <StorePicker stores={stores} value={f.storeIds} onChange={(storeIds) => setF({ ...f, storeIds })} />
      </section>
    </SetDialog>
  );
}

/* ---------- 아이디 · 비밀번호 팝업 (옛 saveLogin 과 같음: 바뀐 것만 보낸다) ---------- */
function LoginDialog({ u, onClose, patchUser, resetPassword }: { u: UserRow; onClose: () => void; patchUser: PatchUser; resetPassword: ResetPw }) {
  const [username, setUsername] = useState(u.username ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const bad = username.length < 4 || (!!password && password.length < 6) || (!u.username && !password);
  const same = username === (u.username ?? '') && !password;
  const save = async () => {
    setBusy(true);
    try {
      if (username !== (u.username ?? '')) {
        const r = await patchUser(u, { username });
        if (!r) return;
      }
      if (password && !(await resetPassword(u, password))) return;
      toast('저장했어요. 점주님께 바뀐 내용을 전달해 주세요. 기존 로그인은 모두 풀려요.', 3500);
      onClose();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SetDialog
      size="s"
      title={u.username ? '아이디 · 비밀번호' : '아이디 만들기'}
      note={`${u.name} 점주님 · ${u.stores.map((s) => storeShort(s.name)).join(' · ')}`}
      persist={!same}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={bad || same || busy} onClick={() => void save()}>
            저장
          </button>
        </>
      }
    >
      <div className="tb-settings-fg is-one">
        <Field label="아이디" hint="영문 소문자 · 숫자 4~20자">
          <input className="tb-in" autoComplete="off" autoCapitalize="none" value={username} onChange={(e) => setUsername(toUsername(e.target.value))} />
        </Field>
        <Field label={u.username ? '새 비밀번호' : '비밀번호'} hint={u.username ? '바꿀 때만 넣어요 · 6자 이상' : '6자 이상'}>
          <input className="tb-in" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </div>
      <p className="tb-settings-note">어느 쪽이든 바꾸면 이 점주님의 기존 로그인은 모두 풀려요. 바뀐 내용은 직접 전달해 주세요.</p>
    </SetDialog>
  );
}

/* ---------- 매장 바꾸기 팝업 (옛 saveStores 와 같은 users/:id/stores) ---------- */
function StoresDialog({ u, stores, onClose, saveStores }: { u: UserRow; stores: StoreRow[]; onClose: () => void; saveStores: SaveStores }) {
  const [ids, setIds] = useState(u.stores.map((s) => s.id));
  const [busy, setBusy] = useState(false);
  const same = ids.length === u.stores.length && ids.every((id) => u.stores.some((s) => s.id === id));
  return (
    <SetDialog
      size="m"
      title="매장 바꾸기"
      note={`${u.name} 점주님이 포털에서 볼 매장 · ${ids.length}곳 고름`}
      persist={!same}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={same || !ids.length || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await saveStores(u, ids);
              setBusy(false);
              if (ok) onClose();
            }}
          >
            저장
          </button>
        </>
      }
    >
      <StorePicker stores={stores} value={ids} onChange={setIds} />
      <p className="tb-settings-hint">한 점주가 여러 매장을 가질 수 있어요. 포털 위쪽에서 매장을 바꿔 가며 봐요.</p>
    </SetDialog>
  );
}

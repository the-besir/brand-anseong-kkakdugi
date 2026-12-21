'use client';

import { useEffect, useState } from 'react';
import { Icon, TbPanel, TbTag, toast, type IconName } from '@the-besir/ui';
import { HQ_ROLE_SPLIT } from '@the-besir/shared';
import { api, useMe } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { AccessBar, PermEditor } from './perm-n';
import { Face, Field, SetDialog, Switch } from './parts';
import {
  ACCESS_NAME,
  LEVELS,
  MENU_GROUPS,
  MENU_KEYS,
  ROLE_DESC,
  ROLE_NAME,
  accessOf,
  ago,
  countAccess,
  daysAgo,
  errMsg,
  fullTime,
  menuName,
  roleOf,
  type Access,
  type Role,
  type Tab,
  type UserPatch,
  type UserRow,
} from './model';

/* =====================================================================
 * 본사 계정 탭 2차: "누가 들어올 수 있고, 각자 어디까지 할 수 있나"
 *   ① 윗부분 왼쪽: 사용 중인 본사 계정 수(큰 숫자) · 권한 적용 여부 · 역할별 사람 · 기다리는 점주 계정 요청
 *      윗부분 오른쪽(선택지 settings_hq): A 사람별 권한 띠 · B 메뉴별 누가 · C 역할별 묶음
 *   ② 본사 계정 목록: 대표 · 관리자 / 직원 / 중지한 계정으로 묶음. 줄을 누르면 팝업
 *   팝업: 역할 · 승인 권한 · 메뉴 권한(선택지 settings_perm) · 비밀번호 재설정 · 사용 중지 (옛 HqUserEditor 와 같은 API)
 *   계정 추가 팝업: 이름 · 로그인 이메일 · 처음 비밀번호 · 역할 (옛 NewHqForm 과 같은 API)
 * ===================================================================== */

type PatchUser = (u: UserRow, body: UserPatch, msg?: string) => Promise<UserRow | null>;
type SavePerms = (u: UserRow, p: UserRow['permissions']) => Promise<UserRow | null>;
type ResetPw = (u: UserRow, pw: string) => Promise<boolean>;

const isFull = (u: UserRow) => roleOf(u) !== 'STAFF';
const names = (l: UserRow[], n = 2) => (l.length > n ? `${l.slice(0, n).map((u) => u.name).join(' · ')} 외 ${l.length - n}` : l.map((u) => u.name).join(' · '));
const NOT_APPLIED = '지금은 권한을 나누지 않아 모든 본사 계정이 대표와 같은 메뉴 · 기능을 써요. 직원 권한은 저장만 되고, 권한을 나눌 때부터 적용돼요.';

export function HqTab({
  rows,
  selfId,
  iAmOp,
  reqOpen,
  onGo,
  adding,
  onAdding,
  onAdded,
  patchUser,
  savePerms,
  resetPassword,
}: {
  rows: UserRow[];
  selfId: string;
  iAmOp: boolean;
  reqOpen: number;
  onGo: (t: Tab) => void;
  adding: boolean;
  onAdding: (v: boolean) => void;
  onAdded: (u: UserRow) => void;
  patchUser: PatchUser;
  savePerms: SavePerms;
  resetPassword: ResetPw;
}) {
  const v = useOption('settings_hq');
  const face = useOption('settings_face');
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((u) => u.id === openId) ?? null;
  const live = rows.filter((u) => u.active);

  return (
    <div className="tb-stack tb-settings-x" data-face={face}>
      <TbPanel className="tb-hero">
        <HqK rows={rows} reqOpen={reqOpen} onGo={onGo} />
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>누가 어디까지</h2>
            <p>{v === 'b' ? '메뉴마다 고칠 수 있는 직원 · 볼 수만 있는 직원' : v === 'c' ? '역할마다 사람 · 누르면 바꿔요' : '칸 하나 = 메뉴 하나 · 줄을 누르면 바꿔요'}</p>
            {v !== 'c' ? <Legend /> : null}
          </header>
          {v === 'b' ? <MenuWho rows={live} /> : v === 'c' ? <RoleGroups rows={live} selfId={selfId} onOpen={setOpenId} /> : <Strips rows={live} selfId={selfId} onOpen={setOpenId} />}
          {!HQ_ROLE_SPLIT ? <p className="tb-foot">{NOT_APPLIED}</p> : null}
        </div>
      </TbPanel>

      <HqList rows={rows} selfId={selfId} onOpen={setOpenId} onAdd={() => onAdding(true)} />

      {open ? (
        <HqEditor
          key={open.id}
          user={open}
          self={open.id === selfId}
          iAmOp={iAmOp}
          onClose={() => setOpenId(null)}
          patchUser={patchUser}
          savePerms={savePerms}
          resetPassword={resetPassword}
        />
      ) : null}
      {adding ? (
        <NewHq
          iAmOp={iAmOp}
          onClose={() => onAdding(false)}
          onDone={(u) => {
            onAdding(false);
            onAdded(u);
            // 직원이면 바로 메뉴 권한을 정하게 팝업을 연다
            if (roleOf(u) === 'STAFF') setOpenId(u.id);
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function HqK({ rows, reqOpen, onGo }: { rows: UserRow[]; reqOpen: number; onGo: (t: Tab) => void }) {
  const live = rows.filter((u) => u.active);
  const by = (r: Role) => live.filter((u) => roleOf(u) === r);
  const appr = by('STAFF').filter((u) => u.canApprove);
  const off = rows.filter((u) => !u.active);
  const stale = live.filter((u) => (daysAgo(u.lastLoginAt) ?? 99) >= 7);
  const kv: [string, UserRow[], string?][] = [
    ['대표', by('ADMIN')],
    ['관리자 (더비서)', by('OPERATOR')],
    ['직원', by('STAFF')],
    ['승인 권한 있는 직원', appr],
    ['중지', off],
  ];
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">사용 중인 본사 계정</p>
      <p className="tb-hero-v">
        {live.length}
        <span className="tb-u">명</span>
      </p>
      <p className="tb-hero-d">
        {HQ_ROLE_SPLIT ? <TbTag tone="info">권한 적용 중</TbTag> : <TbTag tone="warn">권한 적용 전</TbTag>}
        <span>{HQ_ROLE_SPLIT ? '직원은 정한 메뉴만 써요' : '모두 대표와 같은 메뉴를 써요'}</span>
      </p>
      <dl className="tb-kv">
        {kv.map(([l, us]) => (
          <div key={l}>
            <dt>{l}</dt>
            <dd>
              {us.length && us.length <= 3 && l !== '직원' ? <span>{names(us)}</span> : null}
              {us.length}명
            </dd>
          </div>
        ))}
      </dl>
      <div className="tb-settings-k-foot">
        {stale.length ? <p>7일 넘게 안 들어온 계정 {names(stale)}</p> : null}
        {reqOpen ? (
          <p>
            점주 계정 요청 <b>{reqOpen}건</b>이 기다려요{' '}
            <button type="button" className="tb-link" onClick={() => onGo('request')}>
              계정 요청 보기
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <p className="tb-legend tb-settings-legend">
      {LEVELS.map((a) => (
        <span key={a}>
          <i className={`tb-settings-key is-${a.toLowerCase()}`} />
          {ACCESS_NAME[a]}
        </span>
      ))}
    </p>
  );
}

function RoleLine({ u, self }: { u: UserRow; self?: boolean }) {
  const r = roleOf(u);
  return (
    <span className="tb-settings-role">
      {ROLE_NAME[r]}
      {r === 'STAFF' && u.canApprove ? ' · 승인' : ''}
      {self ? ' · 나' : ''}
    </span>
  );
}

/* ---------- A 사람별 권한 띠 ---------- */
function Strips({ rows, selfId, onOpen }: { rows: UserRow[]; selfId: string; onOpen: (id: string) => void }) {
  return (
    <div className="tb-settings-st" role="table" aria-label="사람별 메뉴 권한">
      <div className="tb-settings-st-h" role="row">
        <span role="columnheader">사람</span>
        <span className="g" role="columnheader">
          {MENU_GROUPS.map((g) => (
            <span key={g.label} style={{ flexGrow: g.keys.length }}>
              {g.label}
            </span>
          ))}
        </span>
        <span role="columnheader" className="r">
          할 수 있는 메뉴
        </span>
      </div>
      {rows.map((u) => {
        const c = countAccess(u);
        const full = isFull(u);
        return (
          <button key={u.id} type="button" className="tb-settings-st-r" role="row" onClick={() => onOpen(u.id)}>
            <span role="cell" className="n">
              <b>{u.name}</b>
              <RoleLine u={u} self={u.id === selfId} />
            </span>
            <span role="cell" className="g">
              {full ? (
                // 대표 · 관리자는 고를 것이 없어 칸을 나누지 않는다 (직원 줄의 차이가 먼저 보이게)
                <span className="all">모든 메뉴를 보고 고쳐요 · 승인 · 계정 관리</span>
              ) : (
                MENU_GROUPS.map((g) => (
                  <span key={g.label} className="gg" style={{ flexGrow: g.keys.length }}>
                    {g.keys.map((k) => {
                      const a = accessOf(u, k);
                      return <i key={k} className={`is-${a.toLowerCase()}`} title={`${menuName(k)} · ${ACCESS_NAME[a]}`} />;
                    })}
                  </span>
                ))
              )}
            </span>
            <span role="cell" className="v">
              {full ? '전체' : (
                <>
                  수정 <b>{c.WRITE}</b> · 보기 <b>{c.READ}</b>
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- B 메뉴별 누가 ---------- */
function MenuWho({ rows }: { rows: UserRow[] }) {
  const staff = rows.filter((u) => !isFull(u));
  const full = rows.filter(isFull);
  return (
    <>
      <div className="tb-settings-who">
        {MENU_GROUPS.map((g) => (
          <section key={g.label}>
            <h4>{g.label}</h4>
            {g.keys.map((k) => {
              const w = staff.filter((u) => accessOf(u, k) === 'WRITE');
              const r = staff.filter((u) => accessOf(u, k) === 'READ');
              return (
                <div key={k} className="tb-settings-who-r">
                  <span className="m">
                    <Icon name={k as IconName} size={16} />
                    {menuName(k)}
                  </span>
                  <span className="p">
                    {w.map((u) => (
                      <span key={u.id} className="is-write">
                        <i className="tb-settings-key is-write" aria-hidden="true" />
                        {u.name}
                      </span>
                    ))}
                    {r.map((u) => (
                      <span key={u.id} className="is-read">
                        <i className="tb-settings-key is-read" aria-hidden="true" />
                        {u.name}
                      </span>
                    ))}
                    {!w.length && !r.length ? <span className="is-none">직원은 아무도 못 봐요</span> : null}
                  </span>
                </div>
              );
            })}
          </section>
        ))}
      </div>
      <p className="tb-foot">대표 · 관리자 {full.map((u) => u.name).join(' · ')}은 모든 메뉴를 고칠 수 있어 빼고 적었어요.</p>
    </>
  );
}

/* ---------- C 역할별 묶음 ---------- */
function RoleGroups({ rows, selfId, onOpen }: { rows: UserRow[]; selfId: string; onOpen: (id: string) => void }) {
  const groups: [string, string, UserRow[]][] = [
    ['대표 · 관리자', '모든 메뉴를 보고 고쳐요. 승인과 계정 관리도 해요', rows.filter(isFull)],
    ['승인하는 직원', '정한 메뉴 + 승인함에서 게시 · 답글 · 발주 · 문자를 승인해요', rows.filter((u) => !isFull(u) && u.canApprove)],
    ['직원', '정한 메뉴만 보고 고쳐요. 승인은 못 해요', rows.filter((u) => !isFull(u) && !u.canApprove)],
  ];
  return (
    <div className="tb-settings-rg">
      {groups.map(([t, d, us]) => (
        <section key={t}>
          <header>
            <h4>{t}</h4>
            <span className="n">{us.length}명</span>
          </header>
          <p className="d">{d}</p>
          <ul>
            {us.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => onOpen(u.id)}>
                  <Face name={u.name} />
                  <span className="t">
                    <b>
                      {u.name}
                      {u.id === selfId ? <span className="me">나</span> : null}
                    </b>
                    <AccessBar p={u.permissions} full={isFull(u)} />
                  </span>
                </button>
              </li>
            ))}
            {!us.length ? <li className="e">없어요</li> : null}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ---------- 본사 계정 목록 ---------- */
function HqList({ rows, selfId, onOpen, onAdd }: { rows: UserRow[]; selfId: string; onOpen: (id: string) => void; onAdd: () => void }) {
  const groups: [string, UserRow[]][] = [
    ['대표 · 관리자', rows.filter((u) => u.active && isFull(u))],
    ['직원', rows.filter((u) => u.active && !isFull(u))],
    ['중지한 계정', rows.filter((u) => !u.active)],
  ];
  return (
    <TbPanel title="본사 계정" note={`${rows.length}명 · 줄을 누르면 역할 · 메뉴 권한 · 비밀번호를 바꿔요`}>
      <div className="tb-settings-ul" role="table" aria-label="본사 계정">
        <div className="tb-settings-ul-h" role="row">
          <span role="columnheader" />
          <span role="columnheader">이름 · 이메일</span>
          <span role="columnheader">역할</span>
          <span role="columnheader">메뉴 권한</span>
          <span role="columnheader" className="r">
            최근 로그인
          </span>
          <span role="columnheader" />
        </div>
        {groups.map(([t, us]) =>
          us.length ? (
            <div key={t} role="rowgroup" className="tb-settings-ul-g">
              <p className="tb-settings-ul-gh" role="row">
                <span role="rowheader">
                  {t} <em>{us.length}</em>
                </span>
              </p>
              {us.map((u) => (
                <button key={u.id} type="button" role="row" className={`tb-settings-ul-r ${u.active ? '' : 'is-off'}`} onClick={() => onOpen(u.id)}>
                  <span role="cell">
                    <Face name={u.name} off={!u.active} />
                  </span>
                  <span role="cell" className="n">
                    <b>
                      {u.name}
                      {u.id === selfId ? <span className="me">나</span> : null}
                    </b>
                    <span className="s">{u.email}</span>
                  </span>
                  <span role="cell">
                    <RoleLine u={u} />
                  </span>
                  <span role="cell">{u.active ? <AccessBar p={u.permissions} full={isFull(u)} /> : <span className="tb-settings-mut">중지됨 · 로그인 못 해요</span>}</span>
                  <span role="cell" className="v" title={fullTime(u.lastLoginAt)}>
                    {u.lastLoginAt ? (
                      <>
                        {ago(u.lastLoginAt)}
                        <span className="tb-settings-ul-sfx"> 로그인</span>
                      </>
                    ) : (
                      '로그인 전'
                    )}
                  </span>
                  <span role="cell" className="a">
                    <Icon name="chevR" size={16} />
                  </span>
                </button>
              ))}
            </div>
          ) : null,
        )}
        {!rows.length ? (
          <div className="tb-settings-empty">
            <p>아직 본사 계정이 없어요.</p>
            <button type="button" className="tb-btn tb-btn-pri" onClick={onAdd}>
              계정 추가
            </button>
          </div>
        ) : null}
      </div>
    </TbPanel>
  );
}

/* ---------- 역할 고르기 (계정 추가 · 계정 팝업) ---------- */
function RolePick({ value, roles, onPick, disabled }: { value: Role; roles: Role[]; onPick: (r: Role) => void; disabled?: boolean }) {
  return (
    <div className="tb-settings-rp" role="radiogroup" aria-label="역할">
      {roles.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={value === r ? 'is-on' : ''} disabled={disabled} onClick={() => value !== r && onPick(r)}>
          <span className="n">
            <i aria-hidden="true" />
            {ROLE_NAME[r]}
          </span>
          <span className="d">{ROLE_DESC[r]}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- 계정 팝업 ---------- */
function HqEditor({
  user,
  self,
  iAmOp,
  onClose,
  patchUser,
  savePerms,
  resetPassword,
}: {
  user: UserRow;
  self: boolean;
  iAmOp: boolean;
  onClose: () => void;
  patchUser: PatchUser;
  savePerms: SavePerms;
  resetPassword: ResetPw;
}) {
  const role = roleOf(user);
  const isStaff = role === 'STAFF';
  const [perms, setPerms] = useState<Record<string, Access>>(user.permissions ?? {});
  // 역할이 바뀌면(대표 → 직원 등) 서버 값으로 다시 맞춘다
  useEffect(() => setPerms(user.permissions ?? {}), [role, user.permissions]);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = MENU_KEYS.filter((k) => (perms[k] ?? 'NONE') !== (user.permissions?.[k] ?? 'NONE')).length;
  const canRole = !self && (iAmOp || role !== 'OPERATOR');
  const roles: Role[] = ['STAFF', 'ADMIN', ...(iAmOp || role === 'OPERATOR' ? (['OPERATOR'] as Role[]) : [])];

  const save = async () => {
    setBusy(true);
    await savePerms(user, perms);
    setBusy(false);
  };
  const doPw = async () => {
    if (await resetPassword(user, pw)) {
      setPw('');
      toast('비밀번호를 바꿨어요. 기존 로그인은 모두 풀려요.', 3500);
    }
  };

  return (
    <SetDialog
      size="l"
      persist={changed > 0}
      title={
        <>
          {user.name}
          {self ? <span className="tb-settings-me">나</span> : null}
        </>
      }
      note={[user.email, user.phone, user.lastLoginAt ? `최근 로그인 ${ago(user.lastLoginAt)}`.replace(/ /g, '\u00a0') : '아직\u00a0로그인\u00a0전', user.active ? '' : '중지된 계정'].filter(Boolean).join(' · ')}
      onClose={onClose}
      footer={
        isStaff ? (
          <>
            <span className="tb-settings-dlg-st">
              {changed ? (
                <>
                  <b>{changed}곳</b> 바꿈
                  <button type="button" className="tb-btn tb-btn-text" onClick={() => setPerms(user.permissions ?? {})}>
                    되돌리기
                  </button>
                </>
              ) : (
                '바꾼 권한 없음'
              )}
            </span>
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" disabled={!changed || busy} onClick={() => void save()}>
              권한 저장
            </button>
          </>
        ) : (
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
        )
      }
    >
      <section className="tb-settings-sec">
        <h3>역할</h3>
        <RolePick value={role} roles={roles} disabled={!canRole} onPick={(r) => void patchUser(user, { hqRole: r }, `${ROLE_NAME[r]}(으)로 바꿨어요.`)} />
        {self ? <p className="tb-settings-hint">내 역할은 다른 대표 · 관리자가 바꿀 수 있어요.</p> : !canRole ? <p className="tb-settings-hint">관리자 계정의 역할은 더비서 관리자만 바꿔요.</p> : null}
      </section>

      {isStaff ? (
        <section className="tb-settings-sec">
          <div className="tb-settings-swr">
            <div>
              <h3>승인 권한</h3>
              <p>승인함에서 게시 · 답글 · 발주 입력 · 문자 발송을 승인해요</p>
            </div>
            <Switch on={user.canApprove} label="승인 권한" onChange={() => void patchUser(user, { canApprove: !user.canApprove }, user.canApprove ? '승인 권한을 뺐어요.' : '승인 권한을 줬어요.')} />
          </div>
        </section>
      ) : null}

      <section className="tb-settings-sec">
        <div className="tb-settings-sec-h">
          <h3>메뉴 권한</h3>
          {isStaff ? <AccessBar p={perms} /> : null}
        </div>
        {isStaff ? (
          <>
            {!HQ_ROLE_SPLIT ? <p className="tb-settings-note is-warn">{NOT_APPLIED}</p> : null}
            <PermEditor perms={perms} orig={user.permissions ?? {}} onSet={(k, a) => setPerms((p) => ({ ...p, [k]: a }))} />
          </>
        ) : (
          <p className="tb-settings-note">{role === 'OPERATOR' ? '관리자(더비서)' : '대표'}는 모든 메뉴를 보고 고칠 수 있고, 승인도 할 수 있어요.</p>
        )}
      </section>

      {!self ? (
        <section className="tb-settings-sec">
          <h3>비밀번호 재설정</h3>
          <div className="tb-settings-inl">
            <input className="tb-in" type="password" autoComplete="new-password" placeholder="새 비밀번호 (6자 이상)" aria-label="새 비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="tb-btn" disabled={pw.length < 6} onClick={() => void doPw()}>
              바꾸기
            </button>
          </div>
          <p className="tb-settings-hint">바꾸면 이 계정의 기존 로그인은 모두 풀려요. 새 비밀번호는 직접 전달해 주세요.</p>
        </section>
      ) : null}

      {!self ? (
        <section className="tb-settings-sec">
          <div className="tb-settings-swr">
            <div>
              <h3>{user.active ? '사용 중지' : '중지된 계정'}</h3>
              <p>{user.active ? '중지하면 바로 로그인할 수 없어요. 기록은 그대로 남아요' : '다시 켜면 원래 비밀번호로 다시 로그인할 수 있어요'}</p>
            </div>
            <button
              type="button"
              className={`tb-btn ${user.active ? 'tb-settings-danger' : ''}`}
              onClick={() => void patchUser(user, { active: !user.active }, user.active ? '계정을 중지했어요.' : '계정을 다시 켰어요.')}
            >
              {user.active ? '사용 중지' : '다시 사용'}
            </button>
          </div>
        </section>
      ) : null}
    </SetDialog>
  );
}

/* ---------- 계정 추가 팝업 ---------- */
function NewHq({ iAmOp, onClose, onDone }: { iAmOp: boolean; onClose: () => void; onDone: (u: UserRow) => void }) {
  const { me } = useMe();
  const op = iAmOp || me?.user.kind === 'OPERATOR';
  const [f, setF] = useState({ name: '', email: '', password: '', hqRole: 'STAFF' as Role });
  const [busy, setBusy] = useState(false);
  const ok = f.name.trim() && /.+@.+/.test(f.email) && f.password.length >= 6;
  const submit = async () => {
    setBusy(true);
    try {
      const u = await api<UserRow>('users/hq', { body: f });
      toast(`${f.name} 계정을 만들었어요. 비밀번호를 직접 전달해 주세요.`, 3500);
      onDone(u);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const dirty = !!(f.name || f.email || f.password);
  return (
    <SetDialog
      title="본사 계정 추가"
      note="로그인은 이메일과 비밀번호로 해요. 만든 뒤 비밀번호를 직접 전달해 주세요"
      persist={dirty}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={!ok || busy} onClick={() => void submit()}>
            만들기
          </button>
        </>
      }
    >
      <div className="tb-settings-fg">
        <Field label="이름">
          <input className="tb-in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="로그인 이메일">
          <input className="tb-in" type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="처음 비밀번호" hint="6자 이상" wide>
          <input className="tb-in" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
      </div>
      <section className="tb-settings-sec">
        <h3>역할</h3>
        <RolePick value={f.hqRole} roles={['STAFF', 'ADMIN', ...(op ? (['OPERATOR'] as Role[]) : [])]} onPick={(r) => setF({ ...f, hqRole: r })} />
        {f.hqRole === 'STAFF' ? <p className="tb-settings-hint">만들고 나면 메뉴 권한을 바로 정할 수 있게 계정 팝업이 열려요.</p> : null}
      </section>
    </SetDialog>
  );
}

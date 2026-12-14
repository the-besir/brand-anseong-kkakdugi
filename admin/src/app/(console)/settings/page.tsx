'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { HQ_MENU_GROUPS, HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { Card, Empty, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';

type Access = 'NONE' | 'READ' | 'WRITE';

interface StoreRef {
  id: string;
  code: string;
  name: string;
}

interface UserRow {
  id: string;
  kind: 'OPERATOR' | 'HQ' | 'OWNER';
  name: string;
  email: string | null;
  phone: string | null;
  hqRole: 'ADMIN' | 'STAFF' | null;
  canApprove: boolean;
  active: boolean;
  hasPin: boolean;
  lastLoginAt: string | null;
  permissions: Record<string, Access>;
  stores: StoreRef[];
}

interface PinRequestRow {
  id: string;
  store: { id: string; name: string } | null;
  name: string;
  phone: string;
  status: 'open' | 'done' | 'rejected';
  createdAt: string;
}

const TABS = [
  { key: 'hq', label: '본사 계정', admin: true },
  { key: 'owner', label: '점주 계정', admin: true },
  { key: 'pin', label: 'PIN 요청', admin: true },
  { key: 'me', label: '내 비밀번호', admin: false },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const ACCESS_LABEL: Record<Access, string> = { NONE: '없음', READ: '보기', WRITE: '수정' };
const dt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';

/** 설정 > 계정 · 권한. 계정 관리는 대표만 (서버도 같은 규칙) */
export default function SettingsPage() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const { me } = useMe();
  const initial = (useSearchParams().get('tab') as TabKey | null) ?? 'hq';
  const isAdmin = me?.user.kind === 'OPERATOR' || me?.user.hqRole === 'ADMIN';
  const tabs = TABS.filter((t) => !t.admin || isAdmin);
  const [tab, setTab] = useState<TabKey>(initial);
  const current = tabs.find((t) => t.key === tab) ? tab : 'me';

  if (!me) return null;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {tabs.map((t) => (
          <button key={t.key} className={current === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {current === 'hq' && <HqUsers selfId={me.user.id} />}
      {current === 'owner' && <OwnerUsers />}
      {current === 'pin' && <PinRequests onGoOwner={() => setTab('owner')} />}
      {current === 'me' && <MyPassword />}
    </div>
  );
}

function useUsers(kind: 'HQ' | 'OWNER') {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const reload = useCallback(() => {
    api<UserRow[]>(`users?kind=${kind}`)
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, [kind]);
  useEffect(reload, [reload]);
  return { rows, reload };
}

/* ───────────── 본사 계정 ───────────── */

function HqUsers({ selfId }: { selfId: string }) {
  const { rows, reload } = useUsers('HQ');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <Card
        title="본사 계정"
        right={
          <button className="btn sm" onClick={() => setAdding((v) => !v)}>
            {adding ? '닫기' : '+ 계정 추가'}
          </button>
        }
      >
        {adding && (
          <NewHqForm
            onDone={() => {
              setAdding(false);
              reload();
            }}
          />
        )}
        {!rows ? (
          <Empty>불러오는 중…</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th align="left">이름</th>
                <th align="left">이메일</th>
                <th align="left">역할</th>
                <th align="left">상태</th>
                <th align="left">최근 로그인</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} onClick={() => setOpenId(openId === u.id ? null : u.id)} style={{ cursor: 'pointer' }}>
                  <td>
                    <b>{u.name}</b>
                    {u.id === selfId && <span className="tag" style={{ marginLeft: 6 }}>나</span>}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    {u.hqRole === 'ADMIN' ? '대표' : '직원'}
                    {u.canApprove && u.hqRole !== 'ADMIN' && <span className="tag" style={{ marginLeft: 6 }}>승인</span>}
                  </td>
                  <td className={u.active ? 'grn' : 'mut'}>{u.active ? '사용 중' : '중지'}</td>
                  <td className="mut">{dt(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {openId && rows?.find((u) => u.id === openId) && (
        <HqUserEditor key={openId} user={rows.find((u) => u.id === openId)!} self={openId === selfId} onSaved={reload} />
      )}
    </>
  );
}

function NewHqForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: '', email: '', password: '', hqRole: 'STAFF' as 'ADMIN' | 'STAFF' });
  const submit = async () => {
    try {
      await api('users/hq', { body: f });
      toast(`${f.name} 계정을 만들었어요. 비밀번호를 직접 전달해 주세요.`, 3500);
      onDone();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <div className="note" style={{ marginBottom: 14 }}>
      <div className="grid g2">
        <div>
          <label>이름</label>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div>
          <label>로그인 이메일</label>
          <input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </div>
        <div>
          <label>처음 비밀번호 (8자 이상)</label>
          <input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <div>
          <label>역할</label>
          <select value={f.hqRole} onChange={(e) => setF({ ...f, hqRole: e.target.value as 'ADMIN' | 'STAFF' })}>
            <option value="STAFF">직원 (메뉴별 권한)</option>
            <option value="ADMIN">대표 (모든 권한)</option>
          </select>
        </div>
      </div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
        <button className="btn pri" onClick={submit}>
          만들기
        </button>
      </div>
    </div>
  );
}

function HqUserEditor({ user, self, onSaved }: { user: UserRow; self: boolean; onSaved: () => void }) {
  const [perms, setPerms] = useState<Record<string, Access>>(user.permissions);
  const [password, setPassword] = useState('');
  const isStaff = user.hqRole === 'STAFF';

  const patch = async (body: Record<string, unknown>, msg: string) => {
    try {
      await api(`users/${user.id}`, { method: 'PATCH', body });
      toast(msg);
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const savePerms = async () => {
    try {
      await api(`users/${user.id}/permissions`, { method: 'PUT', body: { permissions: perms } });
      toast('메뉴 권한을 저장했어요.');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const resetPassword = async () => {
    try {
      await api(`users/${user.id}/password`, { body: { password } });
      setPassword('');
      toast('비밀번호를 바꿨어요. 기존 로그인은 모두 풀려요.', 3500);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <Card title={`${user.name} · ${user.email}`}>
      <div className="row wrap" style={{ gap: 8, marginBottom: 14 }}>
        {!self && (
          <button className="btn sm" onClick={() => patch({ hqRole: isStaff ? 'ADMIN' : 'STAFF' }, '역할을 바꿨어요.')}>
            {isStaff ? '대표로 바꾸기' : '직원으로 바꾸기'}
          </button>
        )}
        {isStaff && (
          <button className="btn sm" onClick={() => patch({ canApprove: !user.canApprove }, '승인 권한을 바꿨어요.')}>
            {user.canApprove ? '승인 권한 빼기' : '승인 권한 주기'}
          </button>
        )}
        {!self && (
          <button className="btn sm ghost" onClick={() => patch({ active: !user.active }, user.active ? '계정을 중지했어요.' : '계정을 다시 켰어요.')}>
            {user.active ? '사용 중지' : '다시 사용'}
          </button>
        )}
      </div>

      {isStaff ? (
        <>
          <label>메뉴 권한</label>
          <table>
            <tbody>
              {HQ_MENU_GROUPS.flatMap((g) => g.keys).map((k: HqMenuKey) => (
                <tr key={k}>
                  <td>{HQ_MENUS[k].label}</td>
                  <td align="right">
                    <div className="seg">
                      {(['NONE', 'READ', 'WRITE'] as Access[]).map((a) => (
                        <button key={a} className={(perms[k] ?? 'NONE') === a ? 'on' : ''} onClick={() => setPerms({ ...perms, [k]: a })}>
                          {ACCESS_LABEL[a]}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button className="btn pri" onClick={savePerms}>
              권한 저장
            </button>
          </div>
        </>
      ) : (
        <div className="note">대표는 모든 메뉴를 보고 고칠 수 있고, 승인도 할 수 있어요.</div>
      )}

      {!self && (
        <div style={{ marginTop: 16 }}>
          <label>비밀번호 재설정 (8자 이상)</label>
          <div className="row">
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="btn" onClick={resetPassword} disabled={password.length < 8}>
              바꾸기
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ───────────── 점주 계정 ───────────── */

function useStores() {
  const [stores, setStores] = useState<(StoreRef & { status: string })[]>([]);
  useEffect(() => {
    api<(StoreRef & { status: string })[]>('stores')
      .then(setStores)
      .catch(() => setStores([]));
  }, []);
  return stores;
}

function StorePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const stores = useStores();
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      {stores
        .filter((s) => s.status !== 'CLOSED' || value.includes(s.id))
        .map((s) => {
          const on = value.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              className={`btn sm ${on ? 'pri' : 'ghost'}`}
              onClick={() => onChange(on ? value.filter((v) => v !== s.id) : [...value, s.id])}
            >
              {s.name}
            </button>
          );
        })}
    </div>
  );
}

function OwnerUsers() {
  const { rows, reload } = useUsers('OWNER');
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', storeIds: [] as string[] });
  const [pin, setPin] = useState<{ name: string; pin: string } | null>(null);
  const [editStores, setEditStores] = useState<{ id: string; storeIds: string[] } | null>(null);

  const create = async () => {
    try {
      const u = await api<UserRow>('users/owner', { body: { ...f, phone: f.phone || undefined } });
      setF({ name: '', phone: '', storeIds: [] });
      setAdding(false);
      reload();
      await issuePin(u);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const issuePin = async (u: Pick<UserRow, 'id' | 'name'>) => {
    try {
      const r = await api<{ pin: string }>(`users/${u.id}/pin`, { method: 'POST' });
      setPin({ name: u.name, pin: r.pin });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const toggleActive = async (u: UserRow) => {
    try {
      await api(`users/${u.id}`, { method: 'PATCH', body: { active: !u.active } });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const saveStores = async () => {
    if (!editStores) return;
    try {
      await api(`users/${editStores.id}/stores`, { method: 'PUT', body: { storeIds: editStores.storeIds } });
      setEditStores(null);
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      {pin && (
        <Card title={`${pin.name} 점주님 PIN`} right={<button className="btn sm ghost" onClick={() => setPin(null)}>닫기</button>}>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 8 }}>{pin.pin}</div>
          <div className="note" style={{ marginTop: 8 }}>
            이 번호는 지금 한 번만 보여요. 점주님께 직접 전달해 주세요. 잊으면 새로 발급하면 돼요(이전 PIN과 로그인은 풀려요).
          </div>
        </Card>
      )}
      <Card
        title="점주 계정"
        right={
          <button className="btn sm" onClick={() => setAdding((v) => !v)}>
            {adding ? '닫기' : '+ 점주 추가'}
          </button>
        }
      >
        {adding && (
          <div className="note" style={{ marginBottom: 14 }}>
            <div className="grid g2">
              <div>
                <label>점주 이름</label>
                <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </div>
              <div>
                <label>휴대폰 번호 (선택)</label>
                <input inputMode="tel" placeholder="010-0000-0000" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              </div>
            </div>
            <label style={{ marginTop: 10 }}>매장</label>
            <StorePicker value={f.storeIds} onChange={(storeIds) => setF({ ...f, storeIds })} />
            <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
              <button className="btn pri" onClick={create}>
                만들고 PIN 발급
              </button>
            </div>
          </div>
        )}
        {!rows ? (
          <Empty>불러오는 중…</Empty>
        ) : rows.length === 0 ? (
          <Empty>아직 점주 계정이 없어요. 점주를 추가하고 PIN을 발급해 주세요.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th align="left">이름</th>
                <th align="left">매장</th>
                <th align="left">휴대폰</th>
                <th align="left">PIN</th>
                <th align="left">최근 로그인</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'mut'}>
                  <td>
                    <b>{u.name}</b>
                    {!u.active && <span className="tag" style={{ marginLeft: 6 }}>중지</span>}
                  </td>
                  <td>
                    {editStores?.id === u.id ? (
                      <div className="col">
                        <StorePicker value={editStores.storeIds} onChange={(storeIds) => setEditStores({ id: u.id, storeIds })} />
                        <div className="row">
                          <button className="btn sm pri" onClick={saveStores}>
                            저장
                          </button>
                          <button className="btn sm ghost" onClick={() => setEditStores(null)}>
                            취소
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span onClick={() => setEditStores({ id: u.id, storeIds: u.stores.map((s) => s.id) })} style={{ cursor: 'pointer' }}>
                        {u.stores.map((s) => s.name).join(', ')} ✎
                      </span>
                    )}
                  </td>
                  <td className="mut">{u.phone ?? '–'}</td>
                  <td className={u.hasPin ? 'grn' : 'yel'}>{u.hasPin ? '발급됨' : '없음'}</td>
                  <td className="mut">{dt(u.lastLoginAt)}</td>
                  <td align="right">
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn sm" onClick={() => issuePin(u)}>
                        {u.hasPin ? 'PIN 재발급' : 'PIN 발급'}
                      </button>
                      <button className="btn sm ghost" onClick={() => toggleActive(u)}>
                        {u.active ? '중지' : '다시 사용'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

/* ───────────── PIN 요청 ───────────── */

function PinRequests({ onGoOwner }: { onGoOwner: () => void }) {
  const [rows, setRows] = useState<PinRequestRow[] | null>(null);
  const [issued, setIssued] = useState<{ pin: string; name: string; storeName: string; created: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const reload = useCallback(() => {
    api<PinRequestRow[]>('pin-requests')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(reload, [reload]);
  const setStatus = async (id: string, status: 'done' | 'rejected') => {
    if (status === 'done' && !confirm('PIN을 발급하지 않고 처리 완료로만 바꿀까요? (점주 계정 탭에서 이미 발급한 경우)')) return;
    try {
      await api(`pin-requests/${id}`, { method: 'PATCH', body: { status } });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const issue = async (r: PinRequestRow) => {
    if (!confirm(`${r.store?.name ?? ''} ${r.name} 점주님께 PIN을 발급할까요? 이미 PIN이 있으면 새 번호로 바뀌고 기존 로그인은 풀려요.`)) return;
    setBusy(r.id);
    try {
      setIssued(await api(`pin-requests/${r.id}/issue`, { method: 'POST' }));
      reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      {issued && (
        <Card
          title={`${issued.storeName} · ${issued.name} 점주님 PIN`}
          right={
            <button className="btn sm ghost" onClick={() => setIssued(null)}>
              닫기
            </button>
          }
        >
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 8 }}>{issued.pin}</div>
          <div className="note" style={{ marginTop: 8 }}>
            {issued.created ? '점주 계정을 새로 만들었어요. ' : '기존 점주 계정에 발급했어요. '}이 번호는 지금 한 번만 보여요. 점주님께 직접 전달해
            주세요. 점주는 포털에서 매장을 고르고 이 PIN을 넣으면 들어올 수 있어요.
          </div>
        </Card>
      )}
      <Card title="PIN 발급 요청">
        <div className="note" style={{ marginBottom: 12 }}>
          점주가 로그인 화면에서 남긴 요청이에요. <b>PIN 발급</b>을 누르면 요청한 이름 · 번호로 점주 계정을 만들고(이미 있으면 그 계정에) PIN을
          발급한 뒤 처리 완료로 바꿔요. 계정을 직접 손보려면{' '}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              onGoOwner();
            }}
          >
            점주 계정
          </a>
          에서 하면 돼요.
        </div>
        {!rows ? (
          <Empty>불러오는 중…</Empty>
        ) : rows.length === 0 ? (
          <Empty>요청이 없어요.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th align="left">매장</th>
                <th align="left">이름</th>
                <th align="left">휴대폰</th>
                <th align="left">요청 시각</th>
                <th align="left">상태</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.store?.name ?? '–'}</td>
                  <td>{r.name}</td>
                  <td>{r.phone}</td>
                  <td className="mut">{dt(r.createdAt)}</td>
                  <td className={r.status === 'open' ? 'yel' : 'mut'}>
                    {r.status === 'open' ? '대기' : r.status === 'done' ? '처리 완료' : '반려'}
                  </td>
                  <td align="right">
                    {r.status !== 'rejected' && (
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button className={`btn sm ${r.status === 'open' ? 'pri' : ''}`} onClick={() => issue(r)} disabled={busy === r.id}>
                          {r.status === 'open' ? 'PIN 발급' : '다시 발급'}
                        </button>
                        {r.status === 'open' && (
                          <>
                            <button className="btn sm ghost" onClick={() => setStatus(r.id, 'done')}>
                              처리만 완료
                            </button>
                            <button className="btn sm ghost" onClick={() => setStatus(r.id, 'rejected')}>
                              반려
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

/* ───────────── 내 비밀번호 ───────────── */

function MyPassword() {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const submit = async () => {
    if (f.next !== f.again) return toast('새 비밀번호가 서로 달라요.');
    try {
      await api('auth/password', { body: { current: f.current, next: f.next } });
      setF({ current: '', next: '', again: '' });
      toast('비밀번호를 바꿨어요.');
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <Card title="내 비밀번호 바꾸기">
      <div className="col" style={{ maxWidth: 360 }}>
        <label>지금 비밀번호</label>
        <input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
        <label>새 비밀번호 (8자 이상)</label>
        <input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
        <label>새 비밀번호 한 번 더</label>
        <input type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
        <button className="btn pri" onClick={submit} disabled={!f.current || f.next.length < 8}>
          바꾸기
        </button>
      </div>
    </Card>
  );
}

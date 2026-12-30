'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  HQ_MENU_GROUPS,
  isOperatorMenu,
  HQ_MENUS,
  HQ_ROLE_SPLIT,
  type HqMenuKey,
} from '@the-besir/shared';
import { menuOn } from '@/lib/phase';
import { phoneChange } from '@/lib/phone';
import { Card, Empty, Select, toast, SkTable, ChipBar } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { ROLE } from '@/components/profile-menu';
import { useSkin } from '@/design/skin';
import { SettingsN } from './v2/settings-n';

type Role = 'ADMIN' | 'STAFF' | 'OPERATOR';
const roleOf = (u: { kind: string; hqRole: 'ADMIN' | 'STAFF' | null }): Role =>
  u.kind === 'OPERATOR' ? 'OPERATOR' : (u.hqRole ?? 'STAFF');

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
  username: string | null;
  phone: string | null;
  hqRole: 'ADMIN' | 'STAFF' | null;
  canApprove: boolean;
  active: boolean;
  lastLoginAt: string | null;
  permissions: Record<string, Access>;
  stores: StoreRef[];
}

interface AccountRequestRow {
  id: string;
  store: { id: string; name: string } | null;
  name: string;
  phone: string;
  status: 'open' | 'done' | 'rejected';
  createdAt: string;
}

const TABS = [
  { key: 'hq', label: '본사 계정' },
  { key: 'owner', label: '점주 계정' },
  { key: 'request', label: '계정 요청' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const ACCESS_LABEL: Record<Access, string> = {
  NONE: '없음',
  READ: '보기',
  WRITE: '수정',
};
const dt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '–';

/** 계정 메뉴: 시안 전환. 2차('n')는 v2/settings-n.tsx, 그 밖에는 옛 화면 그대로 */
export default function SettingsPage() {
  const skin = useSkin();
  return skin === 'n' ? <SettingsN /> : <SettingsLegacy />;
}

/** 계정 메뉴: 본사 · 점주 계정 · 권한 · 계정 요청. 계정 관리는 대표만 (서버도 같은 규칙) */
function SettingsLegacy() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const { me } = useMe();
  const initial = (useSearchParams().get('tab') as TabKey | null) ?? 'hq';
  const isAdmin =
    !!me?.user.full ||
    me?.user.kind === 'OPERATOR' ||
    me?.user.hqRole === 'ADMIN';
  const [tab, setTab] = useState<TabKey>(initial);

  if (!me) return null;
  // 내 비밀번호 · 화면 모드 등 개인 설정은 프로필 › 마이페이지(/me). 여기는 대표 · 운영자용 계정 관리
  if (!isAdmin)
    return (
      <Empty>
        계정 · 권한 관리는 대표만 할 수 있어요. 내 비밀번호는 오른쪽 위
        프로필(마이페이지)에서 바꿔요.
      </Empty>
    );
  const current = TABS.some((t) => t.key === tab) ? tab : 'hq';
  return (
    <div className="col" style={{ gap: 14 }}>
      <ChipBar label="계정" items={TABS.map((t) => [t.key, t.label] as const)} value={current} onChange={setTab} />
      {current === 'hq' && <HqUsers selfId={me.user.id} />}
      {current === 'owner' && <OwnerUsers />}
      {current === 'request' && (
        <AccountRequests onGoOwner={() => setTab('owner')} />
      )}
    </div>
  );
}

function useUsers(kind: 'HQ' | 'OWNER') {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const reload = useCallback(() => {
    // 본사 계정 탭에는 관리자(더비서 운영 계정)도 같이 보인다
    (kind === 'HQ'
      ? Promise.all([
          api<UserRow[]>('users?kind=OPERATOR'),
          api<UserRow[]>('users?kind=HQ'),
        ]).then(([a, b]) => [...a, ...b])
      : api<UserRow[]>(`users?kind=${kind}`)
    )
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
          <SkTable rows={4} cols={5} title={false} card={false} />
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
                <tr
                  key={u.id}
                  onClick={() => setOpenId(openId === u.id ? null : u.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    <b>{u.name}</b>
                    {u.id === selfId && (
                      <span className="tag" style={{ marginLeft: 6 }}>
                        나
                      </span>
                    )}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    {ROLE[roleOf(u)]}
                    {u.canApprove && roleOf(u) === 'STAFF' && (
                      <span className="tag" style={{ marginLeft: 6 }}>
                        승인
                      </span>
                    )}
                  </td>
                  <td className={u.active ? 'grn' : 'mut'}>
                    {u.active ? '사용 중' : '중지'}
                  </td>
                  <td className="mut">{dt(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {openId && rows?.find((u) => u.id === openId) && (
        <HqUserEditor
          key={openId}
          user={rows.find((u) => u.id === openId)!}
          self={openId === selfId}
          onSaved={reload}
        />
      )}
    </>
  );
}

function NewHqForm({ onDone }: { onDone: () => void }) {
  const { me } = useMe();
  const [f, setF] = useState({
    name: '',
    email: '',
    password: '',
    hqRole: 'STAFF' as Role,
  });
  const submit = async () => {
    try {
      await api('users/hq', { body: f });
      toast(
        `${f.name} 계정을 만들었어요. 비밀번호를 직접 전달해 주세요.`,
        3500,
      );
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
          <input
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
        </div>
        <div>
          <label>로그인 이메일</label>
          <input
            type="email"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
          />
        </div>
        <div>
          <label>처음 비밀번호 (6자 이상)</label>
          <input
            type="password"
            autoComplete="new-password"
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
          />
        </div>
        <div>
          <label>역할</label>
          <Select
            value={f.hqRole}
            onChange={(v) => setF({ ...f, hqRole: v })}
            options={[
              { value: 'STAFF', label: '직원 (메뉴별 권한)' },
              { value: 'ADMIN', label: '대표 (모든 권한)' },
              ...(me?.user.kind === 'OPERATOR'
                ? [
                    {
                      value: 'OPERATOR' as Role,
                      label: '관리자 (더비서 · 모든 권한)',
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>
      <div
        className="row"
        style={{ marginTop: 10, justifyContent: 'flex-end' }}
      >
        <button className="btn pri" onClick={submit}>
          만들기
        </button>
      </div>
    </div>
  );
}

function HqUserEditor({
  user,
  self,
  onSaved,
}: {
  user: UserRow;
  self: boolean;
  onSaved: () => void;
}) {
  const { me } = useMe();
  const role = roleOf(user);
  const iAmOp = me?.user.kind === 'OPERATOR';
  const [perms, setPerms] = useState<Record<string, Access>>(user.permissions);
  const [password, setPassword] = useState('');
  const isStaff = role === 'STAFF';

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
      await api(`users/${user.id}/permissions`, {
        method: 'PUT',
        body: { permissions: perms },
      });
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
        {!self && (iAmOp || role !== 'OPERATOR') && (
          <div className="seg">
            {(['STAFF', 'ADMIN', ...(iAmOp ? ['OPERATOR'] : [])] as Role[]).map(
              (r) => (
                <button
                  key={r}
                  className={role === r ? 'on' : ''}
                  onClick={() =>
                    role !== r &&
                    patch({ hqRole: r }, `${ROLE[r]}(으)로 바꿨어요.`)
                  }
                >
                  {ROLE[r]}
                </button>
              ),
            )}
          </div>
        )}
        {isStaff && (
          <button
            className="btn sm"
            onClick={() =>
              patch({ canApprove: !user.canApprove }, '승인 권한을 바꿨어요.')
            }
          >
            {user.canApprove ? '승인 권한 빼기' : '승인 권한 주기'}
          </button>
        )}
        {!self && (
          <button
            className="btn sm ghost"
            onClick={() =>
              patch(
                { active: !user.active },
                user.active ? '계정을 중지했어요.' : '계정을 다시 켰어요.',
              )
            }
          >
            {user.active ? '사용 중지' : '다시 사용'}
          </button>
        )}
      </div>

      {isStaff ? (
        <>
          <label>메뉴 권한</label>
          {!HQ_ROLE_SPLIT && (
            <div className="xs mut" style={{ margin: '2px 0 6px' }}>
              지금은 권한을 나누지 않아 모든 본사 계정이 대표와 같은 메뉴 ·
              기능을 써요. 여기 설정은 저장만 되고, 권한을 나눌 때부터 적용돼요.
            </div>
          )}
          <table>
            <tbody>
              {HQ_MENU_GROUPS.flatMap((g) => g.keys)
                .filter((k) => menuOn(k) && !isOperatorMenu(k))
                .map((k: HqMenuKey) => (
                  <tr key={k}>
                    <td>{HQ_MENUS[k].label}</td>
                    <td align="right">
                      <div className="seg">
                        {(['NONE', 'READ', 'WRITE'] as Access[]).map((a) => (
                          <button
                            key={a}
                            className={(perms[k] ?? 'NONE') === a ? 'on' : ''}
                            onClick={() => setPerms({ ...perms, [k]: a })}
                          >
                            {ACCESS_LABEL[a]}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <div
            className="row"
            style={{ justifyContent: 'flex-end', marginTop: 10 }}
          >
            <button className="btn pri" onClick={savePerms}>
              권한 저장
            </button>
          </div>
        </>
      ) : (
        <div className="note">
          {role === 'OPERATOR' ? '관리자(더비서)' : '대표'}는 모든 메뉴를 보고
          고칠 수 있고, 승인도 할 수 있어요.
        </div>
      )}

      {!self && (
        <div style={{ marginTop: 16 }}>
          <label>비밀번호 재설정 (6자 이상)</label>
          <div className="row">
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              className="btn"
              onClick={resetPassword}
              disabled={password.length < 6}
            >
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

function StorePicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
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
              onClick={() =>
                onChange(
                  on ? value.filter((v) => v !== s.id) : [...value, s.id],
                )
              }
            >
              {s.name}
            </button>
          );
        })}
    </div>
  );
}

/** 아이디 입력: 소문자로 맞추고 쓸 수 없는 글자는 뺀다 (서버 규칙: 영문 소문자로 시작, 4~20자) */
const toUsername = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 20);

function OwnerUsers() {
  const { rows, reload } = useUsers('OWNER');
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({
    name: '',
    username: '',
    password: '',
    phone: '',
    storeIds: [] as string[],
  });
  const [editStores, setEditStores] = useState<{
    id: string;
    storeIds: string[];
  } | null>(null);
  const [editLogin, setEditLogin] = useState<{
    id: string;
    username: string;
    password: string;
  } | null>(null);

  const create = async () => {
    try {
      const u = await api<UserRow>('users/owner', {
        body: { ...f, phone: f.phone || undefined },
      });
      setF({ name: '', username: '', password: '', phone: '', storeIds: [] });
      setAdding(false);
      reload();
      toast(
        `${u.name} 점주 계정을 만들었어요. 아이디와 비밀번호를 직접 전달해 주세요.`,
        3500,
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };
  /** 아이디 · 비밀번호 설정: 바뀐 것만 보낸다. 어느 쪽이든 바뀌면 그 점주의 기존 로그인은 풀린다 */
  const saveLogin = async (u: UserRow) => {
    if (!editLogin) return;
    try {
      if (editLogin.username !== (u.username ?? '')) {
        await api(`users/${u.id}`, {
          method: 'PATCH',
          body: { username: editLogin.username },
        });
      }
      if (editLogin.password) {
        await api(`users/${u.id}/password`, {
          body: { password: editLogin.password },
        });
      }
      setEditLogin(null);
      reload();
      toast(
        '저장했어요. 점주님께 바뀐 내용을 전달해 주세요. 기존 로그인은 모두 풀려요.',
        3500,
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const toggleActive = async (u: UserRow) => {
    try {
      await api(`users/${u.id}`, {
        method: 'PATCH',
        body: { active: !u.active },
      });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const saveStores = async () => {
    if (!editStores) return;
    try {
      await api(`users/${editStores.id}/stores`, {
        method: 'PUT',
        body: { storeIds: editStores.storeIds },
      });
      setEditStores(null);
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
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
              <input
                value={f.name}
                onChange={(e) => setF({ ...f, name: e.target.value })}
              />
            </div>
            <div>
              <label>휴대폰 번호 (선택)</label>
              <input
                inputMode="tel"
                maxLength={13}
                placeholder="010-0000-0000"
                value={f.phone}
                onChange={(e) => setF({ ...f, phone: phoneChange(e, f.phone) })}
              />
            </div>
            <div>
              <label>아이디 (영문 소문자 · 숫자 4~20자)</label>
              <input
                autoComplete="off"
                autoCapitalize="none"
                placeholder="예: anseong01"
                value={f.username}
                onChange={(e) =>
                  setF({ ...f, username: toUsername(e.target.value) })
                }
              />
            </div>
            <div>
              <label>처음 비밀번호 (6자 이상)</label>
              <input
                type="password"
                autoComplete="new-password"
                value={f.password}
                onChange={(e) => setF({ ...f, password: e.target.value })}
              />
            </div>
          </div>
          <label style={{ marginTop: 10 }}>매장</label>
          <StorePicker
            value={f.storeIds}
            onChange={(storeIds) => setF({ ...f, storeIds })}
          />
          <div
            className="row"
            style={{ marginTop: 10, justifyContent: 'flex-end' }}
          >
            <button
              className="btn pri"
              onClick={create}
              disabled={
                !f.name ||
                f.username.length < 4 ||
                f.password.length < 6 ||
                !f.storeIds.length
              }
            >
              만들기
            </button>
          </div>
        </div>
      )}
      {!rows ? (
        <SkTable rows={5} cols={6} title={false} card={false} />
      ) : rows.length === 0 ? (
        <Empty>
          아직 점주 계정이 없어요. 점주를 추가하고 아이디 · 비밀번호를 전달해
          주세요.
        </Empty>
      ) : (
        <table>
          <thead>
            <tr>
              <th align="left">이름</th>
              <th align="left">아이디</th>
              <th align="left">매장</th>
              <th align="left">휴대폰</th>
              <th align="left">최근 로그인</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'mut'}>
                <td>
                  <b>{u.name}</b>
                  {!u.active && (
                    <span className="tag" style={{ marginLeft: 6 }}>
                      중지
                    </span>
                  )}
                </td>
                <td>
                  {editLogin?.id === u.id ? (
                    <div className="col">
                      <input
                        autoComplete="off"
                        autoCapitalize="none"
                        placeholder="아이디"
                        value={editLogin.username}
                        onChange={(e) =>
                          setEditLogin({
                            ...editLogin,
                            username: toUsername(e.target.value),
                          })
                        }
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        placeholder={
                          u.username
                            ? '새 비밀번호 (바꿀 때만)'
                            : '비밀번호 (6자 이상)'
                        }
                        value={editLogin.password}
                        onChange={(e) =>
                          setEditLogin({
                            ...editLogin,
                            password: e.target.value,
                          })
                        }
                      />
                      <div className="row">
                        <button
                          className="btn sm pri"
                          onClick={() => saveLogin(u)}
                          disabled={
                            editLogin.username.length < 4 ||
                            (!!editLogin.password &&
                              editLogin.password.length < 6) ||
                            (!u.username && !editLogin.password)
                          }
                        >
                          저장
                        </button>
                        <button
                          className="btn sm ghost"
                          onClick={() => setEditLogin(null)}
                        >
                          취소
                        </button>
                      </div>
                    </div>
                  ) : u.username ? (
                    u.username
                  ) : (
                    <span className="yel">없음</span>
                  )}
                </td>
                <td>
                  {editStores?.id === u.id ? (
                    <div className="col">
                      <StorePicker
                        value={editStores.storeIds}
                        onChange={(storeIds) =>
                          setEditStores({ id: u.id, storeIds })
                        }
                      />
                      <div className="row">
                        <button className="btn sm pri" onClick={saveStores}>
                          저장
                        </button>
                        <button
                          className="btn sm ghost"
                          onClick={() => setEditStores(null)}
                        >
                          취소
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span
                      onClick={() =>
                        setEditStores({
                          id: u.id,
                          storeIds: u.stores.map((s) => s.id),
                        })
                      }
                      style={{ cursor: 'pointer' }}
                    >
                      {u.stores.map((s) => s.name).join(', ')} ✎
                    </span>
                  )}
                </td>
                <td className="mut">{u.phone ?? '–'}</td>
                <td className="mut">{dt(u.lastLoginAt)}</td>
                <td align="right">
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button
                      className="btn sm"
                      onClick={() =>
                        setEditLogin({
                          id: u.id,
                          username: u.username ?? '',
                          password: '',
                        })
                      }
                    >
                      {u.username ? '아이디 · 비밀번호' : '아이디 만들기'}
                    </button>
                    <button
                      className="btn sm ghost"
                      onClick={() => toggleActive(u)}
                    >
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
  );
}

/* ───────────── 계정 요청 ───────────── */

function AccountRequests({ onGoOwner }: { onGoOwner: () => void }) {
  const [rows, setRows] = useState<AccountRequestRow[] | null>(null);
  const [issued, setIssued] = useState<{
    username: string;
    password: string;
    name: string;
    storeName: string;
    created: boolean;
  } | null>(null);
  const [busy, setBusy] = useState('');
  const [ids, setIds] = useState<Record<string, string>>({});
  const reload = useCallback(() => {
    api<AccountRequestRow[]>('account-requests')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(reload, [reload]);
  const setStatus = async (id: string, status: 'done' | 'rejected') => {
    if (
      status === 'done' &&
      !confirm(
        '계정을 발급하지 않고 처리 완료로만 바꿀까요? (점주 계정 탭에서 이미 처리한 경우)',
      )
    )
      return;
    try {
      await api(`account-requests/${id}`, {
        method: 'PATCH',
        body: { status },
      });
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const issue = async (r: AccountRequestRow) => {
    if (
      !confirm(
        `${r.store?.name ?? ''} ${r.name} 점주님께 임시 비밀번호를 발급할까요? 이미 계정이 있으면 비밀번호가 바뀌고 기존 로그인은 풀려요.`,
      )
    )
      return;
    setBusy(r.id);
    try {
      setIssued(
        await api(`account-requests/${r.id}/issue`, {
          method: 'POST',
          body: { username: ids[r.id] || undefined },
        }),
      );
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
          title={`${issued.storeName} · ${issued.name} 점주님 계정`}
          right={
            <button className="btn sm ghost" onClick={() => setIssued(null)}>
              닫기
            </button>
          }
        >
          <div className="grid g2">
            <div>
              <div className="xs mut">아이디</div>
              <div style={{ fontSize: 26, fontWeight: 800 }}>
                {issued.username}
              </div>
            </div>
            <div>
              <div className="xs mut">임시 비밀번호</div>
              <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 2 }}>
                {issued.password}
              </div>
            </div>
          </div>
          <div className="note" style={{ marginTop: 8 }}>
            {issued.created
              ? '점주 계정을 새로 만들었어요. '
              : '기존 점주 계정의 비밀번호를 바꿨어요. '}
            임시 비밀번호는 지금 한 번만 보여요. 점주님께 직접 전달하고, 포털에
            들어가서 <b>비밀번호</b> 메뉴에서 바꾸도록 안내해 주세요.
          </div>
        </Card>
      )}
      <Card title="점주 계정 요청">
        <div className="note" style={{ marginBottom: 12 }}>
          점주가 로그인 화면에서 남긴 요청이에요. <b>발급</b>을 누르면 요청한
          번호의 점주 계정이 있으면 그 계정의 비밀번호를, 없으면 넣은 아이디로
          계정을 만들어 임시 비밀번호를 발급하고 처리 완료로 바꿔요. 새 계정이면
          아이디를 먼저 넣어 주세요. 계정을 직접 손보려면{' '}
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
          <SkTable rows={3} cols={6} title={false} card={false} />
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
                    {r.status === 'open'
                      ? '대기'
                      : r.status === 'done'
                        ? '처리 완료'
                        : '반려'}
                  </td>
                  <td align="right">
                    {r.status !== 'rejected' && (
                      <div
                        className="row"
                        style={{ justifyContent: 'flex-end' }}
                      >
                        <input
                          style={{ width: 130 }}
                          autoComplete="off"
                          autoCapitalize="none"
                          placeholder="새 계정 아이디"
                          value={ids[r.id] ?? ''}
                          onChange={(e) =>
                            setIds({
                              ...ids,
                              [r.id]: toUsername(e.target.value),
                            })
                          }
                        />
                        <button
                          className={`btn sm ${r.status === 'open' ? 'pri' : ''}`}
                          onClick={() => issue(r)}
                          disabled={busy === r.id}
                        >
                          {r.status === 'open' ? '발급' : '다시 발급'}
                        </button>
                        {r.status === 'open' && (
                          <>
                            <button
                              className="btn sm ghost"
                              onClick={() => setStatus(r.id, 'done')}
                            >
                              처리만 완료
                            </button>
                            <button
                              className="btn sm ghost"
                              onClick={() => setStatus(r.id, 'rejected')}
                            >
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

'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import { Icon, TbPanel, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { BRAND, storeShort } from '@/design/brand';
import { Field, Lv, SetDialog, copyText } from './parts';
import { ago, daysAgo, digits, errMsg, fullTime, toUsername, type AccountRequestRow, type Issued, type Tab, type UserRow } from './model';

/* =====================================================================
 * 계정 요청 탭 2차: "처리할 요청이 몇 건이고, 발급하면 무슨 일이 생기나"
 *   ① 윗부분 왼쪽: 기다리는 요청 수(큰 숫자) · 가장 오래된 요청 · 처리 완료 · 반려 · 최근 7일
 *      윗부분 오른쪽: 처리할 요청 (오래 기다린 순). 줄마다 "이 번호로 된 계정이 있어요(비밀번호만 바뀜) / 없어요(새 계정)"
 *      + 발급 · 처리만 완료 · 반려
 *   ② 지난 요청 (처리 완료 · 반려, 처리 완료는 다시 발급) ③ 요청은 이렇게 처리돼요
 *   팝업: 발급(아이디 입력 → 결과: 아이디 · 임시 비밀번호 한 번만, 복사) · 처리만 완료 확인
 *   API 는 옛 AccountRequests 와 같다 (account-requests · :id PATCH · :id/issue)
 *   계정이 이미 있는지는 점주 계정의 휴대폰 번호로 화면에서 미리 짐작한다 (서버도 같은 번호로 찾는다)
 * ===================================================================== */

const short = (r: AccountRequestRow) => (r.store ? storeShort(r.store.name) : '매장 모름');

export function RequestTab({
  rows,
  owners,
  onGo,
  reload,
  setRows,
}: {
  rows: AccountRequestRow[];
  owners: UserRow[];
  onGo: (t: Tab) => void;
  reload: () => void;
  setRows: Dispatch<SetStateAction<AccountRequestRow[] | null>>;
}) {
  const open = rows.filter((r) => r.status === 'open').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const past = rows.filter((r) => r.status !== 'open').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const existing = (r: AccountRequestRow) => owners.find((o) => digits(o.phone) && digits(o.phone) === digits(r.phone)) ?? null;
  const [issue, setIssue] = useState<AccountRequestRow | null>(null);
  const [done, setDone] = useState<AccountRequestRow | null>(null);

  const setStatus = async (r: AccountRequestRow, status: 'done' | 'rejected') => {
    try {
      await api(`account-requests/${r.id}`, { method: 'PATCH', body: { status } });
      setRows((l) => (l ? l.map((x) => (x.id === r.id ? { ...x, status } : x)) : l));
      toast(status === 'done' ? '처리 완료로 바꿨어요.' : `${short(r)} ${r.name} 요청을 반려했어요.`);
      reload();
      return true;
    } catch (e) {
      toast(errMsg(e));
      return false;
    }
  };

  return (
    <div className="tb-stack tb-settings-x">
      <TbPanel className="tb-hero">
        <ReqK rows={rows} open={open} existing={existing} />
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>처리할 요청</h2>
            <p>{open.length ? `${open.length}건 · 오래 기다린 순` : '없어요'}</p>
          </header>
          {open.length ? (
            <ul className="tb-settings-rq">
              {open.map((r) => {
                const ex = existing(r);
                const late = (daysAgo(r.createdAt) ?? 0) >= 1;
                return (
                  <li key={r.id}>
                    <div className="i">
                      <p className="t">
                        {short(r)} · {r.name}
                        {late ? <Lv tone="warn">{ago(r.createdAt)}</Lv> : <span className="w">{ago(r.createdAt)}</span>}
                      </p>
                      <p className="d">
                        {r.phone}
                        <span className="sep" aria-hidden="true" />
                        {ex ? (
                          <>
                            <b>{ex.username ?? ex.name}</b> 계정이 있어요 · 비밀번호만 새로 줘요
                          </>
                        ) : (
                          <>이 번호로 된 계정이 없어요 · 새 계정을 만들어요</>
                        )}
                      </p>
                    </div>
                    <div className="a">
                      <button type="button" className="tb-btn tb-btn-pri" onClick={() => setIssue(r)}>
                        발급
                      </button>
                      <button type="button" className="tb-btn tb-btn-text" onClick={() => setDone(r)}>
                        처리만 완료
                      </button>
                      <button type="button" className="tb-btn tb-btn-text" onClick={() => void setStatus(r, 'rejected')}>
                        반려
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="tb-empty">기다리는 요청이 없어요. 점주가 로그인 화면에서 계정을 요청하면 여기에 나와요.</p>
          )}
          <p className="tb-foot">
            계정을 직접 손보려면{' '}
            <button type="button" className="tb-link" onClick={() => onGo('owner')}>
              점주 계정
            </button>
            에서 해요.
          </p>
        </div>
      </TbPanel>

      <TbPanel title="지난 요청" note={past.length ? `${past.length}건 · 최근 순` : undefined}>
        {past.length ? (
          <div className="tb-settings-past" role="table" aria-label="지난 계정 요청">
            <div className="tb-settings-past-h" role="row">
              <span role="columnheader">상태</span>
              <span role="columnheader">매장 · 이름</span>
              <span role="columnheader">휴대폰</span>
              <span role="columnheader">요청 시각</span>
              <span role="columnheader" />
            </div>
            {past.map((r) => (
              <div key={r.id} role="row" className="tb-settings-past-r">
                <span role="cell">
                  <Lv>{r.status === 'done' ? '처리 완료' : '반려'}</Lv>
                </span>
                <span role="cell" className="n">
                  {short(r)} · {r.name}
                </span>
                <span role="cell" className="v">
                  {r.phone}
                </span>
                <span role="cell" className="v" title={fullTime(r.createdAt)}>
                  {ago(r.createdAt)}
                </span>
                <span role="cell" className="a">
                  {r.status === 'done' ? (
                    <button type="button" className="tb-btn tb-btn-text" onClick={() => setIssue(r)}>
                      다시 발급
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="tb-empty">지난 요청이 없어요.</p>
        )}
      </TbPanel>

      <TbPanel title="요청은 이렇게 처리돼요">
        <ol className="tb-settings-steps">
          <li>
            <b>점주가 요청해요</b>
            <span>점주 포털 로그인 화면의 &apos;계정 요청&apos;에 매장 · 이름 · 휴대폰을 남겨요.</span>
          </li>
          <li>
            <b>발급을 눌러요</b>
            <span>그 번호의 점주 계정이 있으면 비밀번호를 새로 만들고, 없으면 넣은 아이디로 계정을 만들어요. 요청은 처리 완료로 바뀌어요.</span>
          </li>
          <li>
            <b>직접 전달해요</b>
            <span>임시 비밀번호는 한 번만 보여요. 점주님께 전달하고 포털 &apos;비밀번호&apos; 메뉴에서 바꾸도록 안내해 주세요.</span>
          </li>
        </ol>
      </TbPanel>

      {issue ? <IssueDialog r={issue} existing={existing(issue)} onClose={() => setIssue(null)} onIssued={reload} /> : null}
      {done ? (
        <SetDialog
          size="s"
          title="처리만 완료할까요?"
          note={`${short(done)} · ${done.name} · ${done.phone}`}
          onClose={() => setDone(null)}
          footer={
            <>
              <button type="button" className="tb-btn" onClick={() => setDone(null)}>
                취소
              </button>
              <button
                type="button"
                className="tb-btn tb-btn-pri"
                onClick={async () => {
                  if (await setStatus(done, 'done')) setDone(null);
                }}
              >
                처리 완료로 바꾸기
              </button>
            </>
          }
        >
          <p className="tb-settings-note">계정을 발급하지 않고 요청만 처리 완료로 바꿔요. 점주 계정 탭에서 이미 아이디 · 비밀번호를 정해 준 경우에 써요.</p>
        </SetDialog>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function ReqK({ rows, open, existing }: { rows: AccountRequestRow[]; open: AccountRequestRow[]; existing: (r: AccountRequestRow) => UserRow | null }) {
  const oldest = open[0];
  const week = rows.filter((r) => (daysAgo(r.createdAt) ?? 99) < 7).length;
  const ex = open.filter((r) => existing(r)).length;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">기다리는 계정 요청</p>
      <p className="tb-hero-v">
        {open.length}
        <span className="tb-u">건</span>
      </p>
      <p className="tb-hero-d">
        {oldest ? <TbTag tone="warn">가장 오래된 요청 {ago(oldest.createdAt)}</TbTag> : <TbTag tone="info">모두 처리했어요</TbTag>}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>새 계정을 만들 요청</dt>
          <dd>{open.length - ex}건</dd>
        </div>
        <div>
          <dt>비밀번호만 새로 줄 요청</dt>
          <dd>{ex}건</dd>
        </div>
        <div>
          <dt>처리 완료</dt>
          <dd>{rows.filter((r) => r.status === 'done').length}건</dd>
        </div>
        <div>
          <dt>반려</dt>
          <dd>{rows.filter((r) => r.status === 'rejected').length}건</dd>
        </div>
        <div>
          <dt>최근 7일 요청</dt>
          <dd>{week}건</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 발급 팝업: 확인 → 결과(아이디 · 임시 비밀번호 한 번만) ---------- */
function IssueDialog({ r, existing, onClose, onIssued }: { r: AccountRequestRow; existing: UserRow | null; onClose: () => void; onIssued: () => void }) {
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Issued | null>(null);
  const issue = async () => {
    setBusy(true);
    try {
      const out = await api<Issued>(`account-requests/${r.id}/issue`, { method: 'POST', body: { username: id || undefined } });
      setRes(out);
      onIssued();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (t: string, what: string) => toast((await copyText(t)) ? `${what}을 복사했어요.` : '복사하지 못했어요. 직접 적어 주세요.');

  if (res) {
    const msg = `[${BRAND.name} 점주 포털] 아이디 ${res.username} / 임시 비밀번호 ${res.password}\n로그인한 뒤 '비밀번호' 메뉴에서 꼭 바꿔 주세요.`;
    return (
      <SetDialog
        size="m"
        persist
        title={`${storeShort(res.storeName)} · ${res.name} 점주님 계정`}
        note={res.created ? '점주 계정을 새로 만들었어요' : '기존 점주 계정의 비밀번호를 바꿨어요'}
        onClose={onClose}
        footer={
          <>
            <button type="button" className="tb-btn" onClick={() => void copy(msg, '전달 문구')}>
              <Icon name="copy" size={16} />
              전달 문구 복사
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={onClose}>
              전달했어요
            </button>
          </>
        }
      >
        <div className="tb-settings-cred">
          <div>
            <p className="l">아이디</p>
            <p className="v">{res.username}</p>
            <button type="button" className="tb-btn tb-btn-text" onClick={() => void copy(res.username, '아이디')}>
              <Icon name="copy" size={14} />
              복사
            </button>
          </div>
          <div>
            <p className="l">임시 비밀번호</p>
            <p className="v is-pw">{res.password}</p>
            <button type="button" className="tb-btn tb-btn-text" onClick={() => void copy(res.password, '임시 비밀번호')}>
              <Icon name="copy" size={14} />
              복사
            </button>
          </div>
        </div>
        <p className="tb-settings-note is-warn">임시 비밀번호는 지금 한 번만 보여요. 점주님께 직접 전달하고, 포털에 들어가서 &apos;비밀번호&apos; 메뉴에서 바꾸도록 안내해 주세요.</p>
      </SetDialog>
    );
  }

  return (
    <SetDialog
      size="s"
      title={r.status === 'open' ? '임시 비밀번호 발급' : '다시 발급'}
      note={`${short(r)} · ${r.name} · ${r.phone}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy || (!existing && id.length < 4)} onClick={() => void issue()}>
            발급
          </button>
        </>
      }
    >
      {existing ? (
        <p className="tb-settings-note">
          이 번호로 된 점주 계정이 있어요 · <b>{existing.username ?? existing.name}</b> ({existing.stores.map((s) => storeShort(s.name)).join(' · ') || '매장 없음'}). 발급하면 비밀번호가 바뀌고 기존 로그인은 풀려요.
        </p>
      ) : (
        <>
          <p className="tb-settings-note">이 번호로 된 점주 계정이 없어요. 아래 아이디로 새 계정을 만들고 임시 비밀번호를 발급해요.</p>
          <div className="tb-settings-fg is-one">
            <Field label="새 계정 아이디" hint="영문 소문자 · 숫자 4~20자 · 점주님이 로그인할 때 써요">
              <input className="tb-in" autoComplete="off" autoCapitalize="none" placeholder="예: pangyo01" value={id} onChange={(e) => setId(toUsername(e.target.value))} />
            </Field>
          </div>
        </>
      )}
      <p className="tb-settings-hint">발급하면 요청은 처리 완료로 바뀌어요. 임시 비밀번호는 다음 화면에서 한 번만 보여요.</p>
    </SetDialog>
  );
}

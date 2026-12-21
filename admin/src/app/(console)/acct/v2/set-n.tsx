'use client';

import './acct-misc-n.css';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { SkForm, TbPanel, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { addYm, ymNow } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctErr, digits, manW } from './acct-kit';

/* =====================================================================
 * 회계 설정 2차. 옛 SettingsTab 과 같은 값 · 같은 API (billing/settings GET · PUT, 받은 값 전체를 그대로 돌려 보낸다)
 *   ① 입금 계좌 · 사업자: 입금 계좌 · 본사 사업자등록번호
 *   ② 납부일: 로열티 · 물류비 (다음 달 며칠까지)
 *   ③ 오픈비 기본값: 가맹 가입비 · 교육비 · 계약이행보증금
 *   맨 아래 저장 줄: 바뀐 게 있을 때만 저장 · 되돌리기. 틀린 값은 칸 바로 아래에 알려 주고 저장을 막는다 (알림 창 없음)
 *   쓰기 권한이 없으면 칸은 읽기만 되고 저장 줄 대신 안내를 보인다
 * ===================================================================== */

interface Settings {
  bank?: string;
  hqBizNo?: string;
  royaltyDueDay: number;
  supplyDueDay: number;
  openFees: { join: number; edu: number; deposit: number };
}
/** 입력 중인 값. 숫자도 글자로 들고 있어야 지우고 다시 쓸 수 있다 */
interface Draft {
  bank: string;
  hqBizNo: string;
  roy: string;
  sup: string;
  join: string;
  edu: string;
  deposit: string;
}
const toDraft = (s: Settings): Draft => ({
  bank: s.bank ?? '',
  hqBizNo: s.hqBizNo ?? '',
  roy: String(s.royaltyDueDay),
  sup: String(s.supplyDueDay),
  join: String(s.openFees.join),
  edu: String(s.openFees.edu),
  deposit: String(s.openFees.deposit),
});
/** 사업자등록번호: 숫자만 받아 000-00-00000 으로 맞춘다 */
const bizChange = (v: string) => {
  const d = digits(v).slice(0, 10);
  return d.length <= 3 ? d : d.length <= 5 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
};
const comma = (v: string) => (v ? Number(v).toLocaleString('ko-KR') : '');

/** 칸마다 틀린 곳 (빈 글자 = 괜찮음) */
function check(f: Draft) {
  const day = (v: string) => (!v ? '날짜를 넣어 주세요' : Number(v) < 1 || Number(v) > 28 ? '1일부터 28일 사이로 넣어 주세요' : '');
  const biz = f.hqBizNo && digits(f.hqBizNo).length !== 10 ? '숫자 10자리로 넣어 주세요 (예: 644-86-01384)' : '';
  return { roy: day(f.roy), sup: day(f.sup), hqBizNo: biz };
}

export function SetN({ c }: { c: AcctCtx }) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [f, setF] = useState<Draft | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  useEffect(() => {
    let dead = false;
    setErr('');
    api<Settings>('billing/settings')
      .then((s) => {
        if (dead) return;
        setSaved(s);
        setF(toDraft(s));
      })
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [again]);

  if (err) return (
      <div className="tb-stack tb-acct-n tb-acctm">
        <AcctErr what="회계 설정" msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!saved || !f)
    return (
      <div className="tb-stack tb-acct-n tb-acctm">
        <SkForm fields={7} label="회계 설정을 불러오는 중" />
      </div>
    );

  const ro = !c.canWrite;
  const bad = check(f);
  const hasBad = Object.values(bad).some(Boolean);
  const base = toDraft(saved);
  const changedN = (Object.keys(f) as (keyof Draft)[]).filter((k) => f[k] !== base[k]).length;
  const set = (k: keyof Draft, v: string) => {
    setSaveErr('');
    setF({ ...f, [k]: v });
  };

  const save = async () => {
    if (hasBad || !changedN || busy) return;
    setBusy(true);
    setSaveErr('');
    // 옛 화면처럼 받은 설정 전체에 고친 값만 얹어 보낸다. 처음부터 없던 글자 칸은 비어 있으면 그대로 빼 둔다
    const body: Settings = {
      ...saved,
      bank: saved.bank === undefined && !f.bank ? undefined : f.bank,
      hqBizNo: saved.hqBizNo === undefined && !f.hqBizNo ? undefined : f.hqBizNo,
      royaltyDueDay: Number(f.roy),
      supplyDueDay: Number(f.sup),
      openFees: { ...saved.openFees, join: Number(f.join) || 0, edu: Number(f.edu) || 0, deposit: Number(f.deposit) || 0 },
    };
    try {
      const s = await api<Settings>('billing/settings', { method: 'PUT', body });
      setSaved(s);
      setF(toDraft(s));
      toast('저장했어요');
      c.changed();
    } catch (e) {
      setSaveErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cur = ymNow();
  const dueEx = (v: string, what: string) =>
    !v || Number(v) < 1 || Number(v) > 28 ? undefined : `예: ${Number(cur.slice(5))}월분 ${what}는 ${Number(addYm(cur, 1).slice(5))}월 ${Number(v)}일까지 내요`;
  const won = (k: 'join' | 'edu' | 'deposit', label: string, hint?: string) => (
    <Field label={label} hint={f[k] && Number(f[k]) >= 1e4 ? `${manW(Number(f[k]))}원${hint ? ` · ${hint}` : ''}` : hint}>
      {(id, desc) => (
        <span className="tb-acctm-in">
          <input id={id} aria-describedby={desc} className="tb-in is-num" inputMode="numeric" readOnly={ro} value={comma(f[k])} onChange={(e) => set(k, digits(e.target.value).slice(0, 12))} />
          <em>원</em>
        </span>
      )}
    </Field>
  );

  return (
    <div className="tb-stack tb-acct-n tb-acctm">
      {ro ? <p className="tb-acctm-ro">보기 권한만 있어요. 설정을 바꾸려면 회계 쓰기 권한이 필요해요.</p> : null}

      <TbPanel title="입금 계좌 · 사업자" note="청구서 · 점주 앱 · 세금계산서에 들어가요">
        <div className="tb-acctm-form">
          <Field
            wide
            label="입금 계좌"
            hint={f.bank ? '청구서 · 점주 앱에 그대로 보여요' : undefined}
            warn={!f.bank ? '비워 두면 청구서 · 점주 앱에 입금 계좌가 안 보여요' : undefined}
          >
            {(id, desc) => (
              <input id={id} aria-describedby={desc} className="tb-in" value={f.bank} readOnly={ro} placeholder="예: 농협 000-0000-0000-00 / 주식회사 푸름에프엔비" onChange={(e) => set('bank', e.target.value)} />
            )}
          </Field>
          <Field label="본사 사업자등록번호" hint="세금계산서 CSV의 공급자 번호예요" error={bad.hqBizNo}>
            {(id, desc) => (
              <input
                id={id}
                aria-describedby={desc}
                aria-invalid={!!bad.hqBizNo}
                className="tb-in is-num"
                inputMode="numeric"
                maxLength={12}
                value={f.hqBizNo}
                readOnly={ro}
                placeholder="644-86-01384"
                onChange={(e) => set('hqBizNo', bizChange(e.target.value))}
              />
            )}
          </Field>
        </div>
      </TbPanel>

      <TbPanel title="납부일" note="청구서를 만들 때 기한으로 들어가요 · 다음 달 기준">
        <div className="tb-acctm-form">
          <Field label="로열티 납부일" hint={dueEx(f.roy, '로열티')} error={bad.roy}>
            {(id, desc) => (
              <span className="tb-acctm-in is-s">
                <em>다음 달</em>
                <input id={id} aria-describedby={desc} aria-invalid={!!bad.roy} className="tb-in is-num" inputMode="numeric" maxLength={2} readOnly={ro} value={f.roy} onChange={(e) => set('roy', digits(e.target.value).slice(0, 2))} />
                <em>일</em>
              </span>
            )}
          </Field>
          <Field label="물류비 납부일" hint={dueEx(f.sup, '물류비')} error={bad.sup}>
            {(id, desc) => (
              <span className="tb-acctm-in is-s">
                <em>다음 달</em>
                <input id={id} aria-describedby={desc} aria-invalid={!!bad.sup} className="tb-in is-num" inputMode="numeric" maxLength={2} readOnly={ro} value={f.sup} onChange={(e) => set('sup', digits(e.target.value).slice(0, 2))} />
                <em>일</em>
              </span>
            )}
          </Field>
        </div>
      </TbPanel>

      <TbPanel title="오픈비 기본값" note="오픈비 청구서를 만들 때 미리 채워져요. 청구서마다 고칠 수 있어요">
        <div className="tb-acctm-form is-3">
          {won('join', '가맹 가입비')}
          {won('edu', '교육비')}
          {won('deposit', '계약이행보증금', '세금계산서 대상이 아니에요')}
        </div>
      </TbPanel>

      {ro ? null : (
        <div className="tb-acctm-save">
          <p className={saveErr ? 'tb-acct-loss' : ''} role={saveErr ? 'alert' : undefined} aria-live="polite">
            {saveErr ? `저장하지 못했어요. ${saveErr}` : hasBad ? '칸 아래 안내대로 고치면 저장할 수 있어요' : changedN ? `바뀐 칸 ${changedN}개` : '바뀐 내용이 없어요'}
          </p>
          {changedN ? (
            <button
              type="button"
              className="tb-btn tb-btn-text"
              disabled={busy}
              onClick={() => {
                setF(base);
                setSaveErr('');
              }}
            >
              되돌리기
            </button>
          ) : null}
          <button type="button" className="tb-btn tb-btn-pri" disabled={!changedN || hasBad || busy} onClick={() => void save()}>
            {busy ? '저장하는 중' : '저장'}
          </button>
        </div>
      )}
    </div>
  );
}

/** 입력 칸 한 개: 라벨 → 칸 → (틀림 · 주의 · 도움말 중 하나) */
function Field({
  label,
  hint,
  warn,
  error,
  wide,
  children,
}: {
  label: string;
  hint?: ReactNode;
  warn?: ReactNode;
  error?: string;
  wide?: boolean;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const msg = error || warn || hint;
  const did = msg ? `${id}-m` : undefined;
  return (
    <div className={`tb-acctm-f ${wide ? 'is-wide' : ''}`}>
      <label htmlFor={id} className="l">
        {label}
      </label>
      {children(id, did)}
      {msg ? (
        <p id={did} className={`m ${error ? 'is-err' : warn ? 'is-warn' : ''}`}>
          {msg}
        </p>
      ) : null}
    </div>
  );
}

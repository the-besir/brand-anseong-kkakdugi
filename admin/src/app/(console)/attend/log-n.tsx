'use client';

import '../contract/v2/form-n.css';
import { useEffect, useMemo, useState } from 'react';
import { TbPanel, TbSelect, TbStats, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { DateField, DateTimeField } from '@/components/date-field';
import { Ask, ContractDialog } from '../contract/v2/dialog-n';
import { AcctErr, AcctSk } from '../acct/v2/acct-kit';
import { addDay, dayL, dur, fromLocal, hours, kday, khm, klocal, type PunchRow, type ReqRow, type Site, type Staff } from './kit';

interface Overview {
  today: string;
  working: { id: string; staffName: string; storeId: string; storeName: string; inAt: string }[];
  missedOut: number;
  todayStaff: number;
  openRequests: number;
}

const ST: Record<PunchRow['status'], [string, 'info' | 'accent' | 'warn' | undefined]> = {
  done: ['', undefined],
  working: ['근무 중', 'accent'],
  missed: ['퇴근 안 찍음', 'warn'],
};

/** 기록 탭: 지금 근무 중 · 직원 요청 · 기간별 출퇴근 표 (고치기 · 넣기 · 지우기 · 내보내기) */
export function LogN({ canWrite }: { canWrite: boolean }) {
  const today = kday();
  const [from, setFrom] = useState(addDay(today, -6));
  const [to, setTo] = useState(today);
  const [storeId, setStoreId] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<PunchRow[] | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const [ov, setOv] = useState<Overview | null>(null);
  const [reqs, setReqs] = useState<ReqRow[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [dlg, setDlg] = useState<{ p: PunchRow | null } | null>(null);

  useEffect(() => {
    let dead = false;
    setErr('');
    const qs = new URLSearchParams({ from, to, ...(storeId ? { storeId } : {}) });
    api<PunchRow[]>(`attend/punches?${qs}`)
      .then((r) => !dead && setRows(r))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [from, to, storeId, tick]);
  useEffect(() => {
    api<Overview>('attend/overview')
      .then(setOv)
      .catch(() => undefined);
    api<ReqRow[]>('attend/requests')
      .then(setReqs)
      .catch(() => undefined);
  }, [tick]);
  useEffect(() => {
    api<Site[]>('attend/sites')
      .then(setSites)
      .catch(() => undefined);
    api<Staff[]>('attend/staff')
      .then(setStaff)
      .catch(() => undefined);
  }, []);

  const shown = useMemo(() => (rows ?? []).filter((r) => !q.trim() || r.staffName.includes(q.trim())), [rows, q]);
  const totalMin = shown.reduce((s, r) => s + r.minutes, 0);
  const reload = () => setTick((t) => t + 1);

  const done = async (id: string) => {
    try {
      await api(`attend/requests/${id}/done`, { method: 'POST' });
      setReqs((r) => r.filter((x) => x.id !== id));
      toast('처리했어요');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const csv = () => {
    const head = ['날짜', '매장', '직원', '출근', '퇴근', '휴게(분)', '근무(분)', '출근 거리(m)', '퇴근 거리(m)', '상태', '메모'];
    const lines = shown.map((r) =>
      [r.day, r.storeName, r.staffName, khm(r.inAt), r.outAt ? khm(r.outAt) : '', r.breakMin ?? '자동', r.minutes, r.inDist ?? '', r.outDist ?? '', ST[r.status][0] || '정상', r.note ?? '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `출퇴근_${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const storeOpts = [{ value: '', label: '모든 매장' }, ...sites.map((s) => ({ value: s.id, label: s.short, hint: s.type === 'DIRECT' ? '직영' : undefined }))];

  return (
    <div className="tb-stack tb-att">
      <TbPanel className="tb-att-now">
        <TbStats
          items={[
            { label: '지금 근무 중', value: `${ov?.working.length ?? '—'}명` },
            { label: '오늘 출근', value: `${ov?.todayStaff ?? '—'}명` },
            { label: '퇴근 안 찍음', value: `${ov?.missedOut ?? '—'}건`, tone: ov?.missedOut ? 'down' : undefined },
            { label: '고쳐 달라는 요청', value: `${reqs.length}건`, tone: reqs.length ? 'down' : undefined },
          ]}
        />
        {ov?.working.length ? (
          <ul className="tb-att-chips" aria-label="지금 근무 중">
            {ov.working.map((w) => (
              <li key={w.id}>
                <b>{w.staffName}</b>
                <span>
                  {w.storeName} · {khm(w.inAt)}부터
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </TbPanel>

      {reqs.length ? (
        <TbPanel title="직원이 보낸 요청" note="기록을 고친 뒤 처리 완료를 눌러 주세요">
          <ul className="tb-att-reqs">
            {reqs.map((r) => (
              <li key={r.id}>
                <div>
                  <b>
                    {r.staffName} · {r.storeName}
                  </b>
                  <span>
                    {dayL(r.day)} · {r.text}
                  </span>
                </div>
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => {
                    setFrom(r.day < from ? r.day : from);
                    setQ(r.staffName);
                  }}
                >
                  기록 보기
                </button>
                {canWrite ? (
                  <button type="button" className="tb-btn" onClick={() => void done(r.id)}>
                    처리 완료
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </TbPanel>
      ) : null}

      <div className="tb-ctl tb-att-ctl">
        <DateField value={from} max={to} ariaLabel="시작일" onChange={setFrom} />
        <span>~</span>
        <DateField value={to} min={from} max={today} ariaLabel="끝날" onChange={setTo} />
        <TbSelect label="매장" value={storeId} options={storeOpts} onChange={setStoreId} searchable />
        <input className="tb-in tb-att-q" placeholder="직원 이름" value={q} onChange={(e) => setQ(e.target.value)} aria-label="직원 이름으로 찾기" />
        <span className="tb-grow" />
        <button type="button" className="tb-btn" onClick={csv} disabled={!shown.length}>
          엑셀로 받기
        </button>
        {canWrite ? (
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => setDlg({ p: null })}>
            기록 넣기
          </button>
        ) : null}
      </div>

      {err ? (
        <AcctErr what="출퇴근 기록" msg={err} retry={reload} />
      ) : !rows ? (
        <AcctSk label="출퇴근 기록을 불러오는 중" />
      ) : (
        <TbPanel title="출퇴근 기록" note={`${shown.length}건 · ${dur(totalMin)}`}>
          {shown.length ? (
            <div className="tb-tw">
              <table className="tb-table tb-att-table">
                <thead>
                  <tr>
                    <th className="l">날짜</th>
                    <th className="l">매장</th>
                    <th className="l">직원</th>
                    <th>출근</th>
                    <th>퇴근</th>
                    <th>휴게</th>
                    <th>근무(시간)</th>
                    <th>매장까지</th>
                    <th className="l">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className={canWrite ? 'is-pick' : undefined} onClick={canWrite ? () => setDlg({ p: r }) : undefined}>
                      <td className="l">{dayL(r.day)}</td>
                      <td className="l">{r.storeName}</td>
                      <td className="l b">{r.staffName}</td>
                      <td>{khm(r.inAt)}</td>
                      <td>{r.outAt ? `${kday(r.outAt) !== r.day ? '다음날 ' : ''}${khm(r.outAt)}` : '—'}</td>
                      <td>{r.breakMin == null ? <span className="tb-cell-s">자동</span> : `${r.breakMin}분`}</td>
                      <td className="b">{r.outAt ? hours(r.minutes) : '—'}</td>
                      <td>
                        <span className="tb-cell-s">
                          {r.inDist != null ? `${r.inDist}m` : '—'} / {r.outDist != null ? `${r.outDist}m` : '—'}
                        </span>
                      </td>
                      <td className="l">
                        <span className="tb-att-tags">
                          {ST[r.status][0] ? <TbTag tone={ST[r.status][1]}>{ST[r.status][0]}</TbTag> : null}
                          {r.source === 'hq' ? <TbTag>본사가 넣음</TbTag> : r.edited ? <TbTag tone="info">고침</TbTag> : null}
                          {r.note ? <span className="tb-cell-s">{r.note}</span> : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="tb-empty">이 기간 기록이 없어요. 직원은 점주 앱 주소의 /work 에서 출퇴근을 찍어요.</p>
          )}
        </TbPanel>
      )}
      <p className="tb-foot">
        직원 앱에서 매장 반경 안에서만 찍혀요(계정 탭에서 매장 위치 · 반경). 16시간 넘게 퇴근을 안 찍으면 &lsquo;퇴근 안 찍음&rsquo;으로 보여요. 고친 기록은 누가 언제
        고쳤는지 남아요.
      </p>
      {dlg ? <PunchDlg p={dlg.p} sites={sites} staff={staff} onClose={() => setDlg(null)} onSaved={reload} /> : null}
    </div>
  );
}

/* ---------- 기록 넣기 · 고치기 창 ---------- */
function PunchDlg({ p, sites, staff, onClose, onSaved }: { p: PunchRow | null; sites: Site[]; staff: Staff[]; onClose: () => void; onSaved: () => void }) {
  const [storeId, setStoreId] = useState(p?.storeId ?? sites[0]?.id ?? '');
  const inStore = staff.filter((s) => s.active && s.stores.some((x) => x.id === storeId));
  const [staffId, setStaffId] = useState(p?.staffId ?? '');
  const [inAt, setInAt] = useState(p ? klocal(p.inAt) : `${kday()}T09:00`);
  const [outAt, setOutAt] = useState(p?.outAt ? klocal(p.outAt) : p ? '' : `${kday()}T18:00`);
  const [brk, setBrk] = useState(p?.breakMin == null ? '' : String(p.breakMin));
  const [note, setNote] = useState(p?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!p && !inStore.some((s) => s.id === staffId)) setStaffId(inStore[0]?.id ?? '');
  }, [storeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        inAt: fromLocal(inAt),
        outAt: outAt ? fromLocal(outAt) : null,
        breakMin: brk === '' ? null : Number(brk),
        note: note.trim() || null,
      };
      if (p) await api(`attend/punches/${p.id}`, { method: 'PATCH', body });
      else {
        if (!staffId) throw new Error('직원을 골라 주세요');
        await api('attend/punches', { body: { ...body, staffId, storeId } });
      }
      toast(p ? '고쳤어요' : '넣었어요');
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!p) return;
    setBusy(true);
    try {
      await api(`attend/punches/${p.id}`, { method: 'DELETE' });
      toast('지웠어요');
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <ContractDialog
      title={p ? '출퇴근 기록 고치기' : '출퇴근 기록 넣기'}
      note={p ? `${p.staffName} · ${p.storeName} · ${dayL(p.day)}` : '직원이 앱으로 못 찍은 근무를 본사가 넣어요'}
      size="s"
      onClose={onClose}
      footer={
        ask && p ? (
          <Ask tone="risk" text={`${p.staffName} ${dayL(p.day)} 기록을 지울까요? 급여 계산에서도 빠져요.`} go="지우기" onGo={() => void del()} onBack={() => setAsk(false)} busy={busy} />
        ) : (
          <>
            {p ? (
              <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk(true)} disabled={busy}>
                지우기
              </button>
            ) : null}
            <p className="tb-contract-dlg-hint" />
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
              {busy ? '하는 중…' : p ? '고치기' : '넣기'}
            </button>
          </>
        )
      }
    >
      <div className="tb-contract-fgrid">
        {!p ? (
          <>
            <div className="tb-contract-fl">
              <span>매장</span>
              <TbSelect label="매장" value={storeId} options={sites.map((s) => ({ value: s.id, label: s.short }))} onChange={setStoreId} searchable />
            </div>
            <div className="tb-contract-fl">
              <span>직원</span>
              {inStore.length ? (
                <TbSelect label="직원" value={staffId} options={inStore.map((s) => ({ value: s.id, label: s.name }))} onChange={setStaffId} searchable />
              ) : (
                <em className="tb-contract-fmiss">이 매장 직원이 없어요. 계정 탭에서 먼저 넣어 주세요</em>
              )}
            </div>
          </>
        ) : null}
        <div className="tb-contract-fl is-wide">
          <span>출근</span>
          <DateTimeField value={inAt} ariaLabel="출근" onChange={setInAt} />
        </div>
        <div className="tb-contract-fl is-wide">
          <span>퇴근</span>
          {outAt ? (
            <span className="tb-att-out">
              <DateTimeField value={outAt} ariaLabel="퇴근" onChange={setOutAt} />
              <button type="button" className="tb-btn tb-btn-text" onClick={() => setOutAt('')}>
                퇴근 전으로
              </button>
            </span>
          ) : (
            <button type="button" className="tb-btn" onClick={() => setOutAt(`${inAt.slice(0, 10)}T${String(Math.min(23, Number(inAt.slice(11, 13)) + 8)).padStart(2, '0')}:00`)}>
              퇴근 시간 넣기
            </button>
          )}
        </div>
        <label className="tb-contract-fl">
          <span>휴게(분)</span>
          <input className="tb-in" inputMode="numeric" placeholder="비우면 자동 (4.5시간↑ 30분, 9시간↑ 60분)" value={brk} onChange={(e) => setBrk(e.target.value.replace(/[^\d]/g, ''))} />
        </label>
        <label className="tb-contract-fl">
          <span>메모</span>
          <input className="tb-in" placeholder="예: 퇴근 못 찍어서 본인 확인 후 넣음" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
    </ContractDialog>
  );
}

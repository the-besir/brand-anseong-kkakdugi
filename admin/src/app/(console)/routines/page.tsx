'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, Modal, toast, SkTable } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import './routines-m.css';
import { RoutinesN } from './v2/routines-n';

interface Run {
  id: string;
  routineKey: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  summary: Record<string, unknown> | null;
  error: string | null;
}
interface RoutineRow {
  key: string;
  label: string;
  desc: string;
  schedule: string;
  defaultSchedule: string;
  scheduleText: string;
  enabled: boolean;
  /** 2차 기능이라 꺼져 있음 (서버 PHASE2=on 으로 켬) */
  phase2?: boolean;
  running: boolean;
  last: Run | null;
  next: string | null;
}

const ST: Record<string, [string, string]> = {
  ok: ['성공', 'grn'],
  partial: ['일부 실패', 'yel'],
  failed: ['실패', 'red'],
  skipped: ['할 일 없음', ''],
  running: ['실행 중', 'blu'],
};
const dt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const slotLabel = (s: string | null) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} ${s.slice(11, 16)}` : '—');
const SUM_KO: Record<string, string> = {
  jobs: '작업',
  date: '날짜',
  mode: '방식',
  checked: '확인',
  notified: '알림',
  reason: '이유',
  runs: '실행 기록',
  notifications: '알림',
};
const sumText = (s: Record<string, unknown> | null) =>
  s
    ? Object.entries(s)
        .filter(([k]) => k !== 'status')
        .map(([k, v]) => `${SUM_KO[k] ?? k} ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ')
    : '';
const Tag = ({ s }: { s: string }) => {
  const [l, c] = ST[s] ?? [s, ''];
  return <span className={`tag ${c}`}>{l}</span>;
};

/** 2차 틀(?skin=n)에서는 새 화면, 원본은 그대로 */
export default function RoutinesPage() {
  const skin = useSkin();
  return skin !== 'orig' ? <RoutinesN /> : <RoutinesLegacy />;
}

/** 루틴: 정해진 시각에 도는 수집 · 알림 (기존 어사이드 루틴 대체). 켜고 끄기 · 일정 · 지금 실행 · 실행 기록 */
function RoutinesLegacy() {
  const [rows, setRows] = useState<RoutineRow[] | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [fk, setFk] = useState('');
  const [edit, setEdit] = useState<RoutineRow | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api<RoutineRow[]>('routines')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
    api<Run[]>(`routines/runs?limit=80${fk ? `&key=${encodeURIComponent(fk)}` : ''}`)
      .then(setRuns)
      .catch(() => setRuns([]));
  }, [fk]);
  useEffect(load, [load]);

  const patch = async (r: RoutineRow, body: { enabled?: boolean; schedule?: string | null }) => {
    try {
      const n = await api<RoutineRow>(`routines/${r.key}`, { method: 'PATCH', body });
      setRows((L) => (L ?? []).map((x) => (x.key === r.key ? n : x)));
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };
  const runNow = async (r: RoutineRow) => {
    if (!confirm(`'${r.label}'을 지금 실행할까요?`)) return;
    setBusy(r.key);
    try {
      const x = await api<{ status: string; error: string | null }>(`routines/${r.key}/run`, { method: 'POST' });
      toast(x.status === 'failed' ? `실패: ${x.error ?? ''}` : `${ST[x.status]?.[0] ?? x.status}`);
      load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const failed = (rows ?? []).filter((r) => r.enabled && r.last?.status === 'failed');
  const name = (k: string) => rows?.find((r) => r.key === k)?.label ?? k;

  return (
    <>
      {failed.length > 0 && (
        <div className="note red" style={{ marginBottom: 12 }}>
          최근 실행이 실패한 루틴 {failed.length}개: {failed.map((r) => r.label).join(', ')}
        </div>
      )}
      <Card title="루틴">
        {!rows ? (
          <SkTable rows={8} cols={5} title={false} card={false} />
        ) : !rows.length ? (
          <Empty>등록된 루틴이 없어요</Empty>
        ) : (
          <div className="tw routines-tw">
            <table>
              <tbody>
                <tr>
                  <th>루틴</th>
                  <th>일정</th>
                  <th>최근 실행</th>
                  <th>다음</th>
                  <th className="n">켜기</th>
                  <th />
                </tr>
                {rows.map((r) => (
                  <tr key={r.key} style={{ opacity: r.enabled ? 1 : 0.55 }}>
                    <td style={{ minWidth: 220 }}>
                      <b>{r.label}</b>
                      {r.phase2 && <span className="tag" style={{ marginLeft: 6 }}>2차 기능</span>}
                      <div className="xs mut">{r.desc}</div>
                    </td>
                    <td className="sm" style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn sm ghost" title={r.schedule} onClick={() => setEdit(r)}>
                        {r.scheduleText}
                        {r.schedule !== r.defaultSchedule && ' ✎'}
                      </button>
                    </td>
                    <td className="sm">
                      {r.running ? (
                        <Tag s="running" />
                      ) : r.last ? (
                        <>
                          <Tag s={r.last.status} /> <span className="xs mut">{dt(r.last.startedAt)}</span>
                          {r.last.error ? (
                            <div className="xs red">{r.last.error}</div>
                          ) : (
                            <div className="xs mut">{sumText(r.last.summary)}</div>
                          )}
                        </>
                      ) : (
                        <span className="mut">아직 없음</span>
                      )}
                    </td>
                    <td className="sm" style={{ whiteSpace: 'nowrap' }}>
                      {r.enabled ? slotLabel(r.next) : '꺼짐'}
                    </td>
                    <td className="n">
                      <input type="checkbox" style={{ width: 'auto' }} checked={r.enabled} disabled={r.phase2} onChange={(e) => void patch(r, { enabled: e.target.checked })} />
                    </td>
                    <td className="n">
                      <button className="btn sm" disabled={busy === r.key || r.running} onClick={() => runNow(r)}>
                        {busy === r.key ? '실행 중…' : '지금 실행'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="xs mut" style={{ marginTop: 8 }}>
          시각은 한국 시간이에요. 수집 루틴은 작업을 만들어 두고, 실제 수집은 작업 처리기가 이어서 해요. 실패하면 본사 관리자에게 알림이 가요(계속 실패해도 한 번).
        </div>
      </Card>

      <Card title="실행 기록">
        <div className="row wrap routines-ctl" style={{ gap: 8, marginBottom: 8 }}>
          <select style={{ width: 'auto' }} value={fk} onChange={(e) => setFk(e.target.value)}>
            <option value="">전체 루틴</option>
            {(rows ?? []).map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <span className="grow" />
          <button className="btn sm ghost" onClick={load}>
            새로고침
          </button>
        </div>
        {!runs.length ? (
          <Empty>실행 기록이 없어요</Empty>
        ) : (
          <div className="tw routines-log">
            <table>
              <tbody>
                <tr>
                  <th>시작</th>
                  <th>루틴</th>
                  <th>방식</th>
                  <th>결과</th>
                  <th>내용</th>
                </tr>
                {runs.map((x) => (
                  <tr key={x.id}>
                    <td className="sm" style={{ whiteSpace: 'nowrap' }}>
                      {dt(x.startedAt)}
                    </td>
                    <td className="sm">{name(x.routineKey)}</td>
                    <td className="xs mut">{x.trigger === 'manual' ? '손으로' : '일정'}</td>
                    <td>
                      <Tag s={x.status} />
                    </td>
                    <td className={`xs ${x.error ? 'red' : 'mut'}`}>{x.error ?? sumText(x.summary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit && <ScheduleEdit r={edit} onClose={() => setEdit(null)} onSave={async (s) => (await patch(edit, { schedule: s })) && setEdit(null)} />}
    </>
  );
}

function ScheduleEdit({ r, onClose, onSave }: { r: RoutineRow; onClose: () => void; onSave: (s: string | null) => void }) {
  const [v, setV] = useState(r.schedule);
  return (
    <Modal onClose={onClose}>
      <h2>{r.label} 일정</h2>
      <div className="fg">
        <div>
          <label>cron 식 (분 시 일 월 요일 · 한국 시간)</label>
          <input value={v} onChange={(e) => setV(e.target.value)} style={{ fontFamily: 'monospace' }} />
        </div>
        <div className="xs mut">
          예: <code>0 6,9 * * *</code> 매일 06:00 · 09:00 / <code>*/20 8-23 * * *</code> 08~23시 20분마다 / <code>0 10 * * 1</code> 매주 월요일 10:00
          <br />
          기본: <code>{r.defaultSchedule}</code>
        </div>
      </div>
      <div className="row" style={{ marginTop: 16, gap: 8 }}>
        <button className="btn ghost" onClick={() => onSave(null)}>
          기본으로
        </button>
        <span className="grow" />
        <button className="btn" onClick={onClose}>
          취소
        </button>
        <button className="btn pri" onClick={() => onSave(v.trim())}>
          저장
        </button>
      </div>
    </Modal>
  );
}

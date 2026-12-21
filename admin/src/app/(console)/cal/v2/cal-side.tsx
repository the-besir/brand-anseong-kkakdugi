'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { TbPanel, TbSelect, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { goGoogle, type GStatus } from '../google-card';
import { addDays, dDiff, today, type CalStore } from '../cal-utils';
import { DUE_DAYS, dLabelD, dueLv, KIND_NAME, mdw, type Due } from './cal-model';
import { Mark } from './cal-ui';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 달력 아래: 다가오는 마감(옛 '법정 · 세무 일정') + 가맹계약 만료 · 계약 기간 넣기 + 구글 캘린더 연결
 * ===================================================================== */

/* ---------- 다가오는 마감: 달마다 묶어서, 줄을 누르면 달력에서 그 날로 ---------- */
export function DuePanel({
  L,
  stores,
  ready,
  onStore,
  onGo,
}: {
  L: Due[];
  stores: CalStore[];
  ready: boolean;
  onStore: (s: CalStore) => void;
  onGo: (ds: string) => void;
}) {
  const months = [...new Set(L.map((x) => x.date.slice(0, 7)))];
  return (
    <TbPanel className="tb-cal-dues" title="다가오는 마감" note={`앞으로 ${DUE_DAYS}일 · 줄을 누르면 달력에서 그 날을 보여 줘요`}>
      <div className="tb-cal-dues-b" id="tb-cal-due">
        <div className="tb-cal-dues-l">
          {!ready ? (
            <div className="tb-cal-skl" aria-label="마감을 불러오는 중">
              <i />
              <i />
              <i />
            </div>
          ) : L.length ? (
            months.map((ym) => (
              <div key={ym} className="tb-cal-dues-g">
                <h3 className="tb-h3">
                  {Number(ym.slice(0, 4)) !== Number(today().slice(0, 4)) ? `${ym.slice(0, 4)}년 ` : ''}
                  {Number(ym.slice(5))}월
                </h3>
                <ul>
                  {L.filter((x) => x.date.slice(0, 7) === ym).map((x) => (
                    <li key={x.date + x.title}>
                      <button type="button" className="tb-cal-due-r" onClick={() => onGo(x.date)}>
                        <span className={`tb-lv ${dueLv(x.d)}`}>{dLabelD(x.d)}</span>
                        <span className="dt">{mdw(x.date)}</span>
                        <span className="t">
                          <Mark it={{ cat: x.cat }} />
                          <span>{x.title}</span>
                        </span>
                        <span className="k">{KIND_NAME[x.kind]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="tb-empty">{DUE_DAYS}일 안에 정해진 마감이 없어요</p>
          )}
        </div>
        <ContractBlock stores={stores} ready={ready} onStore={onStore} />
      </div>
      <p className="tb-foot">
        필수품목 공급가 인상 등 점주에게 불리한 거래조건 변경은 바꾸기 전에 전체 점주에게 통지 → 협의 → 결과 통지를 해야 해요. 점주 소통 › 필수품목 협의에서 기록까지 남길 수 있어요. 세무 일정은 법인 기준 일반
        일정이라 세무사 일정과 맞춰 주세요.
      </p>
    </TbPanel>
  );
}

/* ---------- 가맹계약 만료 (1년 안 · 이미 지남) + 계약 기간이 비어 있는 가맹점 (옛 화면 기능 그대로) ---------- */
function ContractBlock({ stores, ready, onStore }: { stores: CalStore[]; ready: boolean; onStore: (s: CalStore) => void }) {
  const td = today();
  const [ds, setDs] = useState<Record<string, { s?: string; e?: string }>>({});
  const fr = stores.filter((s) => s.status !== 'CLOSED' && s.type === 'FRANCHISE');
  const noEnd = fr.filter((s) => !s.contractEnd);
  const ends = fr
    .filter((s) => s.contractEnd && s.contractEnd <= addDays(td, 365))
    .sort((a, b) => a.contractEnd!.localeCompare(b.contractEnd!));
  const saveDates = async (s: CalStore, start: string, end: string) => {
    // 시작일만 넣으면 계약서 기준 3년으로 만료일을 채운다 (시작일 + 3년 − 1일)
    const e = end || (start ? addDays(`${Number(start.slice(0, 4)) + 3}${start.slice(4)}`, -1) : '');
    if (!e) return;
    if (start && e < start) return toast('만료일이 시작일보다 빨라요');
    try {
      await api(`stores/${s.id}`, { method: 'PATCH', body: { contractStart: start || null, contractEnd: e } });
      onStore({ ...s, contractStart: start || null, contractEnd: e });
      toast(`${storeShort(s.name)} 계약 기간을 넣었어요 (만료 ${e})`);
    } catch (err) {
      toast((err as Error).message);
    }
  };
  if (!ready)
    return (
      <div className="tb-cal-cb">
        <div className="tb-cal-skl">
          <i />
          <i />
        </div>
      </div>
    );
  return (
    <div className="tb-cal-cb" id="tb-cal-cb">
      <h3 className="tb-h3">가맹계약 만료 · 1년 안</h3>
      {ends.length ? (
        <ul className="tb-cal-cb-l">
          {ends.map((s) => {
            const d = dDiff(td, s.contractEnd!);
            return (
              <li key={s.id}>
                <span className="n">{storeShort(s.name)}</span>
                <span className="dt">{s.contractEnd!.replace(/-/g, '.')}</span>
                <span className={`tb-lv ${d < 0 ? 'is-risk' : d <= 90 ? 'is-warn' : ''}`}>{d < 0 ? '기간 지남' : dLabelD(d)}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tb-cal-cb-n">1년 안에 끝나는 가맹계약이 없어요</p>
      )}
      {ends.some((s) => s.contractEnd! < td) ? <p className="tb-cal-cb-n">기간이 지난 곳은 갱신했다면 계약서에서 새 기간을 넣어 주세요.</p> : null}
      {noEnd.length ? (
        <div className="tb-cal-ne">
          <p className="h">
            계약 기간이 비어 있는 가맹점 {noEnd.length}곳
            <span>넣으면 갱신 통지 기간(만료 180~90일 전)을 자동으로 알려 드려요</span>
          </p>
          {noEnd.map((s) => (
            <div key={s.id} className="tb-cal-ne-r">
              <span className="n">{storeShort(s.name)}</span>
              <DateField
                ariaLabel={`${storeShort(s.name)} 계약 시작일`}
                placeholder="시작일"
                value={ds[s.id]?.s ?? s.contractStart ?? ''}
                onChange={(v) => setDs((d) => ({ ...d, [s.id]: { ...d[s.id], s: v } }))}
              />
              <span className="a">→</span>
              <DateField
                ariaLabel={`${storeShort(s.name)} 계약 만료일`}
                placeholder="만료일"
                value={ds[s.id]?.e ?? ''}
                onChange={(v) => setDs((d) => ({ ...d, [s.id]: { ...d[s.id], e: v } }))}
              />
              <button
                type="button"
                className="tb-btn"
                disabled={!(ds[s.id]?.s ?? s.contractStart) && !ds[s.id]?.e}
                onClick={() => void saveDates(s, ds[s.id]?.s ?? s.contractStart ?? '', ds[s.id]?.e ?? '')}
              >
                저장
              </button>
            </div>
          ))}
          <p className="tb-foot">시작일만 넣으면 계약서 기준 3년으로 만료일을 채워요</p>
        </div>
      ) : (
        <p className="tb-cal-cb-n">
          가맹점 {fr.length}곳 모두 계약 기간이 들어 있어요. 만료 180일 전부터 갱신 통지 기간, 90일 전에 서면 통지 마감이 달력에 들어가요.{' '}
          <Link className="tb-link" href="/contract">
            계약서
          </Link>
        </p>
      )}
    </div>
  );
}

/* ---------- 구글 캘린더 연결 (옛 GoogleCard 기능 그대로: 연결 · 캘린더 고르기 · 다시 연결 · 끊기) ---------- */
export function GooglePanel({ onChange, warning }: { onChange: () => void; warning: string | null | undefined }) {
  const [s, setS] = useState<GStatus | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<GStatus>('calendar/status')
      .then(setS)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);
  const run = async (f: () => Promise<GStatus>, msg: string) => {
    setBusy(true);
    try {
      setS(await f());
      toast(msg);
      onChange();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const choose = (id: string) =>
    void run(() => api<GStatus>('calendar/google', { method: 'PUT', body: { id: id || null } }), id ? '이 캘린더를 쓸게요' : '자동으로 다시 골랐어요');
  const disconnect = () =>
    confirm('구글 캘린더 연결을 끊을까요? 이미 가져온 일정은 본사 콘솔에 남아요.') &&
    void run(() => api<GStatus>('calendar/google', { method: 'DELETE' }), '연결을 끊었어요');

  if (!s)
    return ready ? null : (
      <TbPanel title="구글 캘린더 연결">
        <div className="tb-cal-skl" aria-label="연결 상태를 불러오는 중">
          <i />
        </div>
      </TbPanel>
    );
  const cur = s.calendars.find((c) => c.id === s.calendarId);
  const writable = s.calendars.filter((c) => c.writable).sort((a, b) => Number(b.matched) - Number(a.matched) || Number(b.primary) - Number(a.primary));
  const lv: [string, string] = !s.google ? ['', '연결 전'] : s.error ? ['is-risk', '연결 오류'] : s.calendarId ? ['is-ok', '연결됨'] : ['is-warn', '캘린더 고르기 필요'];
  const opts: TbOption[] = [
    { value: '', label: s.calendarId ? '자동으로 다시 고르기' : '쓸 캘린더를 골라 주세요' },
    ...writable.map((c) => ({ value: c.id, label: c.name, hint: `${c.primary ? '이 계정 기본' : '공유받음'}${c.matched ? ' · 브랜드' : ''}` })),
  ];
  return (
    <TbPanel className="tb-cal-gg" title="구글 캘린더 연결" note={<span className={`tb-lv ${lv[0]}`}>{lv[1]}</span>}>
      {!s.google ? (
        s.canConnect ? (
          <div className="tb-cal-gg-r">
            <p className="d">본사 구글 계정으로 로그인하면 그 계정의 캘린더와 바로 맞춰져요. 브랜드 계정(예: 본사 지메일)으로 로그인하는 게 가장 간단해요.</p>
            <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void goGoogle()}>
              구글 계정 연결
            </button>
          </div>
        ) : (
          <p className="tb-cal-gg-d">서버에 구글 OAuth 클라이언트(GOOGLE_OAUTH_CLIENT_ID · SECRET)가 아직 없어요. 더비서에 요청해 주세요.</p>
        )
      ) : (
        <>
          <div className="tb-cal-gg-r">
            <dl className="tb-cal-gg-kv">
              <div>
                <dt>{s.mode === 'oauth' ? '연결한 계정' : '서비스 계정'}</dt>
                <dd>{s.account ?? '(알 수 없음)'}</dd>
              </div>
              <div>
                <dt>쓰는 캘린더</dt>
                <dd>{cur?.name ?? s.calendarId ?? '아직 없음'}</dd>
              </div>
            </dl>
            {s.mode === 'oauth' ? (
              <div className="tb-cal-gg-a">
                <TbSelect label="바꾸기" value={s.calendarId ?? ''} options={opts} onChange={(v) => !busy && choose(v)} />
                <button type="button" className="tb-btn" disabled={busy} onClick={() => void goGoogle()}>
                  다른 계정으로 다시 연결
                </button>
                <button type="button" className="tb-btn tb-cal-del" disabled={busy} onClick={disconnect}>
                  연결 끊기
                </button>
              </div>
            ) : null}
            {s.mode === 'sa' && s.canConnect ? (
              <div className="tb-cal-gg-a">
                <span className="tb-cal-gg-d">지금은 예비 방식(서비스 계정)으로 붙어 있어요. 구글 계정으로 연결하면 그쪽을 써요.</span>
                <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void goGoogle()}>
                  구글 계정 연결
                </button>
              </div>
            ) : null}
          </div>
          {s.error ? <p className="tb-cal-warn">{s.error}</p> : null}
          {s.mode === 'oauth' && !s.calendarId ? (
            <p className="tb-cal-gg-d">
              브랜드 캘린더를 못 찾았어요. 이 계정이 브랜드 계정이 아니면, 브랜드 캘린더를 이 계정({s.account})에 &quot;일정 변경&quot; 권한으로 공유한 뒤 위 목록에서 골라 주세요.
            </p>
          ) : null}
        </>
      )}
      {warning ? <p className="tb-cal-warn">구글 캘린더를 읽지 못해 저장해 둔 일정만 보여요 · {warning}</p> : null}
    </TbPanel>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Icon, Modal, toast } from '@the-besir/ui';
import { LoadFail, PageH, Sec, St } from '@/components/on';
import { addMonths, dLabel, won } from '@/lib/format';
import { dur, hm, kstToday, staffApi, useStaff } from '@/lib/staff';

interface Pay {
  storeId: string;
  storeName: string;
  minutes: number;
  days: number;
  base: number;
  juhu: number;
  overtime: number;
  night: number;
  gross: number;
  deduct: { income: number; local: number; pension: number; health: number; care: number; employ: number; total: number };
  net: number;
  weeks: { from: string; to: string; minutes: number; pending: boolean; juhuMin: number }[];
}
interface Hist {
  month: string;
  wage: number;
  tax: 'none' | 'biz33' | 'ins4';
  rows: { id: string; day: string; storeName: string; inAt: string; outAt: string | null; minutes: number; edited: boolean }[];
  pays: Pay[];
}
interface Req {
  id: string;
  day: string;
  text: string;
  status: 'open' | 'done';
  createdAt: string;
}

const TAX: Record<Hist['tax'], string> = { none: '공제 없음', biz33: '3.3% 공제', ins4: '4대보험 공제' };

/** 내 기록: 달마다 출퇴근 기록 · 예상 급여 · 기록 고쳐 달라는 요청 */
export default function LogPage() {
  const { me } = useStaff();
  const cur = kstToday().slice(0, 7);
  const [ym, setYm] = useState(cur);
  const [d, setD] = useState<Hist | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    let dead = false;
    setErr('');
    staffApi<Hist>(`history?month=${ym}`)
      .then((r) => !dead && setD(r))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [ym, again]);
  useEffect(() => {
    staffApi<Req[]>('requests')
      .then(setReqs)
      .catch(() => undefined);
  }, [again]);

  const monthBar = (
    <div className="wk-month">
      <button type="button" className="tb-btn is-s" aria-label="이전 달" onClick={() => setYm(addMonths(ym, -1))}>
        <Icon name="chevL" size={16} />
      </button>
      <b>{Number(ym.slice(5))}월</b>
      <button type="button" className="tb-btn is-s" aria-label="다음 달" onClick={() => setYm(addMonths(ym, 1))} disabled={ym >= cur}>
        <Icon name="chevR" size={16} />
      </button>
    </div>
  );

  if (err)
    return (
      <div className="on-pg">
        <PageH title="내 기록" />
        {monthBar}
        <LoadFail msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!d || d.month !== ym)
    return (
      <div className="on-pg" aria-busy="true">
        <PageH title="내 기록" />
        {monthBar}
      </div>
    );

  const total = d.pays.reduce((s, p) => s + p.net, 0);
  const mins = d.pays.reduce((s, p) => s + p.minutes, 0);
  const pending = d.pays.some((p) => p.weeks.some((w) => w.pending));

  return (
    <div className="on-pg">
      <PageH
        title="내 기록"
        actions={
          <button type="button" className="tb-btn is-s" onClick={() => setAsk(true)}>
            기록이 틀렸어요
          </button>
        }
      />
      {monthBar}

      <div className="on-hero">
        <div className="on-hero-l">{ym === cur ? '이번 달 예상 급여' : `${Number(ym.slice(5))}월 급여`}</div>
        <div className="on-hero-v">
          {total.toLocaleString('ko-KR')}
          <small>원</small>
        </div>
        <div className="on-hero-s">
          {dur(mins)} 일했어요 · 시급 {won(d.wage)} · {TAX[d.tax]}
        </div>
        {d.pays.map((p) => (
          <dl key={p.storeId} className="wk-kv">
            {d.pays.length > 1 ? (
              <div className="is-sum">
                <dt>{p.storeName}</dt>
                <dd>{p.days}일</dd>
              </div>
            ) : null}
            <div>
              <dt>기본급 ({dur(p.minutes)})</dt>
              <dd>{won(p.base)}</dd>
            </div>
            <div>
              <dt>주휴수당</dt>
              <dd>{won(p.juhu)}</dd>
            </div>
            {p.overtime ? (
              <div>
                <dt>연장 가산</dt>
                <dd>{won(p.overtime)}</dd>
              </div>
            ) : null}
            {p.night ? (
              <div>
                <dt>야간 가산</dt>
                <dd>{won(p.night)}</dd>
              </div>
            ) : null}
            {p.deduct.total ? (
              <div className="is-minus">
                <dt>공제</dt>
                <dd>-{won(p.deduct.total)}</dd>
              </div>
            ) : null}
            <div className="is-sum">
              <dt>받을 돈</dt>
              <dd>{won(p.net)}</dd>
            </div>
          </dl>
        ))}
        <p className="on-cap" style={{ marginTop: 12 }}>
          {pending ? '이번 주 주휴수당은 주가 끝나면(일요일 다음 날) 더해져요. ' : ''}
          매장에서 확정한 금액과 다를 수 있어요.
        </p>
      </div>

      <Sec title="출퇴근 기록" note={`${d.rows.length}번`}>
        {d.rows.length ? (
          <ul className="on-list">
            {d.rows.map((r) => (
              <li key={r.id} className="on-li">
                <div className="on-li-x">
                  <div className="on-li-h">
                    <span className="on-li-n">{dLabel(r.day)}</span>
                    {r.edited ? <St tone="info">매장에서 고침</St> : null}
                  </div>
                  <div className="on-li-s">
                    {hm(r.inAt)} ~ {r.outAt ? hm(r.outAt) : '퇴근 전'}
                    {me && me.stores.length > 1 ? ` · ${r.storeName}` : ''}
                  </div>
                </div>
                <div className="on-li-v">{r.outAt ? dur(r.minutes) : <St tone="warning">퇴근 전</St>}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="on-empty">이 달 기록이 없어요.</p>
        )}
      </Sec>

      {reqs.length ? (
        <Sec title="보낸 요청">
          <ul className="on-list">
            {reqs.map((r) => (
              <li key={r.id} className="on-li">
                <div className="on-li-x">
                  <div className="on-li-n">{dLabel(r.day)}</div>
                  <div className="on-li-s">{r.text}</div>
                </div>
                <div className="on-li-v">{r.status === 'done' ? <St tone="success">처리됨</St> : <St tone="warning">확인 중</St>}</div>
              </li>
            ))}
          </ul>
        </Sec>
      ) : null}

      {ask ? (
        <ReqModal
          stores={me?.stores ?? []}
          onClose={() => setAsk(false)}
          onSent={() => {
            setAsk(false);
            setAgain((x) => x + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function ReqModal({ stores, onClose, onSent }: { stores: { id: string; name: string }[]; onClose: () => void; onSent: () => void }) {
  const [day, setDay] = useState(kstToday());
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return toast('무엇이 틀렸는지 적어 주세요.');
    setBusy(true);
    try {
      await staffApi('requests', { body: { day, text, storeId } });
      toast('보냈어요. 매장에서 확인하고 고쳐 줘요');
      onSent();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title="기록 고쳐 달라고 하기" onClose={onClose}>
      <div className="on-form">
        <div className="on-fld">
          <label htmlFor="rq-d">날짜</label>
          <input id="rq-d" className="tb-field" type="date" value={day} max={kstToday()} onChange={(e) => setDay(e.target.value)} />
        </div>
        {stores.length > 1 ? (
          <div className="on-fld">
            <label htmlFor="rq-s">매장</label>
            <select id="rq-s" className="tb-field" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="on-fld">
          <label htmlFor="rq-t">무엇이 틀렸나요</label>
          <textarea
            id="rq-t"
            className="tb-field"
            placeholder="예: 퇴근을 못 눌렀어요. 22:00에 퇴근했어요"
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <button type="button" className="tb-btn tb-btn-pri is-l is-w" onClick={() => void send()} disabled={busy}>
          {busy ? '보내는 중…' : '보내기'}
        </button>
      </div>
    </Modal>
  );
}

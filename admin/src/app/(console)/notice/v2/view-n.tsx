'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sk, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { dt, md, phone, printConsent, printNegotiation, won, type Detail, type StoreAck } from '../notice-lib';
import { NoticeDialog } from './dialog-n';
import { dLabel, daysTo, kindOf } from './model';
import { Lv, Meter } from './parts-n';

/* =====================================================================
 * 공지 · 협의 · 동의서 상세 (옛 NoticeView 의 2차 모양)
 *   윗줄: 응답 막대 (동의서는 기준 눈금) · 필수품목 협의는 네 단계(통지 → 의견 → 회의 → 결과 통지)
 *   왼쪽: 보낸 내용 · 행사 조건 · 회의록 · 결과 통지 / 오른쪽: 매장별 확인 · 의견 또는 동의 · 서명 (칩으로 거르기)
 *   버튼과 API 는 옛 것 그대로: 결과 통지(notices/:id/result) · 다시 알리기(remind) · 고치기 · 인쇄 · 무효 처리/삭제(DELETE)
 *   무효 · 삭제는 브라우저 확인 창 대신 버튼 줄에서 한 번 더 묻는다.
 * ===================================================================== */

type SF = 'all' | 'wait' | 'done' | 'op' | 'no';
const answered = (s: StoreAck) => !!(s.readAt || s.agreedAt || s.disagreedAt);

export function ViewN({
  id,
  canWrite,
  focus,
  onClose,
  onChanged,
  onEdit,
  onReminded,
}: {
  id: string;
  canWrite: boolean;
  focus?: 'result';
  onClose: () => void;
  onChanged: () => void;
  onEdit: (d: Detail) => void;
  onReminded: (id: string) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [meeting, setMeeting] = useState('');
  const [result, setResult] = useState('');
  const [sig, setSig] = useState<string | null>(null);
  const [sf, setSf] = useState<SF>('all');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const resRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  const load = useCallback(() => {
    api<Detail>(`notices/${id}`)
      .then((x) => {
        setD(x);
        setMeeting(x.meeting ?? '');
        setResult(x.result ?? '');
      })
      .catch((e: Error) => {
        toast(e.message);
        closeRef.current();
      });
  }, [id]);
  useEffect(load, [load]);
  useEffect(() => {
    if (d && focus === 'result') resRef.current?.focus();
  }, [d, focus]);

  const run = async (fn: () => Promise<unknown>, msg: string, close = false, reload = true) => {
    setBusy(true);
    try {
      await fn();
      toast(msg);
      onChanged();
      if (close) onClose();
      else if (reload) load();
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!d)
    return (
      <NoticeDialog title="불러오는 중" onClose={onClose} size="l">
        <SkWrap label="공지 내용을 불러오는 중">
          <Sk w={240} h={16} />
          <Sk w="100%" h={12} style={{ marginTop: 16 }} />
          <Sk w="80%" h={12} style={{ marginTop: 8 }} />
          <Sk w="90%" h={12} style={{ marginTop: 8 }} />
        </SkWrap>
      </NoticeDialog>
    );

  const kind = kindOf(d);
  const consent = d.type === 'CONSENT';
  const neg = d.type === 'NEGOTIATION';
  const targets = d.stores.filter((s) => s.target || s.readAt || s.agreedAt || s.disagreedAt);
  const signed = d.stores.some((s) => s.agreedAt);
  const touched = d.stores.some(answered);
  const live = d.status !== 'void';
  const T = targets.filter((s) => s.target);
  const done = consent ? T.filter((s) => s.agreedAt).length : T.filter((s) => s.readAt).length;
  const no = consent ? T.filter((s) => !s.agreedAt && s.disagreedAt).length : 0;
  const ops = T.filter((s) => s.opinion).length;
  const left = d.endsAt ? daysTo(d.endsAt) : null;
  const c = d.consent;
  const promo = d.consentKind === 'AD' || d.consentKind === 'PROMO';
  const m = d.meta ?? {};

  const isDone = (s: StoreAck) => (consent ? !!s.agreedAt : !!s.readAt);
  const isWait = (s: StoreAck) => (consent ? !s.agreedAt && !s.disagreedAt : !s.readAt);
  const chips: [SF, string, number][] = [
    ['all', '전체', targets.length],
    ['wait', consent ? '응답 없음' : '아직 안 봄', targets.filter(isWait).length],
    ['done', consent ? '서명' : '확인', targets.filter(isDone).length],
    ...(neg ? ([['op', '의견', ops]] as [SF, string, number][]) : []),
    ...(consent ? ([['no', '동의하지 않음', targets.filter((s) => !s.agreedAt && s.disagreedAt).length]] as [SF, string, number][]) : []),
  ];
  const shown = targets
    .filter((s) => (sf === 'all' ? true : sf === 'wait' ? isWait(s) : sf === 'done' ? isDone(s) : sf === 'op' ? !!s.opinion : !s.agreedAt && !!s.disagreedAt))
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || Number(!!b.opinion) - Number(!!a.opinion));

  const note = [
    kind,
    `${dt(d.createdAt)} 보냄`,
    neg && d.endsAt ? `협의 ${md(d.startsAt)} ~ ${md(d.endsAt)}` : '',
    consent && d.endsAt ? `동의 마감 ${md(d.endsAt)}` : '',
    d.allStores ? '전체 매장' : `${T.length}곳`,
    d.status === 'void' ? '무효' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  // 윗줄: 응답 요약
  const sum = (
    <div className="tb-notice-vs">
      <div className="g">
        <p className="v">
          {c && c.need != null ? (
            <>
              가맹점 동의 <b>{c.agreed}/{c.franchise}곳</b>
              <span>{Math.round(c.pct * 100)}% · 기준 {Math.round(c.need * 100)}%</span>
            </>
          ) : (
            <>
              {consent ? '서명' : '확인'} <b>{done}/{T.length}곳</b>
              {neg ? <span>의견 {ops}건</span> : null}
              {no ? <span>동의하지 않음 {no}곳</span> : null}
            </>
          )}
        </p>
        <p className="s">
          {c && c.need != null ? (
            c.ok ? <Lv tone="ok">기준 넘음</Lv> : <Lv tone={left != null && left <= 3 ? 'risk' : 'warn'}>{c.short}곳 더 필요</Lv>
          ) : null}
          {left != null && d.status === 'active' ? <span className={left <= 3 ? 'tb-notice-soon' : ''}>{dLabel(left)}</span> : null}
        </p>
      </div>
      {c && c.need != null ? (
        <Meter done={c.agreed} total={c.franchise} need={c.need} size="m" />
      ) : (
        <Meter done={done} no={no} total={T.length} size="m" />
      )}
      {neg ? (
        <ol className="tb-notice-steps" aria-label="협의 단계">
          {[
            ['통지', md(d.createdAt.slice(0, 10)), true],
            ['의견 받기', d.endsAt ? `~${md(d.endsAt)} · ${ops}건` : `${ops}건`, left != null && left < 0],
            ['협의 회의', d.meeting ? '회의록 있음' : '회의록 없음', !!d.meeting],
            ['결과 통지', d.resultAt ? md(d.resultAt.slice(0, 10)) : d.status === 'closed' ? '보냄' : '아직', d.status === 'closed'],
          ].map(([l, s, ok], i) => (
            <li key={i} className={ok ? 'is-ok' : ''}>
              <i aria-hidden="true">{i + 1}</i>
              <span>
                <b>{l}</b>
                {s}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );

  const footer = ask ? (
    <>
      <p className="tb-notice-ask">{touched ? '이미 확인 · 서명한 매장이 있어 기록은 남기고 무효로 바꿔요. 점주 앱에서는 사라져요.' : '이 공지를 지울까요? 점주 앱에서도 사라져요.'}</p>
      <button type="button" className="tb-btn" onClick={() => setAsk(false)}>
        취소
      </button>
      <button type="button" className="tb-btn tb-notice-danger" disabled={busy} onClick={() => void run(() => api(`notices/${id}`, { method: 'DELETE' }), '처리했어요', true)}>
        {touched ? '무효 처리' : '삭제'}
      </button>
    </>
  ) : (
    <>
      {neg ? (
        <button type="button" className="tb-btn" onClick={() => printNegotiation(d, targets, meeting, result)}>
          협의 기록 인쇄 · PDF
        </button>
      ) : null}
      {consent ? (
        <button type="button" className="tb-btn" onClick={() => printConsent(d, targets)}>
          동의 현황 인쇄 · PDF
        </button>
      ) : null}
      {canWrite && live ? (
        <button type="button" className="tb-btn tb-btn-text tb-notice-danger-t" onClick={() => setAsk(true)}>
          {touched ? '무효 처리' : '삭제'}
        </button>
      ) : null}
      <span className="tb-notice-grow" />
      {canWrite && live && !(consent && signed) ? (
        <button type="button" className="tb-btn" onClick={() => onEdit(d)}>
          고치기
        </button>
      ) : null}
      {canWrite && live && d.status === 'active' ? (
        <button
          type="button"
          className="tb-btn"
          disabled={busy}
          onClick={() =>
            void run(() => api(`notices/${id}/remind`, { method: 'POST' }), '아직 확인 안 한 매장에 다시 알렸어요').then((ok) => ok && onReminded(id))
          }
        >
          다시 알리기
        </button>
      ) : null}
      {canWrite && live && neg ? (
        <button
          type="button"
          className="tb-btn tb-btn-pri"
          disabled={busy}
          onClick={() =>
            result.trim()
              ? void run(
                  // 받은 상세(결과 · 통지 시각 · 닫힘)를 그대로 쓴다. 다시 읽으면 목업이 처음 값으로 돌려준다
                  () => api<Detail>(`notices/${id}/result`, { body: { meeting, result } }).then((x) => {
                    setD(x);
                    setMeeting(x.meeting ?? '');
                    setResult(x.result ?? '');
                  }),
                  '결과를 저장하고 점주에게 알렸어요',
                  false,
                  false,
                )
              : (toast('결과 내용을 적어 주세요'), resRef.current?.focus())
          }
        >
          {d.status === 'closed' ? '결과 고쳐 저장' : '결과 통지 보내기'}
        </button>
      ) : null}
    </>
  );

  return (
    <NoticeDialog title={d.title} note={note} top={sum} footer={footer} onClose={onClose} size="l" persist={neg && (meeting !== (d.meeting ?? '') || result !== (d.result ?? ''))}>
      <div className="tb-notice-v">
        <div className="tb-notice-v-l">
          <h3 className="tb-h3">보낸 내용</h3>
          <p className="tb-notice-body">{d.body}</p>
          {promo ? (
            <dl className="tb-kv tb-notice-v-kv">
              <div><dt>행사</dt><dd>{m.event || '—'}</dd></div>
              <div><dt>실시 기간</dt><dd>{m.from ? `${md(m.from)} ~ ${md(m.to ?? null)}` : '—'}</dd></div>
              <div><dt>점주 분담 비율</dt><dd>{m.rate ? `${m.rate}%` : '—'}</dd></div>
              <div><dt>매장당 분담 한도</dt><dd>{won(m.limit) || '—'}</dd></div>
              <div><dt>예상 총비용</dt><dd>{won(m.cost) || '—'}</dd></div>
            </dl>
          ) : null}
          {neg ? (
            <>
              <label className="tb-notice-f">
                <span>협의 회의록 <em>날짜 · 장소 · 방식 · 참석자 · 나온 의견</em></span>
                <textarea className="tb-in tb-notice-ta" rows={4} value={meeting} readOnly={!canWrite} onChange={(e) => setMeeting(e.target.value)} />
              </label>
              <label className="tb-notice-f">
                <span>결과 통지 <em>의견별 본사 입장 · 판단 근거 · 최종 결정 조건</em></span>
                <textarea ref={resRef} className="tb-in tb-notice-ta" rows={5} value={result} readOnly={!canWrite} onChange={(e) => setResult(e.target.value)} />
              </label>
              <p className="tb-foot">처음 통지하면 같은 매장에 &quot;[협의 결과]&quot; 공지가 자동으로 올라가요. 결과를 알리기 전에는 바뀐 조건을 적용하지 않아요.</p>
            </>
          ) : null}
          {c && c.need != null ? (
            <p className="tb-foot">비용을 나눠 내는 광고는 전체 가맹점의 50%, 판촉은 70% 이상이 미리 동의해야 해요. 분모는 전체 가맹점 수({c.franchise}곳)예요.</p>
          ) : null}
        </div>
        <div className="tb-notice-v-r">
          <h3 className="tb-h3">매장별 {consent ? '동의 · 서명' : neg ? '확인 · 의견' : '확인'}</h3>
          <div className="tb-chips" role="group" aria-label="매장 거르기">
            {chips.map(([k, l, n]) => (
              <button key={k} type="button" className="tb-chip" aria-pressed={sf === k} onClick={() => setSf(k)}>
                {l} {n}
              </button>
            ))}
          </div>
          {shown.length ? (
            <ul className="tb-notice-acks">
              {shown.map((s) => (
                <li key={s.id}>
                  <p className="h">
                    <b>{storeShort(s.name)}</b>
                    {!s.target ? <span className="off">대상 아님</span> : null}
                    {consent ? (
                      s.agreedAt ? (
                        <Lv tone="ok">서명</Lv>
                      ) : s.disagreedAt ? (
                        <Lv tone="risk">동의하지 않음</Lv>
                      ) : (
                        <Lv tone="warn">응답 없음</Lv>
                      )
                    ) : s.readAt ? (
                      <Lv tone="ok">확인</Lv>
                    ) : (
                      <Lv tone="warn">아직 안 봄</Lv>
                    )}
                    <span className="t">
                      {/* 동의서를 열어 보기만 하고 답하지 않은 매장은 '봤음' 시각이라고 밝힌다 */}
                      {d.type === 'CONSENT' && !s.agreedAt && !s.disagreedAt && s.readAt ? `봤음 ${dt(s.readAt)}` : dt(s.agreedAt ?? s.disagreedAt ?? s.readAt)}
                    </span>
                  </p>
                  {s.opinion ? <p className="o">{s.opinion}</p> : null}
                  {s.disagreedAt && !s.agreedAt && s.disagreeReason ? <p className="o">{s.disagreeReason}</p> : null}
                  {s.agreedAt ? (
                    <p className="sg">
                      <span>
                        {s.signerName} · {s.signerBirth} · {phone(s.signerPhone)}
                      </span>
                      {s.signature ? (
                        <button type="button" className="tb-link" aria-expanded={sig === s.id} onClick={() => setSig((v) => (v === s.id ? null : s.id))}>
                          {sig === s.id ? '서명 접기' : '서명 보기'}
                        </button>
                      ) : null}
                    </p>
                  ) : null}
                  {sig === s.id && s.signature ? (
                    <div className="sig">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.signature} alt={`${s.signerName} 서명`} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="tb-empty">해당하는 매장이 없어요</p>
          )}
        </div>
      </div>
    </NoticeDialog>
  );
}

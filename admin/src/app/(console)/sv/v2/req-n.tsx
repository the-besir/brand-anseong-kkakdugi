'use client';

import { useState } from 'react';
import { TbPanel } from '@the-besir/ui';
import { useOption } from '@/design/options';
import { addDays, type SvAction, type TplGroup } from '../sv-items';
import { CATS, dueText, itemOf, lvOf, mdLabel, memoOf, type SvM } from './model';
import { WhyTag } from './top-n';

/* =====================================================================
 * 개선 요청: 점검에서 미흡으로 나온 항목. 체크하면 완료(옛 화면과 같은 PATCH).
 * 선택지 sv_req: A 매장별 묶음 · B 기한별 줄
 * ===================================================================== */

type F = 'all' | 'late';
const CAT_SHORT = Object.fromEntries(CATS.map(([c, , s]) => [c, s]));

function Row({
  a,
  tpl,
  today,
  canWrite,
  store,
  busy,
  onDone,
  onView,
}: {
  a: SvAction;
  tpl: TplGroup[];
  today: string;
  canWrite: boolean;
  store?: string;
  busy: boolean;
  onDone: (a: SvAction) => void;
  onView: (inspectionId: string) => void;
}) {
  const it = itemOf(tpl, a.itemKey);
  const memo = memoOf(a.text, it.label);
  const late = a.dueAt < today;
  // 검토 메모 (2026-12-19): '왼쪽 체크 박스를 누르면 완료된다는 걸 예상 못 하겠어' → sv_done
  const how = useOption('sv_done');
  const name = `${store ? `${store} ` : ''}${it.label}`;
  const ck = (
    <input
      type="checkbox"
      className="tb-sv-ck"
      checked={busy}
      disabled={!canWrite || busy}
      aria-label={`${name} 완료로 바꾸기`}
      title={canWrite ? '다 고쳤으면 체크' : '고칠 권한이 없어요'}
      onChange={() => onDone(a)}
    />
  );
  return (
    <li className={`tb-sv-rq is-${how} ${late ? 'is-late' : ''}`}>
      {how === 'b' ? (
        <label className="tb-sv-ckl">
          {ck}
          완료 처리
        </label>
      ) : null}
      <p className="t">
        {store ? <b>{store}</b> : null}
        <span className="i">{it.label}</span>
        {memo && memo !== it.label && memo !== `${it.label} 개선` ? <span className="d">{memo}</span> : null}
      </p>
      <span className="c">{CAT_SHORT[it.cat]}</span>
      <span className={`due ${late ? 'is-late' : ''}`}>
        {mdLabel(a.dueAt)}까지
        <em>{dueText(a.dueAt, today)}</em>
      </span>
      <button type="button" className="tb-btn tb-btn-text" onClick={() => onView(a.inspectionId)}>
        점검 보기
      </button>
      {how === 'a' ? (
        <button
          type="button"
          className="tb-btn tb-sv-done"
          disabled={!canWrite || busy}
          title={canWrite ? undefined : '고칠 권한이 없어요'}
          aria-label={`${name} 완료로 바꾸기`}
          onClick={() => onDone(a)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {busy ? '처리 중' : '완료 처리'}
        </button>
      ) : null}
    </li>
  );
}

export function SvReq({
  m,
  tpl,
  today,
  canWrite,
  onDone,
  onView,
}: {
  m: SvM;
  tpl: TplGroup[];
  today: string;
  canWrite: boolean;
  onDone: (a: SvAction) => Promise<void>;
  onView: (inspectionId: string) => void;
}) {
  const v = useOption('sv_req');
  const [f, setF] = useState<F>('all');
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const keep = (a: SvAction) => f === 'all' || a.dueAt < today;
  const done = (a: SvAction) => {
    setBusy((s) => new Set(s).add(a.id));
    void onDone(a).finally(() =>
      setBusy((s) => {
        const n = new Set(s);
        n.delete(a.id);
        return n;
      }),
    );
  };
  const rowProps = { tpl, today, canWrite, onDone: done, onView };
  const chips: [F, string, number][] = [
    ['all', '전체', m.acts.length],
    ['late', '기한 지남', m.late],
  ];
  const L = m.acts.filter(keep);

  let body;
  if (!m.acts.length) body = <p className="tb-empty">남은 개선 요청이 없어요. 점검에서 미흡이 나오면 여기에 모여요.</p>;
  else if (!L.length) body = <p className="tb-empty">기한이 지난 요청이 없어요</p>;
  else if (v === 'b') {
    // B 기한별 줄: 기한 지남 · 이번 주 · 그 뒤
    const wk = addDays(today, 7);
    const parts: [string, SvAction[]][] = [
      ['기한 지남', L.filter((a) => a.dueAt < today)],
      ['7일 안', L.filter((a) => a.dueAt >= today && a.dueAt <= wk)],
      ['그 뒤', L.filter((a) => a.dueAt > wk)],
    ];
    const name = (id: string) => m.rows.find((r) => r.storeId === id)?.short ?? '';
    body = (
      <div className="tb-sv-rqd">
        {parts
          .filter(([, x]) => x.length)
          .map(([t, x]) => (
            <section key={t}>
              <h3 className={`tb-h3 ${t === '기한 지남' ? 'is-late' : ''}`}>
                {t} <span>{x.length}건</span>
              </h3>
              <ul className="tb-sv-rql">
                {[...x]
                  .sort((a, b) => (a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : 0))
                  .map((a) => (
                    <Row key={a.id} a={a} store={name(a.storeId)} busy={busy.has(a.id)} {...rowProps} />
                  ))}
              </ul>
            </section>
          ))}
      </div>
    );
  } else {
    // A 매장별 묶음: 챙길 이유 순
    const G = m.rows.map((r) => ({ r, x: r.acts.filter(keep) })).filter((g) => g.x.length);
    body = (
      <div className="tb-sv-rqg">
        {G.map(({ r, x }) => (
          <section key={r.storeId} className="g">
            <header>
              <b>{r.short}</b>
              <WhyTag why={r.why} />
              {r.score != null ? <span className={`s is-${lvOf(r.score)}`}>최근 {r.score}점</span> : null}
              <span className="cnt">
                {x.length}건{r.late ? ` · 지남 ${r.late}` : ''}
              </span>
            </header>
            <ul className="tb-sv-rql">
              {x.map((a) => (
                <Row key={a.id} a={a} busy={busy.has(a.id)} {...rowProps} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <TbPanel
      title="개선 요청"
      note={m.acts.length ? `남은 ${m.acts.length}건${m.late ? ` · 기한 지남 ${m.late}건` : ''} · 다 고쳤으면 완료 처리` : '점검에서 미흡으로 나온 항목'}
      actions={
        m.acts.length ? (
          <div className="tb-chips" role="group" aria-label="개선 요청 거르기">
            {chips.map(([k, l, n]) => (
              <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
                {l} {n}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {body}
    </TbPanel>
  );
}

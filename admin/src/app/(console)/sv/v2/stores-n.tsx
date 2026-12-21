'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TbPanel, TbSpark, TbTag } from '@the-besir/ui';
import { dLabel } from '../sv-items';
import { CATS, DUE_DAYS, NEED, lvOf, mdLabel, type StoreRow, type SvM } from './model';
import { WhyTag } from './top-n';
import { healthLv } from '../../sales/health';

/* =====================================================================
 * 매장별 점검: 챙길 이유 순. 한 줄 = 매장 · 최근 점수와 흐름 · 영역 넷 · 마지막 방문 · 남은 요청 · 지난 점검 · 점검하기
 * 옛 화면의 매장 카드(점수 이름표 · 마지막 방문 · 요청 · Q/S/C/B · 점수 흐름 · 날짜별 보기 · 점검하기)를 한 줄로 모았다.
 * ===================================================================== */

type F = 'all' | 'need' | 'fine';

export function SvStores({
  m,
  canWrite,
  onView,
  onForm,
  dx = {},
}: {
  /** 매장 진단 점수 (매출을 볼 수 있는 사람만, 매출 › 매장 진단과 같은 계산) */
  dx?: Record<string, number>;
  m: SvM;
  canWrite: boolean;
  onView: (id: string) => void;
  onForm: (r: StoreRow) => void;
}) {
  const [f, setF] = useState<F>('all');
  const live = m.rows.filter((r) => r.why !== 'none');
  const none = m.rows.filter((r) => r.why === 'none');
  const L = live.filter((r) => (f === 'all' ? true : f === 'need' ? NEED.includes(r.why) : !NEED.includes(r.why)));
  const chips: [F, string, number][] = [
    ['all', '전체', live.length],
    ['need', '챙길 매장', m.need],
    ['fine', '괜찮음 · 진행 중', live.length - m.need],
  ];
  return (
    <TbPanel
      title="매장별 점검"
      note="챙길 이유 순 · 점수를 누르면 최근 점검"
      actions={
        <div className="tb-chips" role="group" aria-label="매장 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
              {l} {n}
            </button>
          ))}
        </div>
      }
    >
      {L.length ? (
        <div className="tb-sv-st" role="table" aria-label="매장별 점검">
          <div className="tb-sv-st-h" role="row">
            <span role="columnheader">매장</span>
            <span role="columnheader">최근 점수 · 흐름</span>
            <span role="columnheader" className="cat">
              {CATS.map(([c, , l]) => (
                <span key={c}>{l}</span>
              ))}
            </span>
            <span role="columnheader">마지막 방문</span>
            <span role="columnheader">남은 요청</span>
            <span role="columnheader" className="past">
              지난 점검
            </span>
            <span role="columnheader" className="sr" aria-label="점검하기" />
          </div>
          {L.map((r) => (
            <div key={r.storeId} className={`tb-sv-st-r is-${r.why}`} role="row">
              <span role="cell" className="n">
                <b>
                  {r.short}
                  {r.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                </b>
                <WhyTag why={r.why} />
                {dx[r.storeId] != null ? (
                  <Link href="/sales?tab=health" title="매출 › 매장 진단 (최근 3개월 매출 · 발주 기준)">
                    <TbTag tone={healthLv(dx[r.storeId])[0] === '양호' ? undefined : 'warn'}>매장 진단 {dx[r.storeId]}점</TbTag>
                  </Link>
                ) : null}
              </span>
              <span role="cell" className="sc">
                {r.last && r.score != null ? (
                  <button type="button" className={`v is-${lvOf(r.score)}`} onClick={() => onView(r.last!.id)} aria-label={`${r.short} 최근 점검 ${r.score}점 보기`}>
                    {r.score}
                    <small>점</small>
                  </button>
                ) : (
                  <span className="v">—</span>
                )}
                {r.trend.length > 1 ? (
                  <span className="tr">
                    <TbSpark values={r.trend} at={r.trend.length - 1} label={`점수 흐름 ${r.trend.map((x) => x ?? '—').join(' → ')}`} w={64} h={24} />
                    {r.diff ? <em className={r.diff > 0 ? 'is-up' : 'is-down'}>{r.diff > 0 ? `▲${r.diff}` : `▼${-r.diff}`}</em> : null}
                  </span>
                ) : null}
              </span>
              <span role="cell" className="cat">
                {r.last
                  ? CATS.map(([c, , s]) => {
                      const v = r.last!.cat[c];
                      return (
                        <span key={c} className="q" role="img" aria-label={`${s} ${v ?? '—'}점`} title={`${s} ${v ?? '—'}점`}>
                          <span className={`x ${v != null ? `is-${lvOf(v)}` : ''}`}>{v ?? '—'}</span>
                          <span className="b" aria-hidden="true">
                            {v != null ? <i className={`is-${lvOf(v)}`} style={{ width: `${v}%` }} /> : null}
                          </span>
                        </span>
                      );
                    })
                  : null}
              </span>
              <span role="cell" className="d">
                {r.last ? (
                  <>
                    {dLabel(r.last.visitedAt)}
                    <em className={r.last.daysAgo > DUE_DAYS ? 'is-late' : ''}>{r.last.daysAgo}일 전</em>
                  </>
                ) : (
                  <em className="is-late">점검 기록 없음</em>
                )}
              </span>
              <span role="cell" className="a">
                {r.acts.length ? (
                  <>
                    {r.acts.length}건<em className={r.late ? 'is-late' : ''}>{r.late ? `지남 ${r.late}` : '기한 전'}</em>
                  </>
                ) : (
                  <span className="z">없음</span>
                )}
              </span>
              <span role="cell" className="past">
                {r.recent.slice(r.last ? 1 : 0, 3).map((x) => (
                  <button key={x.id} type="button" className="tb-link" onClick={() => onView(x.id)} aria-label={`${r.short} ${dLabel(x.visitedAt)} 점검 보기`}>
                    {mdLabel(x.visitedAt)}
                  </button>
                ))}
                {r.recent.length <= 1 ? <span className="z">—</span> : null}
              </span>
              <span role="cell" className="go">
                {canWrite ? (
                  <button type="button" className="tb-btn" onClick={() => onForm(r)}>
                    점검하기
                  </button>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="tb-empty">{f === 'need' ? '지금 챙길 매장이 없어요' : '해당하는 매장이 없어요'}</p>
      )}
      {none.length ? (
        <p className="tb-sv-none">
          <b>점검 기록 없음 {none.length}곳</b>
          {none.map((r) => r.short).join(' · ')} — 아직 방문 주기에 들지 않은 매장이에요.
          {canWrite ? (
            <span className="acts">
              {none.map((r) => (
                <button key={r.storeId} type="button" className="tb-link" onClick={() => onForm(r)}>
                  {r.short} 첫 점검
                </button>
              ))}
            </span>
          ) : null}
        </p>
      ) : null}
    </TbPanel>
  );
}

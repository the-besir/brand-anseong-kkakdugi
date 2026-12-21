'use client';

import Link from 'next/link';
import { TbPanel, TbTag } from '@the-besir/ui';
import { Ico, Lv } from './parts';
import { CBar, type Can } from './sheet-n';
import { contractOf, daysBetween, missingOf, placeOf, short, span, type Store } from './model';

/* =====================================================================
 * 매장 2차 · 폐업 탭 · 거래처 탭 (매장 수가 적은 탭이라 표 없이 한 곳씩 읽히게)
 *   폐업: 왼쪽 몇 곳 · 구분 · 메모 없는 곳 / 오른쪽 폐업 기록(점주 · 계약 기간 · 폐업 메모)
 *   거래처: 왼쪽 몇 곳 · 세금계산서 정보 / 오른쪽 연락처 카드(담당자 전화가 가장 크게)
 * ===================================================================== */

const tel = (v: string) => `tel:${v.replace(/[^0-9+]/g, '')}`;

export function ClosedN({ list, td, onShow }: { list: Store[]; td: string; onShow: (s: Store) => void }) {
  if (!list.length)
    return (
      <TbPanel title="폐업 매장">
        <p className="tb-empty">폐업한 매장이 없어요. 매장을 폐업으로 바꾸면 여기로 옮겨 와요.</p>
      </TbPanel>
    );
  const noMemo = list.filter((s) => !s.closeNote).length;
  const totals = list.map((s) => contractOf(s, td).total).filter((x): x is number => x != null);
  const avg = totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : null;
  const sorted = [...list].sort((a, b) => (b.contractEnd ?? '').localeCompare(a.contractEnd ?? ''));
  return (
    <div className="tb-stack tb-stores-x">
      <TbPanel className="tb-hero tb-stores-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">폐업 매장</p>
          <p className="tb-hero-v">
            {list.length}
            <span className="tb-u">곳</span>
          </p>
          <p className="tb-hero-d">
            {noMemo ? <TbTag tone="warn">메모 없는 곳 {noMemo}</TbTag> : <TbTag tone="info">모두 메모 있음</TbTag>}
            <span>지난 매출 · 세금계산서 확인용으로 남겨 둬요</span>
          </p>
          <dl className="tb-kv">
            <div>
              <dt>가맹</dt>
              <dd>{list.filter((s) => s.type === 'FRANCHISE').length}곳</dd>
            </div>
            <div>
              <dt>직영</dt>
              <dd>{list.filter((s) => s.type === 'DIRECT').length}곳</dd>
            </div>
            <div>
              <dt>계약 기간 평균</dt>
              <dd>{avg == null ? '—' : span(avg)}</dd>
            </div>
            <div>
              <dt>가장 최근 계약 만료</dt>
              <dd>{sorted[0]?.contractEnd ? <><span>{short(sorted[0])}</span>{sorted[0].contractEnd.slice(0, 7).replace('-', '.')}</> : '—'}</dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>폐업 기록</h2>
            <p>계약 만료가 최근인 순</p>
          </header>
          <ul className="tb-stores-cl">
            {sorted.map((s) => {
              const c = contractOf(s, td);
              const after = c.end ? daysBetween(c.end, td) : null;
              return (
                <li key={s.id}>
                  <div className="h">
                    <button type="button" className="n" onClick={() => onShow(s)}>
                      {short(s)}
                    </button>
                    <Lv tone="">{s.type === 'DIRECT' ? '직영' : '가맹'} · 폐업</Lv>
                    <span className="p">{placeOf(s)}</span>
                    <button type="button" className="tb-btn" onClick={() => onShow(s)}>
                      정보
                    </button>
                  </div>
                  <p className={`m ${s.closeNote ? '' : 'is-none'}`}>{s.closeNote || '폐업 메모가 없어요. 정보 고치기에서 폐업 이유 · 정산 상태를 적어 두세요.'}</p>
                  <div className="g">
                    <div>
                      <p className="k">계약 기간</p>
                      <CBar s={{ ...s, status: 'CLOSED' }} td={td} />
                      {after != null && after > 0 ? <p className="q">계약 만료 뒤 {span(after)}</p> : null}
                    </div>
                    <dl className="tb-stores-dl">
                      <div>
                        <dt>점주</dt>
                        <dd>
                          {s.ownerName ?? '—'}
                          {s.ownerPhone ? (
                            <>
                              {' · '}
                              <a className="tb-link" href={tel(s.ownerPhone)}>{s.ownerPhone}</a>
                            </>
                          ) : null}
                        </dd>
                      </div>
                      <div>
                        <dt>사업자등록번호</dt>
                        <dd className={s.bizNo ? '' : 'is-none'}>{s.bizNo ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>세금계산서 이메일</dt>
                        <dd className={s.taxEmail ? '' : 'is-none'}>{s.taxEmail ?? '—'}</dd>
                      </div>
                    </dl>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </TbPanel>
      <p className="tb-foot">
        폐업 매장은 매장 진단 · 일매출 · POS 연동 · 발주 매장 고르기에서 빠지고, 지난 매출은 월매출에 &apos;폐업&apos;으로 남아요. 다시 문을 열면 정보 고치기에서 상태를 운영으로 바꿔 주세요.
      </p>
    </div>
  );
}

export function PartnerN({ list, can, canWrite, onShow, onAdd }: { list: Store[]; can: Can; canWrite: boolean; onShow: (s: Store) => void; onAdd: () => void }) {
  if (!list.length)
    return (
      <TbPanel title="거래처">
        <p className="tb-empty tb-stores-empty">
          등록한 거래처가 없어요. 물건 · 서비스를 대는 회사를 넣어 두면 세금계산서 · 계약서에 써요.
          {canWrite ? (
            <button type="button" className="tb-btn tb-btn-pri" onClick={onAdd}>
              <Ico n="plus" />
              거래처 추가
            </button>
          ) : null}
        </p>
      </TbPanel>
    );
  const miss = list.filter((s) => missingOf(s).length);
  return (
    <div className="tb-stack tb-stores-x">
      <TbPanel className="tb-hero tb-stores-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">거래처</p>
          <p className="tb-hero-v">
            {list.length}
            <span className="tb-u">곳</span>
          </p>
          <p className="tb-hero-d">
            {miss.length ? <TbTag tone="warn">세금계산서 정보 빠짐 {miss.length}곳</TbTag> : <TbTag tone="info">세금계산서 정보 다 있음</TbTag>}
          </p>
          <dl className="tb-kv">
            {(
              [
                ['담당자 연락처', list.filter((s) => s.ownerPhone).length],
                ['사업자등록번호', list.filter((s) => s.bizNo).length],
                ['세금계산서 이메일', list.filter((s) => s.taxEmail).length],
              ] as [string, number][]
            ).map(([k, n]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  <span className={n < list.length ? 'is-down' : ''}>{n < list.length ? `${list.length - n}곳 비어 있음` : '모두 있음'}</span>
                  {n}/{list.length}
                </dd>
              </div>
            ))}
          </dl>
          {can.contract ? (
            <p className="tb-foot tb-stores-kfoot">
              거래처 계약서는 <Link className="tb-link" href="/contract?tab=기타">계약서 › 기타 계약서</Link>에서 챙겨요.
            </p>
          ) : null}
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>연락처</h2>
            <p>담당자 번호를 누르면 바로 전화해요</p>
          </header>
          <div className="tb-stores-pc">
            {list.map((s) => {
              const m = missingOf(s);
              const what = s.name.match(/\(([^)]+)\)/)?.[1];
              return (
                <article key={s.id} className="c">
                  <header>
                    <button type="button" className="n" onClick={() => onShow(s)}>
                      {s.name.replace(/\s*\([^)]*\)$/, '')}
                    </button>
                    <p className="w">{[what, s.bizItem].filter(Boolean).join(' · ') || '품목 없음'}</p>
                  </header>
                  {s.ownerPhone ? (
                    <a className="tb-stores-call" href={tel(s.ownerPhone)}>
                      <Ico n="phone" />
                      <span>
                        <b>{s.ownerPhone}</b>
                        <em>담당 {s.ownerName ?? '—'}</em>
                      </span>
                    </a>
                  ) : (
                    <p className="tb-stores-call is-none">담당자 연락처가 없어요</p>
                  )}
                  <dl className="tb-stores-dl">
                    <div>
                      <dt>회사 전화</dt>
                      <dd>{s.phone ? <a className="tb-link" href={tel(s.phone)}>{s.phone}</a> : '—'}</dd>
                    </div>
                    <div>
                      <dt>영업</dt>
                      <dd>{[s.hours, s.profile?.holiday].filter(Boolean).join(' · ') || '—'}</dd>
                    </div>
                    <div>
                      <dt>사업자등록번호</dt>
                      <dd className={s.bizNo ? '' : 'is-miss'}>{s.bizNo ?? '비어 있어요'}</dd>
                    </div>
                    <div>
                      <dt>세금계산서</dt>
                      <dd className={s.taxEmail ? '' : 'is-miss'}>{s.taxEmail ?? '비어 있어요'}</dd>
                    </div>
                    <div>
                      <dt>주소</dt>
                      <dd>{s.address ?? '—'}</dd>
                    </div>
                  </dl>
                  <footer>
                    {m.length ? <Lv tone="warn">빠진 정보 {m.length}</Lv> : <span />}
                    <button type="button" className="tb-btn" onClick={() => onShow(s)}>
                      정보
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      </TbPanel>
      <p className="tb-foot">거래처는 매출 · 발주 · 매장 진단에 들어가지 않아요. 세금계산서를 주고받을 사업자 정보와 담당자 연락처를 적어 두는 곳이에요.</p>
    </div>
  );
}

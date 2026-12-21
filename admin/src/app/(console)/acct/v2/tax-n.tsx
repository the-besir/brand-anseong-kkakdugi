'use client';

import './acct-misc-n.css';
import { useEffect, useState } from 'react';
import { Icon, TbPanel, TbStepper, TbTag } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { addYm, sumOf, ymLabel, ymNow } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctErr, AcctSk, mLabel, wonS, Won } from './acct-kit';

/* =====================================================================
 * 세금계산서 · 내보내기 2차: "이 달 발행할 세금계산서가 얼마고, 내보내기 전에 고칠 게 있나"
 *   ① 윗부분 왼쪽: N월 발행분 합계(큰 숫자) · 공급가액 · 세액 · 보증금 제외 · 본사 등록번호
 *      윗부분 오른쪽: 내보내기 전에 확인 (매장 사업자번호 · 본사 사업자번호 · 보증금) + CSV 내려받기 (이 화면의 주 버튼)
 *   ② 발행한 청구서 표 (작성일 · 공급받는 자 · 품목 · 공급가액 · 세액 · 합계) + 합계 줄
 * 데이터 · CSV 는 옛 TaxTab 과 같다: billing/tax?period= , 같은 열 · 같은 파일 이름
 * c 는 선택: 넘기면 본사 등록번호가 없을 때 '회계 설정' 으로 바로 간다
 * ===================================================================== */

interface TaxRow {
  no: string;
  issuedAt: string;
  storeName: string;
  bizNo: string;
  bizName: string;
  bizOwner: string;
  bizAddress: string;
  bizType: string;
  bizItem: string;
  taxEmail: string;
  item: string;
  supply: number;
  vat: number;
  total: number;
  excluded: number;
}
interface TaxResp {
  hqBizNo: string | null;
  rows: TaxRow[];
}

/** 옛 화면과 같은 CSV (엑셀에서 한글이 깨지지 않게 BOM 을 붙인다) */
function downloadCsv(rows: TaxRow[], ym: string) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['작성일자', '공급받는자 등록번호', '상호', '대표자', '사업장 주소', '업태', '종목', '이메일', '품목', '공급가액', '세액', '합계', '청구번호'];
  const lines = rows.map((r) =>
    [r.issuedAt, r.bizNo, r.bizName || r.storeName, r.bizOwner, r.bizAddress, r.bizType, r.bizItem, r.taxEmail, r.item, r.supply, r.vat, r.total, r.no].map(esc).join(','),
  );
  const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `세금계산서_${ym}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function TaxN({ c }: { c?: AcctCtx } = {}) {
  const cur = ymNow();
  const [ym, setYm] = useState(cur);
  // ym = 이 데이터가 어느 달 것인지. 달을 넘기는 동안 옛 달 숫자에 새 달 이름이 붙지 않게 한다
  const [d, setD] = useState<(TaxResp & { ym: string }) | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let dead = false;
    setErr('');
    api<TaxResp>(`billing/tax?period=${ym}`)
      .then((r) => !dead && setD({ ...r, ym }))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [ym, again]);

  // 세금계산서는 발행한 청구서로만 만든다. 아직 오지 않은 달은 비어 있어서 이번 달까지만 넘긴다
  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={ym >= cur} onPrev={() => setYm(addYm(ym, -1))} onNext={() => ym < cur && setYm(addYm(ym, 1))}>
        {ymLabel(ym)} 발행분
      </TbStepper>
      {ym !== cur ? (
        <button type="button" className="tb-btn" onClick={() => setYm(cur)}>
          이번 달
        </button>
      ) : null}
    </div>
  );
  if (err)
    return (
      <div className="tb-stack tb-acct-n tb-acctm">
        {ctl}
        <AcctErr what="세금계산서" msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!d)
    return (
      <div className="tb-stack tb-acct-n tb-acctm">
        {ctl}
        <AcctSk label="세금계산서를 불러오는 중" />
      </div>
    );

  const rows = d.rows;
  const busy = d.ym !== ym;
  const missing = rows.filter((r) => !r.bizNo);
  const missNames = [...new Set(missing.map((r) => storeShort(r.storeName)))];
  const supply = sumOf(rows.map((r) => r.supply));
  const vat = sumOf(rows.map((r) => r.vat));
  const total = sumOf(rows.map((r) => r.total));
  const excl = rows.filter((r) => r.excluded > 0);
  const exclSum = sumOf(excl.map((r) => r.excluded));

  return (
    <div className={`tb-stack tb-acct-n tb-acctm ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      {ctl}
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">{mLabel(d.ym)} 발행분 세금계산서</p>
          <p className="tb-hero-v">
            <Won v={total / 1e4} />
          </p>
          <p className="tb-hero-d">
            {missing.length ? <span className="tb-lv is-warn">사업자번호 없음 {missing.length}건</span> : rows.length ? <TbTag tone="info">빠진 정보 없어요</TbTag> : null}
            <span>{rows.length ? `발행한 청구서 ${rows.length}건` : '이 달 발행한 청구서가 없어요'}</span>
          </p>
          <dl className="tb-kv">
            <div>
              <dt>공급가액</dt>
              <dd>{wonS(supply)}</dd>
            </div>
            <div>
              <dt>세액</dt>
              <dd>{wonS(vat)}</dd>
            </div>
            <div>
              <dt>보증금 제외</dt>
              <dd>
                {excl.length ? <span>{excl.length}건</span> : null}
                {wonS(exclSum)}
              </dd>
            </div>
            <div>
              <dt>공급자 (본사) 등록번호</dt>
              <dd>{d.hqBizNo ? d.hqBizNo : <span className="tb-acct-warn">아직 안 넣었어요</span>}</dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>내보내기 전에 확인</h2>
            <p>홈택스 · 회계 프로그램에 옮기기 쉬운 CSV로 만들어요</p>
          </header>
          <ul className="tb-acctm-chk">
            <li>
              <span className={`tb-lv ${missing.length ? 'is-warn' : rows.length ? 'is-ok' : ''}`}>{missing.length ? `${missing.length}건 비어 있음` : rows.length ? '모두 있음' : '해당 없음'}</span>
              <div>
                <p className="t">공급받는 매장 사업자등록번호</p>
                <p className="d">
                  {missing.length
                    ? `${missNames.join(' · ')}에 사업자등록번호가 없어요. 매장 메뉴 → 정보 → 사업자 정보에 넣으면 CSV에 같이 들어가요.`
                    : rows.length
                      ? '발행한 청구서의 매장 모두 사업자등록번호가 있어요.'
                      : '이 달 발행한 청구서가 없어요.'}
                </p>
              </div>
            </li>
            <li>
              <span className={`tb-lv ${d.hqBizNo ? 'is-ok' : 'is-warn'}`}>{d.hqBizNo ? '있음' : '비어 있음'}</span>
              <div>
                <p className="t">공급자 (본사) 사업자등록번호</p>
                <p className="d">
                  {d.hqBizNo ? `${d.hqBizNo} 로 들어가요.` : '본사 사업자등록번호는 회계 설정에 넣어 두세요.'}
                  {!d.hqBizNo && c ? (
                    <>
                      {' '}
                      <button type="button" className="tb-link" onClick={() => c.go('set')}>
                        회계 설정으로
                      </button>
                    </>
                  ) : null}
                </p>
              </div>
            </li>
            <li>
              <span className="tb-lv">{excl.length ? `${excl.length}건 제외` : '없음'}</span>
              <div>
                <p className="t">계약이행보증금</p>
                <p className="d">{excl.length ? `보증금 ${wonS(exclSum)}은 세금계산서 대상이 아니라 CSV에서 빠져요.` : '세금계산서 대상이 아니라 들어 있으면 빼고 만들어요.'}</p>
              </div>
            </li>
          </ul>
          <div className="tb-acctm-dl">
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => !busy && downloadCsv(rows, d.ym)} disabled={busy || !rows.length}>
              <Icon name="download" size={16} />
              세금계산서용 엑셀(CSV) 내려받기
            </button>
            <p>실제 세금계산서 발행은 홈택스에서 직접 해 주세요.</p>
          </div>
        </div>
      </TbPanel>

      <TbPanel title="발행한 청구서" note={`${ymLabel(d.ym)} · 원`}>
        {!rows.length ? (
          <p className="tb-empty">이 달 발행한 청구서가 없어요</p>
        ) : (
          <div className="tb-tw">
            <table className="tb-table tb-acctm-tax">
              <thead>
                <tr>
                  <th className="l">작성일</th>
                  <th className="l">공급받는 자</th>
                  <th className="l">품목</th>
                  <th>공급가액</th>
                  <th>세액</th>
                  <th>합계</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.no} className="tb-acctm-tall">
                    <td className="l">{r.issuedAt}</td>
                    <td className="l">
                      {r.bizName || r.storeName}
                      <span className={`tb-acctm-line ${r.bizNo ? '' : 'tb-acct-warn'}`}>{r.bizNo || '사업자번호 없음'}</span>
                    </td>
                    <td className="l">
                      {r.item}
                      {r.excluded > 0 ? <span className="tb-acctm-line">보증금 {wonS(r.excluded)} 제외</span> : null}
                    </td>
                    <td data-l="공급가액">{wonS(r.supply)}</td>
                    <td data-l="세액">{wonS(r.vat)}</td>
                    <td className="b">{wonS(r.total)}</td>
                  </tr>
                ))}
                <tr className="tot">
                  <td className="l" colSpan={3}>
                    합계 {rows.length}건
                  </td>
                  <td data-l="공급가액">{wonS(supply)}</td>
                  <td data-l="세액">{wonS(vat)}</td>
                  <td className="b">{wonS(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </TbPanel>
      <p className="tb-foot">
        CSV는 홈택스 · 회계 프로그램에 옮기기 쉽게 만들어요. 실제 세금계산서 발행은 홈택스에서 직접 해 주세요. 계약이행보증금은 세금계산서 대상이 아니라 빠져요.
        {d.hqBizNo ? ` 공급자(본사) 등록번호: ${d.hqBizNo}` : ' 본사 사업자등록번호는 회계 설정에 넣어 두세요.'}
      </p>
    </div>
  );
}

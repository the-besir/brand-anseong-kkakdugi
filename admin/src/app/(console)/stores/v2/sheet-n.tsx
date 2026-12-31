'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Ico, Lv, StLv } from './parts';
import {
  TYPE_LABEL,
  contractOf,
  dot,
  leftText,
  missingOf,
  placeOf,
  posName,
  royaltyText,
  short,
  span,
  type Store,
} from './model';

/* =====================================================================
 * 매장 한 곳의 정보 (보기 전용). 목록 시안 A 의 옆 칸과 정보 창(보기)에서 같이 쓴다.
 *   머리(이름 · 상태 · 구분 · 지역 + 전화 버튼) → 연락처 → 영업 → 계약 · 로열티 → POS → 사업자 · 세금계산서 → 온라인 → 메모
 *   비어 있으면 '—', 꼭 필요한데 비어 있으면(빠진 정보) 주의 색 '비어 있어요'
 * ===================================================================== */

export interface Can {
  contract: boolean;
  open: boolean;
}

const tel = (v: string) => `tel:${v.replace(/[^0-9+]/g, '')}`;

function Row({ k, children, miss }: { k: string; children: ReactNode; miss?: boolean }) {
  const empty = children == null || children === '' || children === false;
  return (
    <div>
      <dt>{k}</dt>
      <dd className={empty ? (miss ? 'is-miss' : 'is-none') : ''}>{empty ? (miss ? '비어 있어요' : '—') : children}</dd>
    </div>
  );
}

function Sec({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="tb-stores-sh-s">
      <h3>
        {title}
        {aside ? <span>{aside}</span> : null}
      </h3>
      {children}
    </section>
  );
}

/** 계약 기간 막대: 지난 몫을 칠한다. 만료 지남 · 90일 안 = 위험, 180일 안 = 주의 */
export function CBar({ s, td }: { s: Store; td: string }) {
  const c = contractOf(s, td);
  if (!c.start && !c.end) return null;
  const tone = c.lv === 'past' || c.lv === 'd90' ? 'risk' : c.lv === 'd180' ? 'warn' : '';
  return (
    <div className={`tb-stores-cbar ${tone ? `is-${tone}` : ''}`}>
      <div className="b" role="img" aria-label={c.pct == null ? '계약 기간' : `계약 기간 중 ${Math.round(c.pct * 100)}% 지남`}>
        <i style={{ width: `${Math.round((c.pct ?? 0) * 100)}%` }} />
      </div>
      <p>
        <span>
          {dot(c.start)} ~ {dot(c.end)}
          {c.total ? <em> · {span(c.total)}</em> : null}
        </span>
        {c.lv === 'before' ? (
          <Lv tone="">계약 시작 전</Lv>
        ) : c.watch && c.left != null && c.lv === 'ok' ? (
          <span className="q">{span(c.left)} 남음</span>
        ) : c.watch && c.left != null ? (
          <Lv tone={tone}>{leftText(c.left)}</Lv>
        ) : c.left != null && s.type === 'DIRECT' ? (
          <span className="q">직영 · 만료 알림 없음</span>
        ) : null}
      </p>
    </div>
  );
}

export function StoreSheet({
  s,
  td,
  can,
  wide,
  head = true,
}: {
  s: Store;
  td: string;
  can: Can;
  /** 정보 창 안: 묶음을 두 칸으로 */
  wide?: boolean;
  /** 머리(이름 · 전화 버튼)를 그릴지. 창은 제목 줄이 이름을 대신한다 */
  head?: boolean;
}) {
  const miss = new Set(missingOf(s));
  const c = contractOf(s, td);
  const partner = s.type === 'PARTNER';
  // [이름, 주소, 키]. 키는 나중에 로고를 붙일 자리 (data-sns)
  const links: [string, string | undefined, string][] = [
    ['네이버 플레이스', s.links?.place, 'place'],
    ['인스타그램', s.links?.insta, 'insta'],
    ['블로그', s.links?.blog, 'blog'],
    ['카카오 채널', s.links?.kakao, 'kakao'],
    ['스레드', s.links?.threads, 'threads'],
  ];
  const shown = links.filter(([, u]) => u);
  const bizAddr = s.bizAddress && s.bizAddress !== s.address ? s.bizAddress : null;
  return (
    <div className={`tb-stores-sh ${wide ? 'is-wide' : ''}`}>
      {head ? (
        <header className="tb-stores-sh-h">
          <p className="n">
            <span>{short(s)}</span>
            <StLv st={s.status} quiet />
          </p>
          <p className="m">
            {TYPE_LABEL[s.type]} · {placeOf(s)} · {s.code}
          </p>
          <p className="a">
            {s.phone ? (
              <a className="tb-btn" href={tel(s.phone)}>
                <Ico n="phone" />
                매장 {s.phone}
              </a>
            ) : null}
            {s.ownerPhone ? (
              <a className="tb-btn" href={tel(s.ownerPhone)}>
                <Ico n="phone" />
                {partner ? '담당' : '점주'} {s.ownerName ?? ''}
              </a>
            ) : null}
          </p>
        </header>
      ) : null}

      <div className="tb-stores-sh-g">
        <Sec title="연락처">
          <dl className="tb-stores-dl">
            <Row k={partner ? '회사 전화' : '매장 전화'}>{s.phone ? <a className="tb-link" href={tel(s.phone)}>{s.phone}</a> : null}</Row>
            <Row k={partner ? '담당자' : '점주'}>{s.ownerName}</Row>
            <Row k={partner ? '담당자 연락처' : '점주 연락처'} miss={miss.has('점주 연락처')}>
              {s.ownerPhone ? <a className="tb-link" href={tel(s.ownerPhone)}>{s.ownerPhone}</a> : null}
            </Row>
            <Row k={partner ? '이메일' : '점주 이메일'} miss={miss.has('점주 이메일')}>{s.ownerEmail}</Row>
            <Row k="주소">{s.address}</Row>
          </dl>
        </Sec>

        <Sec title="영업">
          <dl className="tb-stores-dl">
            <Row k="영업시간">{s.hours}</Row>
            {partner ? null : <Row k="지역">{s.region}</Row>}
            {partner ? null : <Row k="동네">{s.hoods}</Row>}
            <Row k="휴무">{s.profile?.holiday}</Row>
            {partner ? null : <Row k="배달">{s.profile?.delivery}</Row>}
          </dl>
        </Sec>

        {partner ? (
          <Sec title="계약">
            <p className="tb-stores-sh-p">
              거래처 계약서는 계약서 메뉴의 기타 계약서에서 챙겨요.
              {can.contract ? (
                <>
                  {' '}
                  <Link className="tb-link" href="/contract?tab=기타">기타 계약서</Link>
                </>
              ) : null}
            </p>
          </Sec>
        ) : (
          <Sec
            title="계약 · 로열티"
            aside={
              can.contract && (c.lv === 'past' || c.lv === 'd90' || c.lv === 'd180') ? (
                <Link className="tb-link" href="/contract?tab=expiry">만료 현황</Link>
              ) : can.open && s.status === 'PREPARING' ? (
                <Link className="tb-link" href="/open">가맹 개설</Link>
              ) : null
            }
          >
            <CBar s={s} td={td} />
            <dl className="tb-stores-dl">
              {!c.start && !c.end ? <Row k="계약 기간" miss={miss.has('계약 기간')}>{null}</Row> : null}
              <Row k="로열티" miss={miss.has('로열티 조건')}>{s.type === 'FRANCHISE' && s.royaltyType === 'NONE' ? null : royaltyText(s)}</Row>
            </dl>
          </Sec>
        )}

        {partner ? null : (
          <Sec title="POS">
            <dl className="tb-stores-dl">
              <Row k="POS" miss={miss.has('POS')}>{posName(s.posVendor)}</Row>
              <Row k="POS 매장 ID">{s.posStoreId}</Row>
            </dl>
          </Sec>
        )}

        <Sec title="사업자 · 세금계산서" aside={partner ? null : '로열티 · 물류비 세금계산서를 이 사업자로'}>
          <dl className="tb-stores-dl">
            <Row k="사업자등록번호" miss={miss.has('사업자등록번호')}>{s.bizNo}</Row>
            <Row k="상호">{s.bizName}</Row>
            <Row k="대표자">{s.bizOwner}</Row>
            <Row k="업태 · 종목">{[s.bizType, s.bizItem].filter(Boolean).join(' · ')}</Row>
            <Row k="세금계산서 이메일" miss={miss.has('세금계산서 이메일')}>{s.taxEmail}</Row>
            {bizAddr ? <Row k="사업장 주소">{bizAddr}</Row> : null}
          </dl>
        </Sec>

        {shown.length ? (
          <Sec title="온라인">
            {/* 글자 링크 → 회색 버튼 (2026-12-19 사용자 요청. 나중에 버튼 앞에 서비스 로고를 넣을 자리) */}
            <p className="tb-stores-sh-l">
              {shown.map(([l, u, k]) => (
                <a key={l} className="tb-btn tb-stores-sns" data-sns={k} href={u} target="_blank" rel="noreferrer">
                  {l}
                </a>
              ))}
            </p>
          </Sec>
        ) : null}

        {s.closeNote || s.note || s.aliases?.length ? (
          <Sec title="메모">
            <dl className="tb-stores-dl">
              {s.closeNote ? <Row k={s.status === 'CLOSED' ? '폐업 메모' : '상태 메모'}>{s.closeNote}</Row> : null}
              {s.note ? <Row k="메모">{s.note}</Row> : null}
              {s.aliases?.length ? <Row k="다른 이름">{s.aliases.join(', ')}</Row> : null}
            </dl>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}

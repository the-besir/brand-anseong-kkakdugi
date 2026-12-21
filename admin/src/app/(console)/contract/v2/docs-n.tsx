'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon, TbPanel, TbTag, type IconName } from '@the-besir/ui';
import { useOption } from '@/design/options';
import type { CStore } from '../contract-form';
import { dtLabel, type CKind, type Contract, type TplKey } from '../doc';
import { RenewList } from './expiry-n';
import {
  KAKAO_READY,
  SIGN_DAYS,
  ST,
  dday,
  docModel,
  dot,
  expiryModel,
  sentText,
  todosOf,
  ymdOf,
  type DocM,
  type Row,
  type Tab,
  type Todo,
} from './model';
import { Lv, Marks, MarksKey, StTag } from './parts';

/* =====================================================================
 * 계약서 2차 — 가맹점 · 본사 · 기타 계약서 탭
 *   ① 윗부분 왼쪽: 서명을 기다리는 계약서 수(큰 숫자) · 본사 차례 · 상대 기다림 · 작성 중 · 완료 · 끝난 것
 *      윗부분 오른쪽: 선택지 contract_wait (A 할 일 · B 단계 판 · C 서명 기한 막대)
 *   ② (가맹점 탭만) 곧 만료되는 가맹계약 — 만료 지남 · 180일 안
 *   ③ 계약서 목록: 진행 중 → 끝난 것. 줄마다 상태 · 이름 · 사람별 서명 점 · 기한/만료 · 마지막 변경
 *   ④ 서명 받는 순서 (옛 화면의 '쓰는 법' 글)
 * 줄을 누르면 옛 상세 팝업(ContractDetail)이 그대로 열린다: 서명 요청 · 본사 서명 · 문구 복사 · 문자 · 메일 · 문서 보기 · 폐기 · 삭제
 * ===================================================================== */

export interface DocsProps {
  tab: CKind;
  all: Contract[];
  /** 진행 중인 계약서의 상세 (서명 요청 시작 날 · 경고) */
  full: Record<string, Contract>;
  stores: CStore[] | null;
  td: string;
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void;
  onTab: (k: Tab) => void;
}

const TAB_NAME: Record<CKind, string> = { 가맹: '가맹점 계약서', 본사: '본사 계약서', 기타: '기타 계약서' };
const TAB_TPL: Record<CKind, TplKey> = { 가맹: 'franchise', 본사: 'nda', 기타: 'blank' };
/** 탭마다 바로 만들 양식 이름 (TAB_TPL 과 짝) */
const TAB_NEW: Record<CKind, string> = { 가맹: '가맹계약서', 본사: '비밀유지 서약서', 기타: '일반 계약서' };

/* ---------- 윗부분 왼쪽 ---------- */
function WaitK({ m, tab, others, onTab }: { m: DocM; tab: CKind; others: [CKind, number][]; onTab: (k: Tab) => void }) {
  const them = m.wait.length;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">서명을 기다리는 {TAB_NAME[tab]}</p>
      <p className="tb-hero-v">
        {m.live.length}
        <span className="tb-u">건</span>
      </p>
      <p className="tb-hero-d">
        {m.hq.length ? <TbTag tone="warn">본사 차례 {m.hq.length}건</TbTag> : m.live.length ? <TbTag tone="info">상대 서명을 기다려요</TbTag> : null}
        <span>{m.live.length ? `보낸 뒤 ${SIGN_DAYS}일 안에 받아야 해요` : '지금 서명을 기다리는 계약서가 없어요'}</span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>상대 서명 기다림</dt>
          <dd>
            {m.seen ? <span>열어 봄 {m.seen}</span> : null}
            {them}건
          </dd>
        </div>
        <div>
          <dt>작성 중 · 보내기 전</dt>
          <dd>{m.draft.length}건</dd>
        </div>
        <div>
          <dt>완료</dt>
          <dd>
            {m.doneMonth ? <span>이번 달 {m.doneMonth}</span> : null}
            {m.done.length}건
          </dd>
        </div>
        <div>
          <dt>기한 지남 · 폐기</dt>
          <dd>{m.ended.length}건</dd>
        </div>
      </dl>
      {/* 좁은 화면에서 큰 숫자 칸이 요약 줄과 나란히 설 때 한 덩어리로 움직이도록 감싼다 */}
      <div className="tb-contract-notes">
        {others.length ? (
          <p className="tb-foot tb-contract-else">
            <span className="t">다른 탭에서 서명 대기</span>{' '}
            <span className="a">
              {others.map(([k, n], i) => (
                <span key={k}>
                  {i ? <span className="sep"> · </span> : null}
                  <button type="button" className="tb-link" onClick={() => onTab(k)}>
                    {TAB_NAME[k]} {n}건
                  </button>
                </span>
              ))}
            </span>
          </p>
        ) : null}
        {KAKAO_READY ? null : (
          <p className="tb-foot tb-contract-else">
            <span className="t">카카오 알림톡 설정 전이라 서명 링크는 문구 복사 · 문자 · 메일로 보내요.</span>{' '}
            <span className="a">
              <Link className="tb-link" href="/conn">
                연동에서 켜기
              </Link>
            </span>
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 할 일 ---------- */
function TodoList({
  m,
  tab,
  run,
  onShow,
  onNew,
}: {
  m: DocM;
  tab: CKind;
  run: (t: Todo) => void;
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey) => void;
}) {
  const ends = tab !== '가맹';
  const all = todosOf(m, ends);
  const [more, setMore] = useState(false);
  const L = more ? all : all.slice(0, 5);
  // 할 일이 적으면 남는 자리에 최근 서명이 끝난 계약서를 조용히 둔다 (빈칸 대신 '최근에 무엇이 끝났나')
  const room = all.length <= 3 ? 4 - all.length : 0;
  const recent = room
    ? [...m.done].sort((a, b) => (b.c.updatedAt ?? '').localeCompare(a.c.updatedAt ?? '')).slice(0, Math.min(3, room))
    : [];
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>할 일</h2>
        <p>{all.length ? `${all.length}건 · 본사 차례 → 기한 가까운 순` : '없어요'}</p>
      </header>
      {all.length ? (
        <ul className="tb-contract-todo">
          {L.map((t) => (
            <li key={t.r.c.id ?? t.r.c.title}>
              <Lv tone={t.tag[1]}>{t.tag[0]}</Lv>
              <button type="button" className="txt" onClick={() => run({ ...t, act: ['open', '열기'] })}>
                <span className="w">
                  {t.r.n.who}
                  {t.r.n.doc ? <em>{t.r.n.doc}</em> : null}
                </span>
                <span className="t">{t.text}</span>
                <span className={`s ${t.subWarn ? 'is-warn' : ''}`}>{t.sub}</span>
              </button>
              <span className={`due ${t.dueTone ? `is-${t.dueTone}` : ''}`}>{t.due}</span>
              <button type="button" className={`tb-btn ${t.act[0] === 'sign' ? 'tb-btn-pri' : ''}`} onClick={() => run(t)}>
                {t.act[1]}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="tb-contract-none is-todo">
          <p>서명을 기다리거나 보내기 전인 계약서가 없어요. 새 계약서를 만들면 여기에서 서명 진행을 챙겨요.</p>
          <button type="button" className="tb-btn" onClick={() => onNew(TAB_TPL[tab])}>
            {TAB_NEW[tab]} 만들기
          </button>
        </div>
      )}
      {all.length > 5 ? (
        <button type="button" className="tb-btn tb-btn-text tb-contract-morelink" onClick={() => setMore((v) => !v)}>
          {more ? '접기' : `${all.length - 5}건 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
      {recent.length ? (
        <div className="tb-contract-recent">
          <p className="h">최근 완료</p>
          <ul>
            {recent.map((r) => (
              <li key={r.c.id ?? r.c.title}>
                <button type="button" onClick={() => onShow(r.c)}>
                  <i aria-hidden="true" />
                  <span className="w">
                    {r.n.who}
                    {r.n.doc ? <em>{r.n.doc}</em> : null}
                  </span>
                  <span className="d">{r.c.updatedAt ? `${dot(ymdOf(r.c.updatedAt))} 서명 완료` : '서명 완료'}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 단계 판 (작성 중 → 보냄 → 열어 봄 → 본사 차례 → 완료) ---------- */
function StageBoard({ m, onShow }: { m: DocM; onShow: (c: Contract) => void }) {
  const notSeen = m.wait.filter((r) => !r.t.seen.length);
  const seen = m.wait.filter((r) => r.t.seen.length);
  const recent = [...m.done].sort((a, b) => (b.c.updatedAt ?? '').localeCompare(a.c.updatedAt ?? ''));
  const cols: { k: string; name: string; note: string; rows: Row[]; n: number; tone: '' | 'warn' | 'info' }[] = [
    { k: 'draft', name: '작성 중', note: '보내기 전', rows: m.draft, n: m.draft.length, tone: '' },
    { k: 'sent', name: '보냄', note: '아직 안 열어 봄', rows: notSeen, n: notSeen.length, tone: 'info' },
    { k: 'seen', name: '열어 봄', note: '서명 전', rows: seen, n: seen.length, tone: 'info' },
    { k: 'hq', name: '본사 차례', note: '본사 서명만 남음', rows: m.hq, n: m.hq.length, tone: 'warn' },
    { k: 'done', name: '완료', note: '최근 것부터', rows: recent, n: m.done.length, tone: '' },
  ];
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>서명 단계</h2>
        <p>칸 하나 = 단계 · 이름을 누르면 상세</p>
      </header>
      <ol className="tb-contract-stage">
        {cols.map((c) => (
          <li key={c.k} className={c.n && c.tone ? `is-${c.tone}` : ''}>
            <p className="h">
              {c.name}
              <b>{c.n}</b>
            </p>
            <p className="nt">{c.note}</p>
            {c.rows.slice(0, 4).map((r) => (
              <button key={r.c.id ?? r.c.title} type="button" onClick={() => onShow(r.c)}>
                <span className="w">{r.n.who}</span>
                <span className="d">
                  {r.st === 'done'
                    ? dtLabel(r.c.updatedAt).slice(0, 5)
                    : r.signLeft != null
                      ? `기한 D-${Math.max(0, r.signLeft)}`
                      : r.st === 'draft' && r.c.updatedAt
                        ? `${dtLabel(r.c.updatedAt).slice(0, 5)} 저장`
                        : r.n.doc}
                </span>
              </button>
            ))}
            {c.rows.length > 4 ? <p className="mo">외 {c.rows.length - 4}건</p> : null}
            {!c.rows.length ? <p className="mo">없음</p> : null}
          </li>
        ))}
      </ol>
      {m.ended.length ? <p className="tb-foot">기한 지남 · 폐기 {m.ended.length}건은 아래 목록의 &apos;끝난 것&apos;에 있어요.</p> : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 서명 기한 막대 (보낸 뒤 14일) ---------- */
function Clock({ m, onShow, onTodo }: { m: DocM; onShow: (c: Contract) => void; onTodo: (t: Todo) => void }) {
  const rows = m.live;
  const drafts = m.draft;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>서명 기한</h2>
        <p>보낸 뒤 {SIGN_DAYS}일 · 칸 하나 = 하루 · 채운 칸 = 지난 날</p>
      </header>
      {rows.length ? (
        <div className="tb-contract-clock" role="table" aria-label="서명 기한">
          {rows.map((r) => {
            const gone = Math.min(SIGN_DAYS, Math.max(0, r.sentAgo ?? 0));
            const hot = r.signLeft != null && r.signLeft <= 3;
            return (
              <button key={r.c.id ?? r.c.title} type="button" role="row" className="r" onClick={() => onShow(r.c)}>
                <span role="cell" className="w">
                  {r.n.who}
                  <em className={r.st === 'hq' ? 'is-warn' : ''}>{r.st === 'hq' ? '본사 차례' : r.t.seen.length ? '열어 봄' : '안 열어 봄'}</em>
                </span>
                <span role="cell" className={`bar ${hot ? 'is-hot' : ''}`} aria-label={`${SIGN_DAYS}일 중 ${gone}일 지남`}>
                  {Array.from({ length: SIGN_DAYS }, (_, i) => (
                    <i key={i} className={i < gone ? 'on' : ''} />
                  ))}
                </span>
                <span role="cell" className={`d ${hot ? 'is-risk' : ''}`}>{r.signLeft == null ? '—' : r.signLeft <= 0 ? '오늘' : `D-${r.signLeft}`}</span>
                <span role="cell" className="p">
                  <Marks c={r.c} />
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="tb-empty">서명을 기다리는 계약서가 없어요.</p>
      )}
      {drafts.length ? (
        <p className="tb-contract-drafts">
          <span>보내기 전 {drafts.length}건</span>
          {drafts.map((r) => (
            <button
              key={r.c.id ?? r.c.title}
              type="button"
              className="tb-link"
              onClick={() => onTodo({ r, tag: ST.draft, text: '', sub: '', subWarn: false, due: '', dueTone: '', act: ['start', '서명 요청하기'], pri: 0 })}
            >
              {r.n.who}
            </button>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 계약서 목록 ---------- */
type Flt = 'all' | 'live' | 'done' | 'end';
function ListPanel({ m, tab, onShow, onNew }: { m: DocM; tab: CKind; onShow: (c: Contract) => void; onNew: (tpl: TplKey) => void }) {
  const live = [...m.live, ...m.draft];
  const chips: [Flt, string, number][] = [
    ['all', '전체', m.rows.length],
    ['live', '진행 중', live.length],
    ['done', '완료', m.done.length],
    ['end', '끝난 것', m.ended.length + m.rows.filter((r) => r.st === 'paper').length],
  ];
  const [f, setF] = useState<Flt>('all');
  const [more, setMore] = useState(false);
  const L = m.rows.filter((r) =>
    f === 'all' ? true : f === 'live' ? ['hq', 'wait', 'draft'].includes(r.st) : f === 'done' ? r.st === 'done' : ['lapsed', 'reject', 'void', 'paper'].includes(r.st),
  );
  const CAP = 12;
  const shown = more ? L : L.slice(0, CAP);
  if (!m.rows.length)
    return (
      <TbPanel title="계약서 목록">
        <div className="tb-contract-none">
          <p>아직 {TAB_NAME[tab]}가 없어요.</p>
          <button type="button" className="tb-btn" onClick={() => onNew(TAB_TPL[tab])}>
            {TAB_NEW[tab]} 만들기
          </button>
        </div>
      </TbPanel>
    );
  return (
    <TbPanel title="계약서 목록" note="누르면 상세 · 서명 요청 · 본사 서명 · 문서 보기" actions={<MarksKey />}>
      <div className="tb-rk-ctl">
        <div className="tb-chips" role="group" aria-label="상태로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
              {l} {n}
            </button>
          ))}
        </div>
      </div>
      {L.length ? (
        <div className="tb-contract-list" role="table" aria-label={`${TAB_NAME[tab]} 목록`}>
          <div className="h" role="row">
            <span role="columnheader">상태</span>
            <span role="columnheader">계약서</span>
            <span role="columnheader">서명</span>
            <span role="columnheader">기한 · 만료</span>
            <span role="columnheader" className="ar">마지막 변경</span>
            <span />
          </div>
          {shown.map((r) => (
            <ListRow key={r.c.id ?? r.c.title} r={r} onShow={onShow} />
          ))}
        </div>
      ) : (
        <p className="tb-empty">{f === 'live' ? '진행 중인 계약서가 없어요' : f === 'done' ? '완료된 계약서가 없어요' : '해당하는 계약서가 없어요'}</p>
      )}
      {L.length > CAP ? (
        <button type="button" className={`tb-more ${more ? 'is-open' : ''}`} onClick={() => setMore((v) => !v)}>
          {more ? '접기' : `${L.length - CAP}건 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
    </TbPanel>
  );
}
function ListRow({ r, onShow }: { r: Row; onShow: (c: Contract) => void }) {
  const c = r.c;
  let due: [string, string] = ['—', 'is-off'];
  if (r.st === 'hq' || r.st === 'wait') due = r.signLeft == null ? [sentText(r) || '서명 대기', ''] : [`서명 기한 D-${Math.max(0, r.signLeft)}`, r.signLeft <= 3 ? 'is-risk' : ''];
  else if (r.st === 'draft') due = ['보내기 전', 'is-off'];
  else if (r.st === 'done' && r.endLeft != null)
    due = [r.endLeft <= 180 ? `만료 ${dday(r.endLeft)}` : `${dot(c.endDate)} 만료`, r.endLeft < 0 ? 'is-risk' : r.endLeft <= 180 ? 'is-warn' : ''];
  else if (r.st === 'paper') due = [c.endDate ? `${dot(c.endDate)} 만료` : '—', ''];
  return (
    <button type="button" role="row" className={`r is-${r.st}`} onClick={() => onShow(c)}>
      <span role="cell">
        <StTag st={r.st} />
      </span>
      <span role="cell" className="n">
        <b>{r.n.who}</b>
        {r.st === 'paper' ? (
          <em>{['종이 · PDF 보관', c.amount, c.fileUrl ? '파일 링크 있음' : ''].filter(Boolean).join(' · ')}</em>
        ) : r.n.doc ? (
          <em>{r.n.doc}</em>
        ) : null}
      </span>
      <span role="cell" className="p">
        <Marks c={c} />
      </span>
      <span role="cell" className={`d ${due[1]}`}>{due[0]}</span>
      <span role="cell" className="u">{dtLabel(c.updatedAt)}</span>
      <Icon name="chevR" size={16} />
    </button>
  );
}

/* ---------- 서명 받는 순서 (옛 화면의 쓰는 법) ----------
 * 3차 검토 메모 (2026-12-19) '조금만 더 다듬어 봐' → contract_steps
 *  A 누가 하는지로 묶기 · B 아이콘으로 이은 줄 · C 한 줄로 접어 두기 */
type Who = 'hq' | 'auto' | 'owner';
const STEPS: { t: string; d: string; who: Who; ic: IconName }[] = [
  { t: '양식 · 매장 고르기', d: '가맹계약서를 고르고 매장을 고르면 점포명 · 주소 · 점주가 채워져요', who: 'hq', ic: 'contract' },
  { t: '휴대폰 번호 넣기', d: '점주 휴대폰 번호를 넣고 저장해요. 뒤 4자리가 본인 확인 번호예요', who: 'hq', ic: 'phone' },
  { t: '서명 요청 시작', d: '본문이 잠기고 문서 지문이 남아요. 서명자마다 전용 링크가 생겨요', who: 'hq', ic: 'lock' },
  { t: '카카오톡으로 보내기', d: '알림톡이 자동으로 가요. 설정 전에는 문구 복사 · 문자 · 메일로', who: 'auto', ic: 'send' },
  { t: '점주 서명', d: '휴대폰 뒤 4자리로 본인 확인 후 서명하고, 자택 주소 같은 칸을 채워요', who: 'owner', ic: 'pen' },
  { t: '본사 서명 · 완료', d: "'본사 서명하기'로 서명하면 완료본(문서 지문 포함)이 PDF로 저장돼요", who: 'hq', ic: 'check' },
];
const WHO: { who: Who; label: string; span: number }[] = [
  { who: 'hq', label: '본사가 준비해요', span: 3 },
  { who: 'auto', label: '자동으로 가요', span: 1 },
  { who: 'owner', label: '점주가 해요', span: 1 },
  { who: 'hq', label: '본사가 마무리해요', span: 1 },
];
function Steps() {
  const v = useOption('contract_steps') as 'a' | 'b' | 'c';
  const [open, setOpen] = useState(false);
  if (v === 'c')
    return (
      <TbPanel
        title="서명 받는 순서"
        note="전자서명 한 건이 완료되기까지 6단계"
        actions={
          <button type="button" className="tb-btn tb-btn-text" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '접기' : '자세히'}
            <Icon name="chevD" size={16} />
          </button>
        }
      >
        <ol className={`tb-contract-steps is-c ${open ? 'is-open' : ''}`}>
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <span className="i">{i + 1}</span>
              <div>
                <p className="t">{s.t}</p>
                {open ? <p className="d">{s.d}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </TbPanel>
    );
  return (
    <TbPanel title="서명 받는 순서" note="전자서명 한 건이 완료되기까지">
      {v === 'a' ? (
        <div className="tb-contract-who" aria-hidden="true">
          {WHO.map((w, i) => (
            <span key={i} className={`is-${w.who}`} style={{ gridColumn: `span ${w.span}` }}>
              {w.label}
            </span>
          ))}
        </div>
      ) : null}
      <ol className={`tb-contract-steps is-${v}`}>
        {STEPS.map((s, i) => (
          <li key={s.t} className={`is-${s.who}`}>
            <span className="i">{v === 'b' ? <Icon name={s.ic} size={20} /> : i + 1}</span>
            <p className="t">
              {v === 'b' ? <span className="n">{i + 1}</span> : null}
              {s.t}
            </p>
            <p className="d">{s.d}</p>
          </li>
        ))}
      </ol>
    </TbPanel>
  );
}

/* ---------- 탭 한 장 ---------- */
export function DocsN({ tab, all, full, stores, td, onShow, onNew, onTab }: DocsProps) {
  const v = useOption('contract_wait');
  const list = all.filter((c) => (c.kind === '보관' ? c.category : c.kind) === tab);
  const m = docModel(list, full, td);
  const others = (['가맹', '본사', '기타'] as CKind[])
    .filter((k) => k !== tab)
    .map((k) => [k, all.filter((c) => c.kind === k && c.status === '서명대기').length] as [CKind, number])
    .filter(([, n]) => n);
  const run = (t: Todo) => {
    if (t.act[0] === 'redo') onNew(t.r.c.tpl ?? TAB_TPL[tab], t.r.c.storeId || undefined);
    else onShow(t.r.c);
  };
  const exp = tab === '가맹' && stores ? expiryModel(stores, all, td) : null;
  return (
    <div className="tb-stack tb-contract-x">
      <TbPanel className="tb-hero">
        <WaitK m={m} tab={tab} others={others} onTab={onTab} />
        {v === 'b' ? (
          <StageBoard m={m} onShow={onShow} />
        ) : v === 'c' ? (
          <Clock m={m} onShow={onShow} onTodo={run} />
        ) : (
          <TodoList m={m} tab={tab} run={run} onShow={onShow} onNew={onNew} />
        )}
      </TbPanel>
      {exp && exp.need.length ? (
        <TbPanel
          title="곧 만료되는 가맹계약"
          note={`만료 지남 ${exp.cnt.past}곳 · 180일 안 ${exp.cnt.w90 + exp.cnt.w180}곳`}
          actions={
            <button type="button" className="tb-btn tb-btn-text" onClick={() => onTab('expiry')}>
              만료 현황 전체
              <Icon name="chevR" size={16} />
            </button>
          }
        >
          <RenewList rows={exp.need} onShow={onShow} onNew={onNew} compact />
        </TbPanel>
      ) : null}
      <ListPanel m={m} tab={tab} onShow={onShow} onNew={onNew} />
      <Steps />
    </div>
  );
}

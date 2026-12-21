'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { toast } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import {
  KIND,
  P,
  ST_LABEL,
  ST_TONE,
  agoText,
  chName,
  dayText,
  dueOf,
  errNeedsConn,
  kindLabel,
  leftText,
  quickReasons,
  viewOf,
  whenText,
  type ApprovalRow,
  type DelP,
  type MsgP,
  type OrderP,
  type PostP,
  type ReplyP,
} from './model';

/* =====================================================================
 * 승인할 일 하나: 머리(무엇 · 누가 · 언제) → 실제 모양 미리보기 → 버튼 줄(거절 · 고치기 · 승인).
 * 세 시안(A 목록+미리보기 · B 펼친 카드 · C 종류별 묶음)이 같은 부품을 모양(layout)만 바꿔 쓴다.
 * 고치기는 JSON 대신 사람이 고칠 칸(게시 문구 · 답글 · 발주 수량 · 알림톡 문구)만 연다.
 * ===================================================================== */

export type Act = {
  approve: (a: ApprovalRow) => Promise<boolean>;
  reject: (a: ApprovalRow, reason: string) => Promise<boolean>;
  save: (a: ApprovalRow, payload: unknown) => Promise<boolean>;
};

type Draft =
  | { k: 'post'; caption: string }
  | { k: 'reply'; body: string }
  | { k: 'order'; qty: string[]; memo: string }
  | { k: 'msg'; text: string }
  | { k: 'raw'; text: string }
  | { k: 'none' };

function draftOf(a: ApprovalRow): Draft {
  switch (a.kind) {
    case 'post.publish':
      return { k: 'post', caption: P<PostP>(a).caption ?? '' };
    case 'review.reply':
    case 'comment.reply':
      return { k: 'reply', body: P<ReplyP>(a).body ?? '' };
    case 'jette.order': {
      const p = P<OrderP>(a);
      return { k: 'order', qty: (p.items ?? []).map((x) => String(x.qty ?? 0)), memo: p.memo ?? '' };
    }
    case 'message.send':
      return { k: 'msg', text: P<MsgP>(a).text ?? '' };
    case 'account.delete':
      return { k: 'none' };
    default:
      return { k: 'raw', text: JSON.stringify(a.payload, null, 2) };
  }
}
/** 고친 칸을 원래 payload 에 다시 넣는다. 형식이 틀리면 null */
function payloadOf(a: ApprovalRow, d: Draft): unknown | null {
  const base = (a.payload && typeof a.payload === 'object' ? a.payload : {}) as Record<string, unknown>;
  switch (d.k) {
    case 'post':
      return { ...base, caption: d.caption };
    case 'reply':
      return { ...base, body: d.body };
    case 'msg':
      return { ...base, text: d.text };
    case 'order': {
      const items = (P<OrderP>(a).items ?? []).map((x, i) => ({ ...x, qty: Number(d.qty[i]) }));
      if (items.some((x) => !Number.isInteger(x.qty) || x.qty < 0)) return null;
      return { ...base, items, memo: d.memo };
    }
    case 'raw':
      try {
        return JSON.parse(d.text);
      } catch {
        return null;
      }
    default:
      return base;
  }
}

export function Detail({
  a,
  who,
  act,
  canWrite,
  canApprove,
  layout,
}: {
  a: ApprovalRow;
  who: string;
  act: Act;
  canWrite: boolean;
  canApprove: boolean;
  /** pane = A 오른쪽 칸 · card = B 펼친 카드 · inline = C 줄 아래 펼침 */
  layout: 'pane' | 'card' | 'inline';
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reject' | 'confirm'>('view');
  const [draft, setDraft] = useState<Draft>(() => draftOf(a));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = a.status === 'PENDING';
  const v = viewOf(a);
  const due = dueOf(a);
  const editable = draft.k !== 'none';
  const run = async (f: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await f();
    setBusy(false);
    return ok;
  };
  const save = async (then?: 'approve') => {
    const p = payloadOf(a, draft);
    if (p == null) return toast(draft.k === 'order' ? '수량은 0 이상 정수로 넣어 주세요' : '내용 형식이 맞지 않아요');
    const ok = await run(() => act.save(a, p));
    if (!ok) return;
    setMode('view');
    if (then) await run(() => act.approve({ ...a, payload: p }));
  };
  const approve = () => (a.kind === 'account.delete' ? setMode('confirm') : void run(() => act.approve(a)));

  const head = (
    <header className="tb-approvals-d-h">
      <p className="k">
        <span>{kindLabel(a.kind)}</span>
        {!pending ? <span className={`tb-lv ${ST_TONE[a.status] ? `is-${ST_TONE[a.status]}` : ''}`}>{ST_LABEL[a.status]}</span> : null}
      </p>
      <h3>{v.title}</h3>
      <p className="m">
        {who ? <span>{who}</span> : null}
        <span>{pending ? `${agoText(a.createdAt)} 들어옴` : a.decidedAt ? `${whenText(a.decidedAt)} 처리` : `${whenText(a.createdAt)} 들어옴`}</span>
        {due && (pending || a.status === 'APPROVED') ? (
          <span className="due">
            {whenText(due)} 실행 · {leftText(due)}
          </span>
        ) : null}
      </p>
    </header>
  );

  const notes = (
    <>
      {a.reason ? (
        <p className="tb-approvals-note">
          <span className="tb-lv">거절 이유</span>
          {a.reason}
        </p>
      ) : null}
      {a.error ? (
        <p className="tb-approvals-note is-risk">
          <span className="tb-lv is-risk">실행 오류</span>
          <span>
            {a.error}
            {errNeedsConn(a.error) ? (
              <>
                {' '}
                <Link className="tb-link" href="/conn">
                  연동 메뉴
                </Link>
              </>
            ) : null}
          </span>
        </p>
      ) : null}
    </>
  );

  const body = <Preview a={a} draft={draft} setDraft={setDraft} edit={mode === 'edit'} />;

  const foot = !pending ? null : !canApprove && !canWrite ? (
    <footer className="tb-approvals-d-f">
      <p className="aft">승인 권한이 있는 사람이 처리해요.</p>
    </footer>
  ) : mode === 'edit' ? (
    <footer className="tb-approvals-d-f">
      <p className="aft">고친 내용은 저장해야 반영돼요</p>
      <div className="b">
        <button type="button" className="tb-btn" disabled={busy} onClick={() => (setDraft(draftOf(a)), setMode('view'))}>
          취소
        </button>
        <button type="button" className={`tb-btn ${canApprove ? '' : 'tb-btn-pri'}`} disabled={busy} onClick={() => void save()}>
          저장
        </button>
        {canApprove ? (
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save('approve')}>
            저장하고 승인
          </button>
        ) : null}
      </div>
    </footer>
  ) : mode === 'reject' ? (
    <footer className="tb-approvals-d-f is-col">
      <div className="tb-approvals-why" role="group" aria-label="거절 이유 고르기">
        {quickReasons(a.kind).map((r) => (
          <button key={r} type="button" className="tb-chip" aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}>
            {r}
          </button>
        ))}
      </div>
      <div className="tb-approvals-rj">
        <input className="tb-in" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="거절 이유 (안 적어도 돼요)" aria-label="거절 이유" />
        <button type="button" className="tb-btn" disabled={busy} onClick={() => (setReason(''), setMode('view'))}>
          취소
        </button>
        <button type="button" className="tb-btn tb-approvals-btn-no" disabled={busy} onClick={() => void run(() => act.reject(a, reason.trim()))}>
          거절하기
        </button>
      </div>
    </footer>
  ) : mode === 'confirm' ? (
    <footer className="tb-approvals-d-f is-warn">
      <p className="aft">계정을 지우면 되돌릴 수 없어요. 그래도 승인할까요?</p>
      <div className="b">
        <button type="button" className="tb-btn" disabled={busy} onClick={() => setMode('view')}>
          취소
        </button>
        <button type="button" className="tb-btn tb-approvals-btn-no" disabled={busy} onClick={() => void run(() => act.approve(a))}>
          지우기 승인
        </button>
      </div>
    </footer>
  ) : (
    <footer className="tb-approvals-d-f">
      <p className="aft">{canApprove ? KIND[a.kind]?.after ?? '승인하면 실행해요' : '승인 권한이 있는 사람이 처리해요.'}</p>
      <div className="b">
        {canApprove ? (
          <button type="button" className="tb-btn" disabled={busy} onClick={() => setMode('reject')}>
            거절
          </button>
        ) : null}
        {canWrite && editable ? (
          <button type="button" className="tb-btn" disabled={busy} onClick={() => setMode('edit')}>
            고치기
          </button>
        ) : null}
        {canApprove ? (
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={approve}>
            승인
          </button>
        ) : null}
      </div>
    </footer>
  );

  return (
    <article className={`tb-approvals-d is-${layout}`} aria-label={`${kindLabel(a.kind)} · ${v.title}`}>
      {layout === 'inline' ? null : head}
      {notes}
      <div className="tb-approvals-d-b">{body}</div>
      {foot}
    </article>
  );
}

/* ---------- 종류별 미리보기 ---------- */
function Preview({ a, draft, setDraft, edit }: { a: ApprovalRow; draft: Draft; setDraft: (d: Draft) => void; edit: boolean }) {
  let main: ReactNode;
  if (a.kind === 'post.publish' && draft.k === 'post') main = <PostV a={a} d={draft} set={setDraft} edit={edit} />;
  else if ((a.kind === 'review.reply' || a.kind === 'comment.reply') && draft.k === 'reply') main = <ReplyV a={a} d={draft} set={setDraft} edit={edit} />;
  else if (a.kind === 'jette.order' && draft.k === 'order') main = <OrderV a={a} d={draft} set={setDraft} edit={edit} />;
  else if (a.kind === 'message.send' && draft.k === 'msg') main = <MsgV a={a} d={draft} set={setDraft} edit={edit} />;
  else if (a.kind === 'account.delete') main = <DelV a={a} />;
  else if (draft.k === 'raw')
    main = edit ? (
      <textarea className="tb-approvals-ta is-code" rows={Math.min(14, draft.text.split('\n').length + 1)} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} aria-label="보낼 값" />
    ) : (
      <pre className="tb-approvals-raw-v">{JSON.stringify(a.payload, null, 2)}</pre>
    );
  return (
    <>
      {main}
      {draft.k !== 'raw' ? (
        <details className="tb-approvals-raw">
          <summary>보낼 값 그대로 보기</summary>
          <pre>{JSON.stringify(a.payload, null, 2)}</pre>
        </details>
      ) : null}
    </>
  );
}

function PostV({ a, d, set, edit }: { a: ApprovalRow; d: Extract<Draft, { k: 'post' }>; set: (d: Draft) => void; edit: boolean }) {
  const p = P<PostP>(a);
  const imgs = p.images ?? [];
  const [at, setAt] = useState(0);
  return (
    <div className="tb-approvals-post">
      {imgs.length ? (
        <div className="pics">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgs[Math.min(at, imgs.length - 1)]} alt={`게시물 사진 ${at + 1}`} />
          {imgs.length > 1 ? (
            <div className="th" role="group" aria-label="사진 고르기">
              {imgs.map((s, i) => (
                <button key={i} type="button" aria-pressed={i === at} aria-label={`사진 ${i + 1}`} onClick={() => setAt(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s} alt="" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="txt">
        <p className="acc">
          {p.account ?? ''}
          <span>{chName(p.channel)}</span>
        </p>
        {edit ? (
          <textarea className="tb-approvals-ta" rows={6} value={d.caption} onChange={(e) => set({ ...d, caption: e.target.value })} aria-label="게시 문구" />
        ) : (
          <p className="cap">{p.caption}</p>
        )}
        <p className="meta">
          {edit ? `${d.caption.length}자` : `사진 ${imgs.length}장 · 글 ${(p.caption ?? '').length}자`}
          {p.scheduledAt ? ` · ${whenText(p.scheduledAt, true)} 예약` : ''}
        </p>
      </div>
    </div>
  );
}

function ReplyV({ a, d, set, edit }: { a: ApprovalRow; d: Extract<Draft, { k: 'reply' }>; set: (d: Draft) => void; edit: boolean }) {
  const p = P<ReplyP>(a);
  const v = viewOf(a);
  return (
    <div className="tb-approvals-rv">
      <div className="q">
        <p className="who">
          {p.author ?? '손님'}
          <span>{a.kind === 'review.reply' ? `${v.where} 네이버 리뷰` : `${v.where} 댓글`}</span>
        </p>
        <p className="txt">{p.original}</p>
      </div>
      <div className="r">
        <p className="who">본사 답글</p>
        {edit ? (
          <textarea className="tb-approvals-ta" rows={4} value={d.body} onChange={(e) => set({ ...d, body: e.target.value })} aria-label="답글" />
        ) : (
          <p className="txt">{p.body}</p>
        )}
      </div>
    </div>
  );
}

function OrderV({ a, d, set, edit }: { a: ApprovalRow; d: Extract<Draft, { k: 'order' }>; set: (d: Draft) => void; edit: boolean }) {
  const p = P<OrderP>(a);
  const items = p.items ?? [];
  const tot = items.reduce((s, x, i) => s + (Number(edit ? d.qty[i] : x.qty) || 0), 0);
  return (
    <div className="tb-approvals-ord">
      <dl className="tb-approvals-kv">
        <div>
          <dt>매장</dt>
          <dd>{storeShort(p.storeName ?? '')}</dd>
        </div>
        <div>
          <dt>배송일</dt>
          <dd>{dayText(p.deliveryDate)}</dd>
        </div>
        <div>
          <dt>품목</dt>
          <dd>
            {items.length}개 · 모두 {tot}
          </dd>
        </div>
      </dl>
      <ul className="items">
        {items.map((x, i) => (
          <li key={`${x.code}-${i}`}>
            <span className="n">{x.name}</span>
            <span className="c">{x.code}</span>
            {edit ? (
              <span className="q">
                <input
                  className="tb-in"
                  inputMode="numeric"
                  value={d.qty[i] ?? ''}
                  aria-label={`${x.name} 수량`}
                  onChange={(e) => set({ ...d, qty: d.qty.map((q, k) => (k === i ? e.target.value.replace(/[^0-9]/g, '') : q)) })}
                />
                {x.unit}
              </span>
            ) : (
              <span className="q">
                {x.qty}
                {x.unit}
              </span>
            )}
          </li>
        ))}
      </ul>
      {edit ? (
        <label className="tb-approvals-f">
          <span>메모</span>
          <input className="tb-in" value={d.memo} onChange={(e) => set({ ...d, memo: e.target.value })} />
        </label>
      ) : p.memo ? (
        <p className="memo">메모 · {p.memo}</p>
      ) : null}
    </div>
  );
}

function MsgV({ a, d, set, edit }: { a: ApprovalRow; d: Extract<Draft, { k: 'msg' }>; set: (d: Draft) => void; edit: boolean }) {
  const p = P<MsgP>(a);
  const to = p.to ?? [];
  return (
    <div className="tb-approvals-msg">
      <div className="bub">
        <p className="ch">
          {p.channel ?? '알림톡'}
          {p.template ? <span>템플릿 {p.template}</span> : null}
        </p>
        {edit ? (
          <textarea className="tb-approvals-ta" rows={4} value={d.text} onChange={(e) => set({ ...d, text: e.target.value })} aria-label="보낼 문구" />
        ) : (
          <p className="txt">{p.text}</p>
        )}
      </div>
      <div className="to">
        <p className="h">받는 사람 {to.length}명</p>
        <ul>
          {to.map((t, i) => (
            <li key={i}>
              <span>{t.name}</span>
              {t.phone ? <em>{t.phone}</em> : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function DelV({ a }: { a: ApprovalRow }) {
  const p = P<DelP>(a);
  return (
    <div className="tb-approvals-del">
      <dl className="tb-approvals-kv">
        <div>
          <dt>이름</dt>
          <dd>{p.name}</dd>
        </div>
        <div>
          <dt>매장</dt>
          <dd>{storeShort(p.store ?? '')}</dd>
        </div>
        <div>
          <dt>계정</dt>
          <dd>{p.userId}</dd>
        </div>
        <div>
          <dt>이유</dt>
          <dd>{p.reason}</dd>
        </div>
      </dl>
      <p className="warn">지우면 이 사람은 더 이상 로그인할 수 없고, 되돌릴 수 없어요.</p>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, toast, SkCards, ChipBar } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { ApprovalsN } from './v2/approvals-n';

type Status = 'PENDING' | 'APPROVED' | 'EXECUTED' | 'FAILED' | 'REJECTED' | 'EXPIRED';

interface ApprovalRow {
  id: string;
  kind: string;
  title: string;
  payload: unknown;
  status: Status;
  requestedBy: string | null;
  reason: string | null;
  executeAt: string | null;
  error: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const FILTERS: { key: Status | ''; label: string }[] = [
  { key: 'PENDING', label: '대기' },
  { key: 'APPROVED', label: '승인됨' },
  { key: 'EXECUTED', label: '실행됨' },
  { key: 'FAILED', label: '실패' },
  { key: 'REJECTED', label: '반려' },
  { key: '', label: '전체' },
];

const KIND_LABEL: Record<string, string> = {
  'post.publish': '게시물 발행',
  'review.reply': '리뷰 답글',
  'comment.reply': '댓글 답글',
  'jette.order': '제때 발주 입력',
  'message.send': '문자 · 알림톡',
  'account.delete': '계정 삭제',
};

const STATUS_CLASS: Record<Status, string> = {
  PENDING: 'yel',
  APPROVED: 'blu',
  EXECUTED: 'grn',
  FAILED: 'red',
  REJECTED: 'mut',
  EXPIRED: 'mut',
};

const dt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

/** 승인함: 밖으로 나가는 일(게시·답글·발주 입력·문자)을 확인하고 승인하거나 반려한다 */
/** 2차 시안(skin=n)은 v2/approvals-n.tsx (2026-12-19 연결) */
export default function ApprovalsPage() {
  const skin = useSkin();
  return skin === 'n' ? <ApprovalsN /> : <ApprovalsLegacy />;
}

function ApprovalsLegacy() {
  const { me } = useMe();
  const [filter, setFilter] = useState<Status | ''>('PENDING');
  const [rows, setRows] = useState<ApprovalRow[] | null>(null);

  const reload = useCallback(() => {
    setRows(null);
    api<ApprovalRow[]>(`approvals${filter ? `?status=${filter}` : ''}`)
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, [filter]);
  useEffect(reload, [reload]);

  const canWrite = me?.access.approvals === 'WRITE';
  const canApprove = !!me?.user.canApprove;

  return (
    <div className="col" style={{ gap: 14 }}>
      <ChipBar label="상태" items={FILTERS.map((f) => [f.key, f.label] as const)} value={filter} onChange={setFilter} />
      {!rows ? (
        <SkCards n={3} cols={1} lines={3} label="결재를 불러오는 중" />
      ) : rows.length === 0 ? (
        <Card>
          <Empty>
            {filter === 'PENDING'
              ? '승인을 기다리는 일이 없어요. 게시물 · 답글 · 발주 입력이 생기면 여기에 모여요.'
              : '해당하는 항목이 없어요.'}
          </Empty>
        </Card>
      ) : (
        rows.map((a) => (
          <ApprovalCard key={a.id} a={a} canWrite={canWrite} canApprove={canApprove} onChanged={reload} />
        ))
      )}
    </div>
  );
}

function ApprovalCard({
  a,
  canWrite,
  canApprove,
  onChanged,
}: {
  a: ApprovalRow;
  canWrite: boolean;
  canApprove: boolean;
  onChanged: () => void;
}) {
  const [text, setText] = useState(JSON.stringify(a.payload, null, 2));
  const [reason, setReason] = useState('');
  const pending = a.status === 'PENDING';

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const save = () => {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return toast('내용 형식이 맞지 않아요.');
    }
    return run(() => api(`approvals/${a.id}`, { method: 'PATCH', body: { payload } }), '내용을 고쳤어요.');
  };

  return (
    <Card
      title={
        <>
          <span className="tag">{KIND_LABEL[a.kind] ?? a.kind}</span>
          {a.title}
        </>
      }
      right={<span className={STATUS_CLASS[a.status]}>{FILTERS.find((f) => f.key === a.status)?.label ?? a.status}</span>}
    >
      <div className="xs mut" style={{ marginBottom: 8 }}>
        요청 {dt(a.createdAt)}
        {a.requestedBy?.startsWith('routine:') ? ` · 루틴 ${a.requestedBy.slice(8)}` : ''}
        {a.executeAt ? ` · 실행 예정 ${dt(a.executeAt)}` : ''}
        {a.decidedAt ? ` · 처리 ${dt(a.decidedAt)}` : ''}
      </div>
      <textarea
        rows={Math.min(12, text.split('\n').length + 1)}
        value={text}
        readOnly={!pending || !canWrite}
        onChange={(e) => setText(e.target.value)}
        style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
      />
      {a.reason && <div className="note" style={{ marginTop: 8 }}>반려 사유: {a.reason}</div>}
      {a.error && <div className="note red" style={{ marginTop: 8 }}>실행 오류: {a.error}</div>}
      {pending && (
        <div className="row wrap" style={{ marginTop: 10, gap: 8 }}>
          {canWrite && (
            <button className="btn sm ghost" onClick={save}>
              고친 내용 저장
            </button>
          )}
          <span className="grow" />
          {canApprove ? (
            <>
              <input placeholder="반려 사유 (선택)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 220 }} />
              <button className="btn sm" onClick={() => run(() => api(`approvals/${a.id}/reject`, { body: { reason } }), '반려했어요.')}>
                반려
              </button>
              <button className="btn sm acc" onClick={() => run(() => api(`approvals/${a.id}/approve`, { method: 'POST' }), '승인했어요.')}>
                승인
              </button>
            </>
          ) : (
            <span className="xs mut">승인 권한이 있는 사람이 처리해요.</span>
          )}
        </div>
      )}
    </Card>
  );
}

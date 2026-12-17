'use client';

import { useState } from 'react';
import { SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dtx, useNoticeData } from '@/lib/notices';

const KINDS = ['물류 · 발주', '장비 · 시설', '메뉴 · 레시피', '마케팅 · 홍보', '정산 · 로열티', '동의 철회', '기타'];
const ST: Record<string, [string, string]> = { open: ['접수', 'r'], doing: ['처리중', 'y'], done: ['완료', 'g'] };

/** 요청 탭: 기존 점주앱 renderTalk 의 요청 보내기 + 보낸 요청 */
export default function RequestTab() {
  const { data, err, load } = useNoticeData();
  const [kind, setKind] = useState(KINDS[0]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!body.trim()) return toast('내용을 적어 주세요');
    setBusy(true);
    try {
      await api('owner/requests', { body: { kind, body } });
      toast('본사에 보냈어요');
      setBody('');
      await load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="owner-pg">
      <div className="card">
        <b>본사에 요청 보내기</b>
        <div className="col" style={{ marginTop: 8 }}>
          <label htmlFor="rk">분류</label>
          <select id="rk" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <label htmlFor="rt">내용</label>
          <textarea
            id="rt"
            rows={4}
            maxLength={2000}
            placeholder={kind === '동의 철회' ? '예: 매장 계정 사용 동의를 철회합니다.' : '예: 철판 1개 코팅이 벗겨졌어요. 교체 가능할까요?'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <button className="btn pri op-cta" onClick={send} disabled={busy}>
            {busy ? '보내는 중…' : '보내기'}
          </button>
        </div>
      </div>
      <h3 style={{ margin: '18px 0 8px' }}>보낸 요청</h3>
      {err ? (
        <div className="card red">불러오지 못했어요: {err}</div>
      ) : !data ? (
        <SkList rows={3} avatar={false} title={false} />
      ) : !data.requests.length ? (
        <div className="card mut">보낸 요청이 아직 없어요</div>
      ) : (
        data.requests.map((r) => (
          <div key={r.id} className="card">
            <div className="row wrap">
              <span className="ot-tag">{r.kind}</span>
              <span className={`ot-tag ${ST[r.status][1]}`}>{ST[r.status][0]}</span>
              <span className="grow" />
              <span className="xs mut">{dtx(r.createdAt)}</span>
            </div>
            <div className="sm brk" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
              {r.body}
            </div>
            {r.answer && (
              <div className="note" style={{ marginTop: 8 }}>
                <b>본사 답변</b> <span className="xs mut">{dtx(r.answeredAt)}</span>
                <div className="brk" style={{ whiteSpace: 'pre-wrap' }}>{r.answer}</div>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Empty, LoadFail, PageH, Sec, St, type Tone } from '@/components/on';
import { dtx, useNoticeData } from '@/lib/notices';

const KINDS = ['물류 · 발주', '장비 · 시설', '메뉴 · 레시피', '마케팅 · 홍보', '정산 · 로열티', '동의 철회', '기타'];
const ST: Record<string, [string, Tone]> = { open: ['접수', 'info'], doing: ['처리 중', 'warning'], done: ['완료', 'success'] };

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
    <div className="on-pg">
      <PageH title="요청" sub="장비 · 물류 · 정산 등 본사에 바로 물어봐요" />
      <div className="on-form">
        <div className="on-fld">
          <label htmlFor="rk">분류</label>
          <select id="rk" className="tb-field" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <div className="on-fld">
          <label htmlFor="rt">내용</label>
          <textarea
            id="rt"
            className="tb-field"
            rows={4}
            maxLength={2000}
            placeholder={kind === '동의 철회' ? '예: 매장 계정 사용 동의를 철회합니다.' : '예: 철판 1개 코팅이 벗겨졌어요. 교체 가능할까요?'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <button type="button" className="tb-btn tb-btn-pri is-l is-w" onClick={send} disabled={busy}>
          {busy ? '보내는 중…' : '본사에 보내기'}
        </button>
      </div>

      <Sec title="보낸 요청">
        {err ? (
          <LoadFail msg={err} retry={() => void load()} />
        ) : !data ? (
          <SkList rows={3} avatar={false} title={false} />
        ) : !data.requests.length ? (
          <Empty>보낸 요청이 아직 없어요</Empty>
        ) : (
          <div className="on-cards">
            {data.requests.map((r) => (
              <article key={r.id} className="on-card on-art">
                <div className="on-art-h">
                  <St tone={ST[r.status][1]}>{ST[r.status][0]}</St>
                  <span className="on-li-s" style={{ marginTop: 0 }}>
                    {r.kind}
                  </span>
                  <time>{dtx(r.createdAt)}</time>
                </div>
                <div className="on-art-b">{r.body}</div>
                {r.answer && (
                  <div className="on-note">
                    <div className="on-note-h">
                      본사 답변 <span>{dtx(r.answeredAt)}</span>
                    </div>
                    <div className="on-pre">{r.answer}</div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Sec>
    </div>
  );
}

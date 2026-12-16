'use client';

import { useEffect, useRef } from 'react';
import { api, MeProvider, useMe } from '@the-besir/web/client';
import { TopHeader } from '@/components/top-header';

type Ask = { office: 'ask'; id: number; action: string; body: Record<string, unknown> | null };

/** 오피스 화면의 결정(승인 · 수정 후 승인 · 반려)을 승인함에 반영한다 */
async function decide(b: Record<string, unknown> | null) {
  const id = String(b?.ref ?? '');
  const decision = String(b?.decision ?? '');
  const text = String(b?.text ?? '').trim();
  if (!id) return { ok: false, error: '결재 번호가 없어요' };
  try {
    if (decision === 'reject') await api(`approvals/${id}/reject`, { method: 'POST', body: { reason: text || undefined } });
    else {
      if (decision === 'edit' && text) {
        // 고친 내용은 답글 · 글 본문으로 넣고 승인한다
        const a = await api<{ payload: Record<string, unknown> }>(`approvals/${id}`);
        const key = 'body' in a.payload ? 'body' : 'caption' in a.payload ? 'caption' : 'body';
        await api(`approvals/${id}`, { method: 'PATCH', body: { payload: { ...a.payload, [key]: text } } });
      }
      await api(`approvals/${id}/approve`, { method: 'POST' });
    }
    return { ok: true };
  } catch (e) {
    const m = (e as Error).message;
    return { ok: false, error: /이미|처리된|PENDING/.test(m) ? 'done' : m };
  }
}

/** 업무 지시 · 코멘트를 서버에 남긴다. 연결된 AI(Claude · ChatGPT 커넥터)가 office_work 로 가져가 처리한다 */
async function post(action: 'order' | 'comment', b: Record<string, unknown> | null) {
  if (Array.isArray(b?.files) && b.files.length) return { ok: false, error: '첨부파일은 아직 못 올려요. 글로 남겨 주세요' };
  const body =
    action === 'order'
      ? { text: String(b?.text ?? ''), team: String(b?.team ?? '') || undefined, role: String(b?.role ?? '') || undefined }
      : { ref: String(b?.ref ?? ''), text: String(b?.text ?? ''), work: !!b?.work };
  try {
    await api(action === 'order' ? 'office/orders' : 'office/comments', { method: 'POST', body });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** 오피스 화면(iframe)이 묻는 것을 서버에 대신 묻는다 (public/office/bridge.js) */
function OfficeFrame() {
  const ref = useRef<HTMLIFrameElement>(null);
  const { me } = useMe();
  const name = me?.user.name ?? '';
  useEffect(() => {
    const on = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== ref.current?.contentWindow) return;
      const q = e.data as Ask;
      if (!q || q.office !== 'ask') return;
      let body: unknown;
      if (q.action === 'me') body = { name };
      else if (q.action === 'feed') body = await api('office/feed').catch((x: Error) => ({ error: x.message, tasks: [], approvals: [] }));
      else if (q.action === 'approve') body = await decide(q.body);
      else if (q.action === 'order' || q.action === 'comment') body = await post(q.action, q.body);
      else body = { ok: false, error: '첨부파일은 아직 못 올려요. 글로 남겨 주세요' };
      ref.current?.contentWindow?.postMessage({ office: 'reply', id: q.id, body }, window.location.origin);
    };
    window.addEventListener('message', on);
    // 로그인 정보가 늦게 오면 화면에 다시 알려 준다
    if (name) ref.current?.contentWindow?.postMessage({ office: 'me', name }, window.location.origin);
    return () => window.removeEventListener('message', on);
  }, [name]);
  return <iframe ref={ref} className="office-frame" src="/office/index.html" title="안성깍두기 AI 본사" />;
}

/** AI 본사: 기존 AI 오피스 화면(public/office/index.html)을 헤더 아래에 꽉 차게 띄우고, 데이터는 서버 실행 기록 · 승인함에서 준다 */
export default function OfficePage() {
  return (
    <MeProvider>
      <TopHeader />
      <OfficeFrame />
    </MeProvider>
  );
}

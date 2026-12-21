'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MktSkel, MKT_PAGES, useMktStores } from '../common';
import { ExportModal } from '../../sales/export';
import { ReplyTab } from '../reply';
import { useSkin } from '@/design/skin';
import { ReplyN } from '../v2/reply-n';

/* 마케팅 > 댓글 관리 (예전 마케팅 'AI 댓글 관리' 탭). 2차(?skin=n)는 v2/reply-n.tsx */
export default function MktReplyPage() {
  const skin = useSkin();
  return skin === 'n' ? <ReplyN /> : <ReplyLegacy />;
}

function ReplyLegacy() {
  const router = useRouter();
  const rows = useMktStores();
  const [xls, setXls] = useState(false);
  const go = (t: string) => router.push(MKT_PAGES[t] ?? `/mkt?tab=${t}`);
  return (
    <>
      <div className="row xlsrow" style={{ justifyContent: 'flex-end', margin: '-4px 0 10px' }}>
        <button className="btn sm" title="리뷰 · 댓글을 엑셀(.xlsx)로 받기" onClick={() => setXls(true)}>
          ⬇ 엑셀 다운로드
        </button>
      </div>
      {rows === null ? <MktSkel /> : <ReplyTab rows={rows} onTab={go} />}
      {xls && <ExportModal def="mkt" stores={rows ?? []} onClose={() => setXls(false)} />}
    </>
  );
}

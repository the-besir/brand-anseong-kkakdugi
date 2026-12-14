'use client';

import { useState } from 'react';
import { Modal, Select, toast } from '@the-besir/ui';
import type { CStore } from './contract-form';
import type { CKind, Contract } from './doc';

/** 종이/PDF 계약서 보관 등록 팝업: 기존 archiveForm */
export function ArchiveForm({ c, category, stores, onClose }: { c?: Contract; category: CKind; stores: CStore[]; onClose: () => void }) {
  const [v, setV] = useState({
    title: c?.title ?? '',
    category: c?.category ?? category,
    storeId: c?.storeId ?? '',
    startDate: c?.startDate ?? '',
    endDate: c?.endDate ?? '',
    amount: c?.amount ?? '',
    fileUrl: c?.fileUrl ?? '',
    memo: c?.memo ?? '',
  });
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const save = () => (v.title ? toast('준비 중이에요') : toast('제목을 입력하세요'));

  return (
    <Modal
      onClose={onClose}
      title="계약서 보관 등록"
      footer={
        <>
          <button className="btn pri" onClick={save}>
            저장
          </button>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          {c?.id && (
            <>
              <span className="grow" />
              <button className="btn sm dan" onClick={() => toast('준비 중이에요')}>
                삭제
              </button>
            </>
          )}
        </>
      }
    >
      <div className="fg">
        <div className="fg fg3">
          <div>
            <label>제목</label>
            <input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="예: 경기광주점 가맹계약서 (2024 종이)" />
          </div>
          <div>
            <label>구분</label>
            <Select<CKind>
              value={v.category}
              options={(['가맹', '본사', '기타'] as CKind[]).map((k) => ({ value: k, label: k }))}
              onChange={(x) => set('category', x)}
            />
          </div>
          <div>
            <label>매장</label>
            <Select<string>
              value={v.storeId}
              options={[{ value: '', label: '없음' }, ...stores.map((s) => ({ value: s.id, label: s.name }))]}
              onChange={(x) => set('storeId', x)}
            />
          </div>
        </div>
        <div className="fg fg3">
          <div>
            <label>시작일</label>
            <input type="date" value={v.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </div>
          <div>
            <label>종료일 (만료 알림)</label>
            <input type="date" value={v.endDate} onChange={(e) => set('endDate', e.target.value)} />
          </div>
          <div>
            <label>금액</label>
            <input value={v.amount} onChange={(e) => set('amount', e.target.value)} />
          </div>
        </div>
        <div>
          <label>파일 링크 (구글 드라이브 PDF 등)</label>
          <input value={v.fileUrl} onChange={(e) => set('fileUrl', e.target.value)} placeholder="https://drive.google.com/..." />
        </div>
        <div>
          <label>메모</label>
          <textarea value={v.memo} onChange={(e) => set('memo', e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

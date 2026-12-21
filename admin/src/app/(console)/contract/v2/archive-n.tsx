'use client';

import { useState } from 'react';
import { TbSeg, TbSelect, toast } from '@the-besir/ui';
import type { CStore } from '../contract-form';
import type { CKind, Contract } from '../doc';
import { Ask, ContractDialog } from './dialog-n';
import './form-n.css';
import './detail-n.css';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 종이 · PDF 계약서 보관 2차 팝업 (옛 ArchiveForm 과 같은 값 · 같은 처리)
 *   2026-12-19 요청 '상세 · 종이 보관 창도 2차 틀로'.
 *   틀은 계약서 쓰기 창과 같은 ContractDialog(760). 묶음: 무엇을 · 기간과 금액 · 파일과 메모
 *   삭제는 confirm 대신 버튼 줄에서 한 번 더 묻는다.
 *   저장 · 삭제는 옛 화면처럼 아직 '준비 중이에요'.
 * ===================================================================== */

const KINDS: CKind[] = ['가맹', '본사', '기타'];

export function ArchiveN({ c, category, stores, onClose }: { c?: Contract; category: CKind; stores: CStore[]; onClose: () => void }) {
  const first = {
    title: c?.title ?? '',
    category: c?.category ?? category,
    storeId: c?.storeId ?? '',
    startDate: c?.startDate ?? '',
    endDate: c?.endDate ?? '',
    amount: c?.amount ?? '',
    fileUrl: c?.fileUrl ?? '',
    memo: c?.memo ?? '',
  };
  const [v, setV] = useState(first);
  const [base] = useState(() => JSON.stringify(first));
  const [ask, setAsk] = useState(false);
  const [miss, setMiss] = useState(false);
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  /** 적던 것이 있으면 바깥 누르기로는 안 닫힌다 */
  const dirty = JSON.stringify(v) !== base;
  const save = () => {
    if (!v.title.trim()) {
      setMiss(true);
      document.getElementById('tb-arc-title')?.focus();
      return;
    }
    toast('준비 중이에요');
  };

  return (
    <ContractDialog
      title={c?.id ? '보관한 계약서' : '종이 · PDF 계약서 보관'}
      note={c?.id ? v.title : '전자서명 없이 받은 계약서를 파일 링크와 함께 남겨요. 종료일을 넣으면 만료 알림에 올라와요'}
      onClose={onClose}
      size="m"
      persist={dirty}
      footer={
        ask ? (
          <Ask
            tone="risk"
            text="이 보관 기록을 지울까요? 파일 링크와 메모도 함께 지워지고 되돌릴 수 없어요."
            go="지우기"
            onGo={() => {
              setAsk(false);
              toast('준비 중이에요');
            }}
            onBack={() => setAsk(false)}
          />
        ) : (
          <>
            {c?.id ? (
              <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk(true)}>
                지우기
              </button>
            ) : null}
            <p className="tb-contract-dlg-hint">파일은 구글 드라이브 같은 곳에 올리고 링크만 남겨요</p>
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={save}>
              저장
            </button>
          </>
        )
      }
    >
      <section className="tb-contract-fsec">
        <header>
          <h3>무엇을 보관하나요</h3>
        </header>
        <div className="tb-contract-fgrid">
          <label className={`tb-contract-fl is-wide ${miss && !v.title.trim() ? 'is-miss' : ''}`}>
            <span>제목</span>
            <input
              id="tb-arc-title"
              className={`tb-in ${miss && !v.title.trim() ? 'is-warn' : ''}`}
              value={v.title}
              placeholder="예: 평택고덕점 가맹계약서 (2024 종이)"
              onChange={(e) => set('title', e.target.value)}
            />
            {miss && !v.title.trim() ? <em className="tb-contract-fmiss">제목을 넣어 주세요</em> : null}
          </label>
          <div className="tb-contract-fl">
            <span>구분</span>
            <TbSeg full label="구분" items={KINDS.map((k) => [k, k] as const)} value={v.category} onChange={(k) => set('category', k)} />
          </div>
          <div className="tb-contract-fl">
            <span>매장</span>
            <TbSelect
              label="매장"
              searchable
              value={v.storeId}
              options={[{ value: '', label: '없음' }, ...stores.map((s) => ({ value: s.id, label: s.name }))]}
              onChange={(x) => set('storeId', x)}
            />
          </div>
        </div>
      </section>

      <section className="tb-contract-fsec">
        <header>
          <h3>기간 · 금액</h3>
          <p>종료일을 넣으면 끝나기 180일 전부터 만료 알림에 올라와요</p>
        </header>
        <div className="tb-contract-fgrid is-3">
          <label className="tb-contract-fl">
            <span>시작일</span>
            <DateField ariaLabel="시작일" value={v.startDate} onChange={(x) => set('startDate', x)} />
          </label>
          <label className="tb-contract-fl">
            <span>종료일 (만료 알림)</span>
            <DateField ariaLabel="만료일" clearable value={v.endDate} onChange={(x) => set('endDate', x)} />
          </label>
          <label className="tb-contract-fl">
            <span>금액</span>
            <input className="tb-in" value={v.amount} placeholder="예: 월 220만 원" onChange={(e) => set('amount', e.target.value)} />
          </label>
        </div>
      </section>

      <section className="tb-contract-fsec">
        <header>
          <h3>파일 · 메모</h3>
        </header>
        <div className="tb-contract-fgrid">
          <label className="tb-contract-fl is-wide">
            <span>파일 링크 (구글 드라이브 PDF 등)</span>
            <input className="tb-in" value={v.fileUrl} placeholder="https://drive.google.com/..." onChange={(e) => set('fileUrl', e.target.value)} />
          </label>
          <label className="tb-contract-fl is-wide">
            <span>메모</span>
            <textarea className="tb-in" rows={3} value={v.memo} onChange={(e) => set('memo', e.target.value)} />
          </label>
        </div>
      </section>
    </ContractDialog>
  );
}

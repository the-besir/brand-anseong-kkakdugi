'use client';

import { useRef, useState } from 'react';
import { TbSeg, TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ARCHIVE_ACCEPT, openArchiveFile, uploadArchive } from '../archive-form';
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
 *   저장 · 삭제: api/v1/contracts/archive (2026-12-20). PDF · 사진은 비공개 저장소에 올리고,
 *   가맹 + 매장 + 종료일이면 매장 계약 기간도 서버가 맞춘다.
 * ===================================================================== */

const KINDS: CKind[] = ['가맹', '본사', '기타'];

export function ArchiveN({
  c,
  category,
  stores,
  onClose,
  onSaved,
}: {
  c?: Contract;
  category: CKind;
  stores: CStore[];
  onClose: () => void;
  onSaved: () => void;
}) {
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
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  // 올려 둔 파일을 빼기로 했는지
  const [dropFile, setDropFile] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const hasOld = !!c?.hasFile && !dropFile;
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  /** 적던 것이 있으면 바깥 누르기로는 안 닫힌다 */
  const dirty = JSON.stringify(v) !== base || !!file || dropFile;
  const save = async () => {
    if (!v.title.trim()) {
      setMiss(true);
      document.getElementById('tb-arc-title')?.focus();
      return;
    }
    if (v.startDate && v.endDate && v.endDate < v.startDate) return toast('종료일이 시작일보다 빨라요');
    setBusy(true);
    try {
      const fileId = file ? await uploadArchive(file) : dropFile ? null : undefined;
      const body = {
        title: v.title.trim(),
        category: v.category,
        storeId: v.storeId || null,
        startsAt: v.startDate || null,
        endsAt: v.endDate || null,
        amount: v.amount.trim(),
        fileUrl: v.fileUrl.trim(),
        memo: v.memo.trim(),
        ...(fileId !== undefined ? { fileId } : {}),
      };
      if (c?.id) await api(`contracts/archive/${c.id}`, { method: 'PATCH', body });
      else await api('contracts/archive', { body });
      toast(v.category === '가맹' && v.storeId && v.endDate ? '보관했어요 · 매장 계약 만료일도 맞췄어요' : '보관했어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!c?.id) return;
    setBusy(true);
    try {
      await api(`contracts/${c.id}`, { method: 'DELETE' });
      toast('지웠어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
      setAsk(false);
    }
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) return toast('파일 하나는 50MB까지 올릴 수 있어요');
    setFile(f);
    setDropFile(false);
  };

  return (
    <ContractDialog
      title={c?.id ? '보관한 계약서' : '종이 · PDF 계약서 보관'}
      note={c?.id ? v.title : '전자서명 없이 받은 계약서를 PDF · 사진이나 링크로 남겨요. 종료일을 넣으면 만료 알림에 올라와요'}
      onClose={onClose}
      size="m"
      persist={dirty}
      footer={
        ask ? (
          <Ask
            tone="risk"
            text="이 보관 기록을 지울까요? 올린 파일 · 링크 · 메모도 함께 지워지고 되돌릴 수 없어요."
            go="지우기"
            onGo={() => void remove()}
            onBack={() => setAsk(false)}
            busy={busy}
          />
        ) : (
          <>
            {c?.id ? (
              <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk(true)}>
                지우기
              </button>
            ) : null}
            <p className="tb-contract-dlg-hint">파일은 본사만 열 수 있게 보관해요</p>
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
              {busy ? '저장 중…' : '저장'}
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
          <p>
            종료일을 넣으면 끝나기 180일 전부터 만료 알림에 올라와요
            {v.category === '가맹' && v.storeId ? ' · 저장하면 이 매장의 계약 시작 · 만료일도 맞춰요' : ''}
          </p>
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
          <div className="tb-contract-fl is-wide">
            <span>계약서 파일 (PDF · 사진, 50MB까지)</span>
            <div className="tb-arc-file">
              {file ? (
                <span className="tb-lv">{file.name}</span>
              ) : hasOld ? (
                <button type="button" className="tb-btn is-s" onClick={() => c?.id && void openArchiveFile(c.id)}>
                  올린 파일 열기
                </button>
              ) : (
                <span className="tb-arc-none">파일 없음</span>
              )}
              <button type="button" className="tb-btn is-s" onClick={() => inp.current?.click()}>
                {file || hasOld ? '다른 파일로' : '파일 고르기'}
              </button>
              {file || hasOld ? (
                <button
                  type="button"
                  className="tb-btn tb-btn-text is-s"
                  onClick={() => {
                    setFile(null);
                    if (c?.hasFile) setDropFile(true);
                  }}
                >
                  파일 빼기
                </button>
              ) : null}
              <input
                ref={inp}
                type="file"
                accept={ARCHIVE_ACCEPT}
                hidden
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
          <label className="tb-contract-fl is-wide">
            <span>파일 링크 (구글 드라이브 PDF 등, 파일 대신 써도 돼요)</span>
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

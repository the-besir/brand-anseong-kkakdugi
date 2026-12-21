'use client';

import { useRef, useState } from 'react';
import { Modal, Select, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import type { CStore } from './contract-form';
import type { CKind, Contract } from './doc';

export const ARCHIVE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,image/heic';

/** 보관 파일을 비공개 저장소에 올린다: 서버에서 올릴 주소를 받고 브라우저가 바로 올림 */
export async function uploadArchive(f: File) {
  const r = await api<{ id: string; uploadUrl: string }>('contracts/archive/upload', {
    body: { name: f.name, mime: f.type || 'application/pdf', size: f.size },
  });
  const fd = new FormData();
  fd.append('cacheControl', '3600');
  fd.append('', f);
  const up = await fetch(r.uploadUrl, { method: 'PUT', body: fd });
  if (!up.ok) throw new Error(`파일을 올리지 못했어요 (${up.status})`);
  return r.id;
}

/** 올린 보관 파일을 새 창으로 연다 (10분짜리 주소) */
export async function openArchiveFile(id: string) {
  // 팝업 차단을 피하려고 창을 먼저 열고 주소를 넣는다
  const w = window.open('', '_blank');
  try {
    const r = await api<{ url: string }>(`contracts/${id}/file`);
    if (w) w.location.href = r.url;
    else window.location.href = r.url;
  } catch (e) {
    w?.close();
    toast((e as Error).message);
  }
}

/** 종이/PDF 계약서 보관 등록 팝업: 기존 archiveForm. 파일은 비공개 저장소에, 가맹 구분 + 매장 + 종료일이면 매장 계약 기간도 맞춘다 */
export function ArchiveForm({
  c,
  category,
  stores,
  canWrite = true,
  onClose,
  onSaved,
}: {
  c?: Contract;
  category: CKind;
  stores: CStore[];
  canWrite?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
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
  const [file, setFile] = useState<File | null>(null);
  // 기존 파일을 빼기로 했는지
  const [dropFile, setDropFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const hasOld = !!c?.hasFile && !dropFile;

  const save = async () => {
    if (!v.title.trim()) return toast('제목을 입력하세요');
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
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!c?.id || !confirm(`'${c.title}' 보관 계약서를 지울까요? 올린 파일도 같이 지워져요.`)) return;
    setBusy(true);
    try {
      await api(`contracts/${c.id}`, { method: 'DELETE' });
      toast('지웠어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) return toast('파일 하나는 50MB까지 올릴 수 있어요');
    setFile(f);
    setDropFile(false);
  };

  return (
    <Modal
      onClose={onClose}
      title={c?.id ? '보관 계약서' : '계약서 보관 등록'}
      footer={
        <>
          {canWrite && (
            <button className="btn pri" disabled={busy} onClick={() => void save()}>
              {busy ? '저장 중…' : '저장'}
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          {canWrite && c?.id && (
            <>
              <span className="grow" />
              <button className="btn sm dan" disabled={busy} onClick={() => void remove()}>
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
            <input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="예: 평택고덕점 가맹계약서 (2024 종이)" />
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
        {v.category === '가맹' && v.storeId && (
          <div className="xs mut">저장하면 이 매장의 계약 시작 · 만료일도 이 날짜로 맞춰요(매장에 더 늦은 만료일이 있으면 그대로). 만료 현황 · 브리핑 · 캘린더에 나와요.</div>
        )}
        <div>
          <label>계약서 파일 (PDF · 사진, 50MB까지 · 본사만 볼 수 있게 보관)</label>
          <div className="row wrap" style={{ gap: 8 }}>
            {file ? (
              <span className="tag blu">{file.name}</span>
            ) : hasOld ? (
              <button className="btn sm" onClick={() => c?.id && void openArchiveFile(c.id)}>
                올린 파일 열기
              </button>
            ) : (
              <span className="sm mut">파일 없음</span>
            )}
            {canWrite && (
              <>
                <button className="btn sm ghost" onClick={() => inp.current?.click()}>
                  {file || hasOld ? '다른 파일로' : '파일 고르기'}
                </button>
                {(file || hasOld) && (
                  <button
                    className="btn sm ghost"
                    onClick={() => {
                      setFile(null);
                      if (c?.hasFile) setDropFile(true);
                    }}
                  >
                    파일 빼기
                  </button>
                )}
              </>
            )}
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
        <div>
          <label>파일 링크 (구글 드라이브 PDF 등, 파일 대신 써도 돼요)</label>
          <div className="row" style={{ gap: 8 }}>
            <input value={v.fileUrl} onChange={(e) => set('fileUrl', e.target.value)} placeholder="https://drive.google.com/..." />
            {/^https?:\/\//.test(v.fileUrl) && (
              <a className="btn sm ghost" href={v.fileUrl} target="_blank" rel="noreferrer">
                열기
              </a>
            )}
          </div>
        </div>
        <div>
          <label>메모</label>
          <textarea value={v.memo} onChange={(e) => set('memo', e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

'use client';

import './geo-pick.css';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** 다음(카카오) 우편번호 서비스: 키 없이 쓰는 공식 스크립트. 예전 t1.daumcdn.net 주소는 2027년부터 막혀 kakaocdn 으로 */
const SRC = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

export interface PostcodeResult {
  /** 도로명 주소 (없으면 지번) */
  address: string;
  roadAddress: string;
  jibunAddress: string;
  zonecode: string;
  buildingName: string;
}

interface DaumData {
  roadAddress: string;
  jibunAddress: string;
  autoJibunAddress?: string;
  address: string;
  zonecode: string;
  buildingName: string;
}
interface DaumPostcodeCtor {
  new (o: {
    oncomplete: (d: DaumData) => void;
    width?: string | number;
    height?: string | number;
  }): { embed: (el: HTMLElement, o?: { q?: string; autoClose?: boolean }) => void };
}
declare global {
  interface Window {
    daum?: { Postcode?: DaumPostcodeCtor };
  }
}

/**
 * 검색창에 미리 넣을 말: 저장된 주소에서 괄호(건물 이름) · 산 번지 · 번지 뒤 층 · 호를 뗀다.
 * 지도에서 고른 '산' 번지 주소는 그대로 넣으면 검색 결과가 없다
 */
export function postcodeHint(addr: string | null | undefined) {
  if (!addr || /^지도에서 고른/.test(addr)) return '';
  return addr
    .replace(/\(.*?\)/g, ' ')
    .replace(/\s+산\s*\d+(-\d+)?.*$/, '')
    .replace(/(\d+(-\d+)?)\s.*$/, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

let loading: Promise<DaumPostcodeCtor> | null = null;
function load(): Promise<DaumPostcodeCtor> {
  if (window.daum?.Postcode) return Promise.resolve(window.daum.Postcode);
  loading ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.daum?.Postcode ? ok(window.daum.Postcode) : fail(new Error('주소 검색을 불러오지 못했어요')));
    s.onerror = () => {
      loading = null;
      fail(new Error('주소 검색을 불러오지 못했어요. 인터넷 연결을 확인해 주세요'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * 다음 주소 검색 창. 화면 전체(모바일) · 가운데 카드(PC)로 띄운다.
 * 검색 화면은 스크립트가 직접 그리는 칸(host)에만 넣는다: React 가 그리는 글자와 섞이면 화면이 깨진다
 */
export function DaumPostcode({
  q,
  onPick,
  onClose,
  onError,
}: {
  q?: string;
  onPick: (r: PostcodeResult) => void;
  onClose: () => void;
  onError?: (m: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const cb = useRef({ onPick, onError });
  useEffect(() => {
    cb.current = { onPick, onError };
  });
  useEffect(() => {
    let off = false;
    load()
      .then((Postcode) => {
        const el = host.current;
        if (off || !el) return;
        new Postcode({
          width: '100%',
          height: '100%',
          oncomplete: (d) => {
            const jibun = d.jibunAddress || d.autoJibunAddress || '';
            cb.current.onPick({
              address: d.roadAddress || jibun || d.address,
              roadAddress: d.roadAddress,
              jibunAddress: jibun,
              zonecode: d.zonecode,
              buildingName: d.buildingName,
            });
          },
        }).embed(el, { q: q?.trim() || undefined, autoClose: false });
        setReady(true);
      })
      .catch((e: Error) => cb.current.onError?.(e.message));
    return () => {
      off = true;
    };
    // q 는 처음 열 때만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 열려 있는 동안 뒤 화면이 같이 스크롤되지 않게, 뒤로 가기 · Esc 로 닫기
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="tb-postcode" role="dialog" aria-modal="true" aria-label="주소 검색" onClick={onClose}>
      <div className="tb-postcode-card" onClick={(e) => e.stopPropagation()}>
        <div className="tb-postcode-h">
          <b>주소 검색</b>
          <button type="button" className="tb-postcode-x" aria-label="닫기" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="tb-postcode-body">
          {ready ? null : <em className="tb-postcode-wait">주소 검색을 여는 중…</em>}
          <div className="tb-postcode-host" ref={host} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';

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

/** 다음 주소 검색을 화면 안에 띄운다 (팝업 차단 · 모바일에서도 그대로 보이게) */
export function DaumPostcode({ q, onPick, onError }: { q?: string; onPick: (r: PostcodeResult) => void; onError?: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    let off = false;
    load()
      .then((Postcode) => {
        if (off || !box.current) return;
        box.current.innerHTML = '';
        new Postcode({
          width: '100%',
          height: '100%',
          oncomplete: (d) => {
            const jibun = d.jibunAddress || d.autoJibunAddress || '';
            pick.current({
              address: d.roadAddress || jibun || d.address,
              roadAddress: d.roadAddress,
              jibunAddress: jibun,
              zonecode: d.zonecode,
              buildingName: d.buildingName,
            });
          },
        }).embed(box.current, { q: q?.trim() || undefined, autoClose: false });
        setReady(true);
      })
      .catch((e: Error) => onError?.(e.message));
    return () => {
      off = true;
    };
    // q 는 처음 열 때만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="tb-postcode" ref={box}>
      {ready ? null : <em className="tb-cell-s">주소 검색을 여는 중…</em>}
    </div>
  );
}

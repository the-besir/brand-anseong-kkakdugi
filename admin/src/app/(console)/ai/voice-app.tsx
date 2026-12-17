'use client';

import { useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { inApp, isIOS } from '@/lib/wake-audio';

/** 안드로이드 본사 앱이 돌려주는 항상 듣기 상태 (aos WakeFeature.sendState) */
type WakeState = {
  supported: boolean;
  on?: boolean;
  running?: boolean;
  engine?: 'porcupine' | 'ondevice' | 'none';
  overlay?: boolean;
  mic?: boolean;
  problem?: string | null;
};

type W = Window & {
  kkWakeApp?: (a: string) => void;
  __kkWakeLast?: WakeState;
};

const ENGINE: Record<string, string> = {
  porcupine: '호출어 전용 엔진 (배터리 적게)',
  ondevice: '휴대폰 안 음성 인식 (배터리 조금 더)',
  none: '이 휴대폰은 지원 안 함 (안드로이드 12 이상)',
};
const PROBLEM: Record<string, string> = {
  mic: '마이크 권한이 꺼져 있어요. 휴대폰 설정 › 앱 › 본사 앱 › 권한에서 마이크를 허용해 주세요.',
  model:
    '한국어 오프라인 음성 팩이 없어요. 아래 [한국어 음성 팩 받기]를 누른 뒤 다시 켜 주세요.',
  unsupported:
    '이 휴대폰은 앱이 꺼져 있을 때 듣기를 지원하지 않아요 (안드로이드 12 이상).',
  engine: '듣기 엔진을 켜지 못했어요. 끄고 다시 켜 보세요.',
};

/**
 * 음성 설정 맨 위: 앱에서만 보인다.
 * - 안드로이드 본사 앱: 앱이 꺼져 있어도 "깍두기야" 듣기 (포그라운드 서비스, 알림창에 늘 표시)
 * - 아이폰 앱: 애플이 다른 앱의 상시 듣기를 막아서 시리 · 제어 센터 · 잠금 화면 · 동작 버튼으로 부른다
 */
export function VoiceAppCard() {
  const [mode, setMode] = useState<'' | 'android' | 'ios'>('');
  const [st, setSt] = useState<WakeState | null>(null);

  useEffect(() => {
    if (!inApp()) return;
    if (isIOS()) return setMode('ios');
    const w = window as W;
    if (!w.kkWakeApp) return;
    setMode('android');
    const on = (e: Event) => setSt((e as CustomEvent<WakeState>).detail);
    window.addEventListener('kk-wake', on);
    if (w.__kkWakeLast) setSt(w.__kkWakeLast);
    w.kkWakeApp('get');
    return () => window.removeEventListener('kk-wake', on);
  }, []);

  if (mode === 'ios') return <IosCard />;
  if (mode !== 'android' || !st?.supported) return null;

  const send = (a: string) => (window as W).kkWakeApp?.(a);
  const toggle = () => {
    if (st.on) return send('off');
    // 눈에 띄는 고지 (구글 플레이 마이크 · 포그라운드 서비스 정책)
    if (
      !confirm(
        '앱을 닫아 두어도 휴대폰 마이크로 "깍두기야"를 계속 들을까요?\n\n' +
          '· 소리는 휴대폰 안에서만 확인하고 저장하거나 보내지 않아요.\n' +
          '· "깍두기야"가 들렸을 때만 앱이 열리고, 그다음 말씀부터 AI 비서에게 전해요.\n' +
          '· 켜 두는 동안 알림창에 "깍두기가 듣고 있어요"가 보이고, 거기서 바로 끌 수 있어요.\n' +
          '· 배터리를 조금 더 써요.',
      )
    )
      return;
    send('on');
    toast('마이크 · 알림 권한을 물으면 허용해 주세요', 3000);
  };

  return (
    <div className="card" style={{ marginTop: 6 }}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <b className="grow">
          앱이 꺼져 있어도 “깍두기야” 듣기{' '}
          <span className="xs mut" style={{ fontWeight: 500 }}>
            이 휴대폰
          </span>
        </b>
        <button className={'btn sm' + (st.on ? '' : ' pri')} onClick={toggle}>
          {st.on ? '끄기' : '켜기'}
        </button>
      </div>
      <div className="sm mut" style={{ marginTop: 6, lineHeight: 1.6 }}>
        {st.on
          ? st.running
            ? '듣고 있어요. 다른 앱을 쓰거나 화면이 꺼져 있어도 “깍두기야” 하고 부르면 열려요. (앱 화면에서는 화면이 직접 들어요)'
            : '켜져 있어요. 앱을 닫으면 듣기 시작해요.'
          : '켜면 앱을 닫아 두어도 시리처럼 “깍두기야”로 부를 수 있어요. 알림창에 늘 표시돼요.'}
        <br />
        듣는 방식: {ENGINE[st.engine ?? 'none']}
      </div>
      {st.problem && PROBLEM[st.problem] && (
        <div className="sm" style={{ marginTop: 6, color: 'var(--red, #d33)' }}>
          {PROBLEM[st.problem]}
        </div>
      )}
      <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        {!st.overlay && (
          <button className="btn sm" onClick={() => send('overlay')}>
            부르면 바로 열기 허용 (다른 앱 위에 표시)
          </button>
        )}
        {st.engine === 'ondevice' && (
          <button className="btn sm" onClick={() => send('model')}>
            한국어 음성 팩 받기
          </button>
        )}
        <button className="btn sm" onClick={() => send('battery')}>
          배터리 최적화 끄기
        </button>
      </div>
      {!st.overlay && (
        <div className="xs mut" style={{ marginTop: 6 }}>
          허용하지 않으면 부를 때 알림이 뜨고, 눌러야 열려요.
        </div>
      )}
    </div>
  );
}

function IosCard() {
  return (
    <div className="card" style={{ marginTop: 6 }}>
      <b>아이폰에서 앱 없이 깍두기 부르기</b>
      <div className="sm mut" style={{ marginTop: 6, lineHeight: 1.7 }}>
        아이폰은 다른 앱이 마이크로 늘 듣는 것을 막아서, 시리 · 버튼으로 불러요.
        부르면 앱이 열리고 효과음과 함께 “네, 말씀하세요” 하고 바로 들어요.
        <br />
        <b>시리</b>: “시리야, 깍두기 본사에서 깍두기 불러줘” 또는 “시리야,
        깍두기 본사 깍두기”
        <br />
        <b>더 짧게</b>: 단축어 앱 › 깍두기 본사 › 깍두기 부르기를 길게 눌러
        이름을 “깍두기”로 바꾸면 “시리야, 깍두기”로 불러요.
        <br />
        <b>제어 센터 · 잠금 화면</b>: 제어 센터를 편집 › 컨트롤 추가 › “깍두기
        부르기” (iOS 18 이상)
        <br />
        <b>동작 버튼</b>: 설정 › 동작 버튼 › 컨트롤 › 깍두기 부르기 (iPhone 15
        Pro 이상)
      </div>
    </div>
  );
}

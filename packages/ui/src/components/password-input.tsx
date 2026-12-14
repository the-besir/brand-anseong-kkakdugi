'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { Icon } from './icon';

/** 비밀번호 · PIN 입력칸. 오른쪽 눈 버튼으로 입력한 값을 잠깐 보이게 한다 */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input {...props} type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="pw-eye"
        aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
        aria-pressed={show}
        title={show ? '숨기기' : '보기'}
        onClick={() => setShow((v) => !v)}
      >
        <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
}

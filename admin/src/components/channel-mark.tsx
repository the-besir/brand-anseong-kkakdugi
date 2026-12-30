/** 플랫폼 로고: 더비서 라이트의 자동 답글과 같은 모양. 이름은 옆 글자가 읽어 주므로 장식으로 둔다(label 을 주면 읽힌다) */
export function ChannelMark({ ch, size = 28, label }: { ch: 'ig' | 'th' | 'nv' | 'kk'; size?: number; label?: string }) {
  const inner = Math.round(size * 0.68);
  const bg = ch === 'ig' ? 'linear-gradient(135deg,#feda75 0%,#fa7e1e 25%,#d62976 55%,#962fbf 80%,#4f5bd5 100%)' : ch === 'th' ? '#000' : ch === 'kk' ? '#FEE500' : '#03C75A';
  const solid = ch === 'nv' || ch === 'kk';
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: 'inline-flex', flex: 'none', alignItems: 'center', justifyContent: 'center', width: size, height: size, borderRadius: size >= 24 ? 8 : 5, background: bg, color: ch === 'kk' ? '#191919' : '#fff', verticalAlign: 'middle' }}
    >
      <svg width={inner} height={inner} viewBox="0 0 24 24" fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {ch === 'nv' ? (
          <path d="M5 5h5l4.6 6.8V5H19v14h-5l-4.6-6.8V19H5z" />
        ) : ch === 'kk' ? (
          <path d="M12 3C6.6 3 2.25 6.44 2.25 10.69c0 2.74 1.83 5.15 4.57 6.51-.15.52-.96 3.32-.99 3.54 0 0-.02.17.09.23.11.07.23.02.23.02.31-.05 3.56-2.33 4.12-2.73.56.08 1.14.12 1.73.12 5.39 0 9.75-3.44 9.75-7.69S17.39 3 12 3z" />
        ) : ch === 'th' ? (
          <path d="M19 7.5c-1.333 -3 -3.667 -4.5 -7 -4.5c-5 0 -8 2.5 -8 9s3.5 9 8 9s7 -3 7 -5s-1 -5 -7 -5c-2.5 0 -3 1.25 -3 2.5c0 1.5 1 2.5 2.5 2.5c2.5 0 3.5 -1.5 3.5 -5s-2 -4 -3 -4s-1.833 .333 -2.5 1" />
        ) : (
          <>
            <path d="M3 7a4 4 0 0 1 4 -4h10a4 4 0 0 1 4 4v10a4 4 0 0 1 -4 4h-10a4 4 0 0 1 -4 -4l0 -10" />
            <path d="M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 0 0 -7 0" />
            <path d="M17 7v.01" />
          </>
        )}
      </svg>
    </span>
  );
}

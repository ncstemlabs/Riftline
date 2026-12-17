import type { CSSProperties, ReactNode } from 'react';

export type IconName =
  | 'heart'
  | 'coin'
  | 'shard'
  | 'pause'
  | 'play'
  | 'speed'
  | 'fullscreen'
  | 'menu'
  | 'close'
  | 'target'
  | 'arrowUp'
  | 'sell'
  | 'star'
  | 'lock'
  | 'check'
  | 'gear'
  | 'music'
  | 'sound'
  | 'pulse'
  | 'skull'
  | 'wave'
  | 'trophy'
  | 'info'
  | 'back'
  | 'sword'
  | 'map'
  | 'help'
  | 'plus'
  | 'minus'
  | 'book'
  | 'sun'
  | 'moon'
  | 'flame'
  | 'eye'
  | 'chevronRight'
  | 'cloud'
  | 'copy'
  | 'refresh'
  | 'link'
  | 'shield'
  | 'key'
  | 'download';

const PATHS: Record<IconName, ReactNode> = {
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z" />,
  coin: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M14.6 9.4c-.5-.7-1.4-1.1-2.6-1.1-1.6 0-2.6.8-2.6 1.9 0 2.7 5.4 1.3 5.4 4 0 1.2-1.1 2-2.8 2-1.3 0-2.3-.5-2.9-1.3M12 6v12" />
    </>
  ),
  shard: <path d="M12 3l5 8-5 10-5-10z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  play: <path d="M8 5.5l10 6.5-10 6.5z" fill="currentColor" stroke="none" />,
  speed: (
    <>
      <path d="M4 12h7" />
      <path d="M13 6l7 6-7 6z" fill="currentColor" stroke="none" />
      <path d="M4 7h5M4 17h5" />
    </>
  ),
  fullscreen: (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  target: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  sell: (
    <>
      <path d="M5 8h14l-1.4 11H6.4z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2M10 12h4M12 12v5" />
    </>
  ),
  star: <path d="M12 3.4l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.6l5.9-.9z" fill="currentColor" stroke="none" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  sound: (
    <>
      <path d="M4 10v4h3l4 3V7l-4 3z" />
      <path d="M15 9a4.5 4.5 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  pulse: (
    <>
      <path d="M3 12h4l2-5 3.5 10 2.5-5h6" />
    </>
  ),
  skull: (
    <>
      <path d="M6 11a6 6 0 1 1 12 0c0 2-1 3-2 4v3h-2v-2h-4v2H8v-3c-1-1-2-2-2-4z" />
      <circle cx="9.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  wave: <path d="M3 14c2.2 0 2.6-2 4.5-2s2.3 2 4.5 2 2.6-2 4.5-2 2.3 2 4.5 2M3 8.5c2.2 0 2.6-2 4.5-2s2.3 2 4.5 2 2.6-2 4.5-2 2.3 2 4.5 2" />,
  trophy: (
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 6H4v1a4 4 0 0 0 4 4M17 6h3v1a4 4 0 0 1-4 4M12 14v4M8 21h8M9 18h6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v6" />
      <circle cx="12" cy="7.7" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  sword: (
    <>
      <path d="M14.5 4.5L20 3l-1.5 5.5L9 18l-2 2-3-3 2-2z" />
      <path d="M5 16l3 3M14 10l-4 4" />
    </>
  ),
  map: (
    <>
      <path d="M4 5.5l5-2 6 2 5-2v15l-5 2-6-2-5 2z" />
      <path d="M9 3.5v15M15 5.5v15" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.1-2.6 3.9" />
      <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  book: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
      <path d="M4 5.5v16M8 8h8M8 12h6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.6v2.4M12 19v2.4M2.6 12H5M19 12h2.4M5.4 5.4l1.7 1.7M16.9 16.9l1.7 1.7M18.6 5.4l-1.7 1.7M7.1 16.9l-1.7 1.7" />
    </>
  ),
  moon: <path d="M20 14.4A8.2 8.2 0 0 1 9.6 4 8.4 8.4 0 1 0 20 14.4z" />,
  flame: (
    <>
      <path d="M12 21c3.5 0 6-2.4 6-5.6 0-2.5-1.5-4.2-3-5.7-.6 1.2-1.4 2-2.2 2.4C12.8 9.8 12 6.4 9.4 3.2 9.2 6 6 8.8 6 15.4 6 18.6 8.5 21 12 21z" />
      <path d="M12 17.8c1.4 0 2.5-1 2.5-2.3 0-1.5-1.2-2.3-2.5-3.9-1.3 1.6-2.5 2.4-2.5 3.9 0 1.3 1.1 2.3 2.5 2.3z" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.6 12 5.6 21.5 12 21.5 12 18 18.4 12 18.4 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.9" />
    </>
  ),
  chevronRight: <path d="M9 5l7 7-7 7" />,
  cloud: (
    <>
      <path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4A6 6 0 0 1 18 9.2a4.7 4.7 0 0 1 .6 9.3z" />
      <path d="M12 12v5M9.5 14.5L12 12l2.5 2.5" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4.4L4 8.5" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.5 4.4L20 15.5" />
      <path d="M20 20v-4.5h-4.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.2 1.2" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.2-1.2" />
    </>
  ),
  shield: <path d="M12 3l7.5 3v5.4c0 4.3-3 8-7.5 9.6-4.5-1.6-7.5-5.3-7.5-9.6V6z" />,
  key: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M11 12.5L20 3.5M16.5 7l2.5 2.5M14 9.5l2 2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

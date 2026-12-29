/**
 * UX-4: fine-line icons, 1.5 px stroke, drawn in the current text colour.
 * Shapes come from the design canvas (Showcase 1). Always decorative: the
 * button that holds one carries the label.
 */
import type { ReactNode } from 'react';

export type IconName = 'today' | 'journal' | 'map' | 'plus' | 'settings' | 'close' | 'cloud' | 'cloud-off' | 'sit' | 'page' | 'back' | 'sound' | 'sound-off';

const PATHS: Record<IconName, ReactNode> = {
  today: <path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 6v2M5.6 9.6 7 11M18.4 9.6 17 11" />,
  journal: <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" />,
  map: (
    <>
      <circle cx="6" cy="7" r="2" />
      <circle cx="18" cy="6" r="2" />
      <circle cx="12" cy="18" r="2" />
      <path d="M8 6.8 16 6.2M7 8.8l4 7.4M17 7.9 13 16" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  sit: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  page: <path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 19h4" />,
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  sound: <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10" />,
  'sound-off': <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 10l4.5 4.5M20.5 10 16 14.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  cloud: <path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z" />,
  'cloud-off': <path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9zM4 4l16 16" />,
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}

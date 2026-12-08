import React from 'react';

const P: Record<string, React.ReactNode> = {
  home: <><path d="M3 9.5L12 3l9 6.5V21a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5Z"/><path d="M9 22V12h6v10"/></>,
  'home-outline': <><path d="M3 9.5L12 3l9 6.5V21a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5Z"/><path d="M9 22V12h6v10"/></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></>,
  'calendar-month-outline': <><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></>,
  clipboard: <><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></>,
  'clipboard-text-outline': <><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6m-6 4h4"/></>,
  account: <><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></>,
  'account-outline': <><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></>,
  'arrow-left': <path d="m15 18-6-6 6-6"/>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2m-3.1-6.9-1.4 1.4M5.5 18.5l1.4-1.4m0-10.5-1.4-1.4M18.5 18.5l-1.4-1.4"/></>,
  'cog-outline': <><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2m-3.1-6.9-1.4 1.4M5.5 18.5l1.4-1.4m0-10.5-1.4-1.4M18.5 18.5l-1.4-1.4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  'more-vert': <><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></>,
  'dots-vertical': <><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></>,
  'image-outline': <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></>,
  camera: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></>,
  mic: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></>,
  send: <path d="m22 2-11 11M22 2 15 22l-4-9-9-4 20-7Z"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  delete: <><path d="M3 6h18m-2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>,
  edit: <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7m-1.4-9.4a2 2 0 0 1 2.8 2.8L11.8 15H9v-2.8l9.6-9.6Z"/>,
  'chevron-right': <path d="m9 18 6-6-6-6"/>,
  heart: <path d="M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7Z"/>,
  pill: <><path d="m10.5 5-7 7a5 5 0 0 0 7.07 7.07l7-7A5 5 0 0 0 10.5 5Z"/><line x1="8.5" x2="15.5" y1="11" y2="4"/></>,
  note: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/></>,
  'note-edit-outline': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h8"/><polyline points="14 2 14 8 20 8"/><path d="m17.5 15 4-4 2.5 2.5-4 4L17.5 15Zm-2.5 7h5"/></>,
  'alert-circle': <><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></>,
  rotate: <path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6m12 0a9 9 0 0 1-15 6.7L3 16"/>,
  search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
  'arrow-right': <path d="M5 12h14m-6-6 6 6-6 6"/>,
  'medical-bag': <><rect x="3" y="7" width="18" height="15" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2m-3 4v6m-3-3h6"/></>,
  'file-document': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"/><polyline points="14 2 14 8 20 8"/><line x1="8" x2="16" y1="13" y2="13"/><line x1="8" x2="16" y1="17" y2="17"/></>,
  'file-document-outline': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"/><polyline points="14 2 14 8 20 8"/><line x1="8" x2="16" y1="13" y2="13"/><line x1="8" x2="16" y1="17" y2="17"/></>,
  'chart-line': <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>,
  flask: <><path d="M6 2v6l-4 10h16L14 8V2"/><line x1="6" x2="14" y1="2" y2="2"/></>,
  drag: <><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></>,
  dna: <><path d="M2 15c6.667-6 13.333 0 20-6M2 9c6.667 6 13.333 0 20 6"/><path d="M5 7.5v1M19 7.5v1M5 15.5v1M19 15.5v1"/></>,
  bandage: <><path d="m7.5 7.5-1 1 9 9 1-1-9-9Z"/><path d="M14 6.5 17.5 10"/><path d="M6.5 14 10 17.5"/><rect x="4" y="4" width="16" height="16" rx="8" transform="rotate(45 12 12)"/><path d="M10 9v2m0 2v2m2-6v2m0 2v2"/></>,
  lungs: <><path d="M12 2v8"/><path d="M4.93 10.93A10 10 0 0 0 2 20h8v-5a2 2 0 0 0-4 0v1"/><path d="M19.07 10.93A10 10 0 0 1 22 20h-8v-5a2 2 0 0 1 4 0v1"/></>,
  stethoscope: <><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></>,
  tooth: <><path d="M12 5.5C12 4 10.5 3 9 3c-1.6 0-3 1.4-3 3 0 1.3.3 2.4.6 3.4.3 1 .4 1.8.4 2.6 0 1 .4 2 1 2.5.5.4 1.1.5 1.5 0 .3-.4.5-1 .5-2V12h1v.5c0 1 .2 1.6.5 2 .4.5 1 .4 1.5 0 .6-.5 1-1.5 1-2.5 0-.8.1-1.6.4-2.6.3-1 .6-2.1.6-3.4 0-1.6-1.4-3-3-3-1.5 0-3 1-3 2.5"/></>,
  uterus: <><path d="M9 12H7c-1.7 0-3-1.3-3-3V7a2 2 0 0 1 2-2 2 2 0 0 1 2 2v1"/><path d="M15 12h2c1.7 0 3-1.3 3-3V7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1"/><path d="M9 12c0 2 1 3 3 3s3-1 3-3"/><path d="M12 15v5m-2 2h4"/></>,
};

export function Icon({name, size=24, color='currentColor', style}: {name: string; size?: number; color?: string; style?: React.CSSProperties}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {P[name] ?? P.note}
    </svg>
  );
}
export default Icon;

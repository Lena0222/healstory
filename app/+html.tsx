import type { ReactNode } from 'react';
export default function Html({children}:{children:ReactNode}) { return <html lang="ko"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="theme-color" content="#245C4F"/><title>온기록 — 내 몸을 알아가는 기록</title></head><body>{children}</body></html>; }

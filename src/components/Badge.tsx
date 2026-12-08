import React from 'react';

export type BadgeColor = 'Primary' | 'Secondary' | 'Neutral';
export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {color?: BadgeColor; label?: string};

// ── Figma: Components › Badge (28:15)
// px=8(spacing-sm), py=3(spacing-inset-compact), radius full
// Primary:   bg primary-container(#e5e9f5),        text primary(#5b6fa6)
// Secondary: bg secondary-container(#fae6dc),      text secondary(#e8956d)
// Neutral:   bg surface-container(#eceef5),        text on-surface-variant(#5b5e6b)
// Font: Label/Medium — 12px 500 lh16

export function Badge({color='Primary', label, children, style, ...props}: BadgeProps) {
  const bg=color==='Primary'?'var(--color-primary-container)':color==='Secondary'?'var(--color-secondary-container)':'var(--color-surface-container)';
  const fg=color==='Primary'?'var(--color-primary)':color==='Secondary'?'var(--color-secondary)':'var(--color-on-surface-variant)';
  return (
    <span {...props} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'var(--spacing-inset-compact) var(--spacing-sm)',borderRadius:'var(--radius-full)',backgroundColor:bg,color:fg,fontSize:12,lineHeight:'16px',fontWeight:500,whiteSpace:'nowrap',...style}}>
      {children??label??(color==='Primary'?'완료':color==='Secondary'?'진행중':'대기')}
    </span>
  );
}
Badge.displayName = 'Badge';
export default Badge;

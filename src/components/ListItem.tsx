import React from 'react';

// ── Figma: Components › List Item (43:17)
// bg elevated-surface (white), px=16, py=14, gap=12
// Title: 16px 500 lh24 on-surface
// Subtitle: 14px 400 lh20 on-surface-variant
// Trailing Arrow: chevron, color outline-variant (#eceef3)
// Trailing Badge: inline pill — primary-container bg, on-primary-container text

export type ListItemTrailing = 'None' | 'Badge' | 'Chevron';
export type ListItemProps = React.HTMLAttributes<HTMLDivElement> & {
  leading?: React.ReactNode;
  title?: string;
  titleColor?: string;
  subtitle?: string;
  trailing?: ListItemTrailing;
  badgeLabel?: string;
  onClick?: () => void;
};

export function ListItem({leading, title='항목 제목', titleColor, subtitle, trailing='Chevron', badgeLabel='완료', onClick, style, ...props}: ListItemProps) {
  return (
    <div
      {...props}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? e=>{if(e.key==='Enter'||e.key===' ')onClick();} : undefined}
      style={{
        display:'flex',
        alignItems:'center',
        width:'100%',
        minHeight:52,
        padding:'14px var(--spacing-lg)',
        gap:'var(--spacing-md)',
        backgroundColor:'var(--color-elevated-surface)',
        cursor:onClick?'pointer':'default',
        WebkitTapHighlightColor:'transparent',
        ...style,
      }}
    >
      {leading && <div style={{flexShrink:0}}>{leading}</div>}

      <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:'var(--spacing-2xs)'}}>
        <span style={{
          fontSize:16,
          lineHeight:'24px',
          fontWeight:500,
          color:titleColor??'var(--color-on-surface)',
          overflow:'hidden',
          textOverflow:'ellipsis',
          whiteSpace:'nowrap',
        }}>
          {title}
        </span>
        {subtitle && (
          <span style={{
            fontSize:14,
            lineHeight:'20px',
            fontWeight:400,
            color:'var(--color-on-surface-variant)',
            overflow:'hidden',
            textOverflow:'ellipsis',
            whiteSpace:'nowrap',
          }}>
            {subtitle}
          </span>
        )}
      </div>

      {trailing === 'Badge' && (
        <span style={{
          display:'inline-flex',
          alignItems:'center',
          justifyContent:'center',
          padding:'var(--spacing-inset-compact) var(--spacing-sm)',
          borderRadius:'var(--radius-full)',
          backgroundColor:'var(--color-primary-container)',
          color:'var(--color-on-primary-container)',
          fontSize:12,
          lineHeight:'16px',
          fontWeight:500,
          whiteSpace:'nowrap',
        }}>
          {badgeLabel}
        </span>
      )}

      {trailing === 'Chevron' && (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m9 18 6-6-6-6" stroke="var(--color-outline-variant)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
    </div>
  );
}
ListItem.displayName = 'List Item';
export default ListItem;

import React from 'react';

// ── Figma: Components › Card (27:20)
// Radius 16px (shape-lg), padding 16px, gap 8px, width hug (328px in design)
// Default: bg surface, border 1px outline-variant, chip bg surface-container / text primary
// Active:  bg surface-container, NO border, chip bg primary / text on-primary
// Empty:   bg surface, border 1px outline-variant, chip bg surface-container / text on-surface-variant
// Title: 18px 500 lh26 (Title/Large)
// Summary/date: 14px 400 lh20 (Body/Medium)

export type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  state?: 'Default' | 'Active' | 'Empty';
  category?: string;
  date?: string;
  title?: string;
  summary?: string;
  onClick?: () => void;
};

export function Card({
  state='Default', category='미기록', date='어제',
  title='기록 없음', summary='기록 추가하기',
  children, onClick, style, ...props
}: CardProps) {
  const active=state==='Active';
  const empty=state==='Empty';

  // ── Container
  const bg=active?'var(--color-surface-container)':'var(--color-surface)';
  const border=active?'none':'1px solid var(--color-outline-variant)';

  // ── Category chip
  const chipBg=active?'var(--color-primary)':'var(--color-surface-container)';
  const chipFg=active
    ?'var(--color-on-primary)'
    :empty
      ?'var(--color-on-surface-variant)'
      :'var(--color-primary)';

  // ── Date
  const dateColor=active?'var(--color-on-primary-container)':'var(--color-icon-muted)';

  // ── Title
  const titleColor=empty?'var(--color-on-surface-variant)':active?'var(--color-on-primary-container)':'var(--color-on-surface)';

  // ── Summary
  const summaryColor=active?'var(--color-on-primary-container)':empty?'var(--color-primary)':'var(--color-on-surface-variant)';

  return (
    <div
      {...props}
      role={onClick?'button':undefined}
      tabIndex={onClick?0:undefined}
      onClick={onClick}
      onKeyDown={onClick?e=>{if(e.key==='Enter'||e.key===' ')onClick();}:undefined}
      style={{
        width:'100%',
        maxWidth:328,
        padding:'var(--spacing-lg)',           // 16px
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',               // 8px
        borderRadius:'var(--radius-lg)',       // 16px
        backgroundColor:bg,
        border,
        cursor:onClick?'pointer':'default',
        transition:'opacity .15s',
        ...style,
      }}
    >
      {/* Header: category chip + date */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',height:28,overflow:'hidden'}}>
        <span style={{
          padding:'4px var(--spacing-sm)',     // 4px 8px
          borderRadius:'var(--radius-full)',
          backgroundColor:chipBg,
          color:chipFg,
          fontSize:14,
          lineHeight:'20px',
          fontWeight:400,
          whiteSpace:'nowrap',
        }}>
          {category}
        </span>
        <span style={{fontSize:14,lineHeight:'20px',color:dateColor,whiteSpace:'nowrap'}}>
          {date}
        </span>
      </div>

      {/* Content */}
      <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-xs)',overflow:'hidden'}}>
        <span style={{
          fontSize:18,                         // Title/Large
          lineHeight:'26px',
          fontWeight:500,
          color:titleColor,
        }}>
          {title}
        </span>
        {children??(
          <span style={{fontSize:14,lineHeight:'20px',color:summaryColor}}>
            {summary}
          </span>
        )}
      </div>
    </div>
  );
}

Card.displayName = 'Card';
export default Card;

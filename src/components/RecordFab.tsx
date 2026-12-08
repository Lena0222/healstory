import React from 'react';

// ── Figma: Components › Record FAB (146:32)
// bg primary, radius full, px=24 py=14(inset-control), overflow hidden
// Icon: Material Symbol U+E3C9 (edit/pen), 24px
// Label: "기록하기" 16px 500 lh24 on-primary

export type RecordFabProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label?: string;
};

export function RecordFab({label='기록하기', onClick, style, ...props}: RecordFabProps) {
  return (
    <button
      {...props}
      onClick={onClick}
      aria-label={label}
      style={{
        display:'inline-flex',
        alignItems:'center',
        justifyContent:'center',
        gap:'var(--spacing-sm)',
        padding:'var(--spacing-inset-control) var(--spacing-xl)',
        borderRadius:'var(--radius-full)',
        border:'none',
        backgroundColor:'var(--color-primary)',
        color:'var(--color-on-primary)',
        fontFamily:'inherit',
        cursor:'pointer',
        overflow:'hidden',
        WebkitTapHighlightColor:'transparent',
        transition:'opacity .15s',
        ...style,
      }}
    >
      <span style={{
        fontFamily:"'Material Symbols Rounded'",
        fontSize:24,
        lineHeight:'24px',
        fontWeight:400,
        fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
        fontStyle:'normal',
        userSelect:'none',
        flexShrink:0,
      }} aria-hidden="true">
        {''}
      </span>
      <span style={{fontSize:16,lineHeight:'24px',fontWeight:500}}>
        {label}
      </span>
    </button>
  );
}
RecordFab.displayName = 'Record FAB';
export default RecordFab;

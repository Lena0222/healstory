import React from 'react';

// ── Figma: Components › Category Filter (99:26)
// h=32 (touch wrapper 48), px=8 py=4, radius sm (8px), gap=4
// Default: bg elevated-surface, border outline-variant, icon=circle 16px(category color), label 16px 500 on-surface
// Selected: bg=categoryColor, text=on-primary (white), icon=check 16px

export type CategoryFilterState = 'Default' | 'Selected';
export type CategoryFilterProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  state?: CategoryFilterState;
  label?: string;
  categoryColor?: string;
};

const symStyle = (size: number): React.CSSProperties => ({
  fontFamily:"'Material Symbols Rounded'",
  fontSize:size,
  lineHeight:`${size}px`,
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 20',
  fontStyle:'normal',
  userSelect:'none',
  flexShrink:0,
  width:size,
  height:size,
});

export function CategoryFilter({state='Default', label='산부인과', categoryColor='var(--color-category-gynecology)', onClick, style, ...props}: CategoryFilterProps) {
  const selected = state === 'Selected';
  return (
    <button
      type="button"
      {...props}
      onClick={onClick}
      aria-pressed={selected}
      style={{
        // 개별 터치 래퍼 48px — 시각 외형(32px)은 안쪽 span이 담당한다.
        display:'inline-flex',
        alignItems:'center',
        justifyContent:'center',
        height:48,
        minHeight:48,
        padding:0,
        margin:0,
        border:'none',
        background:'none',
        cursor:'pointer',
        WebkitTapHighlightColor:'transparent',
        outline:'none',
        flexShrink:0,
        fontFamily:'inherit',
        ...style,
      }}
    >
      <span
        style={{
          display:'inline-flex',
          alignItems:'center',
          gap:'var(--spacing-xs)',
          height:32,
          padding:'var(--spacing-xs) var(--spacing-sm)',
          borderRadius:'var(--radius-sm)',
          border: selected ? 'none' : '1px solid var(--color-outline-variant)',
          backgroundColor: selected ? categoryColor : 'var(--color-elevated-surface)',
          color: selected ? 'var(--color-on-primary)' : 'var(--color-on-surface)',
          fontSize:16,
          lineHeight:'24px',
          fontWeight:500,
          fontFamily:'inherit',
          boxSizing:'border-box',
          WebkitTapHighlightColor:'transparent',
          transition:'all .15s',
          whiteSpace:'nowrap',
        }}
      >
        <span style={{...symStyle(16), color: selected ? 'var(--color-on-primary)' : categoryColor}}>
          {selected ? 'check' : 'circle'}
        </span>
        {label}
      </span>
    </button>
  );
}
CategoryFilter.displayName = 'Category Filter';
export default CategoryFilter;

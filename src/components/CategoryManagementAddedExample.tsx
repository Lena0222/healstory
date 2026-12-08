import React from 'react';

// ── Figma: Components › Category management / Added example (148:96)
// bg elevated-surface, pt=12, px=16, pb=24, radius top-only 24px, gap=8
// Handle: h=12, 32×4 outline-variant centered
// Header: h=48, title 20px 700 on-surface + close 48×48
// Subtitle: 14px 400 on-surface-variant
// Category rows: h=48, gap=12, 12px dot, name 16px 400 on-surface flex:1, drag_indicator 24px icon-muted (right)
// Add button: h=48, bg primary-soft, px=16, radius md (12px), add icon + 16px 500 primary text

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
  userSelect:'none',
};

export type CategoryItem = {name: string; color: string};

export type CategoryManagementProps = React.HTMLAttributes<HTMLDivElement> & {
  title?: string;
  subtitle?: string;
  categories?: CategoryItem[];
  onClose?: () => void;
  onAdd?: () => void;
};

const DEFAULT_CATEGORIES: CategoryItem[] = [
  {name:'산부인과', color:'var(--color-category-gynecology)'},
  {name:'내과',     color:'var(--color-category-internal)'},
  {name:'치과',     color:'var(--color-category-dental)'},
  {name:'피부과',   color:'var(--color-category-dermatology)'},
  {name:'갑상선',   color:'var(--color-category-thyroid)'},
  {name:'몸 상태',  color:'var(--color-category-body)'},
];

export function CategoryManagementAddedExample({
  title='카테고리',
  subtitle='분류와 순서를 관리해요',
  categories=DEFAULT_CATEGORIES,
  onClose,
  onAdd,
  style,
  ...props
}: CategoryManagementProps) {
  return (
    <div
      {...props}
      style={{
        width:360,
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',
        paddingTop:'var(--spacing-md)',
        paddingLeft:'var(--spacing-lg)',
        paddingRight:'var(--spacing-lg)',
        paddingBottom:'var(--spacing-xl)',
        borderRadius:'24px 24px 0 0',
        backgroundColor:'var(--color-elevated-surface)',
        boxSizing:'border-box',
        overflow:'hidden',
        ...style,
      }}
    >
      {/* Drag handle */}
      <div style={{display:'flex',justifyContent:'center',alignItems:'flex-start',height:12,flexShrink:0}}>
        <div style={{width:32,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)',flexShrink:0}}/>
      </div>

      {/* Sheet header */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',height:48,flexShrink:0}}>
        <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>
          {title}
        </span>
        <button
          onClick={onClose}
          aria-label="닫기"
          style={{
            width:48,height:48,
            display:'flex',alignItems:'center',justifyContent:'center',
            border:'none',background:'transparent',
            borderRadius:'50%',cursor:'pointer',
            WebkitTapHighlightColor:'transparent',
            flexShrink:0,
          }}
        >
          <span style={{...symStyle,color:'var(--color-on-surface)'}}>close</span>
        </button>
      </div>

      {/* Subtitle */}
      <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',whiteSpace:'nowrap',flexShrink:0}}>
        {subtitle}
      </span>

      {/* Category rows */}
      {categories.map((cat, i) => (
        <div key={i} style={{display:'flex',alignItems:'center',gap:'var(--spacing-md)',height:48,flexShrink:0}}>
          <span style={{width:12,height:12,borderRadius:'50%',backgroundColor:cat.color,flexShrink:0}}/>
          <span style={{flex:1,minWidth:0,fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)'}}>
            {cat.name}
          </span>
          <span style={{...symStyle,color:'var(--color-on-surface-variant)',cursor:'grab'}}>
            drag_indicator
          </span>
        </div>
      ))}

      {/* Add category button */}
      <button
        onClick={onAdd}
        style={{
          display:'flex',
          alignItems:'center',
          gap:'var(--spacing-sm)',
          height:48,
          padding:'0 var(--spacing-lg)',
          border:'none',
          borderRadius:'var(--radius-md)',
          backgroundColor:'var(--color-primary-soft)',
          cursor:'pointer',
          WebkitTapHighlightColor:'transparent',
          flexShrink:0,
          whiteSpace:'nowrap',
        }}
      >
        <span style={{...symStyle,color:'var(--color-on-surface)'}}>add</span>
        <span style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-primary)'}}>
          카테고리 추가
        </span>
      </button>
    </div>
  );
}
CategoryManagementAddedExample.displayName = 'Category Management Added Example';
export default CategoryManagementAddedExample;

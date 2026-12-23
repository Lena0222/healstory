import React from 'react';

// ── Figma: Components › Top App Bar (50:72)
// Root:  pl=16 pr=8 py=8  → title (flex1) + 48×48 settings icon
// Back/Close: p=8 → 48×48 nav icon + title (w=224) + 48×48 more_vert icon
// min-h=64, bg elevated-surface, Title/Large 18px 500 lh26 on-surface

export type TopAppBarType = 'Root' | 'Back' | 'Close';
export type TopAppBarProps = React.HTMLAttributes<HTMLDivElement> & {
  type?: TopAppBarType;
  title?: string;
  onNavigate?: () => void;
  onAction?: () => void;
  trailingLabel?: string;
  onTrailing?: () => void;
  actionIcon?: string;
  actionLabel?: string;
  // 우측 액션 버튼(기본 settings / more_vert)을 아예 렌더하지 않는다. 기본값은 기존 동작 유지.
  hideAction?: boolean;
};

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
  userSelect:'none',
};

function IconBtn({label, sym, onPress}: {label: string; sym: string; onPress?: () => void}) {
  return (
    <button
      aria-label={label}
      onClick={onPress}
      style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:onPress?'pointer':'default',flexShrink:0,color:'var(--color-on-surface)',WebkitTapHighlightColor:'transparent',outline:'none'}}
    >
      <span style={symStyle}>{sym}</span>
    </button>
  );
}

export function TopAppBar({type='Root', title='Healstory', onNavigate, onAction, trailingLabel, onTrailing, actionIcon, actionLabel, hideAction=false, style, ...props}: TopAppBarProps) {
  const isRoot = type === 'Root';

  return (
    <div
      {...props}
      style={{
        display:'flex',
        alignItems:'center',
        minHeight:64,
        paddingLeft: isRoot ? 'var(--spacing-lg)' : 'var(--spacing-sm)',
        paddingRight:'var(--spacing-sm)',
        // viewport-fit=cover에서도 상태바·노치 영역 아래에 상단바가 놓이도록 safe-area만큼 위 패딩을 더한다.
        paddingTop:'calc(var(--spacing-sm) + env(safe-area-inset-top))',
        paddingBottom:'var(--spacing-sm)',
        gap:'var(--spacing-sm)',
        backgroundColor:'var(--color-elevated-surface)',
        ...style,
      }}
    >
      {!isRoot && <IconBtn sym={type === 'Back' ? 'arrow_back' : 'close'} label={type === 'Back' ? '뒤로가기' : '닫기'} onPress={onNavigate}/>}
      <span style={{flex:1,fontSize:18,lineHeight:'26px',fontWeight:500,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
        {title}
      </span>
      {hideAction ? null : trailingLabel ? (
        <button onClick={onTrailing} style={{height:48,padding:'0 var(--spacing-xl)',border:'none',background:'none',cursor:'pointer',color:'var(--color-primary)',fontSize:16,lineHeight:'24px',fontWeight:500,fontFamily:'inherit',flexShrink:0,WebkitTapHighlightColor:'transparent'}}>
          {trailingLabel}
        </button>
      ) : (
        <IconBtn sym={actionIcon??(isRoot ? 'settings' : 'more_vert')} label={actionLabel??(isRoot ? '설정' : '더 보기')} onPress={onAction}/>
      )}
    </div>
  );
}
TopAppBar.displayName = 'Top App Bar';
export default TopAppBar;

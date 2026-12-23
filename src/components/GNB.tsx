import React from 'react';

// ── Figma: Components › GNB (44:58)
// h=80, bg elevated-surface, 1px hairline top (surface-container)
// 4 tabs: icon 24px Material Symbols Rounded + label 14px 500 lh20
// gap icon↔label = 4px. Active: primary. Inactive: icon-muted.

export type GNBActive = 'Home' | 'HealthCard' | 'Calendar' | 'Profile';
export type GNBProps = React.HTMLAttributes<HTMLDivElement> & {
  active?: GNBActive;
  onTabPress?: (tab: GNBActive) => void;
};

// Material Symbols Rounded codepoints from Figma
const TABS: [GNBActive, string, string][] = [
  ['Home',       '홈',    ''],
  ['Calendar',   '캘린더', ''],
  ['HealthCard', '건강카드','badge'],
  ['Profile',    '프로필', ''],
];

const symbolStyle: React.CSSProperties = {
  fontFamily: "'Material Symbols Rounded'",
  fontSize: 24,
  lineHeight: '24px',
  fontWeight: 400,
  fontVariationSettings: '"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle: 'normal',
  userSelect: 'none',
};

export function GNB({active='Home', onTabPress, style, ...props}: GNBProps) {
  return (
    <div
      {...props}
      role="tablist"
      style={{
        position:'relative',
        display:'flex',
        width:'100%',
        // viewport-fit=cover에서도 홈 인디케이터 영역을 침범하지 않도록 높이는 80px 유지 + 하단 safe-area만 더한다.
        height:'calc(80px + env(safe-area-inset-bottom))',
        paddingBottom:'env(safe-area-inset-bottom)',
        boxSizing:'border-box',
        backgroundColor:'var(--color-elevated-surface)',
        ...style,
      }}
    >
      {/* Top hairline */}
      <div style={{position:'absolute',top:0,left:0,right:0,height:1,backgroundColor:'var(--color-surface-container)'}} aria-hidden="true"/>

      {TABS.map(([key, label, icon]) => {
        const selected = active === key;
        const color = selected ? 'var(--color-primary)' : 'var(--color-icon-muted)';
        return (
          <button
            key={key}
            role="tab"
            aria-label={label}
            aria-selected={selected}
            onClick={() => onTabPress?.(key)}
            style={{
              flex:1,
              display:'flex',
              flexDirection:'column',
              alignItems:'center',
              justifyContent:'center',
              gap:4,
              height:'100%',
              border:'none',
              background:'transparent',
              cursor:'pointer',
              color,
              fontFamily:'inherit',
              transition:'color .15s',
              WebkitTapHighlightColor:'transparent',
              outline:'none',
              padding:0,
            }}
          >
            <span style={symbolStyle}>{icon}</span>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:500}}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
GNB.displayName = 'GNB';
export default GNB;

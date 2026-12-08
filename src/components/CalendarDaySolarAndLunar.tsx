import React from 'react';

// ── Figma: Components › Calendar Day / Solar and lunar (99:29)
// w=56, h=48, pt=4, text-center, flex-col
// Solar: 16px 500 lh24 on-surface
// Lunar: 14px 400 lh20 on-surface-variant

export type CalendarDaySolarAndLunarProps = {
  solar?: string | number;
  lunar?: string;
  style?: React.CSSProperties;
};

export function CalendarDaySolarAndLunar({solar='6', lunar='8/26', style}: CalendarDaySolarAndLunarProps) {
  return (
    <div style={{
      display:'flex',
      flexDirection:'column',
      width:56,
      height:48,
      paddingTop:'var(--spacing-xs)',
      textAlign:'center',
      wordBreak:'break-word',
      ...style,
    }}>
      <span style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)'}}>
        {solar}
      </span>
      <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
        {lunar}
      </span>
    </div>
  );
}
CalendarDaySolarAndLunar.displayName = 'Calendar Day / Solar and Lunar';
export default CalendarDaySolarAndLunar;

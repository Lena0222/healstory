import React from 'react';

// ── Figma: Components › Calendar Cell (29:15)
// 48×52px. Today/Selected: 34×34 circle centered.
// HasRecord: 5×5 dot at bottom center. Disabled: on-disabled color.

export type CalendarCellState = 'Default' | 'Today' | 'Selected' | 'HasRecord' | 'Disabled';
export type CalendarCellProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  state?: CalendarCellState;
  day?: string | number;
};

export function CalendarCell({state='Default', day='15', disabled, onClick, style, ...props}: CalendarCellProps) {
  const isDisabled = disabled || state === 'Disabled';
  const isSelected = state === 'Selected';
  const isToday    = state === 'Today';
  const hasRecord  = state === 'HasRecord';

  const textColor = isDisabled ? 'var(--color-on-disabled)'
    : isSelected ? 'var(--color-on-primary)'
    : isToday    ? 'var(--color-primary)'
    : 'var(--color-on-surface)';

  const fontWeight = (isToday || isSelected) ? 500 : 400;

  return (
    <button
      {...props}
      disabled={isDisabled}
      onClick={isDisabled ? undefined : onClick}
      aria-label={`날짜 ${day}${isToday?', 오늘':''}${isSelected?', 선택됨':''}${hasRecord?', 기록 있음':''}`}
      aria-pressed={isSelected}
      style={{
        position:'relative',
        width:48,
        height:52,
        display:'flex',
        alignItems:'center',
        justifyContent:'center',
        border:'none',
        background:'transparent',
        cursor:isDisabled?'default':'pointer',
        padding:0,
        WebkitTapHighlightColor:'transparent',
        outline:'none',
        ...style,
      }}
    >
      {/* 34×34 circle centered for Today / Selected */}
      {(isToday || isSelected) && (
        <span style={{
          position:'absolute',
          width:34,
          height:34,
          borderRadius:'50%',
          backgroundColor:isSelected?'var(--color-primary)':'var(--color-primary-container)',
          top:'50%',
          left:'50%',
          transform:'translate(-50%,-50%)',
        }}/>
      )}

      {/* Day number */}
      <span style={{
        position:'relative',
        zIndex:1,
        fontSize:16,
        lineHeight:'24px',
        fontWeight,
        color:textColor,
        fontFamily:'inherit',
        userSelect:'none',
      }}>
        {day}
      </span>

      {/* HasRecord: 5×5 dot at bottom center */}
      {hasRecord && (
        <span style={{
          position:'absolute',
          bottom:6,
          left:'50%',
          transform:'translateX(-50%)',
          width:5,
          height:5,
          borderRadius:'50%',
          backgroundColor:'var(--color-primary)',
        }}/>
      )}
    </button>
  );
}
CalendarCell.displayName = 'Calendar Cell';
export default CalendarCell;

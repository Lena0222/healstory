import React from 'react';

// ── Figma: Components › Calendar Event (99:27)
// bg categoryColor, h=24, px=4, radius xs (4px), w=56
// Text: 14px 500 lh20 on-primary (white), text-ellipsis 1 line

export type CalendarEventProps = React.HTMLAttributes<HTMLDivElement> & {
  title?: string;
  categoryColor?: string;
};

export function CalendarEvent({title='유방 검사', categoryColor='var(--color-category-gynecology)', style, ...props}: CalendarEventProps) {
  return (
    <div
      {...props}
      style={{
        display:'flex',
        alignItems:'center',
        height:24,
        width:56,
        padding:'0 var(--spacing-xs)',
        borderRadius:'var(--radius-xs)',
        backgroundColor:categoryColor,
        overflow:'hidden',
        ...style,
      }}
    >
      <span style={{
        flex:1,
        minWidth:0,
        fontSize:14,
        lineHeight:'20px',
        fontWeight:500,
        color:'var(--color-on-primary)',
        overflow:'hidden',
        textOverflow:'ellipsis',
        whiteSpace:'nowrap',
      }}>
        {title}
      </span>
    </div>
  );
}
CalendarEvent.displayName = 'Calendar Event';
export default CalendarEvent;

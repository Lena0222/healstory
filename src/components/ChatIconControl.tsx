import React from 'react';

// ── Figma: Components › Chat icon control (162:45)
// 48×48 touch target, radius full
// Icon: Material Symbol glyph, 24px, on-surface color

export type ChatIconControlProps = {
  glyph?: string;
  label?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
  bg?: string;
  color?: string;
};

export function ChatIconControl({glyph='add', label, onClick, style, bg='transparent', color='var(--color-on-surface)'}: ChatIconControlProps) {
  return (
    <button
      aria-label={label ?? glyph}
      onClick={onClick}
      style={{
        width:48,
        height:48,
        display:'flex',
        alignItems:'center',
        justifyContent:'center',
        border:'none',
        background:bg,
        borderRadius:'50%',
        cursor:onClick?'pointer':'default',
        color,
        WebkitTapHighlightColor:'transparent',
        outline:'none',
        flexShrink:0,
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
      }}>
        {glyph}
      </span>
    </button>
  );
}
ChatIconControl.displayName = 'Chat Icon Control';
export default ChatIconControl;

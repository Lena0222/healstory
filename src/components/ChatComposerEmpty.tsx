import React from 'react';

// ── Figma: Components › Chat composer / Empty (154:41)
// Outer: bg surface, p=16, flex-col gap=8, w=390
// Optional "first record hint": bg primary-soft, p=12, radius lg, text 16px 400 primary
// Chat bar: bg elevated-surface, border outline-variant, p=8, radius full
//   [add 48×48] [placeholder flex1 16px on-surface-variant] [mic 48×48] [graphic_eq in primary circle 48×48]

export type ChatComposerEmptyProps = React.HTMLAttributes<HTMLDivElement> & {
  placeholder?: string;
  showFirstRecordHint?: boolean;
  onAdd?: () => void;
  onMic?: () => void;
  onVoice?: () => void;
  onBarPress?: () => void;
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

export function ChatComposerEmpty({placeholder='건강 기록 남기기', showFirstRecordHint=false, onAdd, onMic, onVoice, onBarPress, style, ...props}: ChatComposerEmptyProps) {
  return (
    <div
      {...props}
      style={{
        backgroundColor:'var(--color-surface)',
        padding:'var(--spacing-lg)',
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',
        width:'100%',
        maxWidth:390,
        boxSizing:'border-box',
        ...style,
      }}
    >
      {showFirstRecordHint && (
        <div style={{backgroundColor:'var(--color-primary-soft)',padding:'var(--spacing-md)',borderRadius:'var(--radius-lg)',overflow:'hidden'}}>
          <p style={{margin:0,fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-primary)',wordBreak:'break-word'}}>
            오늘의 첫 기록을 해보세요
          </p>
        </div>
      )}

      {/* Chat bar */}
      <div
        style={{
          display:'flex',
          alignItems:'center',
          backgroundColor:'var(--color-elevated-surface)',
          border:'1px solid var(--color-outline-variant)',
          borderRadius:'var(--radius-full)',
          padding:'var(--spacing-sm)',
          gap:0,
          cursor:'text',
        }}
        onClick={onBarPress}
      >
        {/* Add button */}
        <button onClick={e=>{e.stopPropagation();onAdd?.();}} aria-label="첨부" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:'var(--color-on-surface)'}}>
          <span style={symStyle}>add</span>
        </button>

        {/* Placeholder */}
        <span style={{flex:1,minWidth:0,fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface-variant)',pointerEvents:'none',userSelect:'none',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
          {placeholder}
        </span>

        {/* Mic button */}
        <button onClick={e=>{e.stopPropagation();onMic?.();}} aria-label="음성 입력" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:'var(--color-on-surface)'}}>
          <span style={symStyle}>mic</span>
        </button>

        {/* Voice (graphic_eq) button — primary circle */}
        <button onClick={e=>{e.stopPropagation();onVoice?.();}} aria-label="음성 대화" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'var(--color-primary)',borderRadius:'50%',cursor:'pointer',flexShrink:0,color:'var(--color-on-primary)'}}>
          <span style={symStyle}>graphic_eq</span>
        </button>
      </div>
    </div>
  );
}
ChatComposerEmpty.displayName = 'Chat Composer / Empty';
export default ChatComposerEmpty;

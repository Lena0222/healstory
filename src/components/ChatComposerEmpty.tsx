import React from 'react';

// ── Figma: Components › Chat composer / Empty (154:41)
// Outer: bg surface, p=16, flex-col gap=8, w=390
// Optional "first record hint": bg primary-soft, p=12, radius lg, text 16px 400 primary
// Chat bar: bg elevated-surface, border outline-variant, p=8, radius full
//   [add 48×48] [placeholder flex1 16px on-surface-variant] [mic 48×48] [arrow_upward 48×48 disabled]
// 우측은 음성 입력(mic) + 보내기(arrow_upward) 두 아이콘으로 통일한다. 빈 상태에서는 보내기가 비활성이다.

export type ChatComposerEmptyProps = React.HTMLAttributes<HTMLDivElement> & {
  placeholder?: string;
  showFirstRecordHint?: boolean;
  onAdd?: () => void;
  onMic?: () => void;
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

export function ChatComposerEmpty({placeholder='건강 기록 남기기', showFirstRecordHint=false, onAdd, onMic, onBarPress, style, ...props}: ChatComposerEmptyProps) {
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
        maxWidth:'var(--app-max-w)',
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

        <div data-composer-actions style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
          {/* Mic button */}
          <button onClick={e=>{e.stopPropagation();onMic?.();}} aria-label="음성 입력" data-mic-button
            style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:'var(--color-on-surface)',borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
            <span style={symStyle}>mic</span>
          </button>

          {/* Send button — 빈 상태에서는 비활성, 아이콘은 항상 arrow_upward */}
          <button type="button" aria-label="전송" aria-disabled="true" disabled data-send-button data-can-send="false"
            style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',borderRadius:'50%',backgroundColor:'var(--color-disabled-container)',cursor:'default',flexShrink:0,WebkitTapHighlightColor:'transparent'}}>
            <span style={{...symStyle,color:'var(--color-on-disabled)'}}>arrow_upward</span>
          </button>
        </div>
      </div>
    </div>
  );
}
ChatComposerEmpty.displayName = 'Chat Composer / Empty';
export default ChatComposerEmpty;

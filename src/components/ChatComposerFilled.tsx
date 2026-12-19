import React from 'react';

// ── Figma: Components › Chat composer / Empty+Filled (154:41) v0.7
// Outer: bg surface, px=16 py=16, gap=8
// [Optional hint]: bg primary-soft, r=16, p=12, 16px 400 primary
// Chat bar (single row): bg elevated-surface, border outline-variant, p=8, r=full
//   add(48×48) · input(flex-1) · mic(48×48) · circle btn(48×48 primary)
//   no text → graphic_eq; has text → arrow_upward

export type ChatComposerFilledProps = React.HTMLAttributes<HTMLDivElement> & {
  value?: string;
  onChange?: (v: string) => void;
  onSend?: (v: string) => void;
  onAdd?: () => void;
  onMic?: () => void;
  hint?: string;
  // 힌트 우측 닫기 버튼(48×48). 넘기면 닫기 버튼이 표시된다.
  onDismissHint?: () => void;
  isListening?: boolean;
};

const S: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
  userSelect:'none',
};

export function ChatComposerFilled({value='', onChange, onSend, onAdd, onMic, hint, onDismissHint, isListening=false, style, ...props}: ChatComposerFilledProps) {
  const hasText = value.trim().length > 0;
  const taRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, [value]);

  const handleSend = () => {
    if (!hasText) return;
    onSend?.(value);
  };

  return (
    <div
      {...props}
      style={{
        backgroundColor:'var(--color-surface)',
        padding:'var(--spacing-lg)',
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',
        boxSizing:'border-box',
        ...style,
      }}
    >
      {hint && (
        <div style={{backgroundColor:'var(--color-primary-soft)',borderRadius:16,padding:onDismissHint?'var(--spacing-xs) var(--spacing-xs) var(--spacing-xs) var(--spacing-md)':'var(--spacing-md)',display:'flex',alignItems:'center',gap:'var(--spacing-sm)'}}>
          <span style={{flex:1,minWidth:0,fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-primary)'}}>{hint}</span>
          {onDismissHint && (
            <button onClick={onDismissHint} aria-label="힌트 닫기" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:'var(--color-primary)',borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
              <span style={S}>close</span>
            </button>
          )}
        </div>
      )}
      <div style={{
        backgroundColor:'var(--color-elevated-surface)',
        border:'1px solid var(--color-outline-variant)',
        borderRadius:28,
        padding:'var(--spacing-sm)',
        display:'flex',
        alignItems:'flex-end',
      }}>
        <button onClick={onAdd} aria-label="첨부" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:'var(--color-on-surface)',WebkitTapHighlightColor:'transparent'}}>
          <span style={S}>add</span>
        </button>
        <textarea
          ref={taRef}
          rows={1}
          value={value}
          onChange={e => onChange?.(e.target.value)}
          onKeyDown={e => { if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder="건강 기록 남기기"
          style={{flex:1,border:'none',outline:'none',fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)',backgroundColor:'transparent',fontFamily:'inherit',minWidth:0,resize:'none',maxHeight:120,overflowY:'auto',padding:'12px 4px',boxSizing:'border-box'}}
        />
        <button onClick={onMic} aria-label="음성 입력" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,color:isListening?'var(--color-primary)':'var(--color-on-surface)',WebkitTapHighlightColor:'transparent'}}>
          <span style={{...S,fontVariationSettings:isListening?'"FILL" 1, "GRAD" 0, "opsz" 24':'"FILL" 0, "GRAD" 0, "opsz" 24'}}>{isListening?'mic':'mic'}</span>
        </button>
        <button
          onClick={handleSend}
          aria-label={hasText ? '전송' : '음성 대화'}
          style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',borderRadius:'50%',backgroundColor:'var(--color-primary)',cursor:'pointer',flexShrink:0,WebkitTapHighlightColor:'transparent'}}
        >
          <span style={{...S,color:'#fff'}}>{hasText ? 'arrow_upward' : 'graphic_eq'}</span>
        </button>
      </div>
    </div>
  );
}
ChatComposerFilled.displayName = 'Chat Composer / Filled';
export default ChatComposerFilled;

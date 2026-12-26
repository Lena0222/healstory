import React from 'react';

// ── Figma: Components › Chat composer / Empty+Filled (154:41) v0.7
// Outer: bg surface, px=16 py=16, gap=8
// [Optional hint]: bg primary-soft, r=16, p=12, 16px 400 primary
// Chat bar (single row): bg elevated-surface, border outline-variant, p=8, r=full
//   add(48×48) · input(flex-1) · mic(48×48) · send(arrow_upward 48×48)
//   우측은 음성 입력(mic) + 보내기(arrow_upward) 두 아이콘으로 통일한다.
//   보내기: 텍스트나 첨부가 있으면 활성(primary), 없으면 비활성(disabled-container).
// Mic states: idle(음성 입력) / listening(녹음 중지, 붉은 강조 링) / transcribing(음성 인식 중, 스피너)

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
  isTranscribing?: boolean;
  // 사진·PDF를 첨부한 상태: 텍스트가 비어도 전송 버튼(arrow_upward)으로 보낼 수 있다.
  hasAttachments?: boolean;
  // 비로그인·오늘 한도 소진 등으로 AI 채팅을 쓸 수 없을 때: 입력·음성·전송을 비활성화한다.
  disabled?: boolean;
  placeholder?: string;
  // 비활성 상태에서 입력창을 누르면 호출(로그인 유도·직접 입력 안내 등)
  onDisabledClick?: () => void;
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

export function ChatComposerFilled({value='', onChange, onSend, onAdd, onMic, hint, onDismissHint, isListening=false, isTranscribing=false, hasAttachments=false, disabled=false, placeholder='건강 기록 남기기', onDisabledClick, style, onClick, ...props}: ChatComposerFilledProps) {
  const hasText = value.trim().length > 0;
  const canSend = (hasText || hasAttachments) && !disabled;
  const taRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, [value]);

  const handleSend = () => {
    if (!canSend) return;
    onSend?.(value);
  };

  const micLabel = isListening ? '녹음 중지' : isTranscribing ? '음성 인식 중' : '음성 입력';

  return (
    <div
      {...props}
      data-composer-disabled={disabled?'true':undefined}
      onClick={(e)=>{if(disabled){e.preventDefault();onDisabledClick?.();}else{onClick?.(e);}}}
      style={{
        backgroundColor:'var(--color-surface)',
        padding:'var(--spacing-lg)',
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',
        boxSizing:'border-box',
        cursor:disabled?'pointer':undefined,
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
      {(isListening || isTranscribing) && (
        <div
          role="status"
          aria-live="polite"
          data-mic-status={isListening ? 'recording' : 'transcribing'}
          style={{
            display:'flex',alignItems:'center',gap:8,alignSelf:'flex-start',maxWidth:'100%',boxSizing:'border-box',
            padding:'6px 12px',borderRadius:'var(--radius-full)',
            backgroundColor:isListening?'var(--color-error-container)':'var(--color-primary-soft)',
            color:isListening?'var(--color-error)':'var(--color-primary)',
            fontSize:13,lineHeight:'18px',fontWeight:500,
          }}
        >
          {isListening ? (
            <span aria-hidden="true" data-mic-dot style={{width:8,height:8,borderRadius:'50%',backgroundColor:'var(--color-error)',flexShrink:0,animation:'pulse 1.1s ease-in-out infinite'}}/>
          ) : (
            <span aria-hidden="true" data-mic-spinner style={{width:14,height:14,border:'2px solid var(--color-primary)',borderTopColor:'transparent',borderRadius:'50%',animation:'spin .8s linear infinite',flexShrink:0,display:'inline-block'}}/>
          )}
          <span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
            {isListening ? '녹음 중… 다시 누르면 중지' : '음성을 글로 바꾸는 중…'}
          </span>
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
        <button onClick={onAdd} disabled={disabled} aria-label="첨부" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:disabled?'not-allowed':'pointer',flexShrink:0,color:disabled?'var(--color-on-surface-muted)':'var(--color-on-surface)',WebkitTapHighlightColor:'transparent'}}>
          <span style={S}>add</span>
        </button>
        <textarea
          ref={taRef}
          rows={1}
          value={value}
          disabled={disabled}
          onChange={e => onChange?.(e.target.value)}
          onKeyDown={e => { if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder={placeholder}
          aria-label={placeholder}
          style={{flex:1,border:'none',outline:'none',fontSize:16,lineHeight:'24px',fontWeight:400,color:disabled?'var(--color-on-surface-muted)':'var(--color-on-surface)',backgroundColor:'transparent',fontFamily:'inherit',minWidth:0,resize:'none',maxHeight:120,overflowY:'auto',padding:'12px 4px',boxSizing:'border-box',cursor:disabled?'pointer':undefined}}
        />
        <div data-composer-actions style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
        <button
          onClick={onMic}
          disabled={isTranscribing||disabled}
          aria-label={micLabel}
          aria-pressed={isListening}
          data-mic-button
          data-recording={isListening?'true':'false'}
          data-transcribing={isTranscribing?'true':'false'}
          style={{
            width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',borderRadius:'50%',flexShrink:0,
            border:'none',
            background:isListening?'var(--color-error-container)':'transparent',
            color:isListening?'var(--color-error)':isTranscribing?'var(--color-primary)':disabled?'var(--color-on-surface-muted)':'var(--color-on-surface)',
            cursor:isTranscribing||disabled?'not-allowed':'pointer',
            boxShadow:isListening?'0 0 0 2px var(--color-error)':'none',
            WebkitTapHighlightColor:'transparent',
          }}
        >
          {isTranscribing ? (
            <span aria-hidden="true" style={{width:20,height:20,border:'2px solid var(--color-primary)',borderTopColor:'transparent',borderRadius:'50%',animation:'spin .8s linear infinite',display:'inline-block'}}/>
          ) : (
            <span style={{...S,fontVariationSettings:isListening?'"FILL" 1, "GRAD" 0, "opsz" 24':'"FILL" 0, "GRAD" 0, "opsz" 24'}}>mic</span>
          )}
        </button>
        <button
          type="button"
          onClick={handleSend}
          disabled={!canSend}
          aria-label="전송"
          aria-disabled={!canSend}
          data-send-button
          data-can-send={canSend?'true':'false'}
          style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',borderRadius:'50%',backgroundColor:canSend?'var(--color-primary)':'var(--color-disabled-container)',cursor:canSend?'pointer':'default',flexShrink:0,WebkitTapHighlightColor:'transparent'}}
        >
          <span style={{...S,color:canSend?'#fff':'var(--color-on-disabled)'}}>arrow_upward</span>
        </button>
        </div>
      </div>
    </div>
  );
}
ChatComposerFilled.displayName = 'Chat Composer / Filled';
export default ChatComposerFilled;

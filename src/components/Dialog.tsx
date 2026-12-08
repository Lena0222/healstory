import React,{useEffect,useRef} from 'react';

// ── Figma: Components › Dialog (50:46)
// bg elevated-surface, radius xl (28px), p=24, gap=16, w=328
// Title: 18px 500 lh26 on-surface
// Body: 16px 400 lh24 on-surface-variant
// Actions: right-aligned, gap=8, h=48 touch targets, px=12, radius full
// Cancel: on-surface-variant. Confirm: primary. Delete: error.

export type DialogType = 'Confirm' | 'Destructive';
export type DialogProps = {
  visible?: boolean;
  type?: DialogType;
  title?: string;
  body?: string;
  confirmLabel?: string;
  onCancel?: () => void;
  onConfirm?: () => void;
  submitting?: boolean;
};

export function Dialog({visible=false, type='Confirm', title, body, confirmLabel, onCancel, onConfirm, submitting=false}: DialogProps) {
  const isDestructive = type === 'Destructive';
  const defaultTitle = isDestructive ? '이 기록을 삭제할까요?' : '기록을 저장할까요?';
  const defaultBody  = isDestructive ? '내용과 첨부 사진이 함께 삭제됩니다. 삭제한 기록은 되돌릴 수 없어요.' : '날짜와 내용을 확인한 뒤 저장해 주세요.';
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visible) ref.current?.focus();
  }, [visible]);

  if (!visible) return null;

  const actionBtnStyle: React.CSSProperties = {
    height:48,
    padding:'0 12px',
    display:'inline-flex',
    alignItems:'center',
    justifyContent:'center',
    border:'none',
    background:'transparent',
    borderRadius:'var(--radius-full)',
    cursor: submitting ? 'default' : 'pointer',
    fontSize:14,
    lineHeight:'20px',
    fontWeight:500,
    fontFamily:'inherit',
    WebkitTapHighlightColor:'transparent',
    opacity: submitting ? 0.38 : 1,
  };

  return (
    <div style={{position:'fixed',inset:0,zIndex:60,display:'flex',alignItems:'center',justifyContent:'center',padding:'var(--spacing-xl)'}}>
      <div style={{position:'absolute',inset:0,backgroundColor:'rgba(0,0,0,0.32)'}} onClick={() => { if (!submitting) onCancel?.(); }}/>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? defaultTitle}
        tabIndex={-1}
        onKeyDown={e => { if (e.key === 'Escape' && !submitting) onCancel?.(); }}
        style={{
          position:'relative',
          zIndex:1,
          width:'100%',
          maxWidth:328,
          padding:'var(--spacing-xl)',
          borderRadius:'var(--radius-xl)',
          backgroundColor:'var(--color-elevated-surface)',
          display:'flex',
          flexDirection:'column',
          gap:'var(--spacing-lg)',
        }}
      >
        <span style={{fontSize:18,lineHeight:'26px',fontWeight:500,color:'var(--color-on-surface)'}}>
          {title ?? defaultTitle}
        </span>
        <span style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
          {body ?? defaultBody}
        </span>
        <div style={{display:'flex',justifyContent:'flex-end',gap:'var(--spacing-sm)'}}>
          <button style={{...actionBtnStyle,color:'var(--color-on-surface-variant)'}} disabled={submitting} onClick={onCancel}>
            취소
          </button>
          <button style={{...actionBtnStyle,color:isDestructive?'var(--color-error)':'var(--color-primary)'}} disabled={submitting} onClick={onConfirm}>
            {submitting ? '처리 중' : confirmLabel ?? (isDestructive ? '삭제' : '저장')}
          </button>
        </div>
      </div>
    </div>
  );
}
Dialog.displayName = 'Dialog';
export default Dialog;

import React from 'react';

// ── Figma: Components › Record review actions (154:82)
// flex gap=8 h=48 justify-end, w=358
// 취소   (w=64):  bg elevated-surface, border outline-variant, radius md (12px), 16px 500 on-surface-variant
// 수정하기(w=96): bg elevated-surface, border outline-variant, radius md (12px), 16px 500 primary
// 기록하기(w=96): bg primary-soft, border primary, radius md (12px), 16px 500 primary

export type RecordReviewActionsProps = React.HTMLAttributes<HTMLDivElement> & {
  onCancel?: () => void;
  onEdit?: () => void;
  onConfirm?: () => void;
  submitting?: boolean;
};

export function RecordReviewActions({onCancel, onEdit, onConfirm, submitting=false, style, ...props}: RecordReviewActionsProps) {
  const base: React.CSSProperties = {
    height:48,
    display:'inline-flex',
    alignItems:'center',
    justifyContent:'center',
    padding:'0 var(--spacing-md)',
    borderRadius:'var(--radius-md)',
    fontSize:16,
    lineHeight:'24px',
    fontWeight:500,
    fontFamily:'inherit',
    whiteSpace:'nowrap',
    wordBreak:'keep-all',
    cursor: submitting ? 'default' : 'pointer',
    WebkitTapHighlightColor:'transparent',
    opacity: submitting ? 0.38 : 1,
    flexShrink:0,
  };

  return (
    <div {...props} style={{display:'flex',alignItems:'center',justifyContent:'flex-end',gap:'var(--spacing-sm)',height:48,...style}}>
      <button onClick={!submitting?onCancel:undefined} style={{...base,minWidth:64,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',color:'var(--color-on-surface-variant)'}}>
        취소
      </button>
      <button onClick={!submitting?onEdit:undefined} style={{...base,minWidth:96,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',color:'var(--color-primary)'}}>
        수정하기
      </button>
      <button onClick={!submitting?onConfirm:undefined} style={{...base,minWidth:96,backgroundColor:'var(--color-primary-soft)',border:'1px solid var(--color-primary)',color:'var(--color-primary)'}}>
        {submitting ? '처리 중' : '기록하기'}
      </button>
    </div>
  );
}
RecordReviewActions.displayName = 'Record Review Actions';
export default RecordReviewActions;

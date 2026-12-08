import React,{useEffect,useRef} from 'react';

// ── Figma: Components › Snackbar (50:55)
// bg inverse-surface (#2e312f), radius sm (8px), px=16, py=0, w=360
// shadow: 0px 3px 4px rgba(0,0,0,0.14)
// Message: 14px 400 lh20 inverse-on-surface, w=232, py=14
// Action:  14px 500 lh20 inverse-on-surface, w=88, h=48
// Success: action="닫기", Error: action="다시 시도"

export type SnackbarState = 'Success' | 'Error';
export type SnackbarProps = {
  visible?: boolean;
  state?: SnackbarState;
  message?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  duration?: number;
};

export function Snackbar({visible=true, state='Success', message, onAction, onDismiss, duration=4500}: SnackbarProps) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const isError = state === 'Error';

  const defaultMessage = isError ? '저장하지 못했어요. 입력은 유지돼요.' : '기록을 저장했어요.';
  const actionLabel = isError ? '다시 시도' : '닫기';

  useEffect(() => {
    if (!visible) return;
    if (duration > 0) {
      timer.current = setTimeout(() => onDismiss?.(), duration);
    }
    return () => clearTimeout(timer.current);
  }, [visible, duration, onDismiss]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position:'fixed',
        bottom:'calc(var(--spacing-xl) + 80px)',
        left:'50%',
        transform:'translateX(-50%)',
        zIndex:50,
        display:'flex',
        alignItems:'center',
        width:360,
        maxWidth:'calc(100vw - 32px)',
        padding:'0 var(--spacing-lg)',
        borderRadius:'var(--radius-sm)',
        backgroundColor:'var(--color-inverse-surface)',
        boxShadow:'0px 3px 4px rgba(0,0,0,0.14)',
        pointerEvents:'auto',
      }}
    >
      <div style={{flex:1,padding:'14px 0',minWidth:0}}>
        <span style={{
          fontSize:14,
          lineHeight:'20px',
          fontWeight:400,
          color:'var(--color-inverse-on-surface)',
          display:'block',
        }}>
          {message ?? defaultMessage}
        </span>
      </div>
      <button
        onClick={isError ? onAction : onDismiss}
        style={{
          flexShrink:0,
          width:88,
          height:48,
          display:'flex',
          alignItems:'center',
          justifyContent:'center',
          border:'none',
          background:'transparent',
          cursor:'pointer',
          fontSize:14,
          lineHeight:'20px',
          fontWeight:500,
          color:'var(--color-inverse-on-surface)',
          fontFamily:'inherit',
          WebkitTapHighlightColor:'transparent',
        }}
      >
        {actionLabel}
      </button>
    </div>
  );
}
Snackbar.displayName = 'Snackbar';
export default Snackbar;

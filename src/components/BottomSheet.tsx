import React,{useEffect,useRef} from 'react';

// ── Figma: Components › Bottom Sheet (50:29)
// bg elevated-surface, radius 24px top corners
// Default/Loading/Error: p=24 gap=16 drop-shadow(0 8 12 rgba(0,0,0,0.16))
// Category: pt=12 px=16 pb=24 gap=8 overflow-clip
// Drag handle (Default/Loading/Error): 40×4px #e0e0e0 centered
// Category handle: 32×4px outline-variant in h=12 container
// Material Symbols Rounded for action icons

export type BottomSheetState = 'Default' | 'Loading' | 'Error' | 'Category';
export type BottomSheetProps = {
  visible: boolean;
  state?: BottomSheetState;
  title?: string;
  subtitle?: string;
  children?: React.ReactNode;
  onDismiss: () => void;
  onRetry?: () => void;
  onAddPhoto?: () => void;
  onAddNote?: () => void;
};

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
};

export function BottomSheet({visible, state='Default', title, subtitle='기억나는 내용만 남겨도 괜찮아요.', children, onDismiss, onRetry, onAddPhoto, onAddNote}: BottomSheetProps) {
  const isCategory = state === 'Category';
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visible) ref.current?.focus();
  }, [visible]);

  if (!visible) return null;

  return (
    <div style={{position:'fixed',inset:0,zIndex:50,display:'flex',flexDirection:'column',justifyContent:'flex-end'}}>
      <div style={{position:'absolute',inset:0,backgroundColor:'rgba(0,0,0,0.32)'}} onClick={onDismiss}/>
      <div
        ref={ref}
        tabIndex={-1}
        onKeyDown={e => { if (e.key === 'Escape') onDismiss(); }}
        style={{
          position:'relative',
          zIndex:1,
          backgroundColor:'var(--color-elevated-surface)',
          borderRadius:'24px 24px 0 0',
          padding: isCategory ? '12px var(--spacing-lg) var(--spacing-xl)' : 'var(--spacing-xl)',
          display:'flex',
          flexDirection:'column',
          gap: isCategory ? 'var(--spacing-sm)' : 'var(--spacing-lg)',
          maxHeight:'90vh',
          overflowY:'auto',
          boxShadow: isCategory ? undefined : '0px 8px 12px rgba(0,0,0,0.16)',
          overflow: isCategory ? 'hidden' : undefined,
        }}
      >

        {/* Drag handle */}
        {isCategory ? (
          <div style={{height:12,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
            <div style={{width:32,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
          </div>
        ) : (
          <div style={{display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
            <div style={{width:40,height:4,borderRadius:9999,backgroundColor:'#e0e0e0'}}/>
          </div>
        )}

        {/* Category sheet header */}
        {isCategory && (
          <>
            <div style={{height:48,display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>카테고리</span>
              <button onClick={onDismiss} aria-label="닫기" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer'}}>
                <span style={symStyle}>close</span>
              </button>
            </div>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',whiteSpace:'nowrap'}}>분류와 순서를 관리해요</span>
            {children}
          </>
        )}

        {/* Default / Loading / Error header */}
        {!isCategory && (
          <div style={{display:'flex',alignItems:'center',gap:'var(--spacing-lg)',flexShrink:0}}>
            <span style={{flex:1,fontSize:18,lineHeight:'26px',fontWeight:500,color:'var(--color-on-surface)'}}>
              {title ?? '기록에 무엇을 더할까요?'}
            </span>
            <button onClick={onDismiss} aria-label="닫기" style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0}}>
              <span style={symStyle}>close</span>
            </button>
          </div>
        )}

        {/* Default state */}
        {state === 'Default' && !children && (
          <>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              {subtitle}
            </span>
            <button onClick={onAddPhoto} style={{display:'flex',alignItems:'center',gap:'var(--spacing-md)',height:48,border:'none',background:'transparent',cursor:'pointer',fontSize:16,lineHeight:'24px',color:'var(--color-on-surface)',fontFamily:'inherit',textAlign:'left'}}>
              <div style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <span style={symStyle}>image</span>
              </div>
              사진 첨부
            </button>
            <button onClick={onAddNote} style={{display:'flex',alignItems:'center',gap:'var(--spacing-md)',height:48,border:'none',background:'transparent',cursor:'pointer',fontSize:16,lineHeight:'24px',color:'var(--color-on-surface)',fontFamily:'inherit',textAlign:'left'}}>
              <div style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <span style={symStyle}>edit_note</span>
              </div>
              메모 추가
            </button>
          </>
        )}

        {/* Loading state */}
        {state === 'Loading' && (
          <>
            <span style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)'}}>
              첨부 내용을 준비하고 있어요.
            </span>
            <div aria-live="polite" style={{display:'flex',alignItems:'center',gap:'var(--spacing-sm)'}}>
              <span style={{width:24,height:24,border:'2px solid var(--color-primary)',borderTopColor:'transparent',borderRadius:'50%',animation:'spin .8s linear infinite',flexShrink:0,display:'inline-block'}}/>
              <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>잠시만 기다려 주세요.</span>
            </div>
          </>
        )}

        {/* Error state */}
        {state === 'Error' && (
          <>
            <span style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-error)'}}>사진을 불러오지 못했어요.</span>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>작성한 기록은 그대로 남아 있어요.</span>
            {onRetry && (
              <div style={{display:'flex',justifyContent:'flex-end'}}>
                <button onClick={onRetry} style={{height:48,padding:'0 12px',border:'none',background:'transparent',cursor:'pointer',color:'var(--color-primary)',fontSize:14,fontWeight:500,fontFamily:'inherit',borderRadius:'var(--radius-full)'}}>
                  다시 시도
                </button>
              </div>
            )}
          </>
        )}

        {/* Custom children (non-category) */}
        {!isCategory && children}
      </div>
    </div>
  );
}
BottomSheet.displayName = 'Bottom Sheet';
export default BottomSheet;

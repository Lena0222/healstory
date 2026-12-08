import React,{useState} from 'react';

// ── Figma: Components › Button (10:14)
// Height 48, radius full (9999px), padding 0 24px, Label/Large (14px 500 lh20)
// Primary: bg primary / text on-primary
// Outlined: 1px border primary / text primary
// Text: no border / text primary
// Disabled (Primary): bg disabled-container + opacity 38%
// Disabled (Outlined/Text): outline border or nothing + opacity 38%
// Loading: spinner + label, button is blocked

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outlined' | 'text';
  label?: string;
  loading?: boolean;
  destructive?: boolean;
  neutral?: boolean;
};

function Spinner({color}:{color:string}) {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      style={{animation:'spin .8s linear infinite',flexShrink:0}}>
      <circle cx="12" cy="12" r="9"
        stroke={color} strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray="42 14"/>
    </svg>
  );
}

export function Button({
  variant='primary', label='버튼 레이블', children,
  loading=false, disabled=false, destructive=false, neutral=false,
  style, onClick, ...props
}: ButtonProps) {
  const [active, setActive]=useState(false);
  const blocked=disabled||loading;

  // ── Background
  let bg='transparent';
  if(variant==='primary'){
    bg=destructive?'var(--color-error)':blocked?'var(--color-disabled-container)':'var(--color-primary)';
    if(active&&!blocked)bg=destructive?'var(--color-error)':'var(--color-primary)';
  } else if(active&&!blocked){
    bg='var(--color-primary-container)';
  }

  // ── Text color
  let color='var(--color-primary)';
  if(variant==='primary'){
    color=blocked?'var(--color-on-surface-variant)':destructive?'var(--color-on-error)':'var(--color-on-primary)';
  } else {
    color=destructive?'var(--color-error)':neutral?'var(--color-on-surface-variant)':'var(--color-primary)';
  }

  // ── Border
  let border='none';
  if(variant==='outlined'){
    border=`1px solid ${destructive?'var(--color-error)':blocked?'var(--color-outline)':'var(--color-primary)'}`;
  }

  // ── Spinner color
  const spinnerColor=variant==='primary'?'var(--color-on-primary)':'var(--color-primary)';

  return (
    <button
      {...props}
      disabled={blocked}
      aria-busy={loading}
      onClick={onClick}
      onMouseDown={()=>!blocked&&setActive(true)}
      onMouseUp={()=>setActive(false)}
      onMouseLeave={()=>setActive(false)}
      style={{
        display:'inline-flex',
        alignItems:'center',
        justifyContent:'center',
        gap:'var(--spacing-sm)',       // 8px
        height:48,
        padding:'0 var(--spacing-xl)', // 0 24px
        borderRadius:'var(--radius-full)', // 9999px
        border,
        backgroundColor:bg,
        color,
        fontSize:'var(--text-label-large-size)',   // 14px
        fontWeight:'var(--text-label-large-weight)', // 500
        lineHeight:'var(--text-label-large-lh)',    // 20px
        fontFamily:'inherit',
        cursor:blocked?'not-allowed':'pointer',
        opacity:blocked?0.38:active?0.88:1,
        whiteSpace:'nowrap',
        transition:'opacity .15s, background-color .1s',
        outline:'none',
        WebkitTapHighlightColor:'transparent',
        ...style,
      }}
    >
      {loading&&<Spinner color={spinnerColor}/>}
      {children??label}
    </button>
  );
}

Button.displayName = 'Button';
export default Button;

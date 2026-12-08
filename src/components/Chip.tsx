import React from 'react';

export type ChipState = 'Default' | 'Selected' | 'Disabled';
export type ChipProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {state?: ChipState; label?: string};

export function Chip({state='Default', label='카테고리', children, style, onClick, ...props}: ChipProps) {
  const selected = state === 'Selected';
  const disabled = state === 'Disabled';
  return (
    <button
      {...props}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      aria-pressed={selected}
      style={{display:'inline-flex',alignItems:'center',justifyContent:'center',height:48,padding:'var(--spacing-md) var(--spacing-lg)',borderRadius:'var(--radius-full)',border:'none',cursor:disabled?'not-allowed':'pointer',backgroundColor:selected?'var(--color-primary-container)':'var(--color-surface-container)',color:disabled?'var(--color-on-disabled)':selected?'var(--color-primary)':'var(--color-on-surface)',fontSize:14,lineHeight:'20px',fontWeight:500,fontFamily:'inherit',whiteSpace:'nowrap',WebkitTapHighlightColor:'transparent',outline:'none',transition:'background-color .15s, color .15s',...style}}>
      {children ?? label}
    </button>
  );
}
Chip.displayName = 'Chip';
export default Chip;

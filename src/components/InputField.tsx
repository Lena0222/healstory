import React,{useState} from 'react';

// ── Figma: Components › Input Field (16:46)
// Container h=56, total h=76 (incl. helper text at top 60)
// Filled: bg surface-variant, top-only radius 4px, bottom indicator line
// Outlined: border 1px(default/disabled) / 2px(focused/error), radius 4px all corners
// Label: 12px lh16, top 8px, left 16px(filled) / 15px(outlined)
// Value: 16px lh24, top 26px
// Helper: 12px lh16, 4px below container

export type InputFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>,'style'> & {
  fieldStyle?: 'Filled' | 'Outlined';
  fieldState?: 'Default' | 'Focused' | 'Error' | 'Disabled';
  label?: string;
  helperText?: string;
  errorMessage?: string;
  containerStyle?: React.CSSProperties;
};

export function InputField({
  fieldStyle='Filled', fieldState='Default',
  label='레이블', helperText='도움말 텍스트', errorMessage='오류 메시지입니다',
  disabled, value, defaultValue, onFocus, onBlur,
  containerStyle, ...props
}: InputFieldProps) {
  const [focused, setFocused]=useState(fieldState==='Focused');
  const isDisabled=disabled||fieldState==='Disabled';
  const hasError=fieldState==='Error';
  const isFocused=focused||fieldState==='Focused';
  const isFilled=fieldStyle==='Filled';

  // Label color
  const labelColor=isDisabled
    ?'var(--color-on-surface)'
    :hasError?'var(--color-error)'
    :isFocused?'var(--color-primary)'
    :'var(--color-on-surface-variant)';

  // Helper text color
  const helperColor=hasError?'var(--color-error)':'var(--color-on-surface-variant)';

  // Container style: Filled vs Outlined
  let containerCSS:React.CSSProperties;
  if(isFilled){
    containerCSS={
      position:'relative',
      height:56,
      backgroundColor:'var(--color-surface-variant)', // #eceef3
      borderRadius:'4px 4px 0 0', // top corners only
      overflow:'hidden',
    };
  } else {
    // Outlined: border thickness changes by state
    const bw=(isFocused||hasError)?2:1;
    const bc=hasError?'var(--color-error)':isFocused?'var(--color-primary)':'var(--color-outline)';
    containerCSS={
      position:'relative',
      height:56,
      backgroundColor:'transparent',
      border:`${bw}px solid ${bc}`,
      borderRadius:4,
    };
  }

  return (
    <div style={{width:'100%',...containerStyle}}>
      <div style={containerCSS}>

        {/* Floating label — always visible at top */}
        <span style={{
          position:'absolute',
          top:8,
          left:isFilled?16:15,
          fontSize:12,
          lineHeight:'16px',
          color:labelColor,
          pointerEvents:'none',
          userSelect:'none',
          zIndex:1,
          fontFamily:'inherit',
        }}>
          {label}
        </span>

        {/* Actual input */}
        <input
          {...props}
          value={value}
          defaultValue={defaultValue}
          disabled={isDisabled}
          aria-label={props['aria-label']??label}
          aria-invalid={hasError}
          onFocus={e=>{setFocused(true);onFocus?.(e);}}
          onBlur={e=>{setFocused(false);onBlur?.(e);}}
          style={{
            position:'absolute',
            top:26,
            left:0,
            right:0,
            bottom:0,
            width:'100%',
            padding:`0 ${isFilled?16:15}px`,
            background:'transparent',
            border:'none',
            outline:'none',
            fontSize:16,                              // Body/Large
            lineHeight:'24px',
            color:isDisabled?'var(--color-on-surface-muted)':'var(--color-on-surface)',
            fontFamily:'inherit',
            boxSizing:'border-box',
          }}
        />

        {/* Filled: bottom indicator line */}
        {isFilled&&(
          <div style={{
            position:'absolute',
            bottom:0,
            left:0,
            right:0,
            height:(isFocused||hasError)?2:1,
            backgroundColor:hasError?'var(--color-error)':isFocused?'var(--color-primary)':'var(--color-on-surface-variant)',
          }}/>
        )}
      </div>

      {/* Helper / error text */}
      <p style={{
        margin:'4px 0 0',
        paddingLeft:isFilled?16:15,
        fontSize:12,
        lineHeight:'16px',
        color:helperColor,
        fontFamily:'inherit',
      }}>
        {hasError?errorMessage:helperText}
      </p>
    </div>
  );
}

InputField.displayName = 'Input Field';
export default InputField;

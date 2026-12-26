import React from 'react';

// ── Figma: Components › Record edit field (154:93)
// flex-col gap=8, w=358
// Label: 16px 500 lh24 on-surface
// Input surface: bg elevated-surface, border outline-variant, p=12, radius md (12px)
//   Text: 16px 400 lh24 on-surface

export type RecordEditFieldProps = React.HTMLAttributes<HTMLDivElement> & {
  label?: string;
  value?: string;
  placeholder?: string;
  onChange?: (value: string) => void;
  type?: React.InputHTMLAttributes<HTMLInputElement>['type'];
  min?: string;
  max?: string;
  multiline?: boolean;
};

export function RecordEditField({label='병원', value='', placeholder='입력하세요', onChange, type, min, max, multiline=false, style, ...props}: RecordEditFieldProps) {
  const inputSurface: React.CSSProperties = {
    backgroundColor:'var(--color-elevated-surface)',
    border:'1px solid var(--color-outline-variant)',
    borderRadius:'var(--radius-md)',
    padding:'var(--spacing-md)',
    fontSize:16,
    lineHeight:'24px',
    fontWeight:400,
    color:'var(--color-on-surface)',
    fontFamily:'inherit',
    outline:'none',
    width:'100%',
    boxSizing:'border-box',
  };

  return (
    <div {...props} style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)',width:'100%',...style}}>
      <label style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)'}}>
        {label}
      </label>
      {multiline ? (
        <textarea
          value={value}
          placeholder={placeholder}
          onChange={e => onChange?.(e.target.value)}
          rows={3}
          style={{...inputSurface,resize:'vertical'}}
        />
      ) : (
        <input
          value={value}
          placeholder={placeholder}
          onChange={e => onChange?.(e.target.value)}
          type={type}
          min={type==='date'?min:undefined}
          max={type==='date'?max:undefined}
          style={inputSurface}
        />
      )}
    </div>
  );
}
RecordEditField.displayName = 'Record Edit Field';
export default RecordEditField;

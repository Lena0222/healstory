import React from 'react';

// ── Figma: Components › Record field (154:54)
// gap=12, w=326 (flexible). Label: 14px 400 lh20 on-surface-variant w=64
// Value: 16px 400 lh24 on-surface flex-1

export type RecordFieldProps = React.HTMLAttributes<HTMLDivElement> & {
  label?: string;
  value?: string;
};

export function RecordField({label='날짜', value='2026. 10. 7.', style, ...props}: RecordFieldProps) {
  return (
    <div {...props} style={{display:'flex',alignItems:'flex-start',gap:'var(--spacing-md)',width:'100%',...style}}>
      <span style={{width:64,flexShrink:0,fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
        {label}
      </span>
      <span style={{flex:1,minWidth:0,fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)',wordBreak:'break-word'}}>
        {value || '미기록'}
      </span>
    </div>
  );
}
RecordField.displayName = 'Record field';
export default RecordField;

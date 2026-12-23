import React from 'react';
import RecordField from './RecordField';

// ── Figma: Components › Record preview (154:74)
// bg surface-container, p=16, gap=16, radius lg (16px), w=358
// Title: 18px 500 lh26 on-surface
// Status: 14px 400 lh20 on-surface-variant
// Fields: RecordField rows
// Note: 14px 400 lh20 on-surface-variant

export type RecordPreviewField = {label: string; value: string};
export type RecordPreviewProps = React.HTMLAttributes<HTMLDivElement> & {
  title?: string;
  status?: string;
  fields?: RecordPreviewField[];
  note?: string;
};

const sampleFields: RecordPreviewField[] = [
  {label:'날짜',   value:'2026. 10. 7.'},
  {label:'병원',   value:'예시 미소치과'},
  {label:'처치',   value:'얇은 철사로 교체'},
  {label:'몸 상태',value:'앞니 시림'},
  {label:'비용',   value:'50,000원'},
];

export function RecordPreview({title='교정 진료', status='치과 · 다녀온 진료', fields=sampleFields, note='방문한 병원과 날짜가 맞는지 확인해 주세요.', style, ...props}: RecordPreviewProps) {
  return (
    <div
      {...props}
      aria-label="저장 전 기록 제안"
      style={{
        width:'100%',
        maxWidth:'100%',
        padding:'var(--spacing-lg)',
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-lg)',
        borderRadius:'var(--radius-lg)',
        backgroundColor:'var(--color-surface-container)',
        boxSizing:'border-box',
        ...style,
      }}
    >
      <span style={{fontSize:18,lineHeight:'26px',fontWeight:500,color:'var(--color-on-surface)',wordBreak:'break-word'}}>
        {title}
      </span>
      <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
        {status}
      </span>
      {fields.map((f, i) => <RecordField key={`${f.label}-${i}`} label={f.label} value={f.value}/>)}
      <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',wordBreak:'break-word'}}>
        {note}
      </span>
    </div>
  );
}
RecordPreview.displayName = 'Record preview';
export default RecordPreview;

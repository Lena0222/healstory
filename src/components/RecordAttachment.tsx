import React from 'react';

// ── Figma: Components › Record attachment (154:88)
// bg surface-container, p=12, radius md (12px), gap=12, w=358
// Icon: Material Symbol `image` 24px primary
// Filename: 16px 500 lh24 on-surface
// Subtitle: 14px 400 lh20 on-surface-variant

export type Attachment = {name: string; subtitle?: string};
export type RecordAttachmentProps = React.HTMLAttributes<HTMLDivElement> & {
  attachments?: Attachment[];
  onAdd?: () => void;
};

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
  userSelect:'none',
  flexShrink:0,
};

export function RecordAttachment({attachments=[{name:'예시_치아사진.jpg',subtitle:'직접 선택한 사진 · 1장'}], onAdd, style, ...props}: RecordAttachmentProps) {
  return (
    <div {...props} style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)',width:'100%',...style}}>
      {attachments.map((a, i) => (
        <div key={i} style={{display:'flex',alignItems:'center',gap:'var(--spacing-md)',padding:'var(--spacing-md)',borderRadius:'var(--radius-md)',backgroundColor:'var(--color-surface-container)',overflow:'hidden',width:'100%',maxWidth:358,boxSizing:'border-box'}}>
          <span style={{...symStyle,color:'var(--color-primary)'}}>image</span>
          <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:'var(--spacing-xs)'}}>
            <span style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
              {a.name}
            </span>
            {a.subtitle && (
              <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                {a.subtitle}
              </span>
            )}
          </div>
        </div>
      ))}
      {onAdd && (
        <button onClick={onAdd} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:'var(--spacing-sm)',height:48,border:'1px dashed var(--color-outline)',borderRadius:'var(--radius-md)',background:'transparent',cursor:'pointer',color:'var(--color-on-surface-variant)',fontSize:14,fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
          <span style={{...symStyle,fontSize:20,color:'var(--color-on-surface-variant)'}}>add</span>
          사진 추가
        </button>
      )}
    </div>
  );
}
RecordAttachment.displayName = 'Record Attachment';
export default RecordAttachment;

import React from 'react';
import Badge from './Badge';
import Button from './Button';

export type HealthCardShellProps = React.HTMLAttributes<HTMLDivElement> & {
  glyph?: string;
  section?: string;
  status?: string;
  actionLabel?: string;
  onAction?: () => void;
};

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:24,
  lineHeight:'24px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',
  fontStyle:'normal',
  userSelect:'none',
  color:'var(--color-primary)',
  flexShrink:0,
};

export function HealthCardShell({glyph='medical_information', section='섹션', status='상태', children, actionLabel='자세히 보기', onAction, style, ...props}: HealthCardShellProps) {
  return (
    <div
      {...props}
      style={{width:'100%',maxWidth:358,padding:'var(--spacing-xl)',display:'flex',flexDirection:'column',gap:'var(--spacing-lg)',borderRadius:'var(--radius-lg)',backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',...style}}
    >
      <div style={{display:'flex',alignItems:'center',gap:'var(--spacing-xs)',minHeight:48}}>
        <span style={symStyle}>{glyph}</span>
        <span style={{flex:1,fontSize:'var(--text-title-medium-size)',lineHeight:'var(--text-title-medium-lh)',fontWeight:'var(--text-title-medium-weight)',color:'var(--color-on-surface-variant)'}}>
          {section}
        </span>
        <Badge color="Neutral" label={status}/>
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-lg)'}}>
        {children}
      </div>
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <Button variant="text" label={actionLabel} onClick={onAction} style={{alignSelf:'center',minWidth:96}}/>
    </div>
  );
}
export default HealthCardShell;

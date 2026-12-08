import React from 'react';
import HealthCardShell from './HealthCardShell';

export type LabResultItem = {name: string; value: string; unit: string; status?: 'normal' | 'high' | 'low'};
export type HealthLabResultProps = {
  items?: LabResultItem[];
  date?: string;
  metadata?: string;
  onPress?: () => void;
};

const DEFAULT_ITEMS: LabResultItem[] = [
  {name:'TSH',value:'2.3',unit:'mIU/L',status:'normal'},
  {name:'Free T4',value:'1.1',unit:'ng/dL',status:'normal'},
  {name:'콜레스테롤',value:'215',unit:'mg/dL',status:'high'},
];

export function HealthLabResult({items=DEFAULT_ITEMS, date='2026. 10. 15.', metadata='예시 한마음내과 · 2026. 10. 15.', onPress}: HealthLabResultProps) {
  const statusColor = (s?: string) => s === 'high' || s === 'low' ? 'var(--color-error)' : 'var(--color-on-surface)';
  return (
    <HealthCardShell glyph="science" section="검사 결과" status="최신" actionLabel="결과 상세" onAction={onPress}>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{date} 검사</span>
      {items.map((item, i) => (
        <div key={i} style={{display:'flex',alignItems:'baseline',gap:'var(--spacing-sm)'}}>
          <span style={{width:80,flexShrink:0,fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{item.name}</span>
          <span style={{fontSize:'var(--text-title-medium-size)',fontWeight:'var(--text-title-medium-weight)',color:statusColor(item.status)}}>{item.value}</span>
          <span style={{fontSize:'var(--text-body-small-size)',color:'var(--color-on-surface-muted)'}}>{item.unit}</span>
          {item.status && item.status !== 'normal' && (
            <span style={{fontSize:'var(--text-label-small-size)',color:'var(--color-error)',fontWeight:'var(--text-label-small-weight)'}}>{item.status === 'high' ? '↑' : '↓'}</span>
          )}
        </div>
      ))}
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthLabResult.displayName = 'Health / Lab Result';
export default HealthLabResult;

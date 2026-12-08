import React from 'react';
import HealthCardShell from './HealthCardShell';

export type ConditionEvent = {date: string; description: string};
export type HealthConditionHistoryProps = {
  conditionName?: string;
  since?: string;
  events?: ConditionEvent[];
  metadata?: string;
  onPress?: () => void;
};

const DEFAULT_EVENTS: ConditionEvent[] = [
  {date:'2026.11',description:'약 용량 조절'},
  {date:'2026.09',description:'정기 검진 · 경과 양호'},
  {date:'2026.03',description:'진단 · 치료 시작'},
];

export function HealthConditionHistory({conditionName='장기 치료 이력', since='2026년 3월', events=DEFAULT_EVENTS, metadata='예시 내과 · 2026. 11. 5. 최종 업데이트', onPress}: HealthConditionHistoryProps) {
  return (
    <HealthCardShell glyph="stethoscope" section="질환 이력" status="관리 중" actionLabel="이력 상세" onAction={onPress}>
      <div>
        <span style={{fontSize:'var(--text-headline-small-size)',fontWeight:'var(--text-headline-small-weight)',lineHeight:'var(--text-headline-small-lh)',color:'var(--color-on-surface)'}}>{conditionName}</span>
        <div style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)',marginTop:'var(--spacing-2xs)'}}>{since}부터 치료 중</div>
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
        {events.map((e, i) => (
          <div key={i} style={{display:'flex',gap:'var(--spacing-lg)'}}>
            <span style={{width:64,flexShrink:0,fontSize:'var(--text-label-medium-size)',color:'var(--color-on-surface-muted)'}}>{e.date}</span>
            <span style={{flex:1,fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface)'}}>{e.description}</span>
          </div>
        ))}
      </div>
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthConditionHistory.displayName = 'Health / Condition History';
export default HealthConditionHistory;

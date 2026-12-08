import React from 'react';
import HealthCardShell from './HealthCardShell';

export type HealthMenstrualPeriodProps = {
  cycleDay?: number;
  cycleLength?: number;
  lastDate?: string;
  nextDate?: string;
  metadata?: string;
  onPress?: () => void;
};

export function HealthMenstrualPeriod({cycleDay=14, cycleLength=28, lastDate='2026. 11. 20.', nextDate='2026. 12. 18.', metadata='예시 산부인과 · 2026. 11. 20. 등록', onPress}: HealthMenstrualPeriodProps) {
  const progress = Math.min(cycleDay / cycleLength, 1);
  const segments = Array.from({length: cycleLength}, (_, i) => i < cycleDay);

  return (
    <HealthCardShell glyph="female" section="생리 주기" status="기록 중" actionLabel="주기 상세" onAction={onPress}>
      <div style={{display:'flex',gap:'var(--spacing-xs)',alignItems:'baseline'}}>
        <span style={{fontSize:'var(--text-headline-medium-size)',lineHeight:'var(--text-headline-medium-lh)',fontWeight:'var(--text-headline-medium-weight)',color:'var(--color-on-surface)'}}>{cycleDay}</span>
        <span style={{fontSize:'var(--text-body-medium-size)',lineHeight:'var(--text-body-medium-lh)',color:'var(--color-on-surface-variant)'}}>일째 · {cycleLength}일 주기</span>
      </div>
      <div style={{display:'flex',gap:2}}>
        {segments.map((filled, i) => (
          <div key={i} style={{flex:1,height:6,borderRadius:3,backgroundColor:filled?'var(--color-primary)':'var(--color-outline)'}}/>
        ))}
      </div>
      <div style={{display:'flex',gap:'var(--spacing-xl)'}}>
        <div>
          <div style={{fontSize:'var(--text-label-medium-size)',color:'var(--color-on-surface-variant)'}}>마지막 시작일</div>
          <div style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface)'}}>{lastDate}</div>
        </div>
        <div>
          <div style={{fontSize:'var(--text-label-medium-size)',color:'var(--color-on-surface-variant)'}}>예상 다음 주기</div>
          <div style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface)'}}>{nextDate}</div>
        </div>
      </div>
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',lineHeight:'var(--text-body-medium-lh)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthMenstrualPeriod.displayName = 'Health / Menstrual Period';
export default HealthMenstrualPeriod;

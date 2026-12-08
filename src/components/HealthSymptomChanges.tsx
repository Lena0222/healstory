import React from 'react';
import HealthCardShell from './HealthCardShell';

export type SymptomEntry = {date: string; symptom: string; severity?: 1|2|3};
export type HealthSymptomChangesProps = {
  entries?: SymptomEntry[];
  metadata?: string;
  onPress?: () => void;
};

const DEFAULT_ENTRIES: SymptomEntry[] = [
  {date:'2026.11.28',symptom:'두통 · 경미',severity:1},
  {date:'2026.11.20',symptom:'피로감 · 지속',severity:2},
  {date:'2026.11.10',symptom:'소화불량',severity:1},
];

const DOT_COLORS: Record<number, string> = {1:'var(--color-primary)',2:'var(--color-accent)',3:'var(--color-error)'};

export function HealthSymptomChanges({entries=DEFAULT_ENTRIES, metadata='최근 30일 기록 기준', onPress}: HealthSymptomChangesProps) {
  return (
    <HealthCardShell glyph="show_chart" section="증상 변화" status="기록 중" actionLabel="증상 추이 보기" onAction={onPress}>
      <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
        {entries.map((e, i) => (
          <div key={i} style={{display:'flex',alignItems:'center',gap:'var(--spacing-md)'}}>
            <span style={{width:72,flexShrink:0,fontSize:'var(--text-label-medium-size)',color:'var(--color-on-surface-muted)'}}>{e.date}</span>
            <span style={{width:8,height:8,borderRadius:'50%',backgroundColor:DOT_COLORS[e.severity??1],flexShrink:0}}/>
            <span style={{flex:1,fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface)'}}>{e.symptom}</span>
          </div>
        ))}
      </div>
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthSymptomChanges.displayName = 'Health / Symptom Changes';
export default HealthSymptomChanges;

import React from 'react';
import HealthCardShell from './HealthCardShell';

export type ReactionItem = {name: string; reaction: string; severity?: 'mild' | 'moderate' | 'severe'};
export type HealthMedicationReactionProps = {
  reactions?: ReactionItem[];
  metadata?: string;
  onPress?: () => void;
};

const DEFAULT_REACTIONS: ReactionItem[] = [
  {name:'아스피린',reaction:'두드러기·가려움',severity:'moderate'},
  {name:'페니실린',reaction:'두드러기·호흡 곤란',severity:'severe'},
];

const SEVERITY_COLOR: Record<string, string> = {mild:'var(--color-primary)',moderate:'var(--color-accent)',severe:'var(--color-error)'};
const SEVERITY_LABEL: Record<string, string> = {mild:'경미',moderate:'중등',severe:'심각'};

export function HealthMedicationReaction({reactions=DEFAULT_REACTIONS, metadata='예시 산부인과 · 2026. 9. 1. 등록', onPress}: HealthMedicationReactionProps) {
  return (
    <HealthCardShell glyph="warning" section="약물 부작용·알레르기" status="등록됨" actionLabel="부작용 상세" onAction={onPress}>
      {reactions.map((r, i) => (
        <div key={i} style={{display:'flex',flexDirection:'column',gap:'var(--spacing-2xs)'}}>
          <div style={{display:'flex',alignItems:'center',gap:'var(--spacing-sm)'}}>
            <span style={{flex:1,fontSize:'var(--text-title-medium-size)',fontWeight:'var(--text-title-medium-weight)',color:'var(--color-on-surface)'}}>{r.name}</span>
            {r.severity && (
              <span style={{padding:'var(--spacing-inset-compact) var(--spacing-sm)',borderRadius:'var(--radius-full)',backgroundColor:SEVERITY_COLOR[r.severity]+'22',color:SEVERITY_COLOR[r.severity],fontSize:'var(--text-label-small-size)',fontWeight:'var(--text-label-small-weight)'}}>
                {SEVERITY_LABEL[r.severity]}
              </span>
            )}
          </div>
          <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{r.reaction}</span>
        </div>
      ))}
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthMedicationReaction.displayName = 'Health / Medication Reaction';
export default HealthMedicationReaction;

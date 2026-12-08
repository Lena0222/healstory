import React from 'react';
import HealthCardShell from './HealthCardShell';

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

export type HealthMedicationProps = {
  state?: 'Known' | 'Unverified';
  name?: string;
  dose?: string;
  doseUnit?: string;
  instructions?: string;
  metadata?: string;
  missingFields?: string;
  onPress?: () => void;
};

export function HealthMedication({state='Known', name='처방약 A', dose='50', doseUnit='μg · 1회 용량', instructions='하루 1회 · 아침 복용으로 기록', metadata='예시 내과 · 2026. 9. 18. 등록', missingFields='용량·복용 시간도 아직 미확인이에요.', onPress}: HealthMedicationProps) {
  const known = state === 'Known';
  return (
    <HealthCardShell glyph="medication" section="현재 복용약" status="복용 중" actionLabel={known?'복용약 상세':'약 정보 보완하기'} onAction={onPress}>
      <span style={{fontSize:known?'var(--text-headline-small-size)':'var(--text-title-medium-size)',fontWeight:known?'var(--text-headline-small-weight)':'var(--text-title-medium-weight)',lineHeight:known?'var(--text-headline-small-lh)':'var(--text-title-medium-lh)',color:'var(--color-on-surface)'}}>
        {known ? name : '약 이름을 확인해 주세요'}
      </span>
      {known ? (
        <>
          <div style={{display:'flex',alignItems:'baseline',gap:'var(--spacing-xs)'}}>
            <span style={{fontSize:'var(--text-headline-medium-size)',fontWeight:'var(--text-headline-medium-weight)',color:'var(--color-on-surface)'}}>{dose}</span>
            <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{doseUnit}</span>
          </div>
          <span style={{fontSize:'var(--text-body-large-size)',color:'var(--color-on-surface)'}}>{instructions}</span>
        </>
      ) : (
        <>
          <span style={{fontSize:'var(--text-body-large-size)',color:'var(--color-on-surface)'}}>{missingFields}</span>
          <div style={{display:'flex',alignItems:'center',gap:'var(--spacing-xs)',minHeight:48,padding:'0 var(--spacing-sm)',borderRadius:'var(--radius-md)',backgroundColor:'var(--color-surface-container)'}}>
            <span style={symStyle}>description</span>
            <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface)'}}>약봉지·처방전으로 확인</span>
          </div>
        </>
      )}
      <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      <span style={{fontSize:'var(--text-body-medium-size)',color:'var(--color-on-surface-variant)'}}>{metadata}</span>
    </HealthCardShell>
  );
}
HealthMedication.displayName = 'Health / Medication';
export default HealthMedication;

import React from 'react';

// ── Figma: Components › Table (50:99)
// bg elevated-surface, border 1px outline-variant, radius lg (16px), p=16, gap=16, w=360
// States: Default (data rows), Empty, Loading, Error
// Header row: h=48, bg surface-container, px=12, radius sm (8px), 12px 500 on-surface-variant
// Data row: h=56, border-bottom outline-variant, px=12
//   date: 14px 400 lh20 on-surface (w=96)
//   item: 14px 400 lh20 on-surface (w=88)
//   result: 16px 500 lh24 on-surface, text-right (w=104)

export type TableLabResult = {date: string; item: string; result: string};
export type TableState = 'Default' | 'Empty' | 'Loading' | 'Error';
export type TableProps = React.HTMLAttributes<HTMLDivElement> & {
  state?: TableState;
  title?: string;
  rows?: TableLabResult[];
  footnote?: string;
  onRetry?: () => void;
};

const DEFAULT_ROWS: TableLabResult[] = [
  {date:'2026.09.18', item:'검사 A', result:'140 mg/dL'},
  {date:'2026.07.12', item:'검사 A', result:'152 mg/dL'},
];

export function Table({state='Default', title='검사 기록', rows=DEFAULT_ROWS, footnote='가상 예시 · 수치의 의미는 의료진과 확인해 주세요.', onRetry, style, ...props}: TableProps) {
  const containerStyle: React.CSSProperties = {
    width:'100%',
    maxWidth:360,
    display:'flex',
    flexDirection:'column',
    gap:'var(--spacing-lg)',
    padding:'var(--spacing-lg)',
    backgroundColor:'var(--color-elevated-surface)',
    border:'1px solid var(--color-outline-variant)',
    borderRadius:'var(--radius-lg)',
    boxSizing:'border-box',
    ...style,
  };

  return (
    <div {...props} style={containerStyle}>
      {/* Title — shown in all states */}
      <span style={{fontSize:18,lineHeight:'26px',fontWeight:500,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>
        {title}
      </span>

      {/* Empty */}
      {state === 'Empty' && (
        <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
          아직 등록한 검사 결과가 없어요.
        </span>
      )}

      {/* Loading */}
      {state === 'Loading' && (
        <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
          검사 결과를 불러오고 있어요.
        </span>
      )}

      {/* Error */}
      {state === 'Error' && (
        <>
          <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-error)'}}>
            검사 결과를 불러오지 못했어요.
          </span>
          <div style={{display:'flex',justifyContent:'flex-end'}}>
            <button onClick={onRetry} style={{height:48,padding:'0 12px',border:'none',background:'transparent',cursor:'pointer',color:'var(--color-primary)',fontSize:14,fontWeight:500,fontFamily:'inherit',borderRadius:'var(--radius-full)'}}>
              다시 시도
            </button>
          </div>
        </>
      )}

      {/* Default — data table */}
      {state === 'Default' && (
        <>
          <div style={{display:'flex',flexDirection:'column'}}>
            {/* Header row */}
            <div style={{display:'flex',alignItems:'center',height:48,gap:'var(--spacing-sm)',padding:'0 var(--spacing-md)',backgroundColor:'var(--color-surface-container)',borderRadius:'var(--radius-sm)',flexShrink:0}}>
              <span style={{width:96,fontSize:12,lineHeight:'16px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>검사일</span>
              <span style={{width:88,fontSize:12,lineHeight:'16px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>검사항목</span>
              <span style={{width:104,fontSize:12,lineHeight:'16px',fontWeight:500,color:'var(--color-on-surface-variant)',textAlign:'right'}}>결과</span>
            </div>
            {/* Data rows */}
            {rows.map((row, i) => (
              <div key={i} style={{display:'flex',alignItems:'center',height:56,gap:'var(--spacing-sm)',padding:'0 var(--spacing-md)',borderBottom:'1px solid var(--color-outline-variant)',color:'var(--color-on-surface)'}}>
                <span style={{width:96,fontSize:14,lineHeight:'20px',fontWeight:400}}>{row.date}</span>
                <span style={{width:88,fontSize:14,lineHeight:'20px',fontWeight:400}}>{row.item}</span>
                <span style={{width:104,fontSize:16,lineHeight:'24px',fontWeight:500,textAlign:'right'}}>{row.result}</span>
              </div>
            ))}
          </div>
          {footnote && (
            <span style={{fontSize:12,lineHeight:'16px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              {footnote}
            </span>
          )}
        </>
      )}
    </div>
  );
}
Table.displayName = 'Table';
export default Table;

import React,{useState} from 'react';

// ── Figma: Components › Category editor (148:95)
// bg elevated-surface, p=24, radius xl (28px), flex-col gap=16, w=360
// Title: "카테고리 추가" 20px 700 lh28 on-surface
// Name input: outlined, h=56, placeholder "예: 이비인후과"
// Helper: 14px 400 (error=color-error, default=on-surface-variant)
// Color section label: 16px 500 lh24 on-surface
// 6 color swatches: 48×48 circles (category colors), selected has white check
// Actions: right-aligned gap=8, h=48, px=24, radius full, text buttons

const COLORS = [
  {key:'gynecology', css:'var(--color-category-gynecology)'},
  {key:'internal',   css:'var(--color-category-internal)'},
  {key:'dental',     css:'var(--color-category-dental)'},
  {key:'dermatology',css:'var(--color-category-dermatology)'},
  {key:'thyroid',    css:'var(--color-category-thyroid)'},
  {key:'body',       css:'var(--color-category-body)'},
];

const symStyle: React.CSSProperties = {
  fontFamily:"'Material Symbols Rounded'",
  fontSize:20,
  lineHeight:'20px',
  fontWeight:400,
  fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 20',
  fontStyle:'normal',
  color:'var(--color-on-primary)',
  userSelect:'none',
};

export type CategoryEditorState = 'Empty' | 'Ready' | 'Duplicate';
export type CategoryEditorProps = React.HTMLAttributes<HTMLDivElement> & {
  initial?: {name: string; colorKey: string};
  duplicateNames?: string[];
  onSave?: (name: string, colorKey: string) => void;
  onCancel?: () => void;
};

export function CategoryEditor({initial={name:'',colorKey:'gynecology'}, duplicateNames=[], onSave, onCancel, style, ...props}: CategoryEditorProps) {
  const [name, setName] = useState(initial.name);
  const [colorKey, setColorKey] = useState(initial.colorKey);

  const isDuplicate = duplicateNames.includes(name.trim()) && name.trim() !== initial.name.trim();
  const isReady = name.trim().length > 0 && !isDuplicate;

  const editorState: CategoryEditorState = isDuplicate ? 'Duplicate' : isReady ? 'Ready' : 'Empty';

  const actionBtn = (label: string, onClick?: () => void, disabled = false): React.ReactNode => (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        height:48,
        padding:'0 var(--spacing-xl)',
        border:'none',
        background:'transparent',
        borderRadius:'var(--radius-full)',
        fontSize:16,
        lineHeight:'24px',
        fontWeight:500,
        fontFamily:'inherit',
        cursor: disabled ? 'default' : 'pointer',
        color: disabled ? 'var(--color-on-surface-variant)' : 'var(--color-primary)',
        opacity: disabled ? 0.38 : 1,
        WebkitTapHighlightColor:'transparent',
      }}
    >
      {label}
    </button>
  );

  return (
    <div
      {...props}
      style={{
        width:'100%',
        maxWidth:360,
        padding:'var(--spacing-xl)',
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-lg)',
        borderRadius:'var(--radius-xl)',
        backgroundColor:'var(--color-elevated-surface)',
        boxSizing:'border-box',
        ...style,
      }}
    >
      {/* Title */}
      <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>
        카테고리 추가
      </span>

      {/* Name input (outlined style) */}
      <div style={{position:'relative',height:56}}>
        <div style={{
          position:'absolute',inset:0,
          border:`${isDuplicate?2:1}px solid ${isDuplicate?'var(--color-error)':'var(--color-outline)'}`,
          borderRadius:4,
          overflow:'hidden',
        }}>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="예: 이비인후과"
            style={{
              position:'absolute',
              top:0,left:0,right:0,bottom:0,
              width:'100%',
              padding:'0 15px',
              border:'none',
              outline:'none',
              fontSize:16,
              lineHeight:'24px',
              fontWeight:400,
              color:'var(--color-on-surface)',
              backgroundColor:'transparent',
              fontFamily:'inherit',
              boxSizing:'border-box',
            }}
          />
        </div>
      </div>

      {/* Helper text */}
      <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:isDuplicate?'var(--color-error)':'var(--color-on-surface-variant)'}}>
        {isDuplicate ? '이미 있는 이름이에요. 다른 이름을 입력해 주세요.' : '직접 알아보기 쉬운 이름으로 정해 주세요.'}
      </span>

      {/* Color section */}
      <span style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>
        표시 색상
      </span>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',height:48,overflow:'hidden'}}>
        {COLORS.map(c => (
          <button
            key={c.key}
            onClick={() => setColorKey(c.key)}
            aria-label={`색상 ${c.key}`}
            aria-pressed={colorKey === c.key}
            style={{
              width:48,height:48,
              display:'flex',alignItems:'center',justifyContent:'center',
              border:'none',
              borderRadius:'50%',
              backgroundColor:c.css,
              cursor:'pointer',
              flexShrink:0,
              WebkitTapHighlightColor:'transparent',
            }}
          >
            {colorKey === c.key && <span style={symStyle}>check</span>}
          </button>
        ))}
      </div>

      {/* Actions */}
      <div style={{display:'flex',justifyContent:'flex-end',gap:'var(--spacing-sm)',height:48}}>
        {actionBtn('취소', onCancel)}
        {actionBtn('추가', () => isReady && onSave?.(name.trim(), colorKey), !isReady)}
      </div>
    </div>
  );
}
CategoryEditor.displayName = 'Category Editor';
export default CategoryEditor;

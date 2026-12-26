import React,{useState,useEffect,useRef,useCallback} from 'react';
import {RecordItem,Category,key,iso,dateLabel,blank,parseEntry,
  normalizeEndDate,recordEndDate,isRangeRecord,recordSpansDate,rangeBarEdges,
  recordDateLabel,recordShortLabel,parseKoreanRangeText} from './model';
import {normalizeCategory,normalizeAiCategory,categoryOptions} from './lib/categories';
import {toCsv,parseCsv} from './lib/csv';
import {TopAppBar,GNB,RecordFab,CategoryFilter,CategoryFilterBar,ListItem,Card,Badge,
  ChatComposerFilled,
  RecordPreview,RecordReviewActions,RecordField,RecordEditField,
  Snackbar,Dialog,
} from './components';
import {supabase} from './lib/supabase';
import type {Session} from '@supabase/supabase-js';
import {planAuthInit,resolveSessionRestore,canSwitchToDeviceMode,hasRecoveryParams} from './lib/authInit';
import {fetchRecords,upsertRecord,deleteRecord,deleteAllRecords,loadLocal,saveLocal} from './lib/records';
import {fetchHealthCard,upsertHealthCard,isEmptyCard,emptyHealthCard,loadLocalHealthCard,ALLERGY_TYPES,SPECIALTY_HINTS,specialtyHintsFor,normalizeSpecialtyCards,hasAnySpecialtyCard,formatAllergyEntry,parseAllergyEntry,LOCAL_HEALTH_CARD_KEY,FAMILY_HISTORY_BACKUP_KEY,EXT_BACKUP_KEY} from './lib/healthCards';
import type {HealthCard} from './lib/healthCards';
import {sendChat,extractHealthCard,transcribeAudio} from './lib/gemini';
import type {ChatMessage,ExtractedRecord} from './lib/gemini';
import {AI_USAGE_LIMITS,AI_USAGE_LOW_THRESHOLD,fetchMyAiUsage,normalizeUsagePayload,applyUsageToSnapshot} from './lib/aiUsage';
import type {AiUsageSnapshot} from './lib/aiUsage';
import {prepareAiAttachments,ATTACHMENT_DEFAULT_PROMPT,ATTACHMENT_SKIPPED_TOO_LARGE,MAX_PDF_BASE64_LENGTH,estimateBase64Length} from './lib/chatAttachments';
import type {AiAttachment} from './lib/chatAttachments';
import {parseNewMedications,formatMedicationEntry,parseMedicationEntry,isMedNameInCard,appendMedicationNote,MED_FREQ_LABEL} from './lib/medication';
import type {MedSuggestion,MedFrequency} from './lib/medication';
import {chatSessionKey,loadChatSession,saveChatSession,clearChatSession,sliceMessagesForChatApi} from './lib/chatSession';
import {createDraftId,fetchLatestPendingDraft,updatePendingDraftStatus} from './lib/pendingDrafts';
import type {PendingDraftRow} from './lib/pendingDrafts';
import {uploadPhoto,deletePhoto} from './lib/storage';
import {POLICY_DOCS} from './lib/policies';
import type {PolicyDocType} from './lib/policies';
import {resolveUserProfile,saveProfile,profileFromUser,buildProfile,consentMetadata,
  checkUsernameAvailable,checkEmailAvailable,findUsernameByEmail,maskUsername,
  validateNickname,validateUsername,validateEmail,validatePassword,
  isGoogleUser,isProfileComplete,isMissingSchemaError,writeCachedProfile,
} from './lib/profiles';
import type {UserProfile,ConsentInput} from './lib/profiles';

// ── Types ──────────────────────────────────────────────────────
type Screen='home'|'calendar'|'healthcard'|'profile';
type ChatStep='greeting'|'preview'|'edit';
type SpecialtyTab='ob-gyn'|'internal';
type HcListField='medications'|'allergies'|'conditions'|'familyHistory'|'pastMedications'|'supplements'|'vaccinations';

// ── Helpers ────────────────────────────────────────────────────
function isoDate(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function dow(s:string){return ['일','월','화','수','목','금','토'][new Date(s+'T12:00:00').getDay()];}
function short(s:string){if(!s)return '날짜 미확인';const[,m,d]=s.split('-').map(Number);return `${m}월 ${d}일`;}
// 연도·월별 팝업 그룹 라벨 — 날짜가 없으면 '날짜 미확인'으로 묶는다.
function recordMonthLabel(date:string){const m=/^(\d{4})-(\d{1,2})/.exec(date||'');return m?`${Number(m[1])}년 ${Number(m[2])}월`:'날짜 미확인';}
// 날짜 미확인 기록에 연도·월만 아는 경우 dateNote('2022년 5월'·'2022년')로 저장한다(가짜 date로 캘린더에 찍지 않음).
function partialDateNote(year:string,month:string):string{
  const y=(year||'').replace(/\D/g,'').slice(0,4);
  const mn=Number((month||'').replace(/\D/g,''));
  if(/^\d{4}$/.test(y))return mn>=1&&mn<=12?`${y}년 ${mn}월`:`${y}년`;
  return '날짜 미확인';
}
function parsePartialDate(note:string|undefined):{year:string;month:string}{
  const m=/^(\d{4})년(?:\s*(\d{1,2})월)?$/.exec((note||'').trim());
  return {year:m?m[1]:'',month:m&&m[2]?String(Number(m[2])):''};
}
// 기록 날짜 표시 — 날짜가 있으면 기존 라벨, 없으면 dateNote('2022년 5월' 등)를 그대로, 아니면 '날짜 미확인'.
function recordDateDisplay(r:{date?:string;endDate?:string;dateNote?:string}):string{
  if(r.date)return recordDateLabel(r);
  const note=(r.dateNote||'').trim();
  return note||'날짜 미확인';
}
function storageKB(){try{const v=localStorage.getItem(key)||'';return Math.round(new Blob([v]).size/1024);}catch{return 0;}}
// "15,000원" · "1만5천원" 같은 문자열도 숫자만 안전하게 뽑아낸다. 숫자가 없으면 빈 값.
function parseCost(v:string|number|null|undefined):number|null{
  if(v===null||v===undefined)return null;
  if(typeof v==='number')return Number.isFinite(v)?Math.round(v):null;
  let s=String(v).trim();
  if(!s)return null;
  const man=s.match(/^(\d+(?:\.\d+)?)\s*만\s*원?$/);
  if(man)return Math.round(Number(man[1])*10000);
  const digits=s.replace(/[^0-9]/g,'');
  if(!digits)return null;
  return Number(digits);
}
const costLabel=(v:string|number|null|undefined):string=>{const n=parseCost(v);return n===null?'':`${n.toLocaleString()}원`;};
const costValue=(v:string|number|null|undefined):string=>{const n=parseCost(v);return n===null?'':String(n);};
// 기록 미리보기 상태 라벨 — 병원명이나 진료비가 있을 때만 '다녀온 진료', 병원 방문이 없는 일상 기록(생리·배란기·두통 등)은 '일상 기록'.
const recordStatusLabel=(d:{planned?:boolean;hospital?:string|null;cost?:string|number|null}):string=>{
  if(d.planned) return '예정 기록';
  const cost=parseCost(d.cost);
  const hasVisit=Boolean((d.hospital||'').trim())||(cost!==null&&cost>0);
  return hasVisit?'다녀온 진료':'일상 기록';
};
// 대화에 "오늘"이 있는데 날짜가 비었거나 다른 연도로 추출되면 오늘 날짜로 바로잡는다(모델의 날짜 오류 방어).
function guardRelativeDate(date:string,dateNote:string,userText:string,today:string,allowTodayFill=true):{date:string;dateNote:string}{
  const saidToday=/오늘|방금|아까|지금/.test(userText);
  if(!date)return allowTodayFill&&saidToday?{date:today,dateNote}:{date,dateNote};
  if(date===today)return {date,dateNote};
  if(saidToday&&date.slice(0,4)!==today.slice(0,4))return {date:today,dateNote:'오늘'};
  return {date,dateNote};
}
function formatHeaderDate(iso:string){
  const d=new Date(iso+'T12:00:00');
  return `${d.getMonth()+1}월 ${d.getDate()}일 · ${['일','월','화','수','목','금','토'][d.getDay()]}요일`;
}
// 빈 날짜 카드 제목용 — "2026년 12월 23일로 건강 기록할까요?"
function formatKoreanFullDate(iso:string){
  const m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(iso||'');
  return m?`${Number(m[1])}년 ${Number(m[2])}월 ${Number(m[3])}일`:'';
}
// 기록 정렬: 날짜 내림차순, 날짜 미확인('')은 맨 뒤로.
const dateSortDesc=(a:RecordItem,b:RecordItem)=>(b.date||'').localeCompare(a.date||'');

// 녹음 파일 MIME 크로스브라우저 선택: Chrome·Firefox·Android는 webm/opus, Safari·iOS는 mp4를 지원한다.
const AUDIO_MIME_CANDIDATES=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'];
function pickAudioMimeType(MR:any):string{
  try{
    if(MR&&typeof MR.isTypeSupported==='function'){
      const supported=AUDIO_MIME_CANDIDATES.find(t=>{try{return MR.isTypeSupported(t);}catch{return false;}});
      if(supported)return supported;
    }
  }catch{}
  return '';
}
function blobToBase64(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>{const s=String(r.result||'');const i=s.indexOf(',');resolve(i>=0?s.slice(i+1):s);};
    r.onerror=()=>reject(new Error('음성 데이터를 읽지 못했어요.'));
    r.readAsDataURL(blob);
  });
}
// 무음·짧은 녹음은 서버로 보내지 않아 무음에서의 AI 환각(임의 문장 생성)을 막는다.
const MIC_MIN_RECORDING_MS=600;
const MIC_MIN_AUDIO_BYTES=1024;
const MIC_PEAK_THRESHOLD=0.01;
const MIC_AUDIO_BITS_PER_SECOND=32000;
const MIC_TIMESLICE_MS=250;
const MIC_NO_VOICE_MESSAGE='음성이 들리지 않았어요. 다시 말씀해 주세요.';
const STARTERS=['진료를 다녀왔어요','예전에 다녀온 진료 추가하기','검사 예약이 있어요','저장된 내 기록 요약해줘'];
const PAST_STARTER='예전에 다녀온 진료 추가하기';
// 구체적인 검사 종류(예: 피검사, 초음파, 건강검진)가 제목·본문에 들어 있는지 판별한다.
const EXAM_SPECIFIC_RE=/피\s*검사|혈액\s*검사|채혈|초음파|MRI|MRA|CT|PET|엑스레이|X-?ray|내시경|건강\s*검진|종합\s*검진|종합\s*건강\s*검진|소변\s*검사|요\s*검사|심전도|맘모그래피|유방\s*촬영|조직\s*검사|세포\s*검사|자궁경부|골밀도|폐기능|청력\s*검사|시력\s*검사|혈당\s*검사|콜레스테롤|간기능|신기능|알레르기\s*검사|유전자\s*검사|정밀\s*검사|홀터|Holter/i;
// 당일 홈 '검사결과 기록하기' 버튼 대상: 예정 상태이면서 검사·검진 기록인 것.
const isExamPlanned=(r:RecordItem)=>r.planned===true&&(r.category==='검사·치료'||/검사|검진/.test(`${r.title} ${r.body||''}`));
type ExamExtract={title?:string|null;hospital?:string|null;body?:string|null;cost?:string|number|null;category?:string|null;date?:string|null;dateNote?:string|null;end_date?:string|null;endDate?:string|null};
// 예정 검사 기록(r.id)을 '다녀온' 결과 기록으로 전환한다. 기존 메모와 새 결과를 합치고 원문·첨부는 보존한다.
function mergeExamResult(base:RecordItem,ex:ExamExtract,userText:string,photos:RecordItem['photos']):RecordItem{
  const exTitle=(ex.title||'').trim();
  const baseHas=EXAM_SPECIFIC_RE.test(base.title||'');
  const exHas=EXAM_SPECIFIC_RE.test(exTitle);
  let title=base.title||'';
  if(exTitle&&exTitle!==title&&(!baseHas||exHas))title=exTitle;
  const exBody=(ex.body||'').trim();
  const resultText=exBody||userText.trim();
  const baseBody=(base.body||'').trim();
  const body=baseBody&&resultText?(resultText.includes(baseBody)?resultText:`${baseBody}\n${resultText}`):(baseBody||resultText);
  const cost=costValue(ex.cost)||base.cost;
  const hospital=(ex.hospital||'').trim()||base.hospital;
  const category=(base.category||(ex.category as Category)||'검사·치료') as Category;
  const original=[(base.original||'').trim(),userText.trim()].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join('\n');
  const nextDate=ex.date||base.date;
  const nextEnd=normalizeEndDate(nextDate,ex.end_date??ex.endDate)||normalizeEndDate(nextDate,base.endDate)||'';
  return {...base,title,hospital,body,category,date:nextDate,endDate:nextEnd,dateNote:(ex.dateNote||base.dateNote),cost,planned:false,original:original||base.original,photos:[...(base.photos||[]),...photos]};
}
const isPdf=(p:{name:string;url:string})=>p.name.toLowerCase().endsWith('.pdf')||p.url.startsWith('data:application/pdf')||p.url.toLowerCase().includes('.pdf');
// 서버가 원인별로 정리해 내려준 안내문(타임아웃·혼잡·설정 오류 등)은 그대로 유지하고,
// 원문 오류(영문·상태 코드만 있는 경우)만 사용자용 문구로 바꾼다.
const SERVER_CHAT_ERROR_RE=/AI 응답이 예상보다|AI 서버가 혼잡해|AI 서비스 설정을 확인|AI 처리 중 문제가 생겼|AI 설정을 확인할 수 없어요|입력 내용이 너무 길어요|첨부 파일 형식이 올바르지|요청이 너무 많아요|로그인이 필요하거나|국외이전 동의가 필요한|오늘 (AI 채팅|음성 인식|건강카드 AI 정리) 사용 한도|오늘 AI 사용 한도를 모두 썼어요|AI 사용량을 확인하지 못했어요/;
const friendlyChatError=(raw:string)=>{
  const s=String(raw??'');
  if(SERVER_CHAT_ERROR_RE.test(s))return s;
  const status=Number((s.match(/\((\d{3})\)/)||[])[1]||0);
  if(status===504||/timeout|timed out|abort/i.test(s))return 'AI 응답이 예상보다 오래 걸려 중단됐어요. 잠시 후 다시 시도해 주세요.';
  if(status===503||status===429||/high demand|overloaded|quota|resource/i.test(s))return '지금 AI 서버가 혼잡해 정리가 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요.';
  if(/network|failed to fetch|load failed/i.test(s))return '인터넷 연결이 잠시 불안정해요. 연결을 확인한 뒤 다시 시도해 주세요.';
  return '잠시 오류가 생겨 정리를 완료하지 못했어요. 다시 시도해 보시겠어요?';
};
// AI 말풍선용 안전 렌더러 — dangerouslySetInnerHTML 없이 마크다운 기호를 React 엘리먼트로만 바꾼다.
// **강조** → <strong>, 줄 끝에 남은 ** 기호는 노출하지 않는다.
function renderAiInline(text:string):React.ReactNode[]{
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((part,i)=>{
    const bold=part.match(/^\*\*([^*\n]+)\*\*$/);
    if(bold)return <strong key={i} style={{fontWeight:700}}>{bold[1]}</strong>;
    return part.replace(/\*\*/g,'');
  });
}
// AI 말풍선 본문: ### 소제목 → 굵은 소제목(fontWeight 700, marginTop 8px), 줄 시작 -/* → • 불릿.
// 모델이 마크다운 기호를 그대로 내려도 사용자에게는 기호가 아니라 서식으로 보인다. HTML 주입 없음.
function AiMessageBody({content}:{content:string}){
  const lines=String(content??'').replace(/\r\n?/g,'\n').split('\n');
  return (<>
    {lines.map((raw,idx)=>{
      const line=raw.replace(/\s+$/,'');
      const heading=line.match(/^\s{0,3}#{1,6}\s+(.*)$/);
      if(heading){
        const title=heading[1].trim();
        if(title)return <div key={idx} data-ai-heading="" style={{fontWeight:700,marginTop:8,lineHeight:'22px'}}>{renderAiInline(title)}</div>;
        return null;
      }
      const bullet=line.match(/^(\s*)[-*•]\s+(.*)$/);
      if(bullet){
        const indent=Math.min(bullet[1].length,6)*6;
        return(
          <div key={idx} data-ai-bullet="" style={{display:'flex',gap:6,paddingLeft:indent,alignItems:'flex-start'}}>
            <span aria-hidden="true" style={{flexShrink:0}}>•</span>
            <span style={{flex:1,minWidth:0}}>{renderAiInline(bullet[2])}</span>
          </div>
        );
      }
      if(!line.trim())return <div key={idx} aria-hidden="true" style={{height:8}}/>;
      return <div key={idx}>{renderAiInline(line)}</div>;
    })}
  </>);
}
const CAT_COLORS:Record<string,string>={'일상·증상':'var(--color-category-internal)','여성 건강':'var(--color-category-gynecology)','치과·교정':'var(--color-category-dental)','검사·치료':'var(--color-category-thyroid)'};
// 카테고리 목록 기본값·기기 저장 키 — 바텀시트에서 순서 변경·추가·삭제한 목록을 새로고침 뒤에도 유지한다.
const CAT_STORAGE_KEY='healstory.categories';
const DEFAULT_CAT_LIST:{name:string,color:string}[]=[
  {name:'일상·증상',color:'var(--color-category-internal)'},
  {name:'여성 건강',color:'var(--color-category-gynecology)'},
  {name:'치과·교정',color:'var(--color-category-dental)'},
  {name:'검사·치료',color:'var(--color-category-thyroid)'},
];
function loadCatList():{name:string,color:string}[]{
  try{
    const raw=localStorage.getItem(CAT_STORAGE_KEY);
    if(raw){
      const parsed=JSON.parse(raw);
      if(Array.isArray(parsed)){
        const cleaned=parsed
          .filter((c:any)=>c&&typeof c.name==='string'&&c.name.trim())
          .map((c:any)=>({name:String(c.name).trim(),color:typeof c.color==='string'&&c.color.trim()?c.color:'#E8956D'}));
        if(cleaned.length)return cleaned;
      }
    }
  }catch{}
  return DEFAULT_CAT_LIST;
}

const sym=(g:string,size=20,color='var(--color-on-surface-variant)'):React.ReactNode=>(
  <span style={{fontFamily:"'Material Symbols Rounded'",fontSize:size,lineHeight:`${size}px`,fontWeight:400,fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',fontStyle:'normal',userSelect:'none',color,flexShrink:0}}>
    {g}
  </span>
);

// Google Play Health-app 정책 대응 고지 — 차분한 캡션(12px, muted)으로 의료 면책·마이크·첨부 주의를 안내한다.
const MEDICAL_DISCLAIMER_TEXT={
  healthcard:'이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.',
  // 채팅 하단 고지 — 명확히 2줄로 나눠 보여준다(whiteSpace pre-line + 좌측 정렬).
  chat:'AI 정리 결과는 참고용이며 오류가 있을 수 있어요.\n진단·처방 판단은 의사와 상의하세요.',
  attachment:'선택한 사진·PDF만 글자 정리에 사용해요. 주민등록번호 등 민감한 정보는 가리고 올려 주세요.',
} as const;
const MedicalDisclaimerNote=({kind,style}:{kind:keyof typeof MEDICAL_DISCLAIMER_TEXT;style?:React.CSSProperties})=>(
  <p data-disclaimer={kind} style={{margin:0,fontSize:12,lineHeight:'18px',fontWeight:400,color:'var(--color-on-surface-muted)',wordBreak:'keep-all',overflowWrap:'anywhere',whiteSpace:kind==='chat'?'pre-line':undefined,...style}}>
    {MEDICAL_DISCLAIMER_TEXT[kind]}
  </p>
);

// ── Layout shells ─────────────────────────────────────────────
const shell:React.CSSProperties={width:'100%',maxWidth:'var(--app-max-w)',margin:'0 auto',minHeight:'var(--app-vh)',backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',fontFamily:'var(--font-sans)',position:'relative'};
const scrollArea:React.CSSProperties={flex:1,overflowY:'auto',paddingBottom:160};
const fixedBottom:React.CSSProperties={position:'fixed',bottom:0,left:'50%',transform:'translateX(-50%)',width:'100%',maxWidth:'var(--app-max-w)',zIndex:40};
const fabWrap:React.CSSProperties={position:'fixed',bottom:'calc(96px + env(safe-area-inset-bottom))',right:'max(16px, calc((100% - var(--app-max-w)) / 2 + 16px))',zIndex:41,display:'flex',flexDirection:'column',alignItems:'flex-end'};

// ── Divider ────────────────────────────────────────────────────
const Div=()=><div style={{height:1,backgroundColor:'var(--color-outline-variant)',margin:'0 var(--spacing-lg)'}}/>;
const hcCard:React.CSSProperties={backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-surface-variant)',borderRadius:'var(--radius-lg)',padding:24,display:'flex',flexDirection:'column',gap:16};
const hcSym=(g:string)=>(
  <span style={{fontFamily:"'Material Symbols Rounded'",fontSize:24,lineHeight:'24px',fontWeight:400,fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',fontStyle:'normal',userSelect:'none',color:'var(--color-primary)',flexShrink:0}}>{g}</span>
);
function HcHeader({glyph,section,status,hi=false,tone}:{glyph:string;section:string;status:string;hi?:boolean;tone?:'primary'|'success'|'neutral'}){
  const badgeTone=tone||(hi?'primary':'neutral');
  const badgeBg=badgeTone==='success'?'var(--color-success-container)':badgeTone==='primary'?'var(--color-primary-container)':'var(--color-surface-container)';
  const badgeColor=badgeTone==='success'?'var(--color-success)':badgeTone==='primary'?'var(--color-primary)':'var(--color-on-surface-variant)';
  return(
    <div style={{display:'flex',alignItems:'center',gap:8}}>
      {hcSym(glyph)}
      <span style={{flex:1,fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>{section}</span>
      <span data-hc-badge={badgeTone} style={{padding:'4px 12px',borderRadius:9999,backgroundColor:badgeBg,color:badgeColor,fontSize:14,lineHeight:'20px',fontWeight:500,whiteSpace:'nowrap'}}>
        {status}
      </span>
    </div>
  );
}
function HcDivider(){return <div style={{height:1,backgroundColor:'var(--color-surface-variant)'}}/>;}
function HcBtn({label,onClick}:{label:string;onClick?:()=>void}){
  return(
    <button onClick={onClick} style={{height:48,border:'none',background:'none',cursor:'pointer',color:'var(--color-primary)',fontSize:16,lineHeight:'24px',fontWeight:500,fontFamily:'inherit',borderRadius:9999,WebkitTapHighlightColor:'transparent'}}>
      {label}
    </button>
  );
}
type HcEvent={dates:string;title:string;subtitle:string};
function HcEventRow({e}:{e:HcEvent}){
  return(
    <div style={{display:'flex',gap:16,alignItems:'flex-start'}}>
      <div style={{backgroundColor:'var(--color-surface-container)',borderRadius:12,padding:8,width:64,flexShrink:0}}>
        {e.dates.split('\n').map((line,i)=>(
          <div key={i} style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:'var(--color-on-surface)'}}>{line}</div>
        ))}
      </div>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>{e.title}</div>
        <div style={{fontSize:14,fontWeight:400,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>{e.subtitle}</div>
      </div>
    </div>
  );
}

// ── Section header ─────────────────────────────────────────────
function SH({title,sub,action,onAction}:{title:string;sub?:string;action?:string;onAction?:()=>void}){
  return(
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'var(--spacing-lg) var(--spacing-lg) var(--spacing-sm)'}}>
      <div>
        <div style={{fontSize:'var(--text-title-medium-size)',fontWeight:'var(--text-title-medium-weight)',color:'var(--color-on-surface)'}}>{title}</div>
        {sub&&<div style={{fontSize:'var(--text-body-small-size)',color:'var(--color-on-surface-muted)',marginTop:2}}>{sub}</div>}
      </div>
      {action&&<button onClick={onAction} style={{fontSize:'var(--text-label-medium-size)',color:'var(--color-primary)',background:'none',border:'none',cursor:'pointer',padding:'4px 0'}}>{action}</button>}
    </div>
  );
}

// ── Empty state ────────────────────────────────────────────────
function Empty({icon='📋',title,desc,action,onAction}:{icon?:string;title:string;desc?:string;action?:string;onAction?:()=>void}){
  return(
    <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:'var(--spacing-3xl) var(--spacing-xl)',gap:'var(--spacing-sm)',textAlign:'center'}}>
      <span style={{fontSize:36}}>{icon}</span>
      <div style={{fontSize:'var(--text-title-small-size)',fontWeight:'var(--text-title-small-weight)',color:'var(--color-on-surface)'}}>{title}</div>
      {desc&&<div style={{fontSize:'var(--text-body-small-size)',color:'var(--color-on-surface-muted)'}}>{desc}</div>}
      {action&&<button onClick={onAction} style={{marginTop:'var(--spacing-sm)',padding:'10px 20px',borderRadius:'var(--radius-full)',border:'1.5px solid var(--color-primary)',background:'none',color:'var(--color-primary)',fontSize:'var(--text-label-large-size)',fontWeight:'var(--text-label-large-weight)',cursor:'pointer',fontFamily:'inherit'}}>{action}</button>}
    </div>
  );
}

// ── Category dot ───────────────────────────────────────────────
function CatDot({cat}:{cat:Category}){
  return <span style={{display:'inline-block',width:8,height:8,borderRadius:'50%',backgroundColor:CAT_COLORS[cat]||'var(--color-primary)',flexShrink:0}}/>;
}

// 기간 기록(date~endDate)을 주간 달력에서 이어지는 막대로 그리는 하루치 조각.
// 시작일(또는 주 시작일)은 왼쪽, 종료일(또는 주 종료일)은 오른쪽을 둥글게 하고, 이어지는 쪽은 평평하게 붙여
// 칸을 넘어 하나의 막대로 보이게 한다. 하루짜리 기록은 기존 알약 UI를 그대로 쓴다.
function RangeBar({r,date,weekStart,weekEnd,color,showLabel}:{r:RecordItem;date:string;weekStart:string;weekEnd:string;color:string;showLabel:boolean}){
  const end=recordEndDate(r);
  const {leftRound,rightRound}=rangeBarEdges(r.date,end,date,weekStart,weekEnd);
  const radius=`${leftRound?'9999px':'0'} ${rightRound?'9999px':'0'} ${rightRound?'9999px':'0'} ${leftRound?'9999px':'0'}`;
  return(
    <div data-range-bar={r.id} data-range-date={date}
      data-range-start={date===r.date?'true':'false'} data-range-end={date===end?'true':'false'}
      data-cap-left={leftRound?'round':'flat'} data-cap-right={rightRound?'round':'flat'}
      style={{flexShrink:0,height:24,display:'flex',alignItems:'center',margin:'0 -2px',boxSizing:'border-box',
        padding:showLabel?'0 6px':'0',overflow:'hidden',borderRadius:radius,
        backgroundColor:`color-mix(in srgb, ${color} 36%, var(--color-elevated-surface))`,
        boxShadow:`inset 0 1px 0 0 color-mix(in srgb, ${color} 45%, transparent), inset 0 -1px 0 0 color-mix(in srgb, ${color} 45%, transparent)`}}>
      {showLabel&&(
        <span style={{fontSize:12,lineHeight:'16px',fontWeight:600,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
          {r.title}
        </span>
      )}
    </div>
  );
}

// Gemini가 완전히 내려갔을 때를 위한 로컬 기간 기록 초안 — "1일부터 3일까지 생리했어" 같은 문장에서
// 시작일·종료일을 직접 읽어 저장 전 미리보기로 띄운다.
function buildLocalRangeDraft(raw:string,today:string):RecordItem|null{
  const rng=parseKoreanRangeText(raw,today);
  if(!rng)return null;
  const costMatch=raw.match(/([\d,]+)\s*원/);
  const cat:Category=/치과|스케일링|충치|교정/.test(raw)?'치과·교정':/검사|혈액|갑상선|내과|초음파/.test(raw)?'검사·치료':/산부인과|생리|여성|분비물|출혈|유방/.test(raw)?'여성 건강':'일상·증상';
  const title=raw.trim().replace(/([\d,]+)\s*원/,'').replace(/\s*(?:했어요?|였어요?|이었어요?|이야|야)\.?$/,'').trim().slice(0,32)||'기간 기록';
  return {id:crypto.randomUUID(),date:rng.date,endDate:rng.endDate,dateNote:'',category:cat,title,hospital:'',body:raw,original:raw,cost:costMatch?costMatch[1].replaceAll(',',''):'',planned:/예정/.test(raw),photos:[]};
}

// ── Record row card ────────────────────────────────────────────
function RecordRow({r,onClick}:{r:RecordItem;onClick:()=>void}){
  const range=isRangeRecord(r)?recordShortLabel(r):'';
  return(
    <button onClick={onClick} style={{width:'100%',display:'flex',alignItems:'center',gap:'var(--spacing-md)',padding:'var(--spacing-md) var(--spacing-lg)',background:'none',border:'none',cursor:'pointer',textAlign:'left',transition:'background .15s'}}
      onMouseEnter={e=>(e.currentTarget.style.backgroundColor='var(--color-outline-variant)')}
      onMouseLeave={e=>(e.currentTarget.style.backgroundColor='transparent')}
    >
      <div style={{width:40,height:40,borderRadius:'var(--radius-md)',backgroundColor:CAT_COLORS[r.category]+'22',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
        <CatDot cat={r.category}/>
      </div>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:'var(--text-title-small-size)',fontWeight:'var(--text-title-small-weight)',color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</div>
        <div style={{fontSize:'var(--text-body-small-size)',color:'var(--color-on-surface-muted)',marginTop:2,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{range?`${range} · `:''}{r.hospital||r.body.slice(0,30)}</div>
      </div>
      {r.planned&&<Badge color="Neutral" label="예정"/>}
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="var(--color-on-surface-muted)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6"/></svg>
    </button>
  );
}

const ONBOARDING=[
  {icon:'edit_note',title:'진료 기록을\n한눈에 모아요',desc:'병원마다 흩어진 기록을\n날짜순으로 깔끔하게 정리해요'},
  {icon:'chat',title:'AI가 대화로\n기록해줘요',desc:'말하듯 입력하면\nAI가 알아서 정리해줘요'},
  {icon:'id_card',title:'언제든 꺼내보는\n건강카드',desc:'자주 쓰는 약, 알레르기,\n만성 질환을 한 장에 담아요'},
];

// ── Floating label input ───────────────────────────────────────
function FloatInput({label,hint,type,value,onChange,autoComplete}:{label:string;hint?:string;type:string;value:string;onChange:(v:string)=>void;autoComplete?:string}){
  const hasVal=value.length>0;
  const isPassword=type==='password';
  // 비밀번호 칸은 기본 가림(type=password) → 눈 버튼을 누를 때만 글자로 보인다.
  const [visible,setVisible]=useState(false);
  const inputType=isPassword?(visible?'text':'password'):type;
  return(
    <div style={{position:'relative',width:'100%',height:56,minHeight:56,flexShrink:0,borderRadius:4,border:'1px solid #909090',boxSizing:'border-box'}}>
      <label style={{position:'absolute',left:16,top:hasVal?7:18,fontSize:hasVal?12:16,lineHeight:hasVal?'16px':'20px',color:'#909090',transition:'all .15s',pointerEvents:'none',fontFamily:'inherit'}}>
        {hasVal?label:(hint||label)}
      </label>
      <input type={inputType} value={value} autoComplete={autoComplete}
        onChange={e=>{onChange(e.target.value);}}
        style={{position:'absolute',left:0,top:0,width:'100%',height:'100%',border:'none',background:'transparent',paddingTop:hasVal?22:0,paddingRight:isPassword?48:16,paddingBottom:hasVal?6:0,paddingLeft:16,fontSize:16,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',boxSizing:'border-box'}}/>
      {isPassword&&(
        <button type="button" data-password-toggle=""
          aria-label={visible?'비밀번호 숨기기':'비밀번호 보기'} aria-pressed={visible}
          onClick={()=>setVisible(v=>!v)}
          style={{position:'absolute',right:2,top:0,width:48,height:54,minWidth:44,minHeight:44,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'none',cursor:'pointer',padding:0,borderRadius:4}}>
          {sym(visible?'visibility_off':'visibility',24)}
        </button>
      )}
    </div>
  );
}

// ── Main App ───────────────────────────────────────────────────
export default function App(){
  const [now]=useState(()=>new Date());
  const today=isoDate(now);

  // Auth
  const FIRST_RUN_KEY='healstory.first_run.done';
  const [session,setSession]=useState<Session|null|undefined>(undefined);
  const [authFlow,setAuthFlow]=useState<'onboarding'|'login'|'terms'|'signup'|'forgot'>(
    ()=>localStorage.getItem('healstory.first_run.done')?'login':'onboarding'
  );
  const [onboardIdx,setOnboardIdx]=useState(0);
  const [authEmail,setAuthEmail]=useState('');
  const [authPassword,setAuthPassword]=useState('');
  const [authConfirm,setAuthConfirm]=useState('');
  const [authError,setAuthError]=useState('');
  const [authBusy,setAuthBusy]=useState(false);
  // 비밀번호 재설정 링크(type=recovery / PASSWORD_RECOVERY)로 진입한 전용 화면
  const [resetPasswordMode,setResetPasswordMode]=useState(false);
  // 로그인 화면 안내 문구(비밀번호 변경 완료 등)
  const [authNotice,setAuthNotice]=useState('');
  const [signupDone,setSignupDone]=useState(false);
  const [otpInput,setOtpInput]=useState('');
  const [otpError,setOtpError]=useState('');
  const [resendCooldown,setResendCooldown]=useState(0);
  const [newUserOnboarding,setNewUserOnboarding]=useState(false);
  // 약관 동의 (필수 4 · 선택 2)
  const [consentAge14,setConsentAge14]=useState(false);
  const [consentService,setConsentService]=useState(false);
  const [consentPrivacy,setConsentPrivacy]=useState(false);
  const [consentSensitive,setConsentSensitive]=useState(false);
  const [consentAiTransfer,setConsentAiTransfer]=useState(false);
  const [consentMarketing,setConsentMarketing]=useState(false);
  const [termsAgreedAt,setTermsAgreedAt]=useState('');
  // 가입 정보 (닉네임 · 아이디 · 비밀번호 재입력)
  const [signupNickname,setSignupNickname]=useState('');
  const [signupUsername,setSignupUsername]=useState('');
  const [usernameCheck,setUsernameCheck]=useState<'idle'|'checking'|'available'|'taken'|'unknown'|'error'>('idle');
  const [usernameCheckMsg,setUsernameCheckMsg]=useState('');
  // 아이디 찾기 / 비밀번호 찾기
  const [forgotTab,setForgotTab]=useState<'id'|'password'>('id');
  const [forgotResult,setForgotResult]=useState<{kind:'found'|'not_found'|'unavailable'|'sent';message:string}|null>(null);
  // 프로필 (profiles 테이블 + user_metadata + localStorage)
  const [profile,setProfile]=useState<UserProfile|null>(null);
  const [profileComplete,setProfileComplete]=useState(false);
  const [profileChecked,setProfileChecked]=useState(false);
  const [googleStep,setGoogleStep]=useState<'terms'|'profile'>('terms');

  // Navigation
  const [screen,setScreen]=useState<Screen>('home');

  // Records
  const [records,setRecords]=useState<RecordItem[]>([]);
  const [ready,setReady]=useState(false);

  // Home
  const [homeDate,setHomeDate]=useState(today);
  const [weekOffset,setWeekOffset]=useState(0);
  // 홈 '날짜 미확인 N건' — 날짜 없이 저장된 기록에 바로 날짜를 넣어 주는 바텀시트
  const [undatedOpen,setUndatedOpen]=useState(false);
  const [undatedDates,setUndatedDates]=useState<Record<string,string>>({});
  // 날짜는 모르지만 연도('2022')·월('5')만 아는 경우 — dateNote에 저장한다.
  const [undatedYears,setUndatedYears]=useState<Record<string,string>>({});
  const [undatedMonths,setUndatedMonths]=useState<Record<string,string>>({});

  // Calendar
  const [month,setMonth]=useState(new Date(now.getFullYear(),now.getMonth(),1));
  const [calDate,setCalDate]=useState(today);
  const [calCat,setCalCat]=useState('전체');
  const [calCatExpanded,setCalCatExpanded]=useState(false);
  // 전체 기록 오버레이(캘린더 하단 '전체 기록 더보기' → 전체/과별/미분류 + 20건씩 더 보기)
  const [allRecordsOpen,setAllRecordsOpen]=useState(false);
  const [allRecordsTab,setAllRecordsTab]=useState<'all'|'category'|'undated'>('all');
  const [allRecordsCat,setAllRecordsCat]=useState('전체');
  const [allRecordsLimit,setAllRecordsLimit]=useState(20);

  // Category management sheet
  const [catList,setCatList]=useState<{name:string,color:string}[]>(loadCatList);
  // localStorage 복원·저장은 새로고침 뒤에도 순서·삭제·추가를 유지한다.
  useEffect(()=>{try{localStorage.setItem(CAT_STORAGE_KEY,JSON.stringify(catList));}catch{}}, [catList]);
  // 상태 변경과 같은 시점에 저장해, 순서 변경 직후 새로고침해도 바뀐 순서가 남아 있게 한다.
  const updateCatList=(updater:(prev:{name:string,color:string}[])=>{name:string,color:string}[])=>{
    setCatList(prev=>{
      const next=updater(prev);
      try{localStorage.setItem(CAT_STORAGE_KEY,JSON.stringify(next));}catch{}
      return next;
    });
  };
  // 카테고리 색상은 사용자가 바꾼 catList를 우선하고, 없으면 기본색으로 보완한다.
  const catColor=(cat:string)=>catList.find(c=>c.name===cat)?.color||CAT_COLORS[cat]||'var(--color-primary)';
  // 사용자가 관리하는 카테고리 이름 목록 — AI 6종 카테고리를 앱 카테고리 4종(또는 사용자 추가 카테고리)으로 맞출 때 쓴다.
  const appCatNames=catList.map(c=>c.name);
  const [showCatSheet,setShowCatSheet]=useState(false);
  const [showAddCat,setShowAddCat]=useState(false);
  const [addCatName,setAddCatName]=useState('');
  const [addCatColor,setAddCatColor]=useState('#E8956D');
  const [addCatError,setAddCatError]=useState('');
  const [dragCatIdx,setDragCatIdx]=useState<number|null>(null);
  // 포인터/터치 드래그 상태 — CatSheet는 훅을 쓰지 않고 렌더하는 함수라 App 쪽 ref를 공유한다.
  const catRowRefs=useRef<(HTMLDivElement|null)[]>([]);
  const dragCatRef=useRef<{idx:number;pointerId:number|null;timer:ReturnType<typeof setTimeout>|null;dragging:boolean;startY:number;docUp?:()=>void}|null>(null);

  // Signup complete celebration
  const [showSignupComplete,setShowSignupComplete]=useState(false);
  const [signupCompleteName,setSignupCompleteName]=useState('');

  // Health card
  const [healthcardSpecialty,setHealthcardSpecialty]=useState<SpecialtyTab>('ob-gyn');
  const [commonInfoOpen,setCommonInfoOpen]=useState(false);
  const [hcEditInput,setHcEditInput]=useState<Record<string,string>>({medications:'',allergies:'',conditions:'',familyHistory:'',pastMedications:'',supplements:'',vaccinations:''});
  const [hcSaving,setHcSaving]=useState(false);
  const [hcAllergyType,setHcAllergyType]=useState('');
  // 과별 건강카드 바텀시트 — 선택한 과, 편집 중인 과별 카드(저장 전 draft), 항목 입력값
  const [specialtyOpen,setSpecialtyOpen]=useState(false);
  const [specialtySelected,setSpecialtySelected]=useState('');
  const [specialtyDraft,setSpecialtyDraft]=useState<Record<string,string[]>>({});
  const [specialtyInput,setSpecialtyInput]=useState('');
  const [specialtyCustom,setSpecialtyCustom]=useState('');

  // Profile sub-screens
  const [dataManagementOpen,setDataManagementOpen]=useState(false);
  const [supportOpen,setSupportOpen]=useState(false);
  // MY > 약관 동의 설정 오버레이 (선택 동의 토글)
  const [consentSettingsOpen,setConsentSettingsOpen]=useState(false);
  const [consentSaving,setConsentSaving]=useState(false);
  const [supportStep,setSupportStep]=useState<'main'|'form'|'done'>('main');
  const [supportType,setSupportType]=useState('계정 · 저장 · 앱 사용');
  const [supportEmail,setSupportEmail]=useState('');
  const [supportBody,setSupportBody]=useState('');
  const [supportAgreed,setSupportAgreed]=useState(false);
  const [supportBusy,setSupportBusy]=useState(false);
  const [supportFaqOpen,setSupportFaqOpen]=useState<number|null>(null);
  const [supportError,setSupportError]=useState('');

  // 게스트 → 계정 데이터 이관 확인 모달 (P0-4)
  const [migrationPrompt,setMigrationPrompt]=useState<{records:number;hasCard:boolean}|null>(null);
  const [migrationBusy,setMigrationBusy]=useState(false);
  const migrationPromptedRef=useRef<Set<string>>(new Set());

  // AI 호출 없는 직접(수동) 기록 입력 모달
  const [manualOpen,setManualOpen]=useState(false);
  const [manualError,setManualError]=useState('');
  const [manualForm,setManualForm]=useState({title:'',date:'',endDate:'',dateUnknown:false,dateYear:'',dateMonth:'',category:'일상·증상',hospital:'',cost:'',body:'',planned:false});

  // 비로그인 안내 배너 (최초 1회 닫기)
  const [deviceMode,setDeviceMode]=useState(()=>localStorage.getItem('storage_mode')==='device');
  const [guestChatBannerDismissed,setGuestChatBannerDismissed]=useState(()=>!!localStorage.getItem('healstory.guest_chat_banner_dismissed'));
  const [guestHcBannerDismissed,setGuestHcBannerDismissed]=useState(()=>!!localStorage.getItem('healstory.guest_hc_banner_dismissed'));
  // 첫 방문 힌트 — FAB 말풍선(1회만 보여주고 페이드아웃) · 채팅 첫 기록 힌트(닫기 저장)
  const FAB_HINT_KEY='healstory.fab_hint.seen';
  const CHAT_HINT_KEY='healstory.chat_hint.dismissed';
  const [chatHintDismissed,setChatHintDismissed]=useState(()=>{try{return !!localStorage.getItem(CHAT_HINT_KEY);}catch{return false;}});
  const dismissChatHint=()=>{try{localStorage.setItem(CHAT_HINT_KEY,'1');}catch{}setChatHintDismissed(true);};
  const [policyDoc,setPolicyDoc]=useState<PolicyDocType|null>(null);
  // 로그인 화면에서 기기(게스트) 모드로 돌아갈 수 있는지 — 저장 모드가 기기였거나, 기기에 기록이 남아 있으면 항상 허용
  const [cameFromGuest,setCameFromGuest]=useState(false);
  // 온보딩 마지막 장 '계정으로 저장하기'로 로그인 화면에 들어왔는지 — 뒤로가기 시 온보딩으로 복귀
  const loginFromOnboardingRef=useRef(false);
  const hasGuestRecords=():boolean=>{try{const s=localStorage.getItem(key);return !!s&&Array.isArray(JSON.parse(s))&&JSON.parse(s).length>0;}catch{return false;}};
  const goToLogin=()=>{
    loginFromOnboardingRef.current=false;
    setChatOpen(false);
    // 저장 모드(storage_mode)는 지우지 않는다. 로그인이 실제로 성공했을 때만 정리한다.
    setCameFromGuest(localStorage.getItem('storage_mode')==='device'||hasGuestRecords());
    setDeviceMode(false);
    setAuthNotice('');
    setAuthFlow('login');
  };
  // 로그인 화면에서 기기 저장(게스트) 모드로 복귀 — 기존 기기 기록을 그대로 이어서 쓴다.
  // 단, 직접 로그아웃하지 않은 유효한 세션이 이미 있으면 기기 모드로 덮어쓰지 않고 세션을 유지한다.
  const backToDeviceMode=async()=>{
    let activeSession:Session|null=null;
    try{
      const {data}=await supabase.auth.getSession();
      activeSession=data?.session??null;
    }catch{activeSession=null;}
    if(!canSwitchToDeviceMode(!!activeSession?.user)){
      // 세션이 있으면 기기 저장 모드로 덮어쓰지 않는다.
      if(localStorage.getItem('storage_mode')==='device')localStorage.removeItem('storage_mode');
      setSession(activeSession);
      setDeviceMode(false);
      setCameFromGuest(false);
      setAuthFlow('login');
      return;
    }
    localStorage.setItem('storage_mode','device');
    localStorage.setItem(FIRST_RUN_KEY,'1');
    setSession(null);
    setDeviceMode(true);
    setCameFromGuest(false);
    setAuthNotice('');
    setAuthFlow('login');
  };

  // Health card
  const [healthCard,setHealthCard]=useState<HealthCard>(()=>emptyHealthCard());
  const [hcLoaded,setHcLoaded]=useState(false);

  // Chat recording overlay
  const [chatOpen,setChatOpen]=useState(false);
  const [chatStep,setChatStep]=useState<ChatStep>('greeting');
  const [chatMode,setChatMode]=useState<'record'|'healthcard'|'past'>('record');
  // '처음 질문으로' — 대화는 남긴 채 4개 스타터 칩을 다시 보여 준다(한 번 누르면 다음 전송/닫기 시 해제).
  const [chatStartersForced,setChatStartersForced]=useState(false);
  const [hcDraft,setHcDraft]=useState<HealthCard|null>(null);
  // 건강카드 온보딩 1차 추출분 — 2차 답변과 합쳐 최종 카드로 만든다.
  const [hcPartial,setHcPartial]=useState<HealthCard|null>(null);
  // 이번 기록 미리보기에서 추출된 복용약 — [{name, frequency:'routine'|'occasional'}]. (구버전 문자열 배열 응답도 parseNewMedications가 호환)
  const [newMedSuggestion,setNewMedSuggestion]=useState<MedSuggestion[]>([]);
  const [chatInput,setChatInput]=useState('');
  const [chatMessages,setChatMessages]=useState<ChatMessage[]>([]);
  const [chatExtracted,setChatExtracted]=useState<ExtractedRecord|null>(null);
  const [chatQuestion,setChatQuestion]=useState<string|null>(null);
  const [chatBusy,setChatBusy]=useState(false);
  const [chatError,setChatError]=useState('');
  // 오늘 AI 사용량(계정당 일일 상한: 채팅 50 · 음성 50 · 건강카드 15) — 로그인 사용자만 채운다.
  const [aiUsage,setAiUsage]=useState<AiUsageSnapshot|null>(null);
  // 채팅 헤더 설정 아이콘·마이페이지 '오늘 AI 사용량' 카드에서 여는 사용량 상세 시트
  const [aiUsageOpen,setAiUsageOpen]=useState(false);
  const [chatErrorDetail,setChatErrorDetail]=useState('');
  // 채팅 화면 안 인라인 AI 동의 카드 — 보내려던 내용을 보관했다가 동의 직후 바로 정리한다.
  const [pendingConsentAction,setPendingConsentAction]=useState<{kind:'send'|'healthcard';text:string;mode?:'record'|'past'}|null>(null);
  const [inlineConsentBusy,setInlineConsentBusy]=useState(false);
  const [guestAiTransferAgreed,setGuestAiTransferAgreed]=useState<boolean>(()=>{try{return localStorage.getItem('healstory.ai_transfer_agreed')==='1';}catch{return false;}});
  const [errorDetailOpen,setErrorDetailOpen]=useState(false);
  const [draft,setDraft]=useState<RecordItem|null>(null);
  const [batchDrafts,setBatchDrafts]=useState<RecordItem[]>([]);
  // 진행 문구 — 과거 기록 여러 줄·사진 여러 장처럼 오래 걸리는 요청은 미리 안내한다.
  const [chatProgress,setChatProgress]=useState('');
  // 방법 A: 로그인 사용자의 백그라운드 초안(앱을 닫아도 분석 결과가 남는다)
  const [pendingDraft,setPendingDraft]=useState<PendingDraftRow|null>(null);
  const chatBusyRef=useRef(false);
  const myDraftIdRef=useRef<string|null>(null);
  // 당일 예정 검사 기록에 결과를 기록하는 채팅 문맥(대상 기록). 일반 기록 채팅에서는 null.
  const [examContext,setExamContext]=useState<RecordItem|null>(null);
  const [chatDate,setChatDate]=useState(today);
  const [chatPhotos,setChatPhotos]=useState<RecordItem['photos']>([]);
  const [showSource,setShowSource]=useState(false);
  const chatEndRef=useRef<HTMLDivElement>(null);
  const fileRef=useRef<HTMLInputElement>(null);
  // 채팅에 첨부한 파일의 원본(업로드 직후에도 서명 URL 대신 바로 AI 첨부로 쓸 수 있게). 저장소에는 남기지 않는다.
  const chatPhotoFilesRef=useRef<WeakMap<object,File>>(new WeakMap());
  const csvFileRef=useRef<HTMLInputElement>(null);
  const [isListening,setIsListening]=useState(false);
  const [isTranscribing,setIsTranscribing]=useState(false);
  // 첫 녹음 전 마이크 권한·저장 안내(1회 확인, localStorage healstory.mic_notice_seen)
  const [micNoticeOpen,setMicNoticeOpen]=useState(false);
  const mediaRecorderRef=useRef<any>(null);
  const mediaStreamRef=useRef<any>(null);
  const micChunksRef=useRef<Blob[]>([]);
  const micMimeRef=useRef('');
  const micCancelledRef=useRef(false);
  const micStartRef=useRef(0);
  const micPeakRef=useRef(0);
  const micHasAnalyserRef=useRef(false);
  const micMonitorTimerRef=useRef<any>(null);
  const micAudioContextRef=useRef<any>(null);
  // 녹음 스트림 정리: 마이크 트랙을 항상 stop()한다.
  const stopMicTracks=()=>{
    const stream=mediaStreamRef.current;
    if(stream){try{stream.getTracks().forEach((t:any)=>{try{t.stop();}catch{}});}catch{}}
    mediaStreamRef.current=null;
  };
  const stopMicMonitor=()=>{
    if(micMonitorTimerRef.current){try{clearInterval(micMonitorTimerRef.current);}catch{}}
    micMonitorTimerRef.current=null;
    const ctx=micAudioContextRef.current;
    micAudioContextRef.current=null;
    if(ctx){try{ctx.onstatechange=null;}catch{} try{ctx.close&&ctx.close();}catch{}}
    micHasAnalyserRef.current=false;
  };
  // 녹음 중 실제 음성 피크를 AnalyserNode로 측정한다(지원하지 않는 환경은 건너뛴다).
  const startMicMonitor=(stream:any)=>{
    stopMicMonitor();
    micPeakRef.current=0;
    try{
      const AC=(window as any).AudioContext||(window as any).webkitAudioContext;
      if(!AC||!stream)return;
      const ctx=new AC();
      const source=ctx.createMediaStreamSource(stream);
      const analyser=ctx.createAnalyser();
      analyser.fftSize=2048;
      source.connect(analyser);
      micAudioContextRef.current=ctx;
      // AudioContext가 실제로 running일 때만 피크 판정에 쓴다(미지원·일시정지 환경에서
      // 0값을 무음으로 오인해 정상 녹음을 막지 않도록).
      const markRunning=()=>{if(micAudioContextRef.current===ctx)micHasAnalyserRef.current=true;};
      if(!ctx.state||ctx.state==='running'){
        markRunning();
      }else{
        try{
          const resumed=ctx.resume&&ctx.resume();
          if(resumed&&typeof resumed.then==='function')resumed.then(markRunning).catch(()=>{});
        }catch{}
        try{ctx.onstatechange=()=>{if(ctx.state==='running')markRunning();};}catch{}
      }
      const buf=new Float32Array(analyser.fftSize||2048);
      const tick=()=>{
        try{
          let peak=0;
          if(typeof analyser.getFloatTimeDomainData==='function'){
            analyser.getFloatTimeDomainData(buf);
            for(let i=0;i<buf.length;i++){const v=Math.abs(buf[i]);if(v>peak)peak=v;}
          }else if(typeof analyser.getByteTimeDomainData==='function'){
            const b=new Uint8Array(analyser.fftSize||2048);
            analyser.getByteTimeDomainData(b);
            for(let i=0;i<b.length;i++){const v=Math.abs((b[i]-128)/128);if(v>peak)peak=v;}
          }
          if(peak>micPeakRef.current)micPeakRef.current=peak;
        }catch{}
      };
      tick();
      micMonitorTimerRef.current=setInterval(tick,100);
    }catch{
      stopMicMonitor();
    }
  };
  // 진행 중인 녹음·변환을 취소하고 스트림을 정리한다(채팅 닫기 등).
  const cancelMic=()=>{
    micCancelledRef.current=true;
    const rec=mediaRecorderRef.current;
    mediaRecorderRef.current=null;
    if(rec){try{rec.onstop=null;rec.onerror=null;if(rec.state!=='inactive')rec.stop();}catch{}}
    micChunksRef.current=[];
    stopMicMonitor();
    micStartRef.current=0;
    stopMicTracks();
    setIsListening(false);
    setIsTranscribing(false);
    setMicNoticeOpen(false);
  };
  // 채팅이 닫히면 녹음을 멈추고 마이크 스트림을 해제한다.
  useEffect(()=>{if(!chatOpen)cancelMic();},[chatOpen]);
  // 앱 언마운트 시에도 마이크 스트림이 남지 않게 한다.
  useEffect(()=>()=>{
    const rec=mediaRecorderRef.current;
    if(rec){try{rec.onstop=null;if(rec.state!=='inactive')rec.stop();}catch{}}
    const stream=mediaStreamRef.current;
    if(stream){try{stream.getTracks().forEach((t:any)=>{try{t.stop();}catch{}});}catch{}}
    mediaStreamRef.current=null;
    if(micMonitorTimerRef.current){try{clearInterval(micMonitorTimerRef.current);}catch{}}
    micMonitorTimerRef.current=null;
    const ctx=micAudioContextRef.current;
    micAudioContextRef.current=null;
    if(ctx){try{ctx.close&&ctx.close();}catch{}}
  },[]);

  // Detail overlay
  const [detail,setDetail]=useState<RecordItem|null>(null);
  const [detailEdit,setDetailEdit]=useState<RecordItem|null>(null);
  const [detailEditing,setDetailEditing]=useState(false);
  // 기록 상세 카드 우측 상단 미트볼 메뉴(수정하기·삭제하기)
  const [detailMenuOpen,setDetailMenuOpen]=useState(false);
  const detailMenuRef=useRef<HTMLDivElement>(null);
  // 건강카드 '내 진료 기록' 과별 요약 행을 누르면 열리는 연도·월별 팝업(열린 과 이름)
  const [recordCatOpen,setRecordCatOpen]=useState<string|null>(null);
  // 건강카드 화면을 벗어나면 팝업을 닫는다.
  useEffect(()=>{if(screen!=='healthcard')setRecordCatOpen(null);},[screen]);
  // 팝업 바깥은 scrim으로 닫고, 기록 상세가 위에 열려 있지 않을 때 Escape로 닫는다.
  useEffect(()=>{
    if(!recordCatOpen||detail)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setRecordCatOpen(null);};
    document.addEventListener('keydown',onKey);
    return()=>document.removeEventListener('keydown',onKey);
  },[recordCatOpen,detail]);
  // 상세 대상이 바뀌거나 수정 모드로 들어가면 메뉴를 닫는다.
  useEffect(()=>{setDetailMenuOpen(false);},[detail?.id,detailEditing]);
  // 메뉴 바깥 클릭·Escape로 닫기
  useEffect(()=>{
    if(!detailMenuOpen)return;
    const onOutside=(e:MouseEvent)=>{if(detailMenuRef.current&&!detailMenuRef.current.contains(e.target as Node))setDetailMenuOpen(false);};
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setDetailMenuOpen(false);};
    document.addEventListener('mousedown',onOutside);
    document.addEventListener('click',onOutside);
    document.addEventListener('keydown',onKey);
    return()=>{document.removeEventListener('mousedown',onOutside);document.removeEventListener('click',onOutside);document.removeEventListener('keydown',onKey);};
  },[detailMenuOpen]);

  // UI state
  const [snackbar,setSnackbar]=useState('');
  const [deleteDialog,setDeleteDialog]=useState(false);
  const [recordDeleteConfirm,setRecordDeleteConfirm]=useState<RecordItem|null>(null);
  const [bottomSheet,setBottomSheet]=useState(false);
  const [photoSrc,setPhotoSrc]=useState<string|null>(null);

  // Splash
  const [splashDone,setSplashDone]=useState(false);
  useEffect(()=>{const t=setTimeout(()=>setSplashDone(true),1500);return()=>clearTimeout(t);},[]);

  // FAB 힌트 표시 단계: idle(대기) → shown → fading(opacity 0 전환) → gone(렌더 제거)
  const [fabHintPhase,setFabHintPhase]=useState<'idle'|'shown'|'fading'|'gone'>('idle');
  const fabHintStartedRef=useRef(false);
  const fabHintTimersRef=useRef<{fade?:ReturnType<typeof setTimeout>;hide?:ReturnType<typeof setTimeout>}>({});
  useEffect(()=>()=>{clearTimeout(fabHintTimersRef.current.fade);clearTimeout(fabHintTimersRef.current.hide);},[]);

  // Auth init
  useEffect(()=>{
    const hash=window.location.hash||'';
    const search=window.location.search||'';
    // 비밀번호 재설정 링크(type=recovery)로 돌아오면 전용 '새 비밀번호 설정' 화면으로 진입한다(P0-3).
    if(hasRecoveryParams(hash,search)){
      setResetPasswordMode(true);
      setAuthError('');setAuthPassword('');setAuthConfirm('');
    }
    const plan=planAuthInit({storageMode:localStorage.getItem('storage_mode'),hash,search});
    // OAuth 콜백 파라미터가 있으면 기기 저장 모드 표시를 무시하고 정리한다.
    if(plan.clearStorageMode)localStorage.removeItem('storage_mode');
    setDeviceMode(plan.deviceMode);
    if(plan.oauthCallback)setCameFromGuest(false);

    // onAuthStateChange 구독은 기기 저장 모드에서도 절대 건너뛰지 않고 항상 등록한다.
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,s)=>{
      // Supabase가 비밀번호 재설정 링크 세션을 확인하면 PASSWORD_RECOVERY 이벤트를 보낸다.
      if(event==='PASSWORD_RECOVERY'){
        setResetPasswordMode(true);
        setAuthError('');setAuthPassword('');setAuthConfirm('');
      }
      if(s?.user){
        // 로그인 성공·세션 복구 시점에만 기기 모드 표시를 정리한다(그 전에는 게스트 기록 접근을 유지).
        if(localStorage.getItem('storage_mode')==='device')localStorage.removeItem('storage_mode');
        setDeviceMode(false);
        setCameFromGuest(false);
        setSession(s);
        if(event==='SIGNED_IN'){
          const createdAt=new Date(s.user.created_at).getTime();
          const isNew=Date.now()-createdAt<60000;
          if(isNew){
            localStorage.removeItem(FIRST_RUN_KEY);
            setNewUserOnboarding(true);
          }
        }
      } else {
        setSession(s??null);
      }
    });

    // 기기 저장 모드 표시가 남아 있어도 getSession() 결과에 유효한 세션이 있으면 세션을 유지한다.
    if(plan.restoreSession){
      supabase.auth.getSession().then(({data:{session:s}})=>{
        const result=resolveSessionRestore({hasSession:!!s?.user,deviceMode:localStorage.getItem('storage_mode')==='device'});
        if(result.clearStorageMode)localStorage.removeItem('storage_mode');
        setDeviceMode(result.deviceMode);
        if(result.applySession){
          setCameFromGuest(false);
          setSession(s);
        } else {
          setSession(null);
        }
      }).catch(()=>{setSession(null);});
    }
    return()=>subscription.unsubscribe();
  },[]);

  // 프로필(닉네임·아이디·약관 동의) 불러오기 — profiles 테이블이 없어도 metadata/캐시로 판정한다.
  useEffect(()=>{
    let cancelled=false;
    const user=session?.user;
    if(!user){
      setProfile(null);setProfileComplete(false);setProfileChecked(true);setGoogleStep('terms');
      return;
    }
    setProfileChecked(false);
    resolveUserProfile(user).then(res=>{
      if(cancelled)return;
      setProfile(res.profile);
      setProfileComplete(res.complete);
      setProfileChecked(true);
      if(!res.complete)setGoogleStep('terms');
    }).catch(()=>{
      if(cancelled)return;
      const p=profileFromUser(user);
      setProfile(p);
      setProfileComplete(isProfileComplete(p));
      setProfileChecked(true);
    });
    return ()=>{cancelled=true;};
  },[session?.user?.id]);

  // 구글 OAuth 첫 가입 시 Google 계정 이름·이메일로 닉네임/아이디 후보를 미리 채워 둔다.
  useEffect(()=>{
    const user=session?.user;
    if(!user||!isGoogleUser(user))return;
    const meta:any=user.user_metadata||{};
    const name=String(meta.full_name||meta.name||'').trim().slice(0,20);
    if(name)setSignupNickname(prev=>prev||name);
    const local=String(user.email||'').split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,20);
    if(/^[a-z0-9_]{4,20}$/.test(local))setSignupUsername(prev=>prev||local);
  },[session?.user?.id]);

  // Save · 클라우드 저장 여부 — 세션이 있고 기기 저장 모드가 아닐 때만 서버에 저장한다.
  const isCloud=!!session&&!deviceMode;
  const authResolved=session!==undefined;

  // ── 채팅 세션 유지(사용자별 localStorage) ───────────────────
  // 대화·미리보기 초안을 채팅창을 닫거나 앱을 나갔다 와도 유지한다. 계정이 바뀌면 다른 키를 쓴다.
  const chatUserId=(session?.user&&!deviceMode)?session.user.id:null;
  const chatSessionStorageKey=chatSessionKey(chatUserId);
  const [activeChatSessionKey,setActiveChatSessionKey]=useState<string|null>(null);

  // 저장된 세션 복원 — 인증이 결정되고 키(사용자)가 바뀔 때 한 번
  useEffect(()=>{
    if(!authResolved)return;
    const saved=loadChatSession(chatSessionStorageKey);
    const base=saved||{chatMessages:[],draft:null,batchDrafts:[],newMedSuggestion:[],chatStep:'greeting' as const,chatMode:'record' as const,chatQuestion:null,chatExtracted:null};
    setChatMessages(base.chatMessages);
    setDraft(base.draft);
    setBatchDrafts(base.batchDrafts);
    setNewMedSuggestion(base.newMedSuggestion);
    setChatStep(base.chatStep);
    setChatMode(base.chatMode);
    setChatQuestion(base.chatQuestion);
    setChatExtracted(base.chatExtracted);
    setChatError('');setChatErrorDetail('');setChatPhotos([]);setShowSource(false);
    setActiveChatSessionKey(chatSessionStorageKey);
  },[authResolved,chatSessionStorageKey]);

  // 저장 — 복원이 끝난 같은 키일 때만(계정 전환 중 이전 사용자 대화가 새 키로 넘어가지 않게)
  useEffect(()=>{
    if(activeChatSessionKey===null||activeChatSessionKey!==chatSessionStorageKey)return;
    saveChatSession(chatSessionStorageKey,{chatMessages,draft,batchDrafts,newMedSuggestion,chatStep,chatMode,chatQuestion,chatExtracted});
  },[activeChatSessionKey,chatSessionStorageKey,chatMessages,draft,batchDrafts,newMedSuggestion,chatStep,chatMode,chatQuestion,chatExtracted]);

  useEffect(()=>{chatBusyRef.current=chatBusy;},[chatBusy]);

  // ── 방법 A: 앱을 닫아도 남는 백그라운드 초안 확인 ─────────────
  const refreshPendingDraft=useCallback(async()=>{
    if(!isCloud||!session?.user)return;
    if(chatBusyRef.current)return; // 이 화면에서 요청 중이면 응답을 기다린다
    const row=await fetchLatestPendingDraft();
    if(!row){setPendingDraft(null);return;}
    // 이 화면에서 방금 보낸 초안은 결과를 이미 화면에 반영했으므로 배너를 다시 띄우지 않는다.
    if(myDraftIdRef.current&&row.id===myDraftIdRef.current)return;
    setPendingDraft(row);
  },[isCloud,session?.user?.id]);

  // 앱 실행·포커스 복귀 시 최신 processing/ready 건 조회
  useEffect(()=>{
    if(!isCloud||!session?.user){setPendingDraft(null);return;}
    void refreshPendingDraft();
    const onFocus=()=>{void refreshPendingDraft();};
    const onVisible=()=>{if(document.visibilityState==='visible')void refreshPendingDraft();};
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onVisible);};
  },[isCloud,session?.user?.id,refreshPendingDraft]);

  // processing 건은 짧은 간격(3초)으로 완료 여부를 확인한다.
  useEffect(()=>{
    if(!isCloud||!pendingDraft||pendingDraft.status!=='processing')return;
    const t=setInterval(()=>{void refreshPendingDraft();},3000);
    return()=>clearInterval(t);
  },[isCloud,pendingDraft?.id,pendingDraft?.status,refreshPendingDraft]);

  const dismissPendingDraft=()=>{
    const row=pendingDraft;
    setPendingDraft(null);
    if(row)void updatePendingDraftStatus(row.id,'dismissed');
  };

  const openPendingDraft=()=>{
    const row=pendingDraft;
    if(!row||row.status!=='ready')return;
    const result=row.result_json;
    if(!result||typeof result!=='object'){dismissPendingDraft();return;}
    const msgs:ChatMessage[]=(Array.isArray(row.user_messages)?row.user_messages:[])
      .filter((m:any)=>m&&typeof m.content==='string'&&(m.role==='user'||m.role==='assistant'))
      .map((m:any)=>({role:m.role,content:m.content}));
    const userText=msgs.filter(m=>m.role==='user').map(m=>m.content).join(' ');
    const content=[...msgs].reverse().find(m=>m.role==='user')?.content||'';
    const mode:('record'|'past')=row.mode==='past'?'past':'record';
    setChatMessages(msgs);
    setDraft(null);setBatchDrafts([]);setNewMedSuggestion([]);setChatQuestion(null);setChatExtracted(null);
    setChatPhotos([]);setChatError('');setChatErrorDetail('');setExamContext(null);
    setChatMode(mode);setChatStep('greeting');setChatDate(today);
    setChatOpen(true);
    // 응답을 미리보기 카드로 연다(질문·요약이면 말풍선으로 이어서).
    applyChatResult(result,content,userText,mode,[]);
    setPendingDraft(null);
    void updatePendingDraftStatus(row.id,'dismissed');
  };
  // AI 국외이전 동의(P0-1·P0-6) — 로그인 사용자가 동의하지 않았으면 AI 정리·음성·건강카드 AI 대화를 막고,
  // 채팅 화면 안 인라인 동의 카드에서 바로 동의할 수 있게 한다.
  const AI_CONSENT_MESSAGE='AI 전송에 동의하면 음성 입력과 AI 정리를 쓸 수 있어요. 채팅 화면의 동의 카드에서 동의해 주세요.';
  // profiles 행·약관 정보가 없는 레거시 계정(기존 구글 회원)은 서버와 같은 기준으로 차단하지 않는다.
  const isLegacyProfileUser=!!session?.user&&isGoogleUser(session.user)&&!!profile&&!profile.terms_agreed_at&&!profile.username;
  const aiConsentBlocked=!!session?.user&&profile!==null&&profile.ai_transfer_agreed===false&&!isLegacyProfileUser;

  // ── 오늘 AI 사용량 (KST 자정 초기화, 계정당) ──────────────────────
  // 서버 AI API가 성공 응답·429 본문에 usage를 내려주면 그 값으로 즉시 갱신하고,
  // 채팅/마이페이지를 열 때·음성 인식 뒤에는 get_my_ai_usage_today RPC로 다시 읽는다.
  const refreshAiUsage=useCallback(async()=>{
    if(!isCloud){setAiUsage(null);return;}
    const snap=await fetchMyAiUsage();
    if(snap)setAiUsage(snap);
  },[isCloud,session?.user?.id]);
  const applyUsagePayload=useCallback((payload:any)=>{
    const p=normalizeUsagePayload(payload);
    if(!p||!p.kind)return;
    setAiUsage(prev=>applyUsageToSnapshot(prev,p));
  },[]);
  useEffect(()=>{
    if(!isCloud){setAiUsage(null);return;}
    if(chatOpen||screen==='profile')void refreshAiUsage();
  },[isCloud,session?.user?.id,chatOpen,screen,refreshAiUsage]);
  const openAiUsage=useCallback(()=>{
    if(isCloud)void refreshAiUsage();
    setAiUsageOpen(true);
  },[isCloud,refreshAiUsage]);

  // Load — 로그인 세션이 잡히고 기기 모드가 해제되면(isCloud 로 바뀌면) 서버 기록을 다시 불러온다.
  // 예전 AI 6종 카테고리로 저장된 기록도 앱 카테고리 4종(또는 사용자 추가 카테고리)으로 맞춰 읽는다.
  useEffect(()=>{
    if(!authResolved) return;
    const normalizeRows=(rows:RecordItem[])=>rows.map(r=>({...r,category:normalizeCategory(r.category,catList.map(c=>c.name)) as Category}));
    if(!isCloud){
      setRecords(normalizeRows(loadLocal()));
      setReady(true);
      return;
    }
    let cancelled=false;
    fetchRecords()
      .then(rows=>{if(cancelled)return;setRecords(normalizeRows(rows));setReady(true);})
      .catch(()=>{if(cancelled)return;setRecords(normalizeRows(loadLocal()));setReady(true);});
    return()=>{cancelled=true;};
  },[authResolved,isCloud,session?.user?.id]);

  // Mark first run done when session becomes valid
  useEffect(()=>{if(session)localStorage.setItem(FIRST_RUN_KEY,'1');},[session]);

  // Load health card — 기기(게스트) 모드에서도 localStorage에서 불러온다
  useEffect(()=>{
    if(!authResolved) return;
    if(!isCloud){
      setHealthCard(loadLocalHealthCard());
      setHcLoaded(true);
      return;
    }
    let cancelled=false;
    fetchHealthCard().then(card=>{if(cancelled)return;setHealthCard(card);setHcLoaded(true);}).catch(()=>{if(!cancelled)setHcLoaded(true);});
    return()=>{cancelled=true;};
  },[authResolved,isCloud,session?.user?.id]);

  // ── 게스트 → 계정 데이터 이관 (P0-4) ──────────────────────────
  // 기기에 남아 있는 게스트 기록(onrecord.entries.v1)과 게스트 건강카드(healstory.health_card)를
  // 로그인(클라우드) 진입 시 한 번 물어보고, 사용자가 옮기기를 누르면 서버에 저장한다.
  const readGuestData=()=>{
    const guestRecs=loadLocal();
    const guestCard=loadLocalHealthCard();
    return {guestRecs,guestCard,hasCard:!isEmptyCard(guestCard)};
  };
  useEffect(()=>{
    if(!isCloud) return;
    const uid=session?.user?.id;
    if(!uid) return;
    if(migrationPromptedRef.current.has(uid)) return;
    const {guestRecs,hasCard}=readGuestData();
    if(guestRecs.length===0&&!hasCard) return;
    migrationPromptedRef.current.add(uid);
    setMigrationPrompt({records:guestRecs.length,hasCard});
  },[isCloud,session?.user?.id]);

  const migrateGuestData=async():Promise<boolean>=>{
    const user=session?.user;
    if(!isCloud||!user){
      setMigrationPrompt(null);
      setSnackbar('로그인하면 기기 기록을 계정으로 옮길 수 있어요.');
      return false;
    }
    const {guestRecs,guestCard,hasCard}=readGuestData();
    if(guestRecs.length===0&&!hasCard){
      setMigrationPrompt(null);
      setSnackbar('옮길 기기 기록이 없어요');
      return false;
    }
    setMigrationBusy(true);
    try{
      for(const r of guestRecs){await upsertRecord(r,user.id);}
      if(hasCard){await upsertHealthCard(guestCard);}
      // 서버 저장이 모두 성공한 뒤에만 게스트 로컬 데이터를 정리한다. 실패하면 로컬은 그대로 둔다.
      try{localStorage.removeItem(key);}catch{}
      try{localStorage.removeItem(LOCAL_HEALTH_CARD_KEY);}catch{}
      try{localStorage.removeItem(FAMILY_HISTORY_BACKUP_KEY);}catch{}
      try{localStorage.removeItem(EXT_BACKUP_KEY);}catch{}
      try{const rows=await fetchRecords();setRecords(rows);}catch{}
      if(hasCard){
        try{const card=await fetchHealthCard();setHealthCard(card);setHcLoaded(true);}catch{}
      }
      setMigrationPrompt(null);
      setSnackbar('기기 기록을 계정으로 옮겼어요.');
      return true;
    }catch{
      setMigrationPrompt(null);
      setSnackbar('기기 기록을 옮기지 못했어요. 잠시 후 다시 시도해 주세요.');
      return false;
    }finally{
      setMigrationBusy(false);
    }
  };

  // 홈 FAB 힌트 — 기록이 하나도 없는 첫 접속(로컬 키 없음)에만 3.2초 보여주고 0.6초 페이드아웃 뒤 제거.
  // 표시가 시작되면 키를 기록하므로 새로고침·재방문·탭 전환에서는 다시 뜨지 않는다.
  // 온보딩·저장 방식 선택·약관 같은 인증 게이트 화면에서 타이머가 시작되지 않도록,
  // 실제 메인 화면이 표시되는 시점에만 시작한다.
  useEffect(()=>{
    if(!ready||!splashDone)return;
    if(fabHintStartedRef.current)return;
    // 첫 로드 때 이미 기록이 있던 사용자는 나중에 기록을 모두 지우더라도 다시 띄우지 않는다.
    if(records.length>0){fabHintStartedRef.current=true;setFabHintPhase('gone');return;}
    const gs=!!session?.user&&isGoogleUser(session.user);
    const inMain=session!==undefined&&(!!session||deviceMode)&&(!gs||(profileChecked&&profileComplete))&&!newUserOnboarding;
    if(!inMain)return;
    fabHintStartedRef.current=true;
    let seen=false;try{seen=!!localStorage.getItem(FAB_HINT_KEY);}catch{}
    if(seen){setFabHintPhase('gone');return;}
    try{localStorage.setItem(FAB_HINT_KEY,'1');}catch{}
    setFabHintPhase('shown');
    fabHintTimersRef.current.fade=setTimeout(()=>setFabHintPhase('fading'),3200);
    fabHintTimersRef.current.hide=setTimeout(()=>setFabHintPhase('gone'),3800);
  },[ready,splashDone,records.length,session,deviceMode,profileChecked,profileComplete,newUserOnboarding]);

  // Chat scroll
  // 채팅 단계·메시지 수·로딩/진행 문구·미리보기 초안이 바뀔 때마다 맨 아래로 부드럽게 자동 스크롤한다.
  useEffect(()=>{chatEndRef.current?.scrollIntoView?.({behavior:'smooth',block:'end'});},[chatStep,chatMessages.length,chatBusy,chatProgress,draft,batchDrafts.length,chatStartersForced]);

  // Snackbar
  useEffect(()=>{if(!snackbar)return;const t=setTimeout(()=>setSnackbar(''),4000);return()=>clearTimeout(t);},[snackbar]);

  // Save
  const saveRecord=(item:RecordItem)=>{
    const next={...item,id:item.id||crypto.randomUUID()};
    const updated=records.some(r=>r.id===next.id)?records.map(r=>r.id===next.id?next:r):[...records,next];
    setRecords(updated);
    if(isCloud){
      supabase.auth.getUser().then(({data:{user}})=>{
        if(user) upsertRecord(next,user.id).catch(()=>setSnackbar('저장 중 오류가 생겼어요.'));
      });
    } else {
      try{saveLocal(updated);}
      catch{setSnackbar('저장 공간이 부족해요.');return false;}
    }
    return true;
  };

  const saveRecordsBulk=(items:RecordItem[])=>{
    if(!items.length)return false;
    const prepared=items.map(it=>({...it,id:it.id||crypto.randomUUID()}));
    const updated=[...records,...prepared];
    setRecords(updated);
    if(isCloud){
      supabase.auth.getUser().then(({data:{user}})=>{
        if(user) Promise.all(prepared.map(it=>upsertRecord(it,user.id))).catch(()=>setSnackbar('일부 기록 저장 중 오류가 생겼어요.'));
      });
    } else {
      try{saveLocal(updated);}
      catch{setSnackbar('저장 공간이 부족해요.');return false;}
    }
    return true;
  };

  const deleteRec=(id:string)=>{
    const target=records.find(r=>r.id===id);
    const updated=records.filter(r=>r.id!==id);
    setRecords(updated);
    if(isCloud){
      deleteRecord(id).catch(()=>setSnackbar('삭제 중 오류가 생겼어요.'));
      // P1-9: 클라우드 첨부 사진도 함께 삭제
      for(const p of (target?.photos||[])){void deletePhoto(p.path||p.url).catch(()=>{});}
    } else {
      saveLocal(updated);
    }
  };

  const deleteAll=()=>{
    const targets=records;
    setRecords([]);setDeleteDialog(false);setDataManagementOpen(false);
    if(isCloud){
      for(const r of targets){for(const p of (r.photos||[])){void deletePhoto(p.path||p.url).catch(()=>{});}}
      deleteAllRecords().catch(()=>setSnackbar('삭제 중 오류가 생겼어요.'));
    } else {
      localStorage.removeItem(key);
    }
    setSnackbar('모든 기록을 삭제했어요.');
  };

  // Export / Import CSV
  const exportData=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,records},null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='healstory-backup.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setSnackbar('백업 파일을 내려받았어요.');
  };

  const exportCsv=()=>{
    // RFC 4180: 쉼표·줄바꿈·큰따옴표가 든 값도 "..."로 감싸고 내부 "는 ""로 바꾼다(UTF-8 BOM 포함).
    const csv=toCsv(records);
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='healstory-records.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setSnackbar('CSV 파일을 내려받았어요.');
  };

  const importCsv=async(file:File|null)=>{
    if(!file)return;
    const text=await file.text();
    // 따옴표 안의 줄바꿈을 한 셀로 유지하는 RFC 4180 파서 — 다중 줄 본문이 있어도 열이 밀리지 않는다.
    const rows=parseCsv(text);
    if(rows.length<2){setSnackbar('가져올 기록이 없는 CSV 파일이에요.');return;}
    const cols=rows[0].map(c=>c.trim().toLowerCase());
    const idx=(...names:string[])=>cols.findIndex(c=>names.includes(c));
    const iDate=idx('date','날짜'),iCat=idx('category','카테고리'),iTitle=idx('title','제목'),
      iHosp=idx('hospital','병원'),iBody=idx('body','내용','메모'),iCost=idx('cost','비용','금액'),iPlan=idx('planned','예정');
    const parsed:RecordItem[]=[];
    for(const rawVals of rows.slice(1)){
      const vals=rawVals.map(v=>String(v??''));
      const title=(iTitle>=0?vals[iTitle]:vals[2]||'').trim();
      if(!title)continue;
      const rawCat=(iCat>=0?vals[iCat]:vals[1]||'일상·증상').trim();
      const validCat=normalizeAiCategory(rawCat,appCatNames) as Category;
      const dateStr=(iDate>=0?vals[iDate]:vals[0]||'').trim();
      const planRaw=(iPlan>=0?vals[iPlan]:vals[6]||'').trim().toLowerCase();
      const body=iBody>=0?vals[iBody]:vals[4]||'';
      parsed.push({
        id:crypto.randomUUID(),
        date:/^\d{4}-\d{2}-\d{2}$/.test(dateStr)?dateStr:'',
        dateNote:dateStr?'':(body.includes('날짜 미확인')?'날짜 미확인':''),
        category:validCat,
        title,
        hospital:(iHosp>=0?vals[iHosp]:vals[3]||'').trim(),
        body,
        original:body||title,
        cost:(iCost>=0?vals[iCost]:vals[5]||'').trim(),
        planned:planRaw==='true'||planRaw==='1'||planRaw==='예'||planRaw==='예정',
        photos:[],
      });
    }
    if(!parsed.length){setSnackbar('올바른 형식의 기록을 찾지 못했어요.');return;}
    if(saveRecordsBulk(parsed)){
      setSnackbar(`${parsed.length}건의 기록을 가져왔어요!`);
    }
  };

  // Open chat — 저장된 대화·초안(로컬 세션)을 그대로 이어서 연다.
  // opts.fresh=true면 새 주제로 시작한다(예: 당일 예정 검사 결과 기록).
  const openChat=(date=today,opts?:{fresh?:boolean})=>{
    setChatDate(date);
    setExamContext(null);
    setPendingConsentAction(null);
    setChatStartersForced(false);
    setChatPhotos([]);setShowSource(false);setChatError('');setChatErrorDetail('');setErrorDetailOpen(false);
    setChatInput('');
    if(opts?.fresh){
      setChatStep('greeting');setDraft(null);setBatchDrafts([]);
      setChatMessages([]);setChatExtracted(null);setChatQuestion(null);setNewMedSuggestion([]);
      setHcDraft(null);setHcPartial(null);
      clearChatSession(chatSessionStorageKey);
      const mode=(hcLoaded&&isEmptyCard(healthCard)&&isCloud)?'healthcard':'record';
      setChatMode(mode);
    } else {
      // 세션이 비어 있을 때만 첫 진입 모드(건강카드가 비어 있으면 healthcard 온보딩)를 정한다.
      const hasSessionContent=chatMessages.length>0||draft!==null||batchDrafts.length>0||chatStep!=='greeting';
      if(!hasSessionContent){
        const mode=(hcLoaded&&isEmptyCard(healthCard)&&isCloud)?'healthcard':'record';
        setChatMode(mode);
      } else if(chatMode==='healthcard'&&hcLoaded&&!isEmptyCard(healthCard)){
        // 건강카드가 이미 등록됐으면 healthcard 모드로 남지 않는다.
        setChatMode('record');
      }
    }
    setChatOpen(true);
  };

  // 당일 예정 검사 기록에 결과를 기록하는 채팅 열기 — 대상 기록(r.id)에 결과를 이어서 저장한다.
  const openExamResultChat=(rec:RecordItem)=>{
    openChat(rec.date,{fresh:true});
    setChatMode('record');
    setExamContext(rec);
  };

  const closeChat=()=>{cancelMic();setChatOpen(false);setExamContext(null);setPendingConsentAction(null);setChatStartersForced(false);};

  // ── AI 없는 직접(수동) 기록 입력 (P0-1) ────────────────────────
  // AI 국외이전에 동의하지 않아도 '직접 입력하기'로 제목·날짜(미확인 허용)·카테고리·병원·비용·내용을
  // 직접 적어 saveRecord로 저장할 수 있다.
  const openManual=()=>{
    cancelMic();
    setChatOpen(false);setExamContext(null);
    setManualError('');
    setManualForm({
      title:'',
      date:homeDate||today,
      endDate:'',
      dateUnknown:false,
      dateYear:'',
      dateMonth:'',
      category:catList.find(c=>c.name==='일상·증상')?.name||catList[0]?.name||'일상·증상',
      hospital:'',cost:'',body:'',planned:false,
    });
    setManualOpen(true);
  };
  const closeManual=()=>{setManualOpen(false);setManualError('');};
  const saveManual=()=>{
    const title=manualForm.title.trim();
    if(!title){setManualError('제목을 입력해 주세요.');return;}
    const date=manualForm.dateUnknown?'':manualForm.date;
    const category=(catList.some(c=>c.name===manualForm.category)?manualForm.category:catList[0]?.name||'일상·증상') as Category;
    const item:RecordItem={
      id:crypto.randomUUID(),
      title,
      date,
      endDate:date?(normalizeEndDate(date,manualForm.endDate)||''):'',
      dateNote:manualForm.dateUnknown?partialDateNote(manualForm.dateYear,manualForm.dateMonth):'',
      category,
      hospital:manualForm.hospital.trim(),
      body:manualForm.body.trim(),
      original:'',
      cost:costValue(manualForm.cost),
      planned:!!manualForm.planned,
      photos:[],
    };
    if(saveRecord(item)){
      setManualOpen(false);setManualError('');
      setSnackbar('기록을 저장했어요!');
      if(date){
        setHomeDate(date);setCalDate(date);
        const[y,m,dayNum]=date.split('-').map(Number);
        if(y&&m&&dayNum){
          setMonth(new Date(y,m-1,1));
          const targetSun=new Date(y,m-1,dayNum);targetSun.setDate(targetSun.getDate()-targetSun.getDay());
          const curSun=new Date(today+'T12:00:00');curSun.setDate(curSun.getDate()-curSun.getDay());
          setWeekOffset(Math.round((targetSun.getTime()-curSun.getTime())/(7*86400000)));
        }
      }
    }
  };

  // 건강카드 모드 전송 — 1차 답변 뒤 '이런 내용도 등록 가능해요' 유도 질문을 한 번 거친다.
  const handleHealthCardSend=useCallback(async(text:string,opts?:{retryMessages?:ChatMessage[];consentGranted?:boolean})=>{
    const trimmed=text.trim();
    if(!trimmed||chatBusy) return;
    if(!isCloud){
      // 비로그인: 건강카드 AI 정리는 로그인 후에만 쓸 수 있다(수기 입력은 건강카드 화면에서 그대로 가능).
      setSnackbar('AI 정리는 로그인 후 이용할 수 있어요.');
      return;
    }
    if(aiConsentBlocked&&!opts?.consentGranted){
      // 흐름을 끊지 않고 채팅 화면 안 인라인 동의 카드에서 바로 동의하게 한다.
      setPendingConsentAction({kind:'healthcard',text:trimmed});
      setChatError('');
      return;
    }
    if(opts?.consentGranted){setPendingConsentAction(null);setChatError('');}
    const userMsg:ChatMessage={role:'user',content:trimmed};
    const nextMessages=[...(opts?.retryMessages??chatMessages),userMsg];
    setChatMessages(nextMessages);
    setChatInput('');setChatBusy(true);setChatError('');setChatErrorDetail('');
    try{
      const res=await extractHealthCard(nextMessages,hcPartial);
      applyUsagePayload(res.usage);
      const card:HealthCard={medications:res.medications,allergies:res.allergies,conditions:res.conditions,familyHistory:res.familyHistory,
        pastMedications:res.pastMedications||[],supplements:res.supplements||[],vaccinations:res.vaccinations||[],specialtyCards:res.specialtyCards||{}};
      if(!res.done&&res.question){
        // 1차 추출분을 보관하고 유도 질문을 이어서 보여 준다(아직 프리뷰 아님).
        // 확장 필드는 서버 응답에 있을 때만 이어 보낸다(기존 응답과 하위 호환).
        const partial:any={medications:card.medications,allergies:card.allergies,conditions:card.conditions,familyHistory:card.familyHistory};
        if(res.pastMedications)partial.pastMedications=res.pastMedications;
        if(res.supplements)partial.supplements=res.supplements;
        if(res.vaccinations)partial.vaccinations=res.vaccinations;
        if(res.specialtyCards)partial.specialtyCards=res.specialtyCards;
        setHcPartial(partial);
        setChatMessages(m=>[...m,{role:'assistant',content:res.question!}]);
      }else{
        setHcDraft(card);
        setHcPartial(null);
        setChatStep('preview');
      }
    }catch(e:any){
      if(e?.usage)applyUsagePayload(e.usage);
      const rawErr=e.message||'오류가 발생했어요.';
      setChatError(friendlyChatError(rawErr));
      setChatErrorDetail(rawErr);
    }finally{
      setChatBusy(false);
    }
  },[chatBusy,chatMessages,hcPartial,aiConsentBlocked,isCloud,applyUsagePayload]);

  // AI 응답을 현재 화면 상태(미리보기 초안/질문 말풍선/요약)로 반영한다.
  // handleSend와 '아까 보낸 기록' 백그라운드 초안 복원에서 함께 쓴다.
  const applyChatResult=useCallback((res:any,content:string,userText:string,effectiveMode:'record'|'past',photos:RecordItem['photos'])=>{
    if(res.summary){
      setChatMessages(m=>[...m,{role:'assistant',content:res.summary!}]);
      return;
    }
    if(res.items&&res.items.length>0){
      if(res.items.length===1&&!res.extracted){
        const one=res.items[0];
        const safe=guardRelativeDate(one.date||'',one.date_note||'',userText,today,effectiveMode!=='past');
        const oneCat=normalizeAiCategory(one.category,catList.map(c=>c.name)) as Category;
        const oneEnd=normalizeEndDate(safe.date,one.end_date??one.endDate)||'';
        const item:RecordItem=examContext
          ?mergeExamResult(examContext,{title:one.title,hospital:one.hospital,body:one.body,cost:one.cost,category:oneCat,date:safe.date,dateNote:safe.dateNote,end_date:oneEnd||null},content,photos)
          :{
            id:crypto.randomUUID(),date:safe.date,endDate:oneEnd,dateNote:safe.dateNote,
            category:oneCat,title:one.title||'',hospital:one.hospital||'',
            body:one.body||'',original:content,cost:costValue(one.cost),planned:one.planned??false,photos,
          };
        setDraft(item);setChatMode('record');setChatStep('preview');return;
      }
      const batch:RecordItem[]=res.items.map((it:any)=>{
        const safe=guardRelativeDate(it.date||'',it.date_note||'',userText,today);
        return {
          id:crypto.randomUUID(),
          date:safe.date,
          endDate:normalizeEndDate(safe.date,it.end_date??it.endDate)||'',
          dateNote:safe.dateNote,
          category:normalizeAiCategory(it.category,catList.map(c=>c.name)) as Category,
          title:it.title||'',
          hospital:it.hospital||'',
          body:it.body||'',
          original:content,
          cost:costValue(it.cost),
          planned:it.planned??false,
          photos:[],
        };
      });
      setBatchDrafts(batch);
      setChatMode('record');
      setChatStep('preview');
      return;
    }
    setChatExtracted(res.extracted);
    setChatQuestion(res.question);
    if(!res.question&&res.extracted&&(res.extracted.title||res.extracted.hospital||res.extracted.body||examContext)){
      // 복용약 추출분 — 신규 {name, frequency} 객체·구버전 문자열 배열 모두 호환하고, 카드에 이미 있는 약은 UI에서 숨긴다.
      const extractedMeds=parseNewMedications(res.new_medications);
      setNewMedSuggestion(extractedMeds);
      // 기록 body 에 복용약 정보가 빠져 있으면 "[복용약] ..." 줄을 함께 남긴다.
      const extractedBody=appendMedicationNote(res.extracted.body||'', extractedMeds);
      // 추출 완료 — preview 단계로
      const safe=guardRelativeDate(res.extracted.date||'',res.extracted.date_note||'',userText,today,effectiveMode!=='past');
      const extractedCat=normalizeAiCategory(res.extracted.category,catList.map(c=>c.name)) as Category;
      const extractedEnd=normalizeEndDate(safe.date,res.extracted.end_date??res.extracted.endDate)||'';
      const item:RecordItem=examContext
        ?mergeExamResult(examContext,{title:res.extracted.title,hospital:res.extracted.hospital,body:extractedBody,cost:res.extracted.cost,category:extractedCat,date:safe.date,dateNote:safe.dateNote,end_date:extractedEnd||null},content,photos)
        :{
          id:crypto.randomUUID(),
          date:safe.date,
          endDate:extractedEnd,
          dateNote:safe.dateNote,
          category:extractedCat,
          title:res.extracted.title||'',
          hospital:res.extracted.hospital||'',
          body:extractedBody,
          original:content,
          cost:costValue(res.extracted.cost),
          planned:res.extracted.planned??false,
          photos,
        };
      setDraft(item);
      // 과거 기록(past) 대화에서도 추출이 끝나면 일반 기록 미리보기로 전환한다.
      setChatMode('record');
      setChatStep('preview');
    } else if(res.question) {
      // AI가 추가 질문 중 — 메시지 목록에 AI 답변 추가
      setChatMessages(m=>[...m,{role:'assistant',content:res.question!}]);
    } else {
      // 모델이 비어 있는 JSON을 줄 때도 날짜 패턴이 2개 이상이면 일괄 추출 백업
      const raw=content.trim();
      const dateMatches=[...raw.matchAll(/(20\d{2}-\d{2}-\d{2})\s+([^\n]*?)(?=(?:\s+20\d{2}-\d{2}-\d{2})|$)/g)];
      if(dateMatches.length>=2){
        const fallbackBatch:RecordItem[]=dateMatches.map(m=>{
          const date=m[1];const rest=m[2].trim();
          const costMatch=rest.match(/([\d,]+)\s*원/);
          const cost=costMatch?costMatch[1].replaceAll(',',''):'';
          const cat:Category=/치과|스케일링|충치|교정/.test(rest)?'치과·교정':/검사|혈액|갑상선|내과|초음파/.test(rest)?'검사·치료':/산부인과|생리|여성/.test(rest)?'여성 건강':'일상·증상';
          const parts=rest.split(/\s+/);
          const hospital=parts[0]&&/(치과|병원|의원|내과|이비인후과|피부과|한의원|산부인과|정형외과|안과|소아과)$/.test(parts[0])?parts[0]:'';
          const title=(hospital?parts.slice(1).join(' '):rest).replace(/([\d,]+)\s*원/,'').trim().slice(0,32)||'진료 기록';
          return{id:crypto.randomUUID(),date,dateNote:'',category:cat,title,hospital,body:rest,original:raw,cost,planned:/예정/.test(rest),photos:[]};
        });
        setBatchDrafts(fallbackBatch);setChatStep('preview');return;
      }
      // 기간 표현("1일부터 3일까지 생리했어" 등)이면 로컬에서 기간 기록 초안을 만든다.
      const localRange=buildLocalRangeDraft(raw,today);
      if(localRange){setDraft(localRange);setChatMode('record');setChatStep('preview');return;}
      setChatMessages(m=>[...m,{role:'assistant',content:'조금 더 자세히 말씀해 주시면(예: 언제, 어느 병원, 어떤 증상/치료였는지) 바로 정리해 드릴게요!'}]);
    }
  },[examContext,today,catList]);

  // Send message → Gemini
  // fresh=true: 새 채팅방으로 시작한다(이전 대화 메시지는 보내지 않는다 — 빈 날짜 스타터에서 사용).
  const handleSend=useCallback(async(text:string,modeOverride?:'record'|'past',consentGranted=false,fresh=false)=>{
    const effectiveMode:('record'|'past')=modeOverride||(chatMode==='past'?'past':'record');
    // 비로그인: AI 채팅은 로그인 후에만 쓸 수 있다(수기 등록은 그대로 가능).
    if(!isCloud){
      setSnackbar('AI 채팅은 로그인 후 이용할 수 있어요.');
      return;
    }
    // 사진·PDF만 첨부한 상태에서 전송하면 AI가 바로 읽도록 기본 안내 문구로 보낸다.
    const hasPhotoAttachments=chatPhotos.length>0;
    const content=text.trim()||(hasPhotoAttachments?ATTACHMENT_DEFAULT_PROMPT:'');
    if(!content||chatBusy)return;
    if(aiConsentBlocked&&!consentGranted){
      // 보내려던 내용은 그대로 보관하고, 인라인 동의 카드에서 동의하면 즉시 이어서 정리한다.
      setPendingConsentAction({kind:'send',text:content,mode:effectiveMode});
      setChatError('');
      return;
    }
    if(consentGranted){setPendingConsentAction(null);setChatError('');}
    // 오늘 AI 채팅 한도 소진 시 서버를 부르지 않고 바로 안내한다(수기 등록 유도). 면제 계정(unlimited)은 해당 없음.
    if(aiUsage&&!aiUsage.unlimited&&(aiUsage.chat.remaining??1)<=0){
      setChatError(`오늘 AI 채팅 사용 한도(${aiUsage.chat.limit}회)를 다 썼어요. 내일 0시에 초기화돼요. 직접 입력으로 기록을 남겨 주세요.`);
      setChatErrorDetail('');
      return;
    }
    const userMsg:ChatMessage={role:'user',content};
    const nextMessages=[...(fresh?[]:chatMessages),userMsg];
    setChatMessages(nextMessages);
    setChatStep('greeting');
    setChatStartersForced(false);
    setDraft(null);
    setBatchDrafts([]);
    setNewMedSuggestion([]);
    setChatInput('');setChatBusy(true);setChatError('');setChatErrorDetail('');
    // 오래 걸리는 요청은 진행 문구로 미리 안내한다.
    const multiLine=content.split(/\r?\n/).filter(l=>l.trim()).length>=2;
    const progressLabel=(effectiveMode==='past'&&multiLine)
      ?'이전 기록을 하나씩 정리하고 있어요 (10~20초 정도 걸려요)'
      :(chatPhotos.length>=2?'사진을 하나씩 읽고 정리하고 있어요 (10~20초 정도 걸려요)':'');
    setChatProgress(progressLabel);
    let draftId:string|null=null;
    try{
      // /api/chat에는 현재 진행 중인 주제의 최근 6개 메시지만 보낸다(채팅이 길어져도 AI 요청이 무거워지지 않게).
      const apiMessages=sliceMessagesForChatApi(nextMessages);
      const ctx=effectiveMode==='past'
        // past 모드: 기존 기록 목록은 보내지 않고 건강카드만 — 과거 기록 추출에는 기록 요약이 필요 없다.
        ?{healthCard}
        :{
          records:records.map(r=>({date:r.date,category:r.category,title:r.title,hospital:r.hospital,body:r.body,cost:r.cost,planned:r.planned})),
          healthCard,
        };
      // 첨부 사진·PDF를 AI 분석용 inline_data(mimeType+base64)로 변환 — 이미지는 1280px JPEG, PDF는 3MB 이하만.
      let attachments:AiAttachment[]=[];
      if(hasPhotoAttachments){
        const prep=await prepareAiAttachments(chatPhotos,(p)=>chatPhotoFilesRef.current.get(p));
        attachments=prep.attachments;
        if(prep.notices.length)setSnackbar(prep.notices[0]);
      }
      // 방법 A: 로그인 사용자는 백그라운드 초안을 추적한다(앱을 닫아도 서버가 결과를 pending_chat_drafts에 남긴다).
      if(isCloud&&session?.user){draftId=createDraftId();myDraftIdRef.current=draftId;}
      const res=await sendChat(apiMessages,effectiveMode==='past'?'past':'record',ctx,attachments,draftId||undefined);
      // 이 화면에서 결과를 받았으므로 서버 초안은 닫힘 처리한다(결과는 화면·로컬 세션이 들고 있다).
      if(draftId){void updatePendingDraftStatus(draftId,'dismissed');}
      applyUsagePayload(res.usage);
      const userText=apiMessages.filter(m=>m.role==='user').map(m=>m.content).join(' ');
      applyChatResult(res,content,userText,effectiveMode,chatPhotos);
    }catch(e:any){
      if(e?.usage)applyUsagePayload(e.usage);
      // 오늘 AI 사용 한도 초과(429)는 로컬 백업으로 우회하지 않고 안내만 보여 준다.
      if(e?.code==='AI_DAILY_LIMIT'){
        const rawErr=e.message||'오늘 AI 사용 한도를 다 썼어요.';
        setChatError(friendlyChatError(rawErr));
        setChatErrorDetail(rawErr);
        return;
      }
      // Gemini 전체 서버 장애(503/429) 시 날짜형 일괄 입력·요약 로컬 백업
      const raw=text.trim();
      const dateMatches=[...raw.matchAll(/(20\d{2}-\d{2}-\d{2})\s+([^\n]*?)(?=(?:\s+20\d{2}-\d{2}-\d{2})|$)/g)];
      if(dateMatches.length>=2){
        const fallbackBatch:RecordItem[]=dateMatches.map(m=>{
          const date=m[1];
          const rest=m[2].trim();
          const costMatch=rest.match(/([\d,]+)\s*원/);
          const cost=costMatch?costMatch[1].replaceAll(',',''):'';
          const cat:Category=/치과|스케일링|충치|교정/.test(rest)?'치과·교정':/검사|혈액|갑상선|내과|초음파/.test(rest)?'검사·치료':/산부인과|생리|여성/.test(rest)?'여성 건강':'일상·증상';
          const parts=rest.split(/\s+/);
          const hospital=parts[0]&&/(치과|병원|의원|내과|이비인후과|피부과|한의원|산부인과|정형외과|안과|소아과)$/.test(parts[0])?parts[0]:'';
          const title=(hospital?parts.slice(1).join(' '):rest).replace(/([\d,]+)\s*원/,'').trim().slice(0,32)||'진료 기록';
          return{
            id:crypto.randomUUID(),date,dateNote:'',category:cat,title,hospital,body:rest,
            original:raw,cost,planned:/예정/.test(rest),photos:[],
          };
        });
        setBatchDrafts(fallbackBatch);
        setChatStep('preview');
        return;
      }
      // 간단한 기간 표현("1일부터 3일까지", "12/1~12/3" 등)이면 로컬에서 기간 기록 초안을 띄운다.
      const localRange=buildLocalRangeDraft(raw,today);
      if(localRange){setDraft(localRange);setChatStep('preview');return;}
      if(/요약|정리|모아/.test(raw)){
        if(!records.length){
          setChatMessages(m=>[...m,{role:'assistant',content:'아직 저장된 건강 기록이 없어요.'}]);
        }else{
          const lines=[...records].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,15)
            .map(r=>`• ${r.date||'날짜 미확인'} | ${r.title}${r.hospital?` (${r.hospital})`:''}${costLabel(r.cost)?` · ${costLabel(r.cost)}`:''}`);
          setChatMessages(m=>[...m,{role:'assistant',content:`저장된 기록 ${records.length}건 요약이에요:\n\n${lines.join('\n')}`}]);
        }
        return;
      }
      const rawErr=e.message||'오류가 발생했어요.';
      setChatError(friendlyChatError(rawErr));
      setChatErrorDetail(rawErr);
    }finally{
      setChatBusy(false);setChatProgress('');
    }
  },[chatMessages,chatBusy,chatPhotos,records,healthCard,chatMode,examContext,aiConsentBlocked,isCloud,session?.user?.id,aiUsage,applyUsagePayload,applyChatResult]);

  // Confirm save
  const handleConfirm=()=>{
    // 건강카드 모드
    if(chatMode==='healthcard'&&hcDraft){
      upsertHealthCard(hcDraft)
        .then(()=>{
          setHealthCard(hcDraft);setHcPartial(null);setChatOpen(false);
          setChatMessages([]);setDraft(null);setBatchDrafts([]);setNewMedSuggestion([]);
          setChatStep('greeting');setChatMode('record');setChatQuestion(null);setChatExtracted(null);
          clearChatSession(chatSessionStorageKey);
          setSnackbar('기본 건강카드를 등록했어요!');
        })
        .catch(()=>setSnackbar('저장 중 오류가 생겼어요.'));
      return;
    }
    if(!draft)return;
    // 저장 직전 한 번 더 — 복용약 빈도를 미리보기에서 바꿨거나 body 에 빠졌으면 "[복용약] ..." 줄을 반영한다.
    const withMeds=newMedSuggestion.length?{...draft,body:appendMedicationNote(draft.body,newMedSuggestion)}:draft;
    // 저장 직전 종료일을 한 번 더 정리한다 — 시작일과 같거나 앞서거나 비면 기간 없는 하루짜리 기록.
    const normalizedEnd=normalizeEndDate(withMeds.date,withMeds.endDate)||'';
    const withRange={...withMeds,endDate:normalizedEnd};
    const finalDraft=draft.date?{...withRange,dateNote:withRange.dateNote==='날짜 미확인'?'':withRange.dateNote}:withRange;
    const wasExam=!!examContext&&finalDraft.id===examContext.id;
    if(saveRecord(finalDraft)){
      const savedLabel=wasExam?'검사 결과를 기록했어요!':'기록을 저장했어요!';
      // 채팅 내역에 저장 완료 표시를 남긴다. 다음 기록 입력은 이 표시 이후의 새 주제로 가볍게 이어진다.
      setChatMessages(m=>[...m,{role:'assistant',content:`✅ ${savedLabel} 다음 기록은 새로 말씀해 주세요.`,saved:true}]);
      setDraft(null);setBatchDrafts([]);setNewMedSuggestion([]);setChatQuestion(null);setChatExtracted(null);
      setChatStep('greeting');setChatMode('record');setShowSource(false);setChatPhotos([]);
      setChatOpen(false);
      setExamContext(null);
      setSnackbar(savedLabel);
      if(finalDraft.date){
        setCalDate(finalDraft.date);setHomeDate(finalDraft.date);
        const[y,m,dayNum]=finalDraft.date.split('-').map(Number);
        setMonth(new Date(y,m-1,1));
        const targetSun=new Date(y,m-1,dayNum);
        targetSun.setDate(targetSun.getDate()-targetSun.getDay());
        const curSun=new Date(today+'T12:00:00');
        curSun.setDate(curSun.getDate()-curSun.getDay());
        setWeekOffset(Math.round((targetSun.getTime()-curSun.getTime())/(7*86400000)));
      }
    }
  };

  // Add photos
  const addPhotos=async(files:FileList|null)=>{
    if(!files)return;
    const loaded:RecordItem['photos']=[];
    const tempId=draft?.id||crypto.randomUUID();
    let pdfTooLarge=false;
    for(const f of Array.from(files)){
      const type=String(f.type||'').toLowerCase();
      const okType=['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'].includes(type)||/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name);
      if(!okType||f.size>5000000){setSnackbar('PDF·JPG·PNG·WebP·HEIC, 5MB 이하 파일만 첨부할 수 있어요.');continue;}
      const isPdfFile=type==='application/pdf'||/\.pdf$/i.test(f.name);
      // PDF는 base64 기준 3MB를 넘으면 첨부만 하고 AI 자동 읽기는 건너뛴다.
      if(isPdfFile&&estimateBase64Length(f.size)>MAX_PDF_BASE64_LENGTH)pdfTooLarge=true;
      if(isCloud){
        try{
          const uploaded=await uploadPhoto(f,tempId);
          const photo={name:f.name,url:uploaded.url,path:uploaded.path};
          chatPhotoFilesRef.current.set(photo,f);
          loaded.push(photo);
        }catch(e:any){setSnackbar('사진 업로드 실패: '+(e.message||'오류'));}
      }else{
        const url=await new Promise<string>((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.onerror=rej;r.readAsDataURL(f);});
        const photo={name:f.name,url};
        chatPhotoFilesRef.current.set(photo,f);
        loaded.push(photo);
      }
    }
    setChatPhotos(p=>[...p,...loaded]);
    if(pdfTooLarge)setSnackbar(ATTACHMENT_SKIPPED_TOO_LARGE);
  };

  // Voice input — MediaRecorder로 녹음 → 서버 /api/transcribe(Gemini)로 한국어 받아쓰기
  const finishMicRecording=async()=>{
    const recorder=mediaRecorderRef.current;
    mediaRecorderRef.current=null;
    const durationMs=micStartRef.current?Date.now()-micStartRef.current:0;
    const analyserUsed=micHasAnalyserRef.current;
    const peak=micPeakRef.current;
    micStartRef.current=0;
    stopMicMonitor();
    stopMicTracks();
    setIsListening(false);
    if(micCancelledRef.current){micCancelledRef.current=false;micChunksRef.current=[];return;}
    const chunks=micChunksRef.current;
    micChunksRef.current=[];
    const mimeType=(recorder&&recorder.mimeType)||micMimeRef.current||'audio/webm';
    let blob:Blob;
    try{blob=new Blob(chunks,{type:mimeType});}catch{blob=new Blob(chunks);}
    // 무음·짧은 녹음은 서버(Gemini)로 보내지 않는다 — 무음에서 문장을 지어내는 환각 방지.
    const tooShort=durationMs<MIC_MIN_RECORDING_MS;
    const tooSmall=blob.size<MIC_MIN_AUDIO_BYTES;
    const silentPeak=analyserUsed&&peak<MIC_PEAK_THRESHOLD;
    if(tooShort||tooSmall||silentPeak){
      setSnackbar(MIC_NO_VOICE_MESSAGE);
      return;
    }
    setIsTranscribing(true);
    try{
      const audioBase64=await blobToBase64(blob);
      const text=(await transcribeAudio(audioBase64,mimeType)).trim();
      if(isCloud)void refreshAiUsage();
      if(!text){
        setSnackbar(MIC_NO_VOICE_MESSAGE);
        return;
      }
      // 녹음 전에 적어 둔 텍스트가 있으면 공백을 두고 이어 붙인다.
      setChatInput(prev=>prev.trim()?`${prev.replace(/\s+$/,'')} ${text}`:text);
    }catch(e:any){
      if(e?.usage)applyUsagePayload(e.usage);
      const msg=String(e?.message||'');
      // 오늘 음성 인식 한도 초과·서버 안내문은 그대로, 원문 오류만 일반 문구로 바꾼다.
      setSnackbar(/음성 인식 사용 한도|음성 인식.*지연|음성 파일이 너무 커요|AI 사용량을 확인하지 못했어요/.test(msg)?msg:'음성 인식에 실패했어요. 다시 시도해 주세요.');
    }finally{
      setIsTranscribing(false);
    }
  };
  // 첫 녹음 전 1회 확인하는 마이크 사용 안내(권한·저장 범위).
  const hasSeenMicNotice=()=>{try{return localStorage.getItem('healstory.mic_notice_seen')==='1';}catch{return false;}};
  const startMicRecording=async()=>{
    const MR=(window as any).MediaRecorder;
    const md=(navigator as any).mediaDevices;
    if(!MR||!md||typeof md.getUserMedia!=='function'){
      setSnackbar('이 브라우저는 음성 입력을 지원하지 않아요.');
      return;
    }
    let stream:any=null;
    try{
      stream=await md.getUserMedia({audio:true});
      mediaStreamRef.current=stream;
      micCancelledRef.current=false;
      const picked=pickAudioMimeType(MR);
      let recorder:any;
      // 음성 품질에 충분한 낮은 비트레이트로 전송 크기를 줄이고, 청크를 주기적으로 받아 둔다.
      const opts:any={audioBitsPerSecond:MIC_AUDIO_BITS_PER_SECOND};
      if(picked)opts.mimeType=picked;
      try{recorder=new MR(stream,opts);}
      catch{
        try{recorder=picked?new MR(stream,{mimeType:picked}):new MR(stream);}
        catch{recorder=new MR(stream);}
      }
      mediaRecorderRef.current=recorder;
      micMimeRef.current=(recorder&&recorder.mimeType)||picked||'audio/webm';
      micChunksRef.current=[];
      recorder.ondataavailable=(e:any)=>{if(e&&e.data)micChunksRef.current.push(e.data);};
      recorder.onstop=()=>{void finishMicRecording();};
      recorder.onerror=()=>{
        micCancelledRef.current=true;
        mediaRecorderRef.current=null;
        stopMicMonitor();
        micStartRef.current=0;
        stopMicTracks();
        micChunksRef.current=[];
        setIsListening(false);
        setIsTranscribing(false);
        setSnackbar('음성 인식에 실패했어요. 다시 시도해 주세요.');
      };
      micStartRef.current=Date.now();
      startMicMonitor(stream);
      try{recorder.start(MIC_TIMESLICE_MS);}catch{recorder.start();}
      setIsListening(true);
    }catch(err:any){
      try{stream?.getTracks?.().forEach((t:any)=>{try{t.stop();}catch{}});}catch{}
      mediaStreamRef.current=null;
      mediaRecorderRef.current=null;
      stopMicMonitor();
      micStartRef.current=0;
      setIsListening(false);
      const name=err?.name||'';
      if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError'){
        setSnackbar('마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.');
      }else if(name==='NotFoundError'||name==='DevicesNotFoundError'){
        setSnackbar('마이크를 찾을 수 없어요. 마이크가 연결돼 있는지 확인해 주세요.');
      }else if(name==='NotReadableError'||name==='TrackStartError'){
        setSnackbar('마이크를 사용할 수 없어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.');
      }else{
        setSnackbar('마이크를 켜지 못했어요. 다시 시도해 주세요.');
      }
    }
  };
  const confirmMicNotice=()=>{
    try{localStorage.setItem('healstory.mic_notice_seen','1');}catch{}
    setMicNoticeOpen(false);
    void startMicRecording();
  };
  const handleMic=async()=>{
    if(isTranscribing)return;
    // 비로그인: 음성 입력도 AI(transcribe)라 로그인 후에만 쓸 수 있다.
    if(!isCloud){setSnackbar('음성 입력은 로그인 후 이용할 수 있어요.');return;}
    if(aiConsentBlocked){setSnackbar(AI_CONSENT_MESSAGE);return;}
    if(isListening){
      const rec=mediaRecorderRef.current;
      if(rec){
        try{rec.stop();}catch{mediaRecorderRef.current=null;stopMicMonitor();micStartRef.current=0;stopMicTracks();setIsListening(false);}
      }else{
        stopMicMonitor();micStartRef.current=0;stopMicTracks();setIsListening(false);
      }
      return;
    }
    const MR=(window as any).MediaRecorder;
    const md=(navigator as any).mediaDevices;
    if(!MR||!md||typeof md.getUserMedia!=='function'){
      setSnackbar('이 브라우저는 음성 입력을 지원하지 않아요.');
      return;
    }
    if(!hasSeenMicNotice()){setMicNoticeOpen(true);return;}
    await startMicRecording();
  };

  // Calendar helpers
  const monthDays=()=>{
    const y=month.getFullYear(),m=month.getMonth();
    const fd=new Date(y,m,1).getDay(),ld=new Date(y,m+1,0).getDate();
    const cells=Math.ceil((fd+ld)/7)*7;
    return Array.from({length:cells},(_,i)=>{
      const d=new Date(y,m,i-fd+1);
      return{date:isoDate(d),inMonth:d.getMonth()===m,day:d.getDate()};
    });
  };

  // Week helpers
  const weekSunday=(()=>{
    const d=new Date(today+'T12:00:00');
    d.setDate(d.getDate()-d.getDay()+weekOffset*7);
    return d;
  })();
  const weekDays=Array.from({length:7},(_,i)=>{
    const d=new Date(weekSunday);
    d.setDate(weekSunday.getDate()+i);
    return d;
  });
  const weekMonthLabel=weekDays[0].getMonth()===weekDays[6].getMonth()
    ?`${weekDays[0].getFullYear()}년 ${weekDays[0].getMonth()+1}월`
    :weekDays[0].getFullYear()===weekDays[6].getFullYear()
      ?`${weekDays[0].getFullYear()}년 ${weekDays[0].getMonth()+1}–${weekDays[6].getMonth()+1}월`
      :`${weekDays[0].getFullYear()}년 ${weekDays[0].getMonth()+1}월–${weekDays[6].getFullYear()}년 ${weekDays[6].getMonth()+1}월`;

  const filtRecs=calCat==='전체'?records:records.filter(r=>r.category===calCat);
  const horizon=new Date(now.getFullYear(),now.getMonth()+3,now.getDate());
  // 기간 기록은 date~endDate 모든 날에 포함된다(하루짜리는 date 하루만).
  const upcoming=records.filter(r=>r.planned&&recordEndDate(r)>=today&&r.date<=isoDate(horizon)).sort((a,b)=>a.date.localeCompare(b.date));
  const homeRecs=records.filter(r=>recordSpansDate(r,homeDate));
  const calDayRecs=filtRecs.filter(r=>recordSpansDate(r,calDate));
  // 주간 달력(홈) 기간 막대의 주 경계 — 하루가 속한 일~토 범위
  const homeWeekDates=weekDays.map(d=>isoDate(d));
  const homeWeekStart=homeWeekDates[0],homeWeekEnd=homeWeekDates[6];

  // ── 뒤로가기(Android 하드웨어 back·브라우저 뒤로) 히스토리 스택 ─────────
  // 화면 상태에서 지금 닫을 수 있는 레이어를 아래→위(먼저 열린 것→나중에 겹친 것) 순서로 모은다.
  // 뒤로가기 한 번에 맨 위 레이어 하나만 닫고, 레이어가 없으면(home) 브라우저가 하던 대로 뒤로 이동한다.
  // 레이어가 하나라도 열려 있는 동안 history sentinel 엔트리 하나를 유지한다(pushState / popstate).
  type BackLayer={key:string;close:()=>void};
  const backLayers:BackLayer[]=[];
  const gsNow=!!session?.user&&isGoogleUser(session.user);
  let renderBranch:'loading'|'reset'|'auth'|'google-loading'|'google-signup'|'onboarding'|'main'='loading';
  if(session===undefined) renderBranch='loading';
  else if(resetPasswordMode) renderBranch='reset';
  else if(!session&&!deviceMode) renderBranch='auth';
  else if(gsNow&&!profileChecked) renderBranch='google-loading';
  else if(gsNow&&!profileComplete) renderBranch='google-signup';
  else if(newUserOnboarding) renderBranch='onboarding';
  else renderBranch='main';
  if(renderBranch==='auth'){
    if(authFlow==='onboarding'){
      if(onboardIdx>0) backLayers.push({key:`onboarding:${onboardIdx}`,close:()=>setOnboardIdx(i=>Math.max(0,i-1))});
    } else if(authFlow==='login'){
      if(cameFromGuest) backLayers.push({key:'auth:login',close:()=>{void backToDeviceMode();}});
      else if(loginFromOnboardingRef.current) backLayers.push({key:'auth:login',close:()=>{loginFromOnboardingRef.current=false;setOnboardIdx(2);setAuthFlow('onboarding');}});
    } else if(authFlow==='terms'){
      backLayers.push({key:'auth:terms',close:()=>{setAuthError('');setAuthFlow('login');}});
    } else if(authFlow==='signup'){
      if(signupDone) backLayers.push({key:'auth:signup-otp',close:()=>{setSignupDone(false);setOtpInput('');setOtpError('');}});
      else backLayers.push({key:'auth:signup',close:()=>{setAuthError('');setAuthFlow('terms');}});
    } else if(authFlow==='forgot'){
      backLayers.push({key:'auth:forgot',close:()=>{setAuthError('');setForgotResult(null);setAuthPassword('');setAuthConfirm('');setAuthFlow('login');}});
    }
  } else if(renderBranch==='google-signup'){
    if(googleStep==='profile') backLayers.push({key:'google:profile',close:()=>setGoogleStep('terms')});
  } else if(renderBranch==='onboarding'){
    if(onboardIdx>0) backLayers.push({key:`onboarding:${onboardIdx}`,close:()=>setOnboardIdx(i=>Math.max(0,i-1))});
  } else if(renderBranch==='main'){
    // 5) 메인 탭 → home
    if(screen!=='home') backLayers.push({key:`tab:${screen}`,close:()=>setScreen('home')});
    // 전체 기록 오버레이 — 캘린더 탭 위, 기록 상세(detail) 아래에 놓여 뒤로가기 시 상세를 먼저 닫는다.
    if(allRecordsOpen) backLayers.push({key:'allRecords',close:()=>setAllRecordsOpen(false)});
    // 바텀시트·전체화면 오버레이(아래→위). 겹치면 실제로 위에 그려진(z-index) 쪽이 먼저 닫힌다.
    if(recordCatOpen) backLayers.push({key:`recordCat:${recordCatOpen}`,close:()=>setRecordCatOpen(null)});
    if(specialtyOpen) backLayers.push({key:'specialty',close:()=>setSpecialtyOpen(false)});
    if(undatedOpen) backLayers.push({key:'undated',close:()=>setUndatedOpen(false)});
    if(commonInfoOpen) backLayers.push({key:'commonInfo',close:()=>setCommonInfoOpen(false)});
    if(consentSettingsOpen) backLayers.push({key:'consentSettings',close:()=>setConsentSettingsOpen(false)});
    if(dataManagementOpen) backLayers.push({key:'dataManagement',close:()=>setDataManagementOpen(false)});
    if(supportOpen){
      if(supportStep!=='main') backLayers.push({key:`support:${supportStep}`,close:()=>setSupportStep('main')});
      else backLayers.push({key:'support:main',close:()=>{setSupportOpen(false);setSupportStep('main');setSupportEmail('');setSupportBody('');setSupportAgreed(false);setSupportBusy(false);setSupportFaqOpen(null);setSupportError('');}});
    }
    if(manualOpen) backLayers.push({key:'manual',close:()=>closeManual()});
    if(chatOpen) backLayers.push({key:'chat',close:()=>closeChat()});
    if(aiUsageOpen) backLayers.push({key:'aiUsage',close:()=>setAiUsageOpen(false)});
    if(micNoticeOpen) backLayers.push({key:'micNotice',close:()=>setMicNoticeOpen(false)});
    if(detail) backLayers.push({key:`detail:${detail.id}`,close:()=>setDetail(null)});
    if(detail&&detailEditing) backLayers.push({key:`detailEdit:${detail.id}`,close:()=>setDetailEditing(false)});
  }
  // 약관·정책 문서(최상위 z) — 인증·구글 가입·메인 셸 모두에서 그 위에 열린다.
  if((renderBranch==='main'||renderBranch==='auth'||renderBranch==='google-signup')&&policyDoc){
    backLayers.push({key:`policy:${policyDoc}`,close:()=>setPolicyDoc(null)});
  }
  if(renderBranch==='main'){
    // 카테고리 시트는 '추가' 모달이 시트 위에 겹친다 → 추가를 먼저 닫고 그다음 시트.
    if(showCatSheet){
      backLayers.push({key:'catSheet',close:()=>closeCatSheet()});
      if(showAddCat) backLayers.push({key:'catSheet:add',close:()=>setShowAddCat(false)});
    }
    // 1) 최상위 모달·뷰어
    if(recordDeleteConfirm) backLayers.push({key:'recordDeleteConfirm',close:()=>setRecordDeleteConfirm(null)});
    if(deleteDialog) backLayers.push({key:'deleteDialog',close:()=>setDeleteDialog(false)});
    if(migrationPrompt) backLayers.push({key:'migrationPrompt',close:()=>setMigrationPrompt(null)});
    if(photoSrc) backLayers.push({key:'photoSrc',close:()=>setPhotoSrc(null)});
    if(showSignupComplete) backLayers.push({key:'signupComplete',close:()=>setShowSignupComplete(false)});
    if(errorDetailOpen) backLayers.push({key:'errorDetail',close:()=>setErrorDetailOpen(false)});
  }
  const backLayersRef=useRef<BackLayer[]>([]);
  const backSentinelRef=useRef(false);
  const backIgnorePopRef=useRef(0);
  // 열려 있는 레이어가 있는 동안 history sentinel 엔트리 하나를 유지·동기화한다.
  useEffect(()=>{
    backLayersRef.current=backLayers;
    if(typeof window==='undefined'||!window.history||typeof window.history.pushState!=='function')return;
    const len=backLayers.length;
    let st:any=null;try{st=window.history.state;}catch{}
    const hasSentinel=!!(st&&st.__healstoryBack);
    if(len>0){
      if(!backSentinelRef.current||!hasSentinel){
        try{window.history.pushState({...(st&&typeof st==='object'?st:{}),__healstoryBack:true,depth:len},'');}catch{}
        backSentinelRef.current=true;
      }else if(st.depth!==len){
        try{window.history.replaceState({...st,__healstoryBack:true,depth:len},'');}catch{}
      }
    }else if(backSentinelRef.current){
      // UI 닫기 버튼으로 마지막 레이어가 닫혔다 → sentinel 엔트리를 소비한다(이 popstate는 무시).
      backSentinelRef.current=false;
      backIgnorePopRef.current+=1;
      try{window.history.back();}catch{backIgnorePopRef.current=Math.max(0,backIgnorePopRef.current-1);}
    }
  });
  useEffect(()=>{
    if(typeof window==='undefined'||typeof window.addEventListener!=='function')return;
    // 이전 로드에서 남은 sentinel 표시는 정리한다.
    try{if(window.history.state&&window.history.state.__healstoryBack)window.history.replaceState(null,'');}catch{}
    const onPopState=()=>{
      let st:any=null;try{st=window.history.state;}catch{}
      if(st&&st.__healstoryBack)return;
      backSentinelRef.current=false;
      if(backIgnorePopRef.current>0){backIgnorePopRef.current-=1;return;}
      const list=backLayersRef.current||[];
      if(list.length>0)list[list.length-1].close();
    };
    window.addEventListener('popstate',onPopState);
    return ()=>window.removeEventListener('popstate',onPopState);
  },[]);

  if(!ready||!splashDone)return(
    <div data-splash-view="" style={{...shell,height:'var(--app-vh)',backgroundColor:'#b5a0cf',alignItems:'center',justifyContent:'center',position:'relative',overflow:'hidden'}}>
      {/* Mascot */}
      <img src="/assets/splash_mascot.png" alt="" style={{width:190,height:176,objectFit:'cover',pointerEvents:'none',flexShrink:0}}/>
      {/* Healstory wordmark */}
      <img src="/assets/splash_logo.png" alt="Healstory" style={{width:264,height:88,objectFit:'cover',pointerEvents:'none',flexShrink:0,marginTop:-8}}/>
      {/* Tagline */}
      <p style={{width:294,textAlign:'center',fontSize:16,lineHeight:'30px',fontWeight:500,color:'rgba(255,255,255,0.72)',margin:'8px 0 0',fontFamily:'var(--font-sans)'}}>나의 건강 기록을 차분히 모으는 곳</p>
      {/* Loading hint */}
      <p style={{position:'absolute',bottom:'calc(32px + env(safe-area-inset-bottom))',left:24,right:24,textAlign:'center',fontSize:14,lineHeight:'24px',fontWeight:400,color:'rgba(255,255,255,0.5)',margin:0,fontFamily:'var(--font-sans)'}}>잠시만 기다려 주세요</p>
    </div>
  );

  // ── 방법 A: 백그라운드 초안 안내 배너 ──────────────────────
  const PendingDraftNotice=()=>{
    if(!pendingDraft)return null;
    const ready=pendingDraft.status==='ready';
    return(
      <div data-pending-draft-banner={pendingDraft.status} role="status"
        style={{padding:'12px 14px',borderRadius:16,backgroundColor:'var(--color-primary-container)',border:'1px solid var(--color-primary)',display:'flex',alignItems:'center',gap:10}}>
        <span style={{flex:1,minWidth:0,fontSize:14,lineHeight:'20px',fontWeight:500,color:'var(--color-on-primary-container)'}}>
          {ready?'아까 보내신 기록 정리가 끝났어요! 등록할까요?':'아까 보내신 기록을 정리하고 있어요. 끝나면 알려드릴게요.'}
        </span>
        {ready&&(
          <button type="button" data-pending-draft-open="" onClick={openPendingDraft}
            style={{height:40,padding:'0 14px',borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'#fff',fontSize:14,fontWeight:600,whiteSpace:'nowrap',cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>
            등록할까요?
          </button>
        )}
        <button type="button" data-pending-draft-dismiss="" aria-label="알림 닫기" onClick={dismissPendingDraft}
          style={{border:'none',background:'none',color:'var(--color-on-surface-variant)',cursor:'pointer',padding:4,display:'flex',alignItems:'center',flexShrink:0}}>
          {sym('close',18,'var(--color-on-surface-variant)')}
        </button>
      </div>
    );
  };

  // ── 빈 날짜 안내 카드(홈·캘린더 공통) ──────────────────────
  // 날짜를 골랐을 때 기록이 없으면 채팅을 강제로 열지 않고, 그 자리에서 스타터로 바로 시작한다.
  const startStarterFromDate=(date:string,chip:string)=>{
    // 항상 새 채팅방으로 시작한다 — 예전 생리·진료 대화 세션이 섞이지 않게 이전 세션은 정리하고 새로 연다.
    openChat(date,{fresh:true});
    setChatError('');setChatErrorDetail('');
    if(chip===PAST_STARTER){
      setChatMode('past');
      void handleSend('예전에 다녀온 진료를 추가로 기록하고 싶어요. 질문해줘.','past',false,true);
    }else{
      setChatMode('record');
      void handleSend(chip,'record',false,true);
    }
  };
  const EmptyDatePrompt=({date}:{date:string})=>(
    <div data-empty-date-prompt="" style={{padding:'20px 16px',borderRadius:16,backgroundColor:'var(--color-surface)',border:'1px solid var(--color-outline-variant)',display:'flex',flexDirection:'column',gap:12}}>
      <div style={{display:'flex',flexDirection:'column',gap:4}}>
        <span data-empty-date-title="" style={{fontSize:18,lineHeight:'26px',fontWeight:700,color:'var(--color-on-surface)'}}>{formatKoreanFullDate(date)}로 건강 기록할까요?</span>
        <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>기록하고 싶은 내용을 말해 보세요.</span>
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:8}}>
        {STARTERS.map(chip=>(
          <button key={chip} type="button" data-empty-starter={chip} onClick={()=>startStarterFromDate(date,chip)}
            style={{minHeight:48,width:'100%',boxSizing:'border-box' as const,display:'flex',alignItems:'center',justifyContent:'center',padding:'8px 12px',
              backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:12,
              fontSize:15,lineHeight:'22px',fontWeight:500,color:'var(--color-primary)',cursor:'pointer',fontFamily:'inherit',
              textAlign:'center',WebkitTapHighlightColor:'transparent'}}>
            {chip}
          </button>
        ))}
      </div>
    </div>
  );

  // ── Home Screen ─────────────────────────────────────────────
  const HomeScreen=()=>{
    const DOW_KOR=['일','월','화','수','목','금','토'];
    // 검사결과 기록하기 버튼은 오늘을 선택했고 당일 예정 검사 기록이 하나 이상 있을 때만 노출한다.
    const examPlannedToday=homeDate===today?homeRecs.filter(isExamPlanned):[];
    const undatedRecords=records.filter(r=>!r.date);
    return(
      <div style={scrollArea}>

        {/* 방법 A: 아까 보낸 기록 정리 완료·진행 중 안내 */}
        {pendingDraft&&<div style={{padding:'10px 16px 0'}}>{PendingDraftNotice()}</div>}

        {/* MonthNav */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',height:44,paddingLeft:16,paddingRight:16,backgroundColor:'var(--color-surface)'}}>
          <button onClick={()=>setWeekOffset(w=>w-1)} aria-label="이전 주" style={{width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'none',cursor:'pointer',color:'var(--color-on-surface-variant)',borderRadius:'50%'}}>
            {sym('chevron_left',20,'var(--color-on-surface-variant)')}
          </button>
          <span style={{fontSize:16,lineHeight:'22px',fontWeight:500,color:'var(--color-on-surface)'}}>
            {weekMonthLabel}
          </span>
          <button onClick={()=>setWeekOffset(w=>w+1)} aria-label="다음 주" style={{width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'none',cursor:'pointer',color:'var(--color-on-surface-variant)',borderRadius:'50%'}}>
            {sym('chevron_right',20,'var(--color-on-surface-variant)')}
          </button>
        </div>

        {/* DayLabels */}
        <div style={{display:'flex',backgroundColor:'var(--color-surface)',height:24}}>
          {DOW_KOR.map((d,i)=>(
            <div key={d} style={{flex:1,textAlign:'center',fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              {d}
            </div>
          ))}
        </div>

        {/* Weekly calendar */}
        <div style={{display:'flex',backgroundColor:'var(--color-surface)',height:112,overflow:'hidden'}}>
          {weekDays.map((d,i)=>{
            const dateISO=isoDate(d);
            const isToday=dateISO===today;
            const isSelected=dateISO===homeDate;
            const isSunday=i===0;
            const isSaturday=i===6;
            const dayRecs=records.filter(r=>recordSpansDate(r,dateISO));
            const dayRangeRecs=dayRecs.filter(isRangeRecord);
            const daySingleRecs=dayRecs.filter(r=>!isRangeRecord(r));
            const solarColor=isSelected?'var(--color-secondary)':isToday?'var(--color-primary)':isSunday?'var(--color-secondary)':isSaturday?'var(--color-category-thyroid)':'var(--color-on-surface)';
            const solarWeight=(isToday||isSelected)?700:500;
            return(
              <button key={dateISO} onClick={()=>{setHomeDate(dateISO);}}
                style={{flex:1,display:'flex',flexDirection:'column',alignItems:'stretch',border:'none',padding:0,cursor:'pointer',
                  backgroundColor:isToday&&!isSelected?'var(--color-primary-soft)':isSelected?'var(--color-secondary-container)':'transparent',
                  borderTop:isSelected?'2px solid var(--color-secondary)':isToday?'2px solid var(--color-primary)':'2px solid transparent',
                  overflow:'hidden',WebkitTapHighlightColor:'transparent'}}
              >
                {/* Solar date */}
                <div style={{display:'flex',flexDirection:'column',height:48,paddingTop:4,textAlign:'center'}}>
                  <span style={{fontSize:16,lineHeight:'24px',fontWeight:solarWeight,color:solarColor}}>{d.getDate()}</span>
                </div>
                {/* Event stack — 기간 기록은 이어지는 막대로, 하루짜리 기록은 기존 알약으로 */}
                <div style={{display:'flex',flexDirection:'column',gap:2,padding:'0 2px',overflow:'hidden'}}>
                  {dayRangeRecs.map(r=>(
                    <RangeBar key={r.id} r={r} date={dateISO} weekStart={homeWeekStart} weekEnd={homeWeekEnd} color={catColor(r.category)}
                      showLabel={dateISO===r.date||dateISO===homeWeekStart}/>
                  ))}
                  {daySingleRecs.length>0&&(
                    <div style={{display:'flex',alignItems:'center',height:24,padding:'0 4px',borderRadius:4,
                      backgroundColor:catColor(daySingleRecs[0].category),overflow:'hidden'}}>
                      <span style={{flex:1,minWidth:0,fontSize:14,lineHeight:'20px',fontWeight:500,color:'var(--color-on-primary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {daySingleRecs[0].title}
                      </span>
                    </div>
                  )}
                  {daySingleRecs.length>1&&(
                    <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',textAlign:'center'}}>
                      +{daySingleRecs.length-1}개
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* TodayHeader */}
        <div style={{height:28,overflow:'hidden',paddingLeft:16,paddingRight:16,marginTop:8}}>
          <span style={{fontSize:18,lineHeight:'26px',fontWeight:700,color:'var(--color-on-surface)',whiteSpace:'nowrap'}}>
            {formatHeaderDate(homeDate)}
          </span>
        </div>

        {/* 오늘의 기록 */}
        <div style={{paddingLeft:16,paddingRight:16,paddingTop:10,paddingBottom:8}}>
          <span style={{fontSize:14,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-muted)'}}>오늘의 기록</span>
        </div>

        {/* Card */}
        <div style={{paddingLeft:16,paddingRight:16,display:'flex',flexDirection:'column',gap:8}}>
          {homeRecs.length>0?(
            homeRecs.map(r=>(
              <Card
                key={r.id}
                state="Active"
                category={r.category||'기록'}
                date={isRangeRecord(r)?recordShortLabel(r):homeDate===today?'오늘':short(homeDate)}
                title={r.title}
                summary={r.hospital||r.body||'자세히 보기'}
                style={{width:'100%',maxWidth:'100%'}}
                onClick={()=>{setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
              />
            ))
          ):(
            <EmptyDatePrompt date={homeDate}/>
          )}
        </div>

        {/* 날짜 미확인 기록 — 날짜 없이 저장된 기록이 있으면 홈에서 바로 알려 주고 날짜를 넣게 한다 */}
        {undatedRecords.length>0&&(
          <div style={{paddingLeft:16,paddingRight:16,paddingTop:8}}>
            <button type="button" data-undated-home="" onClick={()=>{
                const ys:Record<string,string>={};const ms:Record<string,string>={};
                records.filter(r=>!r.date).forEach(r=>{const pd=parsePartialDate(r.dateNote);if(pd.year){ys[r.id]=pd.year;ms[r.id]=pd.month;}});
                setUndatedDates({});setUndatedYears(ys);setUndatedMonths(ms);setUndatedOpen(true);
              }}
              style={{width:'100%',display:'flex',alignItems:'center',gap:10,minHeight:48,padding:'10px 14px',
                borderRadius:'var(--radius-md)',border:'1px solid var(--color-outline-variant)',
                backgroundColor:'var(--color-elevated-surface)',cursor:'pointer',fontFamily:'inherit',textAlign:'left',
                WebkitTapHighlightColor:'transparent'}}>
              {sym('event_busy',20,'var(--color-primary)')}
              <span style={{flex:1,minWidth:0,fontSize:14,lineHeight:'20px',fontWeight:600,color:'var(--color-on-surface)'}}>날짜 미확인 {undatedRecords.length}건</span>
              <span style={{fontSize:13,lineHeight:'18px',color:'var(--color-primary)',fontWeight:600,whiteSpace:'nowrap'}}>날짜 정하기</span>
              {sym('chevron_right',18,'var(--color-on-surface-muted)')}
            </button>
          </div>
        )}

        {/* 당일 예정 검사 결과 기록하기 — 오늘을 선택했고 당일 검사·검진 예정 기록이 있을 때만 */}
        {examPlannedToday.length>0&&(
          <div style={{paddingLeft:16,paddingRight:16,paddingTop:8}}>
            <button data-exam-result-button="" aria-label="검사결과 기록하기"
              onClick={()=>openExamResultChat(examPlannedToday[0])}
              style={{width:'100%',height:48,display:'flex',alignItems:'center',justifyContent:'center',gap:8,
                backgroundColor:'var(--color-primary-soft)',border:'1px solid var(--color-primary)',
                borderRadius:'var(--radius-md)',fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-primary)',
                cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
              {sym('biotech',20,'var(--color-primary)')}
              검사결과 기록하기
            </button>
          </div>
        )}

        {/* SectionDivider */}
        <div style={{height:1,backgroundColor:'#f0f0f0',marginTop:16}}/>

        {/* 다가오는 일정 */}
        <div style={{paddingLeft:16,paddingRight:16,paddingTop:17,paddingBottom:4}}>
          <span style={{fontSize:14,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-muted)'}}>다가오는 일정</span>
        </div>

        {upcoming.length>0?upcoming.slice(0,3).map((r,i)=>(
          <div key={r.id}>
            {i>0&&<div style={{height:1,backgroundColor:'var(--color-outline-variant)',marginLeft:16}}/>}
            <ListItem
              title={r.title}
              subtitle={`${recordShortLabel(r)} · ${r.hospital||r.category}`}
              trailing="Arrow"
              onClick={()=>{setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
            />
          </div>
        )):(
          <div style={{padding:'16px 16px 8px'}}>
            <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>다가오는 예정 일정이 없어요</span>
          </div>
        )}
      </div>
    );
  };

  // ── Calendar Screen ─────────────────────────────────────────
  const CalendarScreen=()=>{
    const days=monthDays();
    const DOW=['일','월','화','수','목','금','토'];

    // Group into weeks
    const weeks:typeof days[]=[];
    for(let i=0;i<days.length;i+=7)weeks.push(days.slice(i,i+7));

    // Selected day label
    const selD=new Date(calDate+'T12:00:00');
    const selLabel=`${selD.getMonth()+1}월 ${selD.getDate()}일 ${DOW[selD.getDay()]}요일`;
    const isSelToday=calDate===today;

    // Calendar-scoped upcoming (filtered by category)
    const calUpcoming=records.filter(r=>
      r.planned&&recordEndDate(r)>=today&&r.date<=isoDate(horizon)&&
      (calCat==='전체'||r.category===calCat)
    ).sort((a,b)=>a.date.localeCompare(b.date));

    const symIcon=(g:string,size=24,color='var(--color-on-surface-variant)')=>(
      <span style={{fontFamily:"'Material Symbols Rounded'",fontSize:size,lineHeight:`${size}px`,fontWeight:400,fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',fontStyle:'normal',userSelect:'none' as const,color,flexShrink:0}}>{g}</span>
    );

    return(
      <div style={scrollArea}>

        {/* Category filter — 사용자가 관리하는 catList 순서 그대로 '전체' 다음에 렌더한다 */}
        <CategoryFilterBar categories={catList} selected={calCat} onSelect={setCalCat}/>

        {/* Month nav */}
        <div style={{display:'flex',alignItems:'center',height:44,padding:'0 16px',backgroundColor:'var(--color-elevated-surface)'}}>
          <button onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}
            style={{width:40,height:40,border:'none',background:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
            {symIcon('chevron_left',24)}
          </button>
          <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',gap:8}}>
            <span style={{fontSize:20,fontWeight:700,lineHeight:'28px',color:'var(--color-on-surface)'}}>
              {month.getFullYear()}년 {month.getMonth()+1}월
            </span>
            {(calDate!==today||month.getFullYear()!==now.getFullYear()||month.getMonth()!==now.getMonth())&&(
              <button onClick={()=>{setCalDate(today);setMonth(new Date(now.getFullYear(),now.getMonth(),1));}}
                style={{height:24,padding:'0 8px',borderRadius:9999,border:'1px solid var(--color-outline-variant)',background:'none',fontSize:12,fontWeight:500,color:'var(--color-primary)',cursor:'pointer',flexShrink:0}}>
                오늘
              </button>
            )}
          </div>
          <button onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}
            style={{width:40,height:40,border:'none',background:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
            {symIcon('chevron_right',24)}
          </button>
        </div>

        {/* DOW header */}
        <div style={{display:'flex',width:'100%',backgroundColor:'var(--color-elevated-surface)',height:20}}>
          {DOW.map((d,i)=>(
            <div key={d} style={{flex:1,textAlign:'center',fontSize:12,lineHeight:'20px',fontWeight:400,
              color:i===0?'var(--color-secondary)':i===6?'var(--color-category-thyroid)':'var(--color-on-surface-variant)'}}>
              {d}
            </div>
          ))}
        </div>

        {/* Calendar grid */}
        <div style={{width:'100%',backgroundColor:'var(--color-elevated-surface)'}}>
          {weeks.map((week,wi)=>{
            const weekDates=week.map(d=>d.date);
            const weekStart=weekDates[0],weekEnd=weekDates[6];
            return(
            <div key={wi} style={{display:'flex',width:'100%',borderTop:'1px solid var(--color-surface-container)',height:112}}>
              {week.map(({date,inMonth,day})=>{
                const dayRecs=filtRecs.filter(r=>recordSpansDate(r,date));
                // 기간 기록은 날짜 사이 모든 칸에 이어지는 막대로, 하루짜리 기록은 기존 알약으로 표시한다.
                const rangeRecs=dayRecs.filter(isRangeRecord);
                const singleRecs=dayRecs.filter(r=>!isRangeRecord(r));
                const isToday=date===today;
                const isSelected=date===calDate;
                const dayOfWeek=new Date(date+'T12:00:00').getDay();
                return(
                  <button key={date} data-cal-day={date} onClick={()=>{
                    setCalDate(date);
                    if(!inMonth){
                      const d=new Date(date+'T12:00:00');
                      setMonth(new Date(d.getFullYear(),d.getMonth(),1));
                    }
                    if(dayRecs.length>0){
                      setDetail(dayRecs[0]);
                      setDetailEdit({...dayRecs[0]});
                      setDetailEditing(false);
                    }
                  }}
                    style={{flex:1,display:'flex',flexDirection:'column',alignItems:'stretch',minWidth:0,border:'none',cursor:'pointer',padding:0,
                      opacity:inMonth?1:0.45,
                      backgroundColor:isToday&&!isSelected?'var(--color-primary-soft)':isSelected?'var(--color-secondary-container)':'transparent',
                      borderTop:isSelected?'2px solid var(--color-secondary)':isToday?'2px solid var(--color-primary)':'2px solid transparent',
                      overflow:'hidden',WebkitTapHighlightColor:'transparent'}}>
                    {/* Solar date */}
                    <div style={{width:'100%',height:48,paddingTop:4,display:'flex',alignItems:'center',justifyContent:'center'}}>
                      <span style={{fontSize:16,lineHeight:'24px',
                        fontWeight:(isToday||isSelected)?700:400,
                        color:isSelected?'var(--color-secondary)':isToday?'var(--color-primary)':dayOfWeek===0?'var(--color-secondary)':dayOfWeek===6?'var(--color-category-thyroid)':'var(--color-on-surface)',
                      }}>{day}</span>
                    </div>
                    {/* Event pills — 기간 기록 막대 → 하루짜리 알약 → +N개 */}
                    <div style={{width:'100%',flex:1,display:'flex',flexDirection:'column',gap:2,padding:'0 2px',overflow:'hidden'}}>
                      {rangeRecs.map(r=>(
                        <RangeBar key={r.id} r={r} date={date} weekStart={weekStart} weekEnd={weekEnd} color={catColor(r.category)}
                          showLabel={date===r.date||date===weekStart}/>
                      ))}
                      {singleRecs.length>0&&(
                        <div style={{width:'100%',minWidth:0,height:24,borderRadius:4,padding:'0 4px',display:'flex',alignItems:'center',
                          backgroundColor:catColor(singleRecs[0].category),overflow:'hidden'}}>
                          <span style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:'#fff',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1,minWidth:0}}>
                            {singleRecs[0].title}
                          </span>
                        </div>
                      )}
                      {singleRecs.length>1&&(
                        <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)',textAlign:'center'}}>
                          +{singleRecs.length-1}개
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            );
          })}
        </div>

        {/* Selected day details */}
        <div style={{padding:16,display:'flex',flexDirection:'column',gap:12}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
            <span style={{fontSize:18,fontWeight:700,lineHeight:'26px',color:'var(--color-on-surface)'}}>{selLabel}</span>
            {isSelToday&&<span style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:'var(--color-primary)'}}>오늘</span>}
          </div>
          <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
            {calCat==='전체'?'전체 카테고리':calCat} · 기록 {calDayRecs.length}개
          </span>
          {calDayRecs.length>0
            ?<>
              {calDayRecs.map(r=>(
                <button key={r.id} onClick={()=>{setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
                  style={{width:'100%',display:'flex',alignItems:'center',gap:12,padding:'14px 16px',
                    backgroundColor:'var(--color-elevated-surface)',borderRadius:12,border:'none',cursor:'pointer',
                    textAlign:'left',WebkitTapHighlightColor:'transparent'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</div>
                    <div style={{fontSize:16,fontWeight:400,lineHeight:'24px',color:catColor(r.category),overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                      {isRangeRecord(r)?`${recordShortLabel(r)} · `:''}{r.hospital||r.category}
                    </div>
                  </div>
                  {symIcon('chevron_right',20,'var(--color-outline-variant)')}
                </button>
              ))}
              <button onClick={()=>openChat(calDate)}
                style={{height:48,border:'1px solid var(--color-outline-variant)',borderRadius:9999,background:'none',
                  color:'var(--color-on-surface-variant)',fontSize:14,fontWeight:500,cursor:'pointer',fontFamily:'inherit',
                  display:'flex',alignItems:'center',justifyContent:'center',gap:4,WebkitTapHighlightColor:'transparent'}}>
                {symIcon('add',16,'var(--color-on-surface-variant)')}
                기록 추가
              </button>
            </>
            :(<EmptyDatePrompt date={calDate}/>)
          }
        </div>

        {/* Upcoming appointments */}
        {calUpcoming.length>0&&(
          <div style={{padding:16,display:'flex',flexDirection:'column',gap:8,marginTop:1}}>
            <span style={{fontSize:18,fontWeight:700,lineHeight:'26px',color:'var(--color-on-surface)'}}>다가오는 일정</span>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              앞으로 3개월 · {calCat==='전체'?'전체 카테고리':calCat}
            </span>
            {calUpcoming.slice(0,5).map(r=>(
              <button key={r.id} onClick={()=>{setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
                style={{width:'100%',display:'flex',flexDirection:'column',gap:4,padding:'14px 16px',
                  backgroundColor:'var(--color-elevated-surface)',borderRadius:12,border:'none',cursor:'pointer',
                  textAlign:'left',WebkitTapHighlightColor:'transparent'}}>
                <span style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:catColor(r.category)}}>
                  {recordShortLabel(r)} · 예정
                </span>
                <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>{r.title}</span>
                {r.hospital&&<span style={{fontSize:16,fontWeight:400,lineHeight:'24px',color:'var(--color-on-surface-variant)'}}>{r.hospital}</span>}
              </button>
            ))}
          </div>
        )}

        {/* 최근 기록 5건 + 전체 기록 더보기 (전체/과별/미분류 오버레이) */}
        {records.length>0&&(
          <div data-cal-recent="" style={{padding:16,display:'flex',flexDirection:'column',gap:8,marginTop:1}}>
            <span style={{fontSize:18,fontWeight:700,lineHeight:'26px',color:'var(--color-on-surface)'}}>
              최근 기록
            </span>
            <span style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              전체 {records.length}건 · 최신 5건까지 보여드려요
            </span>
            {filtRecs.length>0?[...filtRecs].sort(dateSortDesc).slice(0,5).map(r=>(
              <button key={r.id} data-cal-recent-item={r.id} onClick={()=>{
                if(r.date){
                  setCalDate(r.date);
                  const[y,m]=r.date.split('-').map(Number);
                  setMonth(new Date(y,m-1,1));
                }
                setDetail(r);setDetailEdit({...r});setDetailEditing(false);
              }}
                style={{width:'100%',display:'flex',alignItems:'center',gap:12,padding:'14px 16px',
                  backgroundColor:'var(--color-elevated-surface)',borderRadius:12,border:'none',cursor:'pointer',
                  textAlign:'left',WebkitTapHighlightColor:'transparent'}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:catColor(r.category),overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                    {recordDateDisplay(r)==='날짜 미확인'?'날짜 미확인 (눌러서 날짜 입력)':recordDateDisplay(r)}{r.hospital?` · ${r.hospital}`:''}
                  </div>
                  <div style={{fontSize:16,fontWeight:500,lineHeight:'24px',color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</div>
                </div>
                {symIcon('chevron_right',20,'var(--color-outline-variant)')}
              </button>
            )):(
              <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>선택한 카테고리에는 아직 기록이 없어요</span>
            )}
            <button type="button" data-all-records-open=""
              onClick={()=>{setAllRecordsTab('all');setAllRecordsCat('전체');setAllRecordsLimit(20);setAllRecordsOpen(true);}}
              style={{width:'100%',minHeight:48,display:'flex',alignItems:'center',justifyContent:'center',gap:6,
                borderRadius:12,border:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-elevated-surface)',
                color:'var(--color-primary)',fontSize:15,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                WebkitTapHighlightColor:'transparent'}}>
              전체 기록 더보기 ({records.length}건)
              {symIcon('chevron_right',20,'var(--color-primary)')}
            </button>
          </div>
        )}

      </div>
    );
  };

  // ── 전체 기록 오버레이 (캘린더 하단 '전체 기록 더보기') ────────
  // 전체 / 과별(카테고리 칩) / 미분류(날짜 미확인·분류 없음) 필터 + 20건씩 더 보기.
  // z-index 50 · DetailOverlay(50)가 JSX 상 나중에 렌더돼 위에 뜨고, 뒤로가기 시 상세 → 전체 기록 → 캘린더 순으로 닫힌다.
  const AllRecordsOverlay=()=>{
    if(!allRecordsOpen)return null;
    const PAGE=20;
    const knownCat=(c:string)=>catList.some(x=>x.name===c);
    const isUncategorized=(r:RecordItem)=>!r.date||!r.category||!knownCat(r.category);
    const sorted=[...records].sort(dateSortDesc);
    const list=allRecordsTab==='undated'
      ?sorted.filter(isUncategorized)
      :allRecordsTab==='category'
        ?(allRecordsCat==='전체'?sorted:sorted.filter(r=>r.category===allRecordsCat))
        :sorted;
    const shown=list.slice(0,allRecordsLimit);
    const remaining=list.length-shown.length;
    const uncatCount=sorted.filter(isUncategorized).length;
    const tabs:[typeof allRecordsTab,string,number][]=[
      ['all','전체',records.length],
      ['category','과별',records.length],
      ['undated','미분류',uncatCount],
    ];
    const catChips=['전체',...catList.filter(c=>records.some(r=>r.category===c.name)).map(c=>c.name)];
    return(
      <div data-all-records-overlay="" role="dialog" aria-modal="true" aria-label="전체 기록"
        style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="전체 기록" onNavigate={()=>setAllRecordsOpen(false)} hideAction/>
        <div style={{padding:'12px 16px 0',display:'flex',flexDirection:'column',gap:10,flexShrink:0}}>
          <div role="tablist" aria-label="전체 기록 필터" style={{display:'flex',gap:8}}>
            {tabs.map(([key,label,count])=>{
              const active=allRecordsTab===key;
              return(
                <button key={key} type="button" role="tab" aria-selected={active} data-all-records-tab={key}
                  onClick={()=>{setAllRecordsTab(key);setAllRecordsCat('전체');setAllRecordsLimit(PAGE);}}
                  style={{flex:1,minWidth:0,minHeight:44,display:'flex',alignItems:'center',justifyContent:'center',gap:4,padding:'0 8px',
                    borderRadius:9999,border:`1px solid ${active?'var(--color-primary)':'var(--color-outline-variant)'}`,
                    backgroundColor:active?'var(--color-primary)':'var(--color-elevated-surface)',
                    color:active?'#fff':'var(--color-on-surface)',fontSize:15,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                    whiteSpace:'nowrap',WebkitTapHighlightColor:'transparent'}}>
                  {label}
                  <span data-all-records-tab-count={count} style={{fontSize:12,fontWeight:500,opacity:active?0.9:0.7}}>{count}</span>
                </button>
              );
            })}
          </div>
          {allRecordsTab==='category'&&(
            <div data-all-records-cats="" style={{display:'flex',flexWrap:'wrap',gap:6}}>
              {catChips.map(name=>{
                const active=allRecordsCat===name;
                return(
                  <button key={name} type="button" data-all-records-cat={name} aria-pressed={active}
                    onClick={()=>{setAllRecordsCat(name);setAllRecordsLimit(PAGE);}}
                    style={{minHeight:36,padding:'0 12px',borderRadius:9999,
                      border:`1px solid ${active?'var(--color-primary)':'var(--color-outline-variant)'}`,
                      backgroundColor:active?'var(--color-primary-container)':'var(--color-elevated-surface)',
                      color:active?'var(--color-primary)':'var(--color-on-surface-variant)',fontSize:13,fontWeight:600,
                      cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap',WebkitTapHighlightColor:'transparent'}}>
                    {name}
                  </button>
                );
              })}
            </div>
          )}
          {allRecordsTab==='undated'&&(
            <span style={{fontSize:13,lineHeight:'18px',color:'var(--color-on-surface-variant)'}}>날짜가 미확인이거나 분류되지 않은 기록이에요</span>
          )}
          <span data-all-records-count="" style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
            {allRecordsTab==='category'&&allRecordsCat!=='전체'?`${allRecordsCat} · `:''}{list.length}건{list.length>0?` · ${shown.length}건 표시 중`:''}
          </span>
        </div>
        <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'12px 16px calc(24px + env(safe-area-inset-bottom))',display:'flex',flexDirection:'column',gap:8}}>
          {shown.length>0?shown.map(r=>{
            const catKnown=!!r.category&&knownCat(r.category);
            return(
              <button key={r.id} type="button" data-all-records-item={r.id}
                onClick={()=>{
                  if(r.date){
                    setCalDate(r.date);
                    const[y,m]=r.date.split('-').map(Number);
                    if(y&&m)setMonth(new Date(y,m-1,1));
                  }
                  setDetail(r);setDetailEdit({...r});setDetailEditing(false);
                }}
                style={{width:'100%',minHeight:56,display:'flex',alignItems:'center',gap:12,padding:'12px 14px',
                  backgroundColor:'var(--color-elevated-surface)',borderRadius:12,border:'1px solid var(--color-outline-variant)',
                  cursor:'pointer',textAlign:'left',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:14,fontWeight:500,lineHeight:'20px',color:catKnown?catColor(r.category):'var(--color-on-surface-variant)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                    {recordDateDisplay(r)}{catKnown?` · ${r.category}`:' · 미분류'}{r.hospital?` · ${r.hospital}`:''}
                  </div>
                  <div style={{fontSize:16,fontWeight:500,lineHeight:'24px',color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</div>
                </div>
                {sym('chevron_right',20,'var(--color-outline-variant)')}
              </button>
            );
          }):(
            <div style={{padding:'24px 0',textAlign:'center',fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
              {allRecordsTab==='undated'?'미분류 기록이 없어요':'아직 기록이 없어요'}
            </div>
          )}
          {remaining>0&&(
            <button type="button" data-all-records-more="" onClick={()=>setAllRecordsLimit(l=>l+PAGE)}
              style={{width:'100%',minHeight:48,display:'flex',alignItems:'center',justifyContent:'center',gap:6,
                borderRadius:12,border:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-elevated-surface)',
                color:'var(--color-primary)',fontSize:15,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                WebkitTapHighlightColor:'transparent'}}>
              더 보기 (남은 {remaining}건)
            </button>
          )}
        </div>
      </div>
    );
  };

  // ── Health Card Screen ──────────────────────────────────────
  // Figma: 169:3788 (내과), 169:3859 (산부인과), 169:4062 (empty)
  const visitNote=(text:string)=>(
    <div style={{backgroundColor:'var(--color-primary-container)',borderRadius:'var(--radius-lg)',padding:16,display:'flex',flexDirection:'column',gap:8}}>
      <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>이번 진료에서 말할 내용</span>
      <span style={{fontSize:16,fontWeight:400,lineHeight:'24px',color:'var(--color-on-surface)'}}>{text}</span>
    </div>
  );
  const upcomingCard=(date:string,place:string)=>(
    <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',padding:16,display:'flex',flexDirection:'column',gap:8}}>
      <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>다가오는 진료</span>
      <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>{date} {place} 진료 예정</span>
      <span style={{fontSize:14,fontWeight:400,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>예정 일정 · 다녀온 기록과 구분해요.</span>
    </div>
  );
  const hcFooter=(
    <div>
      <div style={{fontSize:14,fontWeight:400,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>기록 기준 2026. 10. 10.</div>
      <div style={{fontSize:14,fontWeight:400,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>내가 작성한 진료 준비용 요약이에요.</div>
    </div>
  );

  const HealthCardScreen=()=>{
    const hasBasicCard=!isEmptyCard(healthCard);
    if(records.length===0&&!hasBasicCard){
      return(
        <div style={{flex:1,display:'flex',flexDirection:'column'}}>
          <div style={{flex:1,overflowY:'auto',paddingBottom:160}}>
            <div style={{padding:'16px 16px 48px',display:'flex',flexDirection:'column',gap:24}}>
              <h2 style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)',margin:0}}>처음부터 전부 기억하지 않아도 돼요</h2>
              <p style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)',margin:0}}>지금 먹는 약이나 최근 병원에 다녀온 일부터 적어 보세요. 쌓인 기록으로 진료 때 설명할 건강카드를 준비할 수 있어요.</p>
              <button onClick={()=>openChat()}
                style={{height:48,border:'1px solid var(--color-primary)',borderRadius:9999,background:'none',color:'var(--color-primary)',fontSize:16,fontWeight:500,cursor:'pointer',fontFamily:'inherit'}}>
                첫 건강 기록 남기기
              </button>
              <p style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)',margin:0}}>아직 기록이 없어요.<br/>질환이나 복용약이 없다는 뜻은 아니에요.</p>
              {!session&&!guestHcBannerDismissed&&(
                <div style={{display:'flex',alignItems:'center',gap:10,padding:'12px 14px',borderRadius:12,backgroundColor:'var(--color-primary-container)'}}>
                  <span style={{flex:1,fontSize:14,lineHeight:'20px',color:'var(--color-on-surface)'}}>로그인하면 기록을 안전하게 저장할 수 있어요</span>
                  <button onClick={goToLogin}
                    style={{border:'none',background:'none',color:'var(--color-primary)',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit',padding:'4px 6px',flexShrink:0}}>
                    로그인
                  </button>
                  <button onClick={()=>{localStorage.setItem('healstory.guest_hc_banner_dismissed','1');setGuestHcBannerDismissed(true);}}
                    aria-label="닫기"
                    style={{border:'none',background:'none',color:'var(--color-on-surface-variant)',cursor:'pointer',padding:2,display:'flex',alignItems:'center',flexShrink:0}}>
                    {sym('close',18,'var(--color-on-surface-variant)')}
                  </button>
                </div>
              )}
              <MedicalDisclaimerNote kind="healthcard" style={{paddingTop:4}}/>
            </div>
          </div>
        </div>
      );
    }
    const hcGroups:[string,string,string[]][]=[
      ['medication','현재 복용 중인 약',healthCard.medications||[]],
      ['warning','알레르기',healthCard.allergies||[]],
      ['clinical_notes','기록한 증상·부작용',healthCard.conditions||[]],
      ['family_restroom','가족력',healthCard.familyHistory||[]],
    ];
    // 기본 건강카드 확장 — 과거 장기복용 약 · 자주 먹는 영양제 · 예방접종 이력
    const hcExtGroups:[string,string,string[]][]=[
      ['history','과거 장기복용 약',healthCard.pastMedications||[]],
      ['nutrition','자주 먹는 영양제',healthCard.supplements||[]],
      ['vaccines','예방접종 이력',healthCard.vaccinations||[]],
    ];
    const hasHcExt=hcExtGroups.some(([, ,items])=>items.length>0);
    const specialtyCards=normalizeSpecialtyCards(healthCard.specialtyCards);
    const specialtyEntries=Object.entries(specialtyCards);
    // 항목 칩 렌더 — 알레르기 태그·복용약 빈도 배지를 유지하고 나머지는 일반 칩으로 보여준다.
    const renderHcChips=(label:string,items:string[])=>(
      <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
        {items.map((it,ii)=>{
          const parsed=label==='알레르기'?parseAllergyEntry(it):null;
          const med=label==='현재 복용 중인 약'?parseMedicationEntry(it):null;
          if(med){
            const isRoutine=med.tag==='routine';
            return (
              <span key={ii} data-med-chip={med.tag||'none'} style={{display:'inline-flex',alignItems:'center',gap:6,padding:med.tag?'4px 12px 4px 4px':'6px 12px',borderRadius:9999,backgroundColor:'var(--color-primary-container)',color:'var(--color-primary)',fontSize:14,fontWeight:500}}>
                {med.label&&<span data-med-badge={med.tag} style={{padding:'2px 8px',borderRadius:9999,fontSize:12,lineHeight:'18px',fontWeight:700,backgroundColor:isRoutine?'var(--color-primary)':'var(--color-surface-container)',color:isRoutine?'#fff':'var(--color-on-surface-variant)',border:isRoutine?'none':'1px solid var(--color-outline-variant)'}}>[{med.label}]</span>}
                {med.name}
              </span>
            );
          }
          return (
            <span key={ii} style={{padding:'6px 12px',borderRadius:9999,backgroundColor:'var(--color-primary-container)',color:'var(--color-primary)',fontSize:14,fontWeight:500}}>
              {parsed?.tag&&<span style={{fontWeight:700,marginRight:4}}>[{parsed.tag}]</span>}{parsed?.tag?parsed.name:it}
            </span>
          );
        })}
      </div>
    );
    // 내 진료 기록 — 일자 나열 대신 카테고리(진료과)별로 묶고, 각 그룹 안은 최신순으로 보여준다.
    const hcRecordGroups=(()=>{
      const sorted=[...records].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
      const map=new Map<string,RecordItem[]>();
      for(const r of sorted){const cat=r.category||'기타'; if(!map.has(cat))map.set(cat,[]); map.get(cat)!.push(r);}
      return [...map.entries()].map(([category,items])=>({category,items,latest:items[0]?.date||''}))
        .sort((a,b)=>b.latest.localeCompare(a.latest)||a.category.localeCompare(b.category));
    })();
    const hcCatColor=(cat:string)=>catColor(cat);
    return(
      <div style={{flex:1,display:'flex',flexDirection:'column',overflow:'hidden'}}>
        <div style={{flex:1,overflowY:'auto',paddingBottom:160}}>
          <div style={{display:'flex',flexDirection:'column',gap:16,padding:'16px 16px 32px'}}>
            {/* ── 1단계: 기본 건강카드 (기존 4항목 + 과거 복용약·영양제·예방접종) ───────────── */}
            <div style={hcCard} data-hc-section="basic">
              <HcHeader glyph="id_card" section="기본 건강카드" status={hasBasicCard?'등록됨':'미등록'} tone={hasBasicCard?'success':'neutral'}/>
              {hasBasicCard?(
                <div style={{display:'flex',flexDirection:'column',gap:12}}>
                  {hcGroups.map(([glyph,label,items],gi)=>(
                    <div key={label}>
                      {gi>0&&<div style={{height:1,backgroundColor:'var(--color-surface-variant)',marginBottom:12}}/>}
                      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:8}}>
                        {sym(glyph,18,'var(--color-on-surface-variant)')}
                        <span style={{fontSize:14,fontWeight:500,color:'var(--color-on-surface-variant)'}}>{label}</span>
                      </div>
                      {items.length>0?renderHcChips(label,items):(
                        <span style={{fontSize:14,color:'var(--color-on-surface-muted)'}}>등록된 항목 없음</span>
                      )}
                    </div>
                  ))}
                  {hasHcExt?(
                    <div data-hc-ext="" style={{display:'flex',flexDirection:'column',gap:12}}>
                      <div style={{height:1,backgroundColor:'var(--color-surface-variant)'}}/>
                      {hcExtGroups.filter(([, ,items])=>items.length>0).map(([glyph,label,items])=>(
                        <div key={label}>
                          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:8}}>
                            {sym(glyph,18,'var(--color-on-surface-variant)')}
                            <span style={{fontSize:14,fontWeight:500,color:'var(--color-on-surface-variant)'}}>{label}</span>
                          </div>
                          {renderHcChips(label,items)}
                        </div>
                      ))}
                      {hcExtGroups.some(([, ,items])=>items.length===0)&&(
                        <button type="button" data-hc-ext-more="" onClick={()=>setCommonInfoOpen(true)}
                          style={{alignSelf:'flex-start',minHeight:36,padding:'0 12px',borderRadius:9999,border:'1px dashed var(--color-outline-variant)',background:'none',color:'var(--color-primary)',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                          + 과거 복용약·영양제·예방접종 더 추가
                        </button>
                      )}
                    </div>
                  ):(
                    <button type="button" data-hc-ext-empty="" onClick={()=>setCommonInfoOpen(true)}
                      style={{display:'flex',alignItems:'center',justifyContent:'center',gap:6,minHeight:44,padding:'8px 12px',borderRadius:12,border:'1px dashed var(--color-outline-variant)',background:'none',color:'var(--color-on-surface-variant)',fontSize:14,lineHeight:'20px',fontWeight:500,cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                      {sym('add',18,'var(--color-primary)')}
                      과거 장기복용 약 · 영양제 · 예방접종 이력 추가
                    </button>
                  )}
                </div>
              ):(
                <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
                  아직 등록된 기본 건강카드가 없어요. 복용 중인 약, 알레르기, 기록한 증상·부작용, 가족력을 추가해 보세요.
                </span>
              )}
              <HcDivider/>
              <HcBtn label={hasBasicCard?'기본 건강 정보 수정하기':'기본 건강 정보 입력하기'} onClick={()=>setCommonInfoOpen(true)}/>
            </div>

            {/* ── 2단계: 과별 건강카드 (과별로 늘 알려 둘 상시 이력) ─────────── */}
            <div style={hcCard} data-hc-section="specialty">
              <HcHeader glyph="medical_services" section="과별 건강카드" status={specialtyEntries.length?`${specialtyEntries.length}개 과`:'미등록'} tone={specialtyEntries.length?'primary':'neutral'}/>
              {specialtyEntries.length>0?(
                <div style={{display:'flex',flexDirection:'column',gap:12}}>
                  {specialtyEntries.map(([name,items],si)=>(
                    <div key={name} data-specialty-card={name} style={{display:'flex',flexDirection:'column',gap:8}}>
                      {si>0&&<div style={{height:1,backgroundColor:'var(--color-surface-variant)',marginBottom:4}}/>}
                      <div style={{display:'flex',alignItems:'center',gap:8}}>
                        <span aria-hidden="true" style={{display:'inline-block',width:10,height:10,borderRadius:'50%',backgroundColor:hcCatColor(name),flexShrink:0}}/>
                        <span style={{flex:1,minWidth:0,fontSize:15,lineHeight:'22px',fontWeight:600,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{name}</span>
                        <button type="button" data-specialty-edit={name} aria-label={`${name} 과별 건강카드 편집`} onClick={()=>openSpecialtySheet(name)}
                          style={{minHeight:36,padding:'0 12px',borderRadius:9999,border:'1px solid var(--color-outline-variant)',background:'var(--color-surface)',color:'var(--color-primary)',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',flexShrink:0,WebkitTapHighlightColor:'transparent'}}>
                          편집
                        </button>
                      </div>
                      <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
                        {items.map((it,ii)=>(
                          <span key={ii} data-specialty-chip-item="" style={{padding:'6px 12px',borderRadius:9999,backgroundColor:'var(--color-surface-container)',color:'var(--color-on-surface)',fontSize:14,fontWeight:500}}>{it}</span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ):(
                <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
                  치과(임플란트·교정·사랑니), 여성 건강(가다실·피임약)처럼 진료과마다 늘 알려 둘 이력을 모아 둬요.
                </span>
              )}
              <HcDivider/>
              <HcBtn label={specialtyEntries.length?'+ 과별 카드 추가·편집':'+ 과별 카드 추가하기'} onClick={()=>openSpecialtySheet('')}/>
            </div>

            {/* ── 3단계: 내 진료 기록 (과별 요약 행 → 클릭 시 연도·월별 팝업) ─────────── */}
            <div style={hcCard} data-hc-section="records">
              <HcHeader glyph="timeline" section="내 진료 기록" status={`기록 ${records.length}건`} hi={records.length>0}/>
              {records.length>0?(
                <div data-record-groups="" style={{display:'flex',flexDirection:'column'}}>
                  {hcRecordGroups.map((g,i)=>(
                    <button key={g.category} type="button" data-record-group={g.category}
                      onClick={()=>setRecordCatOpen(g.category)}
                      aria-label={`${g.category} 진료 기록 ${g.items.length}건 보기`}
                      style={{width:'100%',minHeight:48,display:'flex',alignItems:'center',gap:10,padding:'12px 0',
                        background:'none',border:'none',borderTop:i>0?'1px solid var(--color-surface-variant)':'none',
                        cursor:'pointer',textAlign:'left',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                      <span aria-hidden="true" data-record-group-dot style={{display:'inline-block',width:10,height:10,borderRadius:'50%',backgroundColor:hcCatColor(g.category),flexShrink:0}}/>
                      <span style={{flex:1,minWidth:0,fontSize:16,lineHeight:'24px',fontWeight:600,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{g.category}</span>
                      <span data-record-group-count={g.items.length} style={{fontSize:14,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-variant)',whiteSpace:'nowrap'}}>{g.items.length}건</span>
                      {sym('chevron_right',20,'var(--color-outline-variant)')}
                    </button>
                  ))}
                </div>
              ):(
                <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
                  아직 등록된 진료 기록이 없어요. 아래 + 버튼으로 첫 기록을 남겨 보세요.
                </span>
              )}
            </div>

            {!session&&!guestHcBannerDismissed&&(
              <div style={{display:'flex',alignItems:'center',gap:10,padding:'12px 14px',borderRadius:12,backgroundColor:'var(--color-primary-container)'}}>
                <span style={{flex:1,fontSize:14,lineHeight:'20px',color:'var(--color-on-surface)'}}>로그인하면 기록을 안전하게 저장할 수 있어요</span>
                <button onClick={goToLogin}
                  style={{border:'none',background:'none',color:'var(--color-primary)',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit',padding:'4px 6px',flexShrink:0}}>
                  로그인
                </button>
                <button onClick={()=>{localStorage.setItem('healstory.guest_hc_banner_dismissed','1');setGuestHcBannerDismissed(true);}}
                  aria-label="닫기"
                  style={{border:'none',background:'none',color:'var(--color-on-surface-variant)',cursor:'pointer',padding:2,display:'flex',alignItems:'center',flexShrink:0}}>
                  {sym('close',18,'var(--color-on-surface-variant)')}
                </button>
              </div>
            )}
            <MedicalDisclaimerNote kind="healthcard" style={{paddingTop:4}}/>
          </div>
        </div>
      </div>
    );
  };

  // ── 과별 진료 기록 팝업(연도·월별 그룹, 최신순) ────────────────
  // z-index 45: 기록 상세(DetailOverlay, z 50)가 위에 열려도 팝업이 아래에 남아 뒤로가기 시 돌아온다.
  const RecordGroupSheet=()=>{
    if(!recordCatOpen)return null;
    const cat=recordCatOpen;
    const items=records.filter(r=>(r.category||'기타')===cat);
    const isDated=(d:string)=>/^\d{4}-\d{1,2}/.test(d||'');
    const sorted=[...items].sort((a,b)=>{
      const ad=isDated(a.date),bd=isDated(b.date);
      if(ad&&bd)return (b.date||'').localeCompare(a.date||'');
      if(ad!==bd)return ad?-1:1;
      return 0;
    });
    const monthMap=new Map<string,RecordItem[]>();
    for(const r of sorted){const label=recordMonthLabel(r.date);if(!monthMap.has(label))monthMap.set(label,[]);monthMap.get(label)!.push(r);}
    const monthGroups=[...monthMap.entries()];
    return(
      <div data-record-sheet-root style={{position:'fixed',inset:0,zIndex:45,display:'flex',justifyContent:'center',alignItems:'flex-end'}}>
        <div data-record-sheet-scrim onClick={()=>setRecordCatOpen(null)} style={{position:'absolute',inset:0,backgroundColor:'rgba(0,0,0,0.4)'}}/>
        <div data-record-sheet={cat} role="dialog" aria-modal="true" aria-label={`${cat} 진료 기록`}
          style={{position:'relative',width:'100%',maxWidth:'var(--app-max-w)',boxSizing:'border-box',maxHeight:'82vh',
            backgroundColor:'var(--color-elevated-surface)',borderRadius:'24px 24px 0 0',display:'flex',flexDirection:'column',
            boxShadow:'0 8px 24px rgba(0,0,0,0.18)',paddingBottom:'env(safe-area-inset-bottom)'}}>
          <div style={{display:'flex',justifyContent:'center',padding:'12px 0 0',flexShrink:0}}>
            <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8,padding:'8px 16px 0',flexShrink:0}}>
            <span aria-hidden="true" style={{display:'inline-block',width:10,height:10,borderRadius:'50%',backgroundColor:catColor(cat),flexShrink:0}}/>
            <span style={{flex:1,minWidth:0,fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{cat}</span>
            <span data-record-sheet-count style={{flexShrink:0,padding:'4px 10px',borderRadius:9999,backgroundColor:'var(--color-primary-container)',color:'var(--color-primary)',fontSize:14,lineHeight:'20px',fontWeight:600,whiteSpace:'nowrap'}}>{items.length}건</span>
            <button type="button" onClick={()=>setRecordCatOpen(null)} aria-label="기록 팝업 닫기"
              style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
              {sym('close',24,'var(--color-on-surface-variant)')}
            </button>
          </div>
          <div style={{padding:'2px 16px 8px',fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)',flexShrink:0}}>연도·월별로 모아봤어요</div>
          <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'0 16px 24px',display:'flex',flexDirection:'column',gap:20}}>
            {monthGroups.length>0?monthGroups.map(([label,rows])=>(
              <section key={label} data-record-month-group={label} style={{display:'flex',flexDirection:'column'}}>
                <div style={{fontSize:14,lineHeight:'20px',fontWeight:600,color:'var(--color-on-surface-variant)',padding:'4px 0 6px'}}>{label}</div>
                <div style={{display:'flex',flexDirection:'column'}}>
                  {rows.map((r,i)=>(
                    <button key={r.id} type="button" data-record-item={r.id}
                      onClick={()=>{setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
                      style={{width:'100%',minHeight:48,display:'flex',alignItems:'center',gap:12,padding:'10px 0',background:'none',border:'none',
                        borderTop:i>0?'1px solid var(--color-surface-variant)':'none',cursor:'pointer',textAlign:'left',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</div>
                        <div style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
                          {r.date?recordShortLabel(r):recordDateDisplay(r)}{r.hospital?` · ${r.hospital}`:''}{r.planned?' · 예정':''}
                        </div>
                      </div>
                      {sym('chevron_right',20,'var(--color-outline-variant)')}
                    </button>
                  ))}
                </div>
              </section>
            )):(
              <div style={{padding:'12px 0',fontSize:16,lineHeight:'24px',color:'var(--color-on-surface-variant)'}}>이 과에 등록된 기록이 없어요.</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // ── 공통 건강 정보 Overlay ────────────────────────────────────
  const addHcItem=(field:HcListField)=>{
    const rawVal=hcEditInput[field].trim();
    if(!rawVal)return;
    const val=field==='allergies'?formatAllergyEntry(rawVal,hcAllergyType):rawVal;
    if(healthCard[field].includes(val)){setSnackbar('이미 있는 항목이에요.');return;}
    const updated={...healthCard,[field]:[...healthCard[field],val]};
    setHcEditInput(p=>({...p,[field]:''}));
    if(field==='allergies')setHcAllergyType('');
    setHealthCard(updated);
    setHcSaving(true);
    upsertHealthCard(updated).catch(()=>setSnackbar('저장 중 오류가 생겼어요.')).finally(()=>setHcSaving(false));
  };
  const removeHcItem=(field:HcListField,idx:number)=>{
    const updated={...healthCard,[field]:healthCard[field].filter((_:string,i:number)=>i!==idx)};
    setHealthCard(updated);
    upsertHealthCard(updated).catch(()=>setSnackbar('삭제 중 오류가 생겼어요.'));
  };
  // 수정 화면에서 추가 버튼을 누르지 않고 입력칸에 남아 있는 항목도 저장한다.
  const mergeHcPendingInputs=(card:HealthCard):HealthCard=>{
    const next:HealthCard={
      ...card,
      medications:[...card.medications],allergies:[...card.allergies],conditions:[...card.conditions],familyHistory:[...card.familyHistory],
      pastMedications:[...(card.pastMedications||[])],supplements:[...(card.supplements||[])],vaccinations:[...(card.vaccinations||[])],
      specialtyCards:normalizeSpecialtyCards(card.specialtyCards),
    };
    (['medications','allergies','conditions','familyHistory','pastMedications','supplements','vaccinations'] as const).forEach(f=>{
      const rawVal=(hcEditInput[f]||'').trim();
      if(!rawVal)return;
      const val=f==='allergies'?formatAllergyEntry(rawVal,hcAllergyType):rawVal;
      if(!next[f].includes(val))next[f]=[...next[f],val];
    });
    return next;
  };
  const saveBasicInfo=()=>{
    if(hcSaving)return;
    const updated=mergeHcPendingInputs(healthCard);
    setHealthCard(updated);
    setHcEditInput({medications:'',allergies:'',conditions:'',familyHistory:'',pastMedications:'',supplements:'',vaccinations:''});
    setHcAllergyType('');
    setHcSaving(true);
    Promise.resolve(upsertHealthCard(updated))
      .then(()=>{setCommonInfoOpen(false);setScreen('healthcard');setSnackbar('저장이 완료됐어요');})
      .catch(()=>setSnackbar('저장 중 오류가 생겼어요.'))
      .finally(()=>setHcSaving(false));
  };

  const renderHcEditSection=(field:HcListField,label:string,glyph:string,placeholder:string)=>(
    <div key={field} style={hcCard}>
      <HcHeader glyph={glyph} section={label} status={healthCard[field].length?`${healthCard[field].length}개`:'없음'}/>
      {healthCard[field].length>0&&(
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          {healthCard[field].map((item:string,i:number)=>{
            const med=field==='medications'?parseMedicationEntry(item):null;
            const isRoutine=med?.tag==='routine';
            return (
              <div key={i} style={{display:'flex',alignItems:'center',gap:8,backgroundColor:'var(--color-surface-container)',borderRadius:10,padding:'8px 12px'}}>
                {med?.label&&<span data-med-badge={med.tag} style={{flexShrink:0,padding:'2px 8px',borderRadius:9999,fontSize:12,lineHeight:'18px',fontWeight:700,backgroundColor:isRoutine?'var(--color-primary)':'var(--color-surface)',color:isRoutine?'#fff':'var(--color-on-surface-variant)',border:isRoutine?'none':'1px solid var(--color-outline-variant)'}}>[{med.label}]</span>}
                <span style={{flex:1,fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)'}}>{med?med.name:item}</span>
                <button onClick={()=>removeHcItem(field,i)}
                  aria-label={`${item} 삭제`}
                  style={{border:'none',background:'none',cursor:'pointer',padding:4,display:'flex',alignItems:'center',WebkitTapHighlightColor:'transparent'}}>
                  {sym('close',18,'var(--color-on-surface-muted)')}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {field==='allergies'&&(
        <div style={{display:'flex',flexWrap:'wrap',gap:8}} role="group" aria-label="알레르기 유형 선택">
          {ALLERGY_TYPES.map(t=>{
            const selected=hcAllergyType===t.key;
            return (
              <button key={t.key} type="button"
                aria-pressed={selected}
                onClick={()=>setHcAllergyType(prev=>prev===t.key?'':t.key)}
                style={{minHeight:44,padding:'0 14px',borderRadius:9999,cursor:'pointer',fontFamily:'inherit',fontSize:14,fontWeight:500,
                  border:selected?'1.5px solid var(--color-primary)':'1px solid var(--color-outline-variant)',
                  backgroundColor:selected?'var(--color-primary-container)':'var(--color-surface)',
                  color:selected?'var(--color-primary)':'var(--color-on-surface-variant)',
                  WebkitTapHighlightColor:'transparent'}}>
                {t.label}
              </button>
            );
          })}
        </div>
      )}
      <div style={{display:'flex',gap:8}}>
        <input
          value={hcEditInput[field]}
          onChange={e=>setHcEditInput(p=>({...p,[field]:e.target.value}))}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addHcItem(field);}}}
          placeholder={placeholder}
          style={{flex:1,height:44,padding:'0 12px',borderRadius:10,border:'1px solid var(--color-outline)',
            fontSize:15,fontFamily:'inherit',outline:'none',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)'}}
        />
        <button onClick={()=>addHcItem(field)}
          style={{height:44,padding:'0 16px',borderRadius:10,border:'none',backgroundColor:'var(--color-primary)',
            color:'white',fontSize:15,fontWeight:500,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>
          추가
        </button>
      </div>
    </div>
  );

  const CommonInfoOverlay=()=>(
    <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
      <TopAppBar type="Back" title="기본 건강 정보" onNavigate={()=>{setCommonInfoOpen(false);setScreen('healthcard');}} hideAction/>
      <div style={{flex:1,overflowY:'auto'}}>
        <div style={{display:'flex',flexDirection:'column',gap:16,padding:'16px 16px 32px'}}>
          <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>
            어느 진료과를 가더라도 의사에게 알려야 할 정보예요.
            {hcSaving&&' · 저장 중...'}
          </span>
          {renderHcEditSection('medications','현재 복용약','medication','약 이름 입력')}
          {renderHcEditSection('allergies','알레르기','warning','예: 새우, 유제품, 나이아신아마이드')}
          {renderHcEditSection('conditions','기록한 증상·부작용','clinical_notes','증상, 메모 또는 부작용 입력')}
          {renderHcEditSection('familyHistory','가족력','family_restroom','예: 부 - 고혈압, 모 - 당뇨')}
          {renderHcEditSection('pastMedications','과거 장기복용 약','history','예: 갑상선 저하증 - 씬지로이드 (2년)')}
          {renderHcEditSection('supplements','자주 먹는 영양제','nutrition','예: 유산균, 비타민D, 오메가3')}
          {renderHcEditSection('vaccinations','예방접종 이력','vaccines','예: 가다실9 접종, 독감')}
          <HcBtn label={hcSaving?'저장 중…':'저장하기'} onClick={saveBasicInfo}/>
          <MedicalDisclaimerNote kind="healthcard"/>
        </div>
      </div>
    </div>
  );

  // ── 과별 건강카드 바텀시트 (과 선택 · 항목 추가/삭제 · 저장) ─────────────
  const openSpecialtySheet=(name?:string)=>{
    const cards=normalizeSpecialtyCards(healthCard.specialtyCards);
    const next:Record<string,string[]>={};
    Object.entries(cards).forEach(([k,v])=>{next[k]=[...v];});
    const target=(name&&name.trim())||specialtySelected||Object.keys(next)[0]||'';
    setSpecialtyDraft(next);
    setSpecialtySelected(target);
    setSpecialtyInput('');
    setSpecialtyCustom('');
    setSpecialtyOpen(true);
  };

  const SpecialtyCardSheet=()=>{
    if(!specialtyOpen)return null;
    // 선택할 수 있는 과 — 이미 저장된 과 · 추천 진료과 · 사용자 카테고리(일상·증상 제외) 순
    const options:string[]=[];
    const addOption=(n:string)=>{const v=String(n||'').trim();if(v&&!options.includes(v))options.push(v);};
    Object.keys(specialtyDraft).forEach(addOption);
    SPECIALTY_HINTS.forEach(h=>addOption(h.name));
    catList.forEach(c=>{if(c.name!=='일상·증상'||specialtyDraft[c.name])addOption(c.name);});
    if(specialtySelected)addOption(specialtySelected);
    const current=specialtySelected;
    const currentItems=current?(specialtyDraft[current]||[]):[];
    const hints=specialtyHintsFor(current);
    const pickSpecialty=(name:string)=>{setSpecialtySelected(name);setSpecialtyInput('');};
    const addSpecialtyItem=(raw:string)=>{
      const val=raw.trim().replace(/\s+/g,' ');
      if(!val||!current)return;
      const list=specialtyDraft[current]||[];
      if(list.includes(val)){setSnackbar('이미 있는 항목이에요.');return;}
      setSpecialtyDraft(prev=>({...prev,[current]:[...(prev[current]||[]),val]}));
      setSpecialtyInput('');
    };
    const removeSpecialtyItem=(idx:number)=>{
      if(!current)return;
      setSpecialtyDraft(prev=>{
        const next={...prev};
        const list=(next[current]||[]).filter((_,i)=>i!==idx);
        if(list.length)next[current]=list;else delete next[current];
        return next;
      });
    };
    const addCustomSpecialty=()=>{
      const name=specialtyCustom.trim();
      if(!name)return;
      if(!options.includes(name))setSpecialtyDraft(prev=>({...prev,[name]:prev[name]||[]}));
      setSpecialtySelected(name);
      setSpecialtyCustom('');
    };
    const saveSpecialty=()=>{
      if(hcSaving)return;
      const draft:Record<string,string[]>={};
      Object.entries(specialtyDraft).forEach(([k,v])=>{draft[k]=[...v];});
      const pending=specialtyInput.trim().replace(/\s+/g,' ');
      if(current&&pending&&!(draft[current]||[]).includes(pending)){
        draft[current]=[...(draft[current]||[]),pending];
      }
      const cleaned=normalizeSpecialtyCards(draft);
      const updated:HealthCard={...healthCard,specialtyCards:cleaned};
      setHealthCard(updated);
      setSpecialtyDraft(cleaned);
      setSpecialtyInput('');
      setHcSaving(true);
      Promise.resolve(upsertHealthCard(updated))
        .then(()=>{setSpecialtyOpen(false);setSnackbar('저장이 완료됐어요');})
        .catch(()=>setSnackbar('저장 중 오류가 생겼어요.'))
        .finally(()=>setHcSaving(false));
    };
    return(
      <div data-specialty-sheet-root style={{position:'fixed',inset:0,zIndex:55,display:'flex',justifyContent:'center',alignItems:'flex-end'}}>
        <div data-specialty-scrim onClick={()=>setSpecialtyOpen(false)} style={{position:'absolute',inset:0,backgroundColor:'rgba(0,0,0,0.4)'}}/>
        <div data-specialty-sheet role="dialog" aria-modal="true" aria-label="과별 건강카드 편집"
          style={{position:'relative',width:'100%',maxWidth:'var(--app-max-w)',boxSizing:'border-box',maxHeight:'88vh',
            backgroundColor:'var(--color-elevated-surface)',borderRadius:'24px 24px 0 0',display:'flex',flexDirection:'column',
            boxShadow:'0 8px 24px rgba(0,0,0,0.18)',paddingBottom:'env(safe-area-inset-bottom)'}}>
          <div style={{display:'flex',justifyContent:'center',padding:'12px 0 0',flexShrink:0}}>
            <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8,padding:'8px 16px 0',flexShrink:0}}>
            {sym('medical_services',24,'var(--color-primary)')}
            <span style={{flex:1,fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)'}}>과별 건강카드</span>
            <button type="button" onClick={()=>setSpecialtyOpen(false)} aria-label="과별 건강카드 닫기"
              style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
              {sym('close',24,'var(--color-on-surface-variant)')}
            </button>
          </div>
          <div style={{padding:'2px 16px 8px',fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)',flexShrink:0}}>
            진료과를 고르고, 그 과에서 늘 알려 둘 이력을 적어 두세요.
          </div>
          <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'0 16px 24px',display:'flex',flexDirection:'column',gap:16}}>
            {/* 과 선택 */}
            <div style={{display:'flex',flexWrap:'wrap',gap:8}} role="group" aria-label="진료과 선택">
              {options.map(name=>{
                const selected=current===name;
                return (
                  <button key={name} type="button" data-specialty-option={name} aria-pressed={selected} onClick={()=>pickSpecialty(name)}
                    style={{minHeight:44,padding:'0 14px',borderRadius:9999,cursor:'pointer',fontFamily:'inherit',fontSize:14,fontWeight:selected?700:500,
                      border:selected?'1.5px solid var(--color-primary)':'1px solid var(--color-outline-variant)',
                      backgroundColor:selected?'var(--color-primary-container)':'var(--color-surface)',
                      color:selected?'var(--color-primary)':'var(--color-on-surface-variant)',WebkitTapHighlightColor:'transparent'}}>
                    {name}
                  </button>
                );
              })}
            </div>
            {/* 다른 과 직접 입력 */}
            <div style={{display:'flex',gap:8}}>
              <input value={specialtyCustom} onChange={e=>setSpecialtyCustom(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addCustomSpecialty();}}}
                placeholder="다른 과 직접 입력 (예: 안과)" aria-label="다른 과 직접 입력"
                style={{flex:1,height:44,padding:'0 12px',borderRadius:10,border:'1px solid var(--color-outline)',fontSize:15,fontFamily:'inherit',outline:'none',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)'}}/>
              <button type="button" onClick={addCustomSpecialty}
                style={{height:44,padding:'0 14px',borderRadius:10,border:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)',fontSize:14,fontWeight:500,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>과 추가</button>
            </div>
            {current?(
              <div data-specialty-editor={current} style={{display:'flex',flexDirection:'column',gap:12,borderTop:'1px solid var(--color-surface-variant)',paddingTop:16}}>
                <div style={{display:'flex',alignItems:'center',gap:8}}>
                  <span aria-hidden="true" style={{display:'inline-block',width:10,height:10,borderRadius:'50%',backgroundColor:catColor(current),flexShrink:0}}/>
                  <span style={{fontSize:16,lineHeight:'24px',fontWeight:700,color:'var(--color-on-surface)'}}>{current}</span>
                  <span data-specialty-count style={{marginLeft:'auto',padding:'2px 10px',borderRadius:9999,backgroundColor:'var(--color-surface-container)',color:'var(--color-on-surface-variant)',fontSize:13,fontWeight:600}}>{currentItems.length}개</span>
                </div>
                {hints.length>0&&(
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    <span style={{fontSize:13,lineHeight:'18px',color:'var(--color-on-surface-variant)'}}>추천 항목 — 누르면 바로 추가돼요</span>
                    <div style={{display:'flex',flexWrap:'wrap',gap:8}} role="group" aria-label="추천 항목">
                      {hints.map(h=>(
                        <button key={h} type="button" data-specialty-hint={h} onClick={()=>addSpecialtyItem(h)}
                          style={{minHeight:40,padding:'0 12px',borderRadius:9999,border:'1px dashed var(--color-outline-variant)',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface-variant)',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
                          + {h}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {currentItems.length>0&&(
                  <div style={{display:'flex',flexDirection:'column',gap:8}}>
                    {currentItems.map((item,i)=>(
                      <div key={i} data-specialty-draft-item={item} style={{display:'flex',alignItems:'center',gap:8,backgroundColor:'var(--color-surface-container)',borderRadius:10,padding:'8px 12px'}}>
                        <span style={{flex:1,fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)'}}>{item}</span>
                        <button type="button" onClick={()=>removeSpecialtyItem(i)} aria-label={`${item} 삭제`}
                          style={{border:'none',background:'none',cursor:'pointer',padding:4,display:'flex',alignItems:'center',WebkitTapHighlightColor:'transparent'}}>
                          {sym('close',18,'var(--color-on-surface-muted)')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{display:'flex',gap:8}}>
                  <input value={specialtyInput} onChange={e=>setSpecialtyInput(e.target.value)}
                    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addSpecialtyItem(specialtyInput);}}}
                    placeholder={hints[0]?`예: ${hints[0]}`:'상시 이력 항목 입력'} data-specialty-input aria-label={`${current} 항목 입력`}
                    style={{flex:1,height:44,padding:'0 12px',borderRadius:10,border:'1px solid var(--color-outline)',fontSize:15,fontFamily:'inherit',outline:'none',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)'}}/>
                  <button type="button" data-specialty-add onClick={()=>addSpecialtyItem(specialtyInput)}
                    style={{height:44,padding:'0 16px',borderRadius:10,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:15,fontWeight:500,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>추가</button>
                </div>
              </div>
            ):(
              <span style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)'}}>위에서 과를 하나 선택하면 항목을 추가할 수 있어요.</span>
            )}
            <HcBtn label={hcSaving?'저장 중…':'저장하기'} onClick={saveSpecialty}/>
            <MedicalDisclaimerNote kind="healthcard"/>
          </div>
        </div>
      </div>
    );
  };

  // ── Profile Screen ──────────────────────────────────────────
  // Figma: 201:3907 — bg=background, scrollable content
  const PRow=({title,subtitle,onClick,danger}:{title:string;subtitle?:string;onClick?:()=>void;danger?:boolean})=>(
    <button onClick={onClick} style={{width:'100%',display:'block',background:'none',border:'none',cursor:onClick?'pointer':'default',textAlign:'left',fontFamily:'inherit',padding:'0 8px',position:'relative'}}>
      <div style={{paddingTop:subtitle?6:13,paddingBottom:subtitle?6:13}}>
        <div style={{fontSize:16,fontWeight:500,lineHeight:'24px',color:danger?'var(--color-error)':'#25232a'}}>{title}</div>
        {subtitle&&<div style={{fontSize:13,lineHeight:'20px',color:'#635f67',marginTop:2}}>{subtitle}</div>}
      </div>
      {onClick&&<span style={{position:'absolute',right:0,top:'50%',transform:'translateY(-50%)',fontSize:22,color:'#635f67',lineHeight:1}}>›</span>}
      <div style={{height:1,backgroundColor:'#ebebeb'}}/>
    </button>
  );

  const ProfileScreen=()=>{
    const userEmail=session?.user?.email||'';
    const userMeta:any=session?.user?.user_metadata||{};
    const isCloud=!!session&&!deviceMode;
    const newRecordStorage=isCloud?'클라우드 저장':'이 기기에 저장';
    const oldRecordStorage=isCloud?'이 기기에 저장':'-';
    const displayNickname=profile?.nickname||userMeta.nickname||userMeta.full_name||userMeta.name||'';
    const displayUsername=profile?.username||userMeta.username||'';
    return(
      <div style={{...scrollArea,backgroundColor:'#ffffff'}}>
        <div style={{display:'flex',flexDirection:'column',gap:0,padding:'0 16px 32px'}}>

          {/* 프로필 요약 카드 */}
          <div style={{backgroundColor:'#f3eff8',borderRadius:20,padding:'20px 20px 20px 20px',display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginTop:16,marginBottom:16,position:'relative',overflow:'hidden'}}>
            <div style={{minWidth:0,flex:1}}>
              <div style={{fontSize:14,fontWeight:500,color:'#64576e',marginBottom:8}}>내 계정</div>
              <div style={{fontSize:23,fontWeight:700,color:'#25232a',marginBottom:session?10:16,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                {session?(displayNickname?`${displayNickname} 님`:'나의 건강 기록장'):'나의 건강 기록장'}
              </div>
              {session?(
                <div style={{display:'flex',flexDirection:'column',gap:4}}>
                  <div style={{fontSize:14,color:'#514a59'}}>아이디 <span style={{fontWeight:600,color:'#25232a',wordBreak:'break-all'}}>{displayUsername||'미설정'}</span></div>
                  <div style={{fontSize:14,color:'#514a59',wordBreak:'break-all'}}>이메일 {userEmail||'-'}</div>
                </div>
              ):(
                <div style={{fontSize:14,color:'#514a59'}}>로그인되지 않음</div>
              )}
              {!session&&(
                <button onClick={goToLogin}
                  style={{marginTop:12,height:36,padding:'0 16px',borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',
                    color:'white',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                  로그인 / 회원가입
                </button>
              )}
            </div>
            <img src="/assets/splash_mascot.png" alt="" style={{width:99,height:92,objectFit:'cover',flexShrink:0,marginLeft:12}}/>
          </div>

          {/* 저장 위치 카드 */}
          <div style={{backgroundColor:'#f7f7f7',borderRadius:16,padding:'14px 18px',display:'flex',alignItems:'stretch',marginBottom:24}}>
            <div style={{flex:1}}>
              <div style={{fontSize:13,color:'#59575d',marginBottom:6}}>새로 쓰는 기록</div>
              <div style={{fontSize:17,fontWeight:700,color:'#25232a'}}>{newRecordStorage}</div>
            </div>
            <div style={{width:1,backgroundColor:'#d8d7da',margin:'0 4px'}}/>
            <div style={{flex:1,paddingLeft:14}}>
              <div style={{fontSize:13,color:'#59575d',marginBottom:6}}>옮기지 않은 기록</div>
              <div style={{fontSize:17,fontWeight:700,color:'#25232a'}}>{oldRecordStorage}</div>
            </div>
          </div>

          {/* 아이폰 사파리 홈 화면 추가(PWA) 1줄 안내 */}
          <div data-pwa-guide="" style={{backgroundColor:'#f7f7f7',borderRadius:16,padding:'14px 18px',display:'flex',alignItems:'center',gap:10,marginTop:-12,marginBottom:24}}>
            {sym('ios_share',20,'#59575d')}
            <div style={{flex:1,minWidth:0,fontSize:14,lineHeight:'20px',color:'#59575d'}}>
              아이폰 사파리에서 <b style={{color:'#25232a'}}>공유 버튼 → 홈 화면에 추가</b>를 누르면 앱처럼 열려요.
            </div>
          </div>

          {/* 오늘 AI 사용량 — 평소엔 숫자 압박 없이 조용히 두고, 누르면 상세 시트(AiUsageSheet)로 연다.
              계정당 일일 상한(채팅 50 · 음성 50 · 건강카드 15), 매일 0시(KST) 초기화. */}
          {session&&aiUsage&&(
            <button type="button" data-ai-usage-profile="" data-ai-usage-unlimited={aiUsage.unlimited?'true':undefined}
              onClick={openAiUsage} aria-label="오늘 AI 사용량 자세히 보기"
              style={{width:'100%',boxSizing:'border-box',backgroundColor:'#f3eff8',borderRadius:16,padding:'14px 18px',display:'flex',alignItems:'center',gap:10,marginTop:-12,marginBottom:24,border:'none',cursor:'pointer',fontFamily:'inherit',textAlign:'left',WebkitTapHighlightColor:'transparent'}}>
              <span style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:2}}>
                <span style={{fontSize:16,fontWeight:700,color:'#25232a'}}>오늘 AI 사용량</span>
                <span style={{fontSize:13,lineHeight:'19px',color:'#635f67'}}>탭해서 확인</span>
              </span>
              {sym('chevron_right',22,'#7a6a9a')}
            </button>
          )}

          {/* 기록 관리 */}
          <div style={{fontSize:18,fontWeight:700,color:'#25232a',marginBottom:12}}>기록 관리</div>
          <div style={{marginBottom:24}}>
            <PRow title="기기 기록 옮기기" onClick={()=>{
              const {guestRecs,hasCard}=readGuestData();
              if(guestRecs.length===0&&!hasCard){setSnackbar('옮길 기기 기록이 없어요');return;}
              if(!isCloud){setSnackbar('로그인하면 기기 기록을 계정으로 옮길 수 있어요.');goToLogin();return;}
              void migrateGuestData();
            }}/>
            <PRow title="내 데이터 관리" onClick={()=>setDataManagementOpen(true)}/>
          </div>

          {/* 고객지원 및 정책 */}
          <div style={{fontSize:18,fontWeight:700,color:'#25232a',marginBottom:12}}>고객지원 및 정책</div>
          <div style={{marginBottom:24}}>
            <PRow title="고객센터" onClick={()=>setSupportOpen(true)}/>
            {session&&<PRow title="약관 동의 설정" onClick={()=>setConsentSettingsOpen(true)}/>}
            <PRow title="개인정보처리방침" onClick={()=>setPolicyDoc('privacy')}/>
            <PRow title="이용약관" onClick={()=>setPolicyDoc('terms')}/>
            <PRow title="오픈소스 라이선스" onClick={()=>setPolicyDoc('license')}/>
          </div>

          {/* 로그인 / 로그아웃 / 회원탈퇴 */}
          {session?(
            <div>
              <PRow title="로그아웃" onClick={async()=>{
                await supabase.auth.signOut();
                localStorage.removeItem('storage_mode');
                localStorage.removeItem(FIRST_RUN_KEY);
                loginFromOnboardingRef.current=false;
                setDeviceMode(false);
                setProfile(null);setProfileComplete(false);setProfileChecked(true);
                resetSignupForm();
                setAuthFlow('login');
              }}/>
              <PRow title="회원탈퇴" danger onClick={async()=>{
                const ok=window.confirm('탈퇴하면 계정과 클라우드에 저장된 모든 기록이 삭제돼요. 정말 탈퇴하시겠어요?');
                if(!ok)return;
                // delete_user RPC 실패 시에는 로그아웃·초기화 없이 즉시 중단하고 오류를 안내한다(P0-2).
                const {error}=await supabase.rpc('delete_user');
                if(error){setSnackbar('회원탈퇴에 실패했어요. 잠시 후 다시 시도해 주세요.');return;}
                await supabase.auth.signOut();
                setSession(null);
                setDeviceMode(false);
                setProfile(null);
                setProfileComplete(false);
                localStorage.clear();
                loginFromOnboardingRef.current=false;
                setCameFromGuest(false);setAuthNotice('');setRecords([]);
                setHealthCard(emptyHealthCard());
                setAuthFlow('onboarding');
              }}/>
            </div>
          ):(
            <div>
              <PRow title="로그인 / 회원가입" onClick={goToLogin}/>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Consent Settings Overlay (MY > 약관 동의 설정) ──────────
  // 필수 동의 4항목은 상태만 보여 주고, 선택 동의 2항목(AI 국외 이전·마케팅)은 켜고 끌 수 있다.
  // profiles 테이블과 user_metadata 를 함께 동기화한다. 레거시/부분 프로필(아이디·약관 시각 없음)은
  // 기존 행을 덮지 않도록 동의 컬럼만 upsert 한다.
  const persistConsentProfile=async(p:UserProfile):Promise<boolean>=>{
    const partial=!p.username||!p.terms_agreed_at;
    if(partial){
      writeCachedProfile(p);
      try{
        const {error}=await (supabase as any).from('profiles')
          .upsert({id:p.id,email:p.email||null,ai_transfer_agreed:p.ai_transfer_agreed,marketing_agreed:p.marketing_agreed},{onConflict:'id'});
        if(error&&!isMissingSchemaError(error))return false;
        return true;
      }catch{return true;}
    }
    try{
      const saved=await saveProfile(p);
      return !saved.error;
    }catch{return false;}
  };

  const updateConsentPreference=async(field:'ai_transfer_agreed'|'marketing_agreed',value:boolean)=>{
    const user=session?.user;
    if(!user||consentSaving)return;
    const prevProfile=profile;
    const meta:any=user.user_metadata||{};
    const base:UserProfile=profile
      ?{...profile}
      :{
        id:user.id,
        email:user.email||'',
        username:typeof meta.username==='string'?meta.username:'',
        nickname:typeof meta.nickname==='string'?meta.nickname:(meta.full_name||meta.name||''),
        terms_agreed_at:typeof meta.terms_agreed_at==='string'?meta.terms_agreed_at:null,
        sensitive_agreed_at:typeof meta.sensitive_agreed_at==='string'?meta.sensitive_agreed_at:null,
        ai_transfer_agreed:false,
        marketing_agreed:false,
      };
    const next:UserProfile={...base,[field]:value};
    // 로컬 상태를 즉시 갱신해 새로고침 없이 aiConsentBlocked 가 해제/적용되게 한다.
    setProfile(next);
    setConsentSaving(true);
    let ok=false;
    try{
      ok=await persistConsentProfile(next);
      if(ok){
        const {error}=await supabase.auth.updateUser({data:{ai_transfer_agreed:next.ai_transfer_agreed,marketing_agreed:next.marketing_agreed}});
        if(error)ok=false;
      }
    }catch{ok=false;}
    setConsentSaving(false);
    if(!ok){
      // 실패 시 이전 상태로 롤백하고 오류를 안내한다.
      setProfile(prevProfile);
      try{if(prevProfile)await persistConsentProfile(prevProfile);}catch{}
      setSnackbar('설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    setProfile(next);
    setSnackbar('설정을 저장했어요');
  };

  // 채팅 화면 안 인라인 동의 카드 — 누르는 즉시 ai_transfer_agreed: true를 저장하고
  // 보내려던 내용이 있으면 바로 AI 정리를 이어서 진행한다.
  const grantAiTransferConsent=async():Promise<boolean>=>{
    if(inlineConsentBusy)return false;
    const user=session?.user;
    if(!user){
      // 게스트: 서버 프로필 없이 로컬 상태에만 동의를 남긴다.
      try{localStorage.setItem('healstory.ai_transfer_agreed','1');}catch{}
      setGuestAiTransferAgreed(true);
      return true;
    }
    const prevProfile=profile;
    const meta:any=user.user_metadata||{};
    const base:UserProfile=profile
      ?{...profile}
      :{
        id:user.id,
        email:user.email||'',
        username:typeof meta.username==='string'?meta.username:'',
        nickname:typeof meta.nickname==='string'?meta.nickname:(meta.full_name||meta.name||''),
        terms_agreed_at:typeof meta.terms_agreed_at==='string'?meta.terms_agreed_at:null,
        sensitive_agreed_at:typeof meta.sensitive_agreed_at==='string'?meta.sensitive_agreed_at:null,
        ai_transfer_agreed:false,
        marketing_agreed:false,
      };
    const next:UserProfile={...base,ai_transfer_agreed:true};
    // 로컬 상태를 먼저 반영해 카드가 사라지고 다음 요청이 바로 진행되게 한다.
    setProfile(next);
    setInlineConsentBusy(true);
    let ok=false;
    try{
      ok=await persistConsentProfile(next);
      if(ok){
        const {error}=await supabase.auth.updateUser({data:{ai_transfer_agreed:true}});
        if(error)ok=false;
      }
    }catch{ok=false;}
    setInlineConsentBusy(false);
    if(!ok){
      setProfile(prevProfile);
      try{if(prevProfile)await persistConsentProfile(prevProfile);}catch{}
      setSnackbar('동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return false;
    }
    setProfile(next);
    return true;
  };

  const handleInlineConsent=async()=>{
    const pending=pendingConsentAction;
    const ok=await grantAiTransferConsent();
    if(!ok)return;
    if(!pending)return;
    if(pending.kind==='healthcard') void handleHealthCardSend(pending.text,{consentGranted:true});
    else void handleSend(pending.text,pending.mode,true);
  };

  const ConsentSettingsScreen=()=>{
    const aiOn=profile?.ai_transfer_agreed===true;
    const marketingOn=profile?.marketing_agreed===true;
    const requiredItems:{key:string;label:string;doc?:PolicyDocType}[]=[
      {key:'age14',label:'만 14세 이상'},
      {key:'service',label:'서비스 이용약관',doc:'terms'},
      {key:'privacy',label:'개인정보 수집·이용',doc:'privacy'},
      {key:'sensitive',label:'민감정보(건강정보) 수집·이용',doc:'sensitive'},
    ];
    const ToggleSwitch=({checked,label,testId,onTap}:{checked:boolean;label:string;testId:string;onTap:()=>void})=>(
      <button type="button" role="switch" aria-checked={checked} aria-label={label} data-consent-switch={testId}
        disabled={consentSaving} onClick={onTap}
        style={{width:56,height:48,minWidth:48,minHeight:48,padding:0,border:'none',background:'transparent',cursor:consentSaving?'default':'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,WebkitTapHighlightColor:'transparent',opacity:consentSaving?0.6:1}}>
        <span aria-hidden="true" style={{width:48,height:28,borderRadius:9999,backgroundColor:checked?'var(--color-primary)':'#c9c4d0',position:'relative',display:'block',transition:'background-color 0.15s'}}>
          <span style={{position:'absolute',top:3,left:checked?23:3,width:22,height:22,borderRadius:9999,backgroundColor:'#ffffff',boxShadow:'0 1px 3px rgba(0,0,0,0.25)',transition:'left 0.15s'}}/>
        </span>
      </button>
    );
    const ViewDocBtn=({label,doc}:{label:string;doc:PolicyDocType})=>(
      <button type="button" onClick={()=>setPolicyDoc(doc)} aria-label={`${label} 보기`}
        style={{minWidth:48,minHeight:48,padding:'0 4px',border:'none',background:'none',color:'var(--color-primary)',fontSize:13,lineHeight:'20px',fontWeight:500,cursor:'pointer',fontFamily:'inherit',textDecoration:'underline',whiteSpace:'nowrap',flexShrink:0,display:'inline-flex',alignItems:'center',justifyContent:'center',WebkitTapHighlightColor:'transparent'}}>
        보기
      </button>
    );
    return(
      <div data-consent-screen role="dialog" aria-label="약관 동의 설정"
        style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="약관 동의 설정" onNavigate={()=>setConsentSettingsOpen(false)} hideAction/>
        <div style={{flex:1,overflowY:'auto'}}>
          <div style={{display:'flex',flexDirection:'column',gap:24,padding:'16px 16px 32px'}}>

            {/* 필수 동의 4항목 */}
            <section aria-label="필수 동의" style={{display:'flex',flexDirection:'column',gap:8}}>
              <div>
                <div style={{fontSize:18,fontWeight:700,color:'#25232a'}}>필수 동의</div>
                <div style={{fontSize:13,lineHeight:'20px',color:'var(--color-on-surface-variant)',marginTop:4}}>서비스 이용을 위해 꼭 필요한 항목이에요.</div>
              </div>
              <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline-variant)',padding:'4px 12px'}}>
                {requiredItems.map((it,i)=>(
                  <div key={it.key} data-consent-required={it.key}
                    style={{display:'flex',alignItems:'center',gap:8,minHeight:56,padding:'8px 0',borderTop:i===0?'none':'1px solid var(--color-outline-variant)'}}>
                    <span style={{flex:1,minWidth:0,fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)'}}>{it.label}</span>
                    <Badge color="Primary" label="동의함"/>
                    {it.doc&&<ViewDocBtn label={it.label} doc={it.doc}/>}
                  </div>
                ))}
              </div>
            </section>

            {/* 선택 동의 2항목 */}
            <section aria-label="선택 동의" style={{display:'flex',flexDirection:'column',gap:8}}>
              <div>
                <div style={{fontSize:18,fontWeight:700,color:'#25232a'}}>선택 동의</div>
                <div style={{fontSize:13,lineHeight:'20px',color:'var(--color-on-surface-variant)',marginTop:4}}>동의하지 않아도 서비스를 이용할 수 있어요. 언제든지 바꿀 수 있어요.</div>
              </div>
              <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline-variant)',padding:'4px 12px'}}>
                <div data-consent-optional="ai_transfer_agreed" style={{display:'flex',alignItems:'flex-start',gap:8,padding:'12px 0',borderBottom:'1px solid var(--color-outline-variant)'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:'flex',alignItems:'center',gap:4,flexWrap:'wrap'}}>
                      <span style={{fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)',fontWeight:500}}>AI 기록 정리·음성 입력 국외 이전 동의</span>
                      <ViewDocBtn label="AI 기록 정리·음성 입력 국외 이전 동의" doc="ai_transfer"/>
                    </div>
                    <div style={{fontSize:12,lineHeight:'18px',color:'var(--color-on-surface-variant)',marginTop:2}}>동의하면 AI 채팅 정리, 음성 입력, 사진·PDF 자동 읽기를 쓸 수 있어요.</div>
                  </div>
                  <ToggleSwitch checked={aiOn} label="AI 기록 정리·음성 입력 국외 이전 동의" testId="ai_transfer_agreed" onTap={()=>{void updateConsentPreference('ai_transfer_agreed',!aiOn);}}/>
                </div>
                <div data-consent-optional="marketing_agreed" style={{display:'flex',alignItems:'center',gap:8,padding:'12px 0'}}>
                  <span style={{flex:1,minWidth:0,fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)',fontWeight:500}}>서비스 소식·업데이트 알림(마케팅) 수신 동의</span>
                  <ToggleSwitch checked={marketingOn} label="서비스 소식·업데이트 알림(마케팅) 수신 동의" testId="marketing_agreed" onTap={()=>{void updateConsentPreference('marketing_agreed',!marketingOn);}}/>
                </div>
              </div>
            </section>

          </div>
        </div>
      </div>
    );
  };

  // ── Data Management Sub-screen ──────────────────────────────
  // Figma: 201:4033 / 203:4231
  const DataManagementScreen=()=>(
    <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
      <TopAppBar type="Back" title="내 데이터 관리" onNavigate={()=>setDataManagementOpen(false)} hideAction/>
      <div style={{flex:1,overflowY:'auto'}}>
        <div style={{display:'flex',flexDirection:'column',gap:24,padding:'16px 16px 24px'}}>

          {/* Data ownership */}
          <div style={{padding:8,display:'flex',flexDirection:'column',gap:12}}>
            <div>
              <div style={{fontSize:24,lineHeight:'32px',fontWeight:700,color:'var(--color-on-surface)'}}>내가 남긴 기록,</div>
              <div style={{fontSize:24,lineHeight:'32px',fontWeight:700,color:'var(--color-on-surface)'}}>내가 관리해요</div>
            </div>
            <div>
              <div style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>건강 기록과 사진은 이 기기에 보관해요.</div>
              <div style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>계정이나 클라우드에 백업하지 않아요.</div>
            </div>
          </div>

          {/* Storage facts */}
          <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',padding:24,display:'flex',flexDirection:'column',gap:16}}>
            <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)'}}>저장되는 내용</span>
            <div>
              <div style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)'}}>건강 기록과 원문</div>
              <div style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)'}}>첨부 사진 · 작성 중인 초안</div>
              <div style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)'}}>진료 준비 메모</div>
            </div>
            <div>
              <div style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>앱을 삭제하거나 기기를 바꾸면</div>
              <div style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>기록을 잃을 수 있어요.</div>
            </div>
          </div>

          {/* CSV 일괄 가져오기 · 내보내기 */}
          <div style={{display:'flex',flexDirection:'column',gap:12}}>
            <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)'}}>일괄 가져오기 · 내보내기</span>
            <input ref={csvFileRef} type="file" accept=".csv,text/csv" hidden
              onChange={e=>{void importCsv(e.target.files?.[0]||null);e.target.value='';}}/>
            <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',overflow:'hidden'}}>
              <ListItem
                title="CSV 파일로 기록 가져오기"
                subtitle="date,category,title,hospital,body,cost,planned 형식"
                trailing="Arrow"
                onClick={()=>csvFileRef.current?.click()}
              />
              <div style={{height:1,backgroundColor:'var(--color-outline-variant)',marginLeft:16}}/>
              <ListItem
                title="현재 기록 CSV로 내보내기"
                subtitle="엑셀에서 바로 열 수 있는 CSV 파일"
                trailing="Arrow"
                onClick={exportCsv}
              />
            </div>
          </div>

          {/* Delete data */}
          <div style={{display:'flex',flexDirection:'column',gap:12}}>
            <span style={{fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)'}}>기록 삭제</span>
            <span style={{fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>
              한 건만 지우려면 해당 기록의 상세 화면에서 삭제해 주세요.
            </span>
            <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',overflow:'hidden'}}>
              <ListItem
                title="이 기기의 기록 모두 삭제"
                subtitle="사진·초안·진료 메모까지 삭제"
                trailing="Arrow"
                titleColor="var(--color-error)"
                onClick={()=>setDeleteDialog(true)}
              />
            </div>
          </div>

          {/* Footer note */}
          <div>
            <div style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>전체 삭제 후에는 되돌릴 수 없어요.</div>
            <div style={{fontSize:14,lineHeight:'20px',fontWeight:400,color:'var(--color-on-surface-variant)'}}>삭제 전에 대상 내용을 다시 확인해 주세요.</div>
          </div>
        </div>
      </div>
    </div>
  );

  // ── Support (고객센터) Screen ───────────────────────────────
  const SUPPORT_EMAIL='jgim53722@gmail.com';
  const FAQ_ITEMS=[
    {q:'로그인 · 이메일 인증',a:'가입한 이메일로 6자리 인증 코드를 보내드려요. 코드는 10분 안에 입력해 주세요. 메일이 보이지 않으면 스팸함을 확인하고, 코드가 만료됐다면 인증 코드 다시 받기를 눌러 주세요.'},
    {q:'기기 저장과 클라우드 저장',a:'기기 저장은 계정 없이 이 브라우저에만 기록을 보관해요. 클라우드 저장은 로그인 후 서버에 보관해 폰과 PC에서 같은 기록을 볼 수 있어요. 저장 방식은 MY 화면에서 확인할 수 있어요.'},
    {q:'기존 기록을 계정으로 옮기기',a:'로그인하면 기기에 저장된 기록과 건강카드를 계정으로 옮길지 한 번 물어봐요. MY > 기기 기록 옮기기에서도 언제든 다시 옮길 수 있어요.'},
    {q:'계정 · 기록 삭제',a:'기록 한 건은 기록 상세의 메뉴에서 삭제할 수 있어요. 모든 기록은 MY > 내 데이터 관리에서 지울 수 있고, 계정과 클라우드 기록은 MY > 회원탈퇴로 모두 삭제할 수 있어요.'},
  ];
  const SUPPORT_TYPES=['계정 · 저장 · 앱 사용','로그인 · 이메일 인증','기록 관련 오류','기타 문의'];

  const SupportScreen=()=>{
    const closeSupport=()=>{setSupportOpen(false);setSupportStep('main');setSupportEmail('');setSupportBody('');setSupportAgreed(false);setSupportBusy(false);setSupportFaqOpen(null);setSupportError('');};
    // P0-5: POST /api/support 로 실제 접수(DB 저장 + 운영자 메일 알림). 2xx일 때만 완료 화면으로 넘어간다.
    const submitSupport=async()=>{
      setSupportError('');
      const email=supportEmail.trim();
      const content=supportBody.trim();
      const eErr=validateEmail(email); if(eErr){setSupportError(eErr);return;}
      if(!content){setSupportError('문의 내용을 입력해 주세요.');return;}
      setSupportBusy(true);
      try{
        const headers:Record<string,string>={'Content-Type':'application/json'};
        const token=session?.access_token;
        if(token)headers.Authorization=`Bearer ${token}`;
        const res=await fetch('/api/support',{method:'POST',headers,body:JSON.stringify({email,title:supportType,body:content})});
        if(!res.ok){
          let msg='';
          try{const d=await res.json();msg=typeof d?.error==='string'?d.error:'';}catch{}
          setSupportError(msg||'문의를 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
          return;
        }
        setSupportStep('done');
      }catch{
        setSupportError('문의를 보내지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
      }finally{
        setSupportBusy(false);
      }
    };
    if(supportStep==='done') return(
      <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="문의가 접수됐어요" onNavigate={closeSupport} hideAction/>
        <div style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:24,padding:'0 24px',textAlign:'center'}}>
          <div style={{width:80,height:80,borderRadius:'50%',backgroundColor:'var(--color-primary-container)',display:'flex',alignItems:'center',justifyContent:'center'}}>
            {sym('check',36,'var(--color-primary)')}
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{fontSize:22,fontWeight:700,color:'var(--color-on-surface)',letterSpacing:-0.3}}>문의가 접수됐어요</div>
            <div style={{fontSize:14,color:'var(--color-on-surface-variant)',lineHeight:'21px'}}>답변은 입력한 이메일로 보내드릴게요.</div>
          </div>
          <div style={{backgroundColor:'var(--color-surface-container)',borderRadius:16,padding:20,width:'100%',textAlign:'left'}}>
            <div style={{fontSize:13,lineHeight:'21px',color:'var(--color-on-surface-variant)'}}>
              문의 내용은 답변을 위해 사용돼요. 건강 기록이나 진료 자료는 포함하지 않았는지 확인해 주세요.
            </div>
          </div>
          <button onClick={closeSupport}
            style={{width:'100%',height:56,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
            프로필로 돌아가기
          </button>
          <div style={{fontSize:13,color:'var(--color-on-surface-muted)'}}>답변이 오지 않으면 고객센터에 다시 문의해 주세요.</div>
        </div>
      </div>
    );
    if(supportStep==='form') return(
      <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="문의 작성" onNavigate={()=>setSupportStep('main')} hideAction/>
        <div style={{flex:1,overflowY:'auto',padding:'16px 16px 32px',display:'flex',flexDirection:'column',gap:20}}>
          <div style={{fontSize:14,color:'var(--color-on-surface-variant)',lineHeight:'21px'}}>문제 해결에 필요한 최소한의 정보만 적어 주세요.</div>
          {/* 문의 유형 */}
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{fontSize:14,fontWeight:500,color:'var(--color-on-surface)'}}>문의 유형</div>
            <select value={supportType} onChange={e=>setSupportType(e.target.value)}
              style={{height:52,borderRadius:12,border:'1.5px solid var(--color-outline-variant)',backgroundColor:'var(--color-surface-container)',padding:'0 16px',fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',appearance:'none',backgroundImage:`url("data:image/svg+xml,%3Csvg width='16' height='16' viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='m6 9 6 6 6-6' stroke='%23908AA0' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E")`,backgroundRepeat:'no-repeat',backgroundPosition:'right 16px center',paddingRight:40}}>
              {SUPPORT_TYPES.map(t=><option key={t}>{t}</option>)}
            </select>
          </div>
          {/* 이메일 */}
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{fontSize:14,fontWeight:500,color:'var(--color-on-surface)'}}>답변 받을 이메일</div>
            <input type="email" placeholder="이메일 주소 입력" value={supportEmail} onChange={e=>setSupportEmail(e.target.value)}
              style={{height:52,borderRadius:12,border:'1.5px solid var(--color-outline-variant)',backgroundColor:'var(--color-surface-container)',padding:'0 16px',fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',boxSizing:'border-box' as const,width:'100%'}}/>
          </div>
          {/* 내용 */}
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{fontSize:14,fontWeight:500,color:'var(--color-on-surface)'}}>문의 내용</div>
            <textarea placeholder="불편한 점이나 궁금한 내용을 적어 주세요." value={supportBody} onChange={e=>setSupportBody(e.target.value)}
              style={{minHeight:140,borderRadius:12,border:'1.5px solid var(--color-outline-variant)',backgroundColor:'var(--color-surface-container)',padding:16,fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',resize:'none',lineHeight:'1.6',width:'100%',boxSizing:'border-box' as const}}/>
          </div>
          {/* 경고 */}
          <div style={{fontSize:13,color:'var(--color-error)',fontWeight:500,lineHeight:'20px'}}>건강 기록이나 진료 자료는 입력하지 마세요.</div>
          {supportError&&<div role="alert" data-support-error="" style={{fontSize:13,color:'var(--color-error)',fontWeight:500,lineHeight:'20px'}}>{supportError}</div>}
          {/* 동의 */}
          <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',padding:'12px 0'}}>
            <div onClick={()=>setSupportAgreed(a=>!a)}
              style={{width:20,height:20,borderRadius:4,border:`2px solid ${supportAgreed?'var(--color-primary)':'var(--color-outline)'}`,backgroundColor:supportAgreed?'var(--color-primary)':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,marginTop:1,cursor:'pointer',transition:'all .15s'}}>
              {supportAgreed&&sym('check',14,'white')}
            </div>
            <span style={{fontSize:13,color:'var(--color-on-surface)',lineHeight:'20px'}}>답변을 위한 이메일 및 문의 내용 처리 동의 (필수)</span>
          </label>
        </div>
        {/* 보내기 버튼 */}
        <div style={{padding:'0 16px calc(32px + env(safe-area-inset-bottom))'}}>
          <button disabled={!supportEmail||!supportBody||!supportAgreed||supportBusy}
            onClick={()=>{void submitSupport();}}
            style={{width:'100%',height:56,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:(!supportEmail||!supportBody||!supportAgreed||supportBusy)?0.45:1,transition:'opacity .15s'}}>
            {supportBusy?'전송 중…':'문의 보내기'}
          </button>
        </div>
      </div>
    );
    // main
    return(
      <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="고객센터" onNavigate={closeSupport} hideAction/>
        <div style={{flex:1,overflowY:'auto',padding:'16px 16px 32px',display:'flex',flexDirection:'column',gap:24}}>
          <div style={{fontSize:14,color:'var(--color-on-surface-variant)',lineHeight:'21px'}}>계정과 저장 방식에 대해 안내해 드려요.</div>
          {/* 운영자 문의 이메일 */}
          <div data-support-email="" style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',padding:'16px 20px',display:'flex',flexDirection:'column',gap:4}}>
            <div style={{fontSize:13,color:'var(--color-on-surface-variant)',lineHeight:'18px'}}>운영자 문의 이메일</div>
            <a href={`mailto:${SUPPORT_EMAIL}`} style={{fontSize:16,fontWeight:600,color:'var(--color-primary)',textDecoration:'none'}}>{SUPPORT_EMAIL}</a>
          </div>
          {/* FAQ (클릭하면 답변이 펼쳐지는 아코디언) */}
          <div style={{display:'flex',flexDirection:'column',gap:12}}>
            <div style={{fontSize:18,fontWeight:700,color:'var(--color-on-surface)'}}>자주 묻는 질문</div>
            <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',overflow:'hidden'}}>
              {FAQ_ITEMS.map((item,i)=>{
                const open=supportFaqOpen===i;
                return(
                <div key={item.q}>
                  {i>0&&<div style={{height:1,backgroundColor:'var(--color-outline-variant)',marginLeft:16}}/>}
                  <ListItem title={item.q} trailing="Arrow" onClick={()=>setSupportFaqOpen(prev=>prev===i?null:i)} aria-expanded={open}/>
                  {open&&<div data-faq-answer={i} style={{padding:'0 16px 16px',fontSize:14,lineHeight:'21px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>{item.a}</div>}
                </div>
              )})}
            </div>
          </div>
          {/* 직접 문의 */}
          <div style={{display:'flex',flexDirection:'column',gap:16}}>
            <div style={{fontSize:18,fontWeight:700,color:'var(--color-on-surface)'}}>직접 문의하기</div>
            <div style={{backgroundColor:'var(--color-elevated-surface)',borderRadius:'var(--radius-lg)',padding:20,display:'flex',flexDirection:'column',gap:12}}>
              <div style={{fontSize:14,color:'var(--color-on-surface-variant)',lineHeight:'21px'}}>답변 받을 이메일과 문의 내용을 남겨 주세요.</div>
              <button onClick={()=>{setSupportError('');setSupportStep('form');}}
                style={{height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:15,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                문의 작성
              </button>
            </div>
            <div style={{fontSize:12,color:'var(--color-on-surface-muted)',lineHeight:'18px'}}>
              진료기록·검사 결과·처방전 등 건강정보를 문의에 첨부하지 마세요.
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ── 날짜 미확인 기록 날짜 지정 바텀시트 ───────────────────────
  // 날짜(YYYY-MM-DD)를 알면 date에 저장하고, 연도·월만 알면 date는 비운 채 dateNote('2022년 5월'·'2022년')에 적는다.
  const undatedRowHasFullDate=(id:string)=>/^\d{4}-\d{2}-\d{2}$/.test((undatedDates[id]||'').trim());
  const undatedRowHasYear=(id:string)=>/^\d{4}$/.test((undatedYears[id]||'').replace(/\D/g,'').slice(0,4));
  const undatedRowCanSave=(id:string)=>undatedRowHasFullDate(id)||undatedRowHasYear(id);
  const saveUndatedDate=(r:RecordItem)=>{
    const date=(undatedDates[r.id]||'').trim();
    const year=(undatedYears[r.id]||'').replace(/\D/g,'').slice(0,4);
    const month=undatedMonths[r.id]||'';
    const hasFull=/^\d{4}-\d{2}-\d{2}$/.test(date);
    const hasPartial=!hasFull&&/^\d{4}$/.test(year);
    if(!hasFull&&!hasPartial){setSnackbar('날짜를 선택해 주세요.');return;}
    const next:RecordItem=hasFull?{...r,date,dateNote:''}:{...r,date:'',dateNote:partialDateNote(year,month)};
    if(!saveRecord(next))return;
    setSnackbar(hasFull?'날짜를 저장했어요.':'연도·월을 저장했어요.');
    if(hasFull){
      setHomeDate(date);
      setCalDate(date);
      const[y,m,d]=date.split('-').map(Number);
      setMonth(new Date(y,m-1,1));
      const targetSun=new Date(y,m-1,d);targetSun.setDate(targetSun.getDate()-targetSun.getDay());
      const curSun=new Date(today+'T12:00:00');curSun.setDate(curSun.getDate()-curSun.getDay());
      setWeekOffset(Math.round((targetSun.getTime()-curSun.getTime())/(7*86400000)));
    }
    setUndatedDates(prev=>{const n={...prev};delete n[r.id];return n;});
    if(hasFull){
      setUndatedYears(prev=>{const n={...prev};delete n[r.id];return n;});
      setUndatedMonths(prev=>{const n={...prev};delete n[r.id];return n;});
    }
    if(hasFull&&records.filter(x=>!x.date&&x.id!==r.id).length===0)setUndatedOpen(false);
  };
  const UndatedSheet=()=>{
    const list=records.filter(r=>!r.date);
    return(
      <div data-undated-sheet-root style={{position:'fixed',inset:0,zIndex:55,display:'flex',justifyContent:'center',alignItems:'flex-end'}}>
        <div onClick={()=>setUndatedOpen(false)} style={{position:'absolute',inset:0,backgroundColor:'rgba(0,0,0,0.4)'}}/>
        <div data-undated-sheet role="dialog" aria-modal="true" aria-label="날짜 미확인 기록"
          style={{position:'relative',width:'100%',maxWidth:'var(--app-max-w)',boxSizing:'border-box',maxHeight:'85vh',
            backgroundColor:'var(--color-elevated-surface)',borderRadius:'24px 24px 0 0',display:'flex',flexDirection:'column',
            boxShadow:'0 8px 24px rgba(0,0,0,0.18)',paddingBottom:'env(safe-area-inset-bottom)'}}>
          <div style={{display:'flex',justifyContent:'center',padding:'12px 0 0',flexShrink:0}}>
            <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8,padding:'8px 16px 0',flexShrink:0}}>
            {sym('event_busy',24,'var(--color-primary)')}
            <span style={{flex:1,fontSize:20,lineHeight:'28px',fontWeight:700,color:'var(--color-on-surface)'}}>날짜 미확인 {list.length}건</span>
            <button type="button" onClick={()=>setUndatedOpen(false)} aria-label="날짜 미확인 닫기"
              style={{width:48,height:48,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',flexShrink:0,borderRadius:'50%',WebkitTapHighlightColor:'transparent'}}>
              {sym('close',24,'var(--color-on-surface-variant)')}
            </button>
          </div>
          <div style={{padding:'2px 16px 8px',fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)',flexShrink:0}}>
            날짜를 넣으면 캘린더와 홈에 바로 보여요. 날짜를 모르면 그대로 두어도 돼요.
          </div>
          <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'4px 16px 20px',display:'flex',flexDirection:'column',gap:10}}>
            {list.length===0&&(
              <div style={{padding:'20px 0',fontSize:14,lineHeight:'20px',color:'var(--color-on-surface-variant)',textAlign:'center'}}>날짜 미확인 기록이 없어요</div>
            )}
            {list.map(r=>(
              <div key={r.id} data-undated-row={r.id}
                style={{display:'flex',flexDirection:'column',gap:10,padding:'12px 12px 12px 14px',borderRadius:14,backgroundColor:'var(--color-surface)',border:'1px solid var(--color-outline-variant)'}}>
                <button type="button" onClick={()=>{setUndatedOpen(false);setDetail(r);setDetailEdit({...r});setDetailEditing(false);}}
                  aria-label={`${r.title} 기록 보기`}
                  style={{display:'flex',flexDirection:'column',gap:2,textAlign:'left',border:'none',background:'none',padding:0,cursor:'pointer',fontFamily:'inherit'}}>
                  <span style={{fontSize:13,lineHeight:'18px',fontWeight:500,color:catColor(r.category)}}>{r.category} · <span data-undated-date-label={r.id}>{recordDateDisplay(r)}</span></span>
                  <span style={{fontSize:16,lineHeight:'24px',fontWeight:600,color:'var(--color-on-surface)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.title}</span>
                  {r.body&&<span style={{fontSize:13,lineHeight:'18px',color:'var(--color-on-surface-variant)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.body}</span>}
                </button>
                <div style={{display:'flex',gap:8,alignItems:'center'}}>
                  <input type="date" data-undated-date={r.id} aria-label={`${r.title} 날짜`}
                    value={undatedDates[r.id]||''} onChange={e=>setUndatedDates(prev=>({...prev,[r.id]:e.target.value}))}
                    style={{flex:1,minWidth:0,height:44,boxSizing:'border-box' as const,borderRadius:10,border:'1px solid var(--color-outline)',backgroundColor:'var(--color-elevated-surface)',padding:'0 12px',fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}/>
                  <button type="button" data-undated-save={r.id} disabled={!undatedRowCanSave(r.id)} onClick={()=>saveUndatedDate(r)}
                    style={{height:44,padding:'0 16px',borderRadius:10,border:'none',backgroundColor:undatedRowCanSave(r.id)?'var(--color-primary)':'var(--color-surface-container)',color:undatedRowCanSave(r.id)?'#fff':'var(--color-on-surface-muted)',fontSize:14,fontWeight:600,cursor:undatedRowCanSave(r.id)?'pointer':'not-allowed',fontFamily:'inherit',flexShrink:0}}>
                    저장
                  </button>
                </div>
                {/* 날짜는 모르지만 연도·월만 아는 경우 — dateNote('2022년 5월'·'2022년')로 저장 */}
                <div style={{display:'flex',gap:8,alignItems:'center'}}>
                  <input type="text" inputMode="numeric" maxLength={4} data-undated-year={r.id} aria-label={`${r.title} 연도 (선택)`} placeholder="연도 (예: 2022)"
                    value={undatedYears[r.id]||''} onChange={e=>setUndatedYears(prev=>({...prev,[r.id]:e.target.value.replace(/\D/g,'').slice(0,4)}))}
                    style={{flex:1,minWidth:0,height:44,boxSizing:'border-box' as const,borderRadius:10,border:'1px solid var(--color-outline)',backgroundColor:'var(--color-elevated-surface)',padding:'0 12px',fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}/>
                  <select data-undated-month={r.id} aria-label={`${r.title} 월 (선택)`} value={undatedMonths[r.id]||''}
                    onChange={e=>setUndatedMonths(prev=>({...prev,[r.id]:e.target.value}))}
                    style={{width:120,height:44,boxSizing:'border-box' as const,borderRadius:10,border:'1px solid var(--color-outline)',backgroundColor:'var(--color-elevated-surface)',padding:'0 10px',fontSize:15,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}>
                    <option value="">월 (선택)</option>
                    {Array.from({length:12},(_,i)=>String(i+1)).map(m=><option key={m} value={m}>{m}월</option>)}
                  </select>
                </div>
                <span style={{fontSize:12,lineHeight:'17px',color:'var(--color-on-surface-muted)'}}>연도·월만 알아도 저장돼요. 모르면 비워 두면 돼요.</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ── 오늘 AI 사용량 상세 시트 — 채팅 헤더 설정 아이콘·마이페이지 카드에서 연다 ──
  const AiUsageSheet=()=>{
    const rows:Array<[string,string,{used:number;limit:number;remaining:number|null}]>=aiUsage?[
      ['chat','AI 채팅',aiUsage.chat],
      ['transcribe','음성 입력',aiUsage.transcribe],
      ['health_card','건강카드 AI 정리',aiUsage.health_card],
    ]:[];
    return(
      <div data-ai-usage-sheet-root="" onClick={()=>setAiUsageOpen(false)}
        style={{position:'fixed',inset:0,zIndex:70,display:'flex',justifyContent:'center',alignItems:'flex-end',backgroundColor:'rgba(0,0,0,0.36)'}}>
        <div data-ai-usage-sheet="" role="dialog" aria-modal="true" aria-label="오늘 AI 사용량" onClick={e=>e.stopPropagation()}
          style={{position:'relative',width:'100%',maxWidth:'var(--app-max-w)',boxSizing:'border-box',backgroundColor:'var(--color-elevated-surface)',
            borderRadius:'24px 24px 0 0',padding:'12px 20px calc(24px + env(safe-area-inset-bottom))',
            display:'flex',flexDirection:'column',gap:14,boxShadow:'0 -8px 24px rgba(0,0,0,0.16)'}}>
          <div style={{display:'flex',justifyContent:'center',flexShrink:0}}>
            <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
            {sym('bolt',22,'#5b3a86')}
            <span style={{flex:1,fontSize:19,lineHeight:'27px',fontWeight:700,color:'var(--color-on-surface)'}}>오늘 AI 사용량</span>
            <button type="button" data-ai-usage-close="" aria-label="AI 사용량 닫기" onClick={()=>setAiUsageOpen(false)}
              style={{width:44,height:44,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',cursor:'pointer',borderRadius:'50%',flexShrink:0,WebkitTapHighlightColor:'transparent'}}>
              {sym('close',22,'var(--color-on-surface-variant)')}
            </button>
          </div>
          {aiUsage?(
            <>
              <div data-ai-usage-sheet-list="" style={{display:'flex',flexDirection:'column',borderRadius:16,backgroundColor:'var(--color-surface-container)',padding:'2px 14px'}}>
                {rows.map(([kind,label,c],i)=>{
                  const remaining=c.remaining??0;
                  const out=!aiUsage.unlimited&&remaining<=0;
                  const low=!aiUsage.unlimited&&remaining>0&&remaining<=AI_USAGE_LOW_THRESHOLD;
                  return(
                    <div key={kind} data-ai-usage-row={kind}
                      style={{display:'flex',alignItems:'center',gap:10,padding:'12px 0',borderBottom:i===rows.length-1?'none':'1px solid var(--color-outline-variant)'}}>
                      <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:2}}>
                        <span style={{fontSize:15,lineHeight:'22px',fontWeight:600,color:'var(--color-on-surface)'}}>{label}</span>
                        {!aiUsage.unlimited&&(
                          <span data-ai-usage-row-sub={kind} style={{fontSize:13,lineHeight:'18px',color:out?'var(--color-error)':low?'#B4531F':'var(--color-on-surface-variant)'}}>
                            {out?'오늘 한도를 다 썼어요 · 내일 0시 초기화':`남은 ${remaining}회`}
                          </span>
                        )}
                      </div>
                      <span data-ai-usage-row-value={kind}
                        style={{fontSize:aiUsage.unlimited?13:15,lineHeight:'21px',fontWeight:700,flexShrink:1,textAlign:'right',color:aiUsage.unlimited?'#5b3a86':out?'var(--color-error)':low?'#B4531F':'var(--color-on-surface)'}}>
                        {aiUsage.unlimited?`${c.used}회 사용 · 무제한 (테스트 계정)`: `${c.used} / ${c.limit}회`}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div style={{display:'flex',alignItems:'center',gap:6,fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-variant)',flexShrink:0}}>
                {sym('schedule',16,'var(--color-on-surface-variant)')}
                <span>매일 자정(한국시간)에 초기화돼요</span>
              </div>
              {aiUsage.unlimited&&(
                <div style={{fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-variant)'}}>테스트 계정은 한도 없이 사용할 수 있어요.</div>
              )}
            </>
          ):(
            <div data-ai-usage-unavailable="" style={{padding:'14px 0 4px',fontSize:14,lineHeight:'21px',color:'var(--color-on-surface-variant)'}}>
              오늘 사용량을 불러오지 못했어요. 잠시 후 다시 열어 주세요.
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Chat Recording Overlay ──────────────────────────────────
  const ChatOverlay=()=>{
    // '오늘의 첫 기록을 해보세요' 힌트는 기록이 하나도 없는 첫 사용자에게만, 닫기 전까지 표시
    const showFirstRecordHint=chatMode!=='healthcard'&&chatStep==='greeting'&&records.length===0&&!chatHintDismissed;
    // 저장 완료 표시(saved)만 남고 진행 중인 대화가 없거나, 마지막 말풍선이 저장 완료 표시면 새 기록 안내·스타터 칩을 보여준다.
    const hasActiveConversation=chatMessages.some(m=>!m.saved);
    const lastMsgSaved=chatMessages.length>0&&!!chatMessages[chatMessages.length-1].saved;
    const showChatWelcome=!hasActiveConversation||lastMsgSaved;
    // '처음 질문으로'를 눌렀을 때는 대화를 지우지 않고 스타터 칩을 대화 목록 아래(입력창 위)에 다시 보여 준다.
    const canBottomStarters=chatStartersForced&&chatMode==='record'&&!examContext;
    const showWelcomeBlock=chatStep==='greeting'&&showChatWelcome&&!canBottomStarters;
    const showBottomStarters=chatStep==='greeting'&&canBottomStarters;
    const startersShown=(showWelcomeBlock&&!examContext&&chatMode==='record')||showBottomStarters;
    const showBackToStarters=chatMode!=='healthcard'&&!startersShown&&!chatBusy;
    const StarterChips=()=>STARTERS.map(chip=>(
      <button key={chip} data-chat-starter={chip} onClick={()=>{
        if(chip===PAST_STARTER){
          setChatMode('past');
          handleSend('예전에 다녀온 진료를 추가로 기록하고 싶어요. 질문해줘.','past');
        } else {
          handleSend(chip);
        }
      }}
        style={{height:48,display:'flex',alignItems:'center',justifyContent:'center',padding:'0 16px',
          backgroundColor:'var(--color-surface)',border:'1px solid var(--color-outline-variant)',
          borderRadius:12,fontSize:16,fontWeight:500,color:'var(--color-primary)',cursor:'pointer',
          fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
        {chip}
      </button>
    ));
    const backToStarters=()=>{
      // 기존 대화 메시지는 그대로 두고, 미리보기 초안·오류만 정리해 스타터 칩으로 되돌린다.
      setChatStep('greeting');
      if(chatMode==='past')setChatMode('record');
      setExamContext(null);
      setDraft(null);setBatchDrafts([]);setNewMedSuggestion([]);setShowSource(false);
      setChatError('');setChatErrorDetail('');setPendingConsentAction(null);
      setChatStartersForced(true);
    };
    // 비로그인 게이트 — AI 채팅·음성·건강카드 AI 정리는 로그인 후에만. 수기 등록(직접 입력)은 그대로 허용.
    const guestLocked=!session;
    const chatUnlimited=!!aiUsage&&aiUsage.unlimited===true;
    const chatLimit=aiUsage?aiUsage.chat.limit:AI_USAGE_LIMITS.chat;
    const chatRemainingRaw=aiUsage?aiUsage.chat.remaining:null;
    const chatExhausted=!!aiUsage&&!chatUnlimited&&(chatRemainingRaw??0)<=0;
    const composerDisabled=guestLocked||chatExhausted;
    const composerPlaceholder=guestLocked
      ?'로그인 후 이용 가능해요'
      :chatExhausted?`오늘 AI 채팅 한도(${chatLimit}회)를 다 썼어요`
      :'건강 기록 남기기';
    return(
    <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-elevated-surface)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
      {/* 로그인 상태에서만 우측 상단 settings 아이콘 → AI 사용량 상세 시트(AiUsageSheet) */}
      <TopAppBar type="Back" title="기록하기" onNavigate={closeChat} hideAction={!session} actionIcon="settings" actionLabel="AI 사용량 및 설정" onAction={openAiUsage}/>

      {/* 비로그인: AI 채팅 로그인 게이트 (수기 등록은 아래 버튼으로 계속 가능) */}
      {guestLocked?(
        <div data-ai-login-gate="chat" style={{flex:1,overflowY:'auto',padding:16,display:'flex',flexDirection:'column',gap:16}}>
          <div style={{backgroundColor:'var(--color-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:20,padding:'28px 20px 24px',display:'flex',flexDirection:'column',alignItems:'center',gap:12,textAlign:'center',marginTop:8,boxShadow:'0 2px 10px rgba(132,94,176,0.06)'}}>
            <div style={{width:60,height:60,borderRadius:'50%',backgroundColor:'var(--color-primary-container)',display:'flex',alignItems:'center',justifyContent:'center'}}>
              {sym('forum',28,'var(--color-primary)')}
            </div>
            <div style={{fontSize:18,lineHeight:'26px',fontWeight:700,color:'var(--color-on-surface)',wordBreak:'keep-all'}}>AI 채팅 기록은 로그인 후 이용할 수 있어요</div>
            <div style={{fontSize:14,lineHeight:'21px',color:'var(--color-on-surface-variant)',wordBreak:'keep-all'}}>
              로그인하면 말하듯 입력한 진료·증상·약 정보를 AI가 건강 기록으로 정리해 드려요. 음성 입력과 건강카드 AI 정리도 로그인 후 쓸 수 있어요.
            </div>
            <button type="button" data-ai-login-cta="" onClick={goToLogin}
              style={{width:'100%',height:48,marginTop:6,borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'#fff',fontSize:15,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
              로그인 / 회원가입
            </button>
            <button type="button" data-ai-manual-cta="" aria-label="직접 입력하기" onClick={openManual}
              style={{width:'100%',height:48,borderRadius:9999,border:'1px solid var(--color-outline)',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)',fontSize:15,fontWeight:600,cursor:'pointer',fontFamily:'inherit',display:'inline-flex',alignItems:'center',justifyContent:'center',gap:6}}>
              {sym('edit_note',18,'var(--color-on-surface)')}
              직접 입력하기
            </button>
            <div style={{fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-muted)'}}>로그인 없이도 직접 입력으로 기록을 남길 수 있어요</div>
          </div>
          <MedicalDisclaimerNote kind="chat" style={{textAlign:'left'}}/>
        </div>
      ):(
      <>
      {/* Scroll area */}
      <div style={{flex:1,overflowY:'auto',padding:16,display:'flex',flexDirection:'column',gap:16}}>

        {/* 방법 A: 앱을 닫았다 와도 정리 결과가 있으면 바로 안내 */}
        {chatStep==='greeting'&&PendingDraftNotice()}

        {/* ── Greeting / AI 대화 ─────────────────────── */}
        {chatStep==='greeting'&&<>
          {/* AI 첫 안내 bubble — 예정 검사 결과 기록 문맥이면 검사 안내를 먼저 보여준다 */}
          {examContext?(
            <div style={{position:'relative',paddingLeft:8}}>
              <div style={{position:'absolute',left:0,top:12,width:14,height:14,backgroundColor:'var(--color-chat-reply)',borderRadius:2,transform:'rotate(-45deg)'}}/>
              <div style={{backgroundColor:'var(--color-chat-reply)',borderRadius:16,padding:16,display:'flex',flexDirection:'column',gap:8}}>
                <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>검사 결과를 기록할게요</span>
                <span data-exam-result-guide="" style={{fontSize:14,fontWeight:400,lineHeight:'21px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>{`오늘 예정된 [${examContext.title}] 검사 결과는 어땠나요? 결과나 의사 선생님 말씀을 편하게 적어주세요.`}</span>
              </div>
            </div>
          ):showWelcomeBlock&&<>
            <div style={{position:'relative',paddingLeft:8}}>
              <div style={{position:'absolute',left:0,top:12,width:14,height:14,backgroundColor:'var(--color-chat-reply)',borderRadius:2,transform:'rotate(-45deg)'}}/>
              <div style={{backgroundColor:'var(--color-chat-reply)',borderRadius:16,padding:16,display:'flex',flexDirection:'column',gap:8}}>
                {chatMode==='healthcard'
                  ?<>
                    <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>기본 건강카드를 먼저 만들어요</span>
                    <span style={{fontSize:14,fontWeight:400,lineHeight:'21px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>{'복용 중인 약, 알레르기, 기록한 증상·부작용 중\n생각나는 것만 편하게 말해줘요.\n생각나는 것만 말해도 괜찮아요.'}</span>
                  </>
                  :<>
                    <span style={{fontSize:18,fontWeight:500,lineHeight:'26px',color:'var(--color-on-surface)'}}>진료 내용을 편하게 말해줘요</span>
                    <span style={{fontSize:14,fontWeight:400,lineHeight:'21px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>{'진료, 증상, 지난 기억 모두 괜찮아요.\n날짜를 몰라도 기록할 수 있어요.'}</span>
                  </>
                }
              </div>
            </div>
            {/* Starter chips — record 모드만 */}
            {chatMode==='record'&&StarterChips()}
          </>}

          {/* 대화 메시지 목록 — AI 말풍선은 마크다운 기호를 서식(소제목·볼드·불릿)으로 안전 렌더링 */}
          {chatMessages.map((msg,i)=>(
            <div key={i} style={{display:'flex',justifyContent:msg.role==='user'?'flex-end':'flex-start'}}>
              <div data-chat-message={msg.role} data-chat-saved={msg.saved?'1':undefined} style={{
                maxWidth:'80%',padding:'10px 14px',borderRadius:16,
                backgroundColor:msg.role==='user'?'var(--color-primary)':'var(--color-chat-reply)',
                color:msg.role==='user'?'white':'var(--color-on-surface)',
                fontSize:15,lineHeight:'22px',fontWeight:400,whiteSpace:'pre-wrap',
              }}>
                {msg.role==='assistant'?<AiMessageBody content={msg.content}/>:msg.content}
              </div>
            </div>
          ))}

          {/* AI 로딩 */}
          {chatBusy&&(
            <div style={{display:'flex',alignItems:'center',gap:8,color:'var(--color-on-surface-muted)',fontSize:14}}>
              <div style={{width:8,height:8,borderRadius:'50%',backgroundColor:'var(--color-primary)',animation:'spin 1s linear infinite'}}/>
              <span data-chat-progress={chatProgress?'1':undefined}>{chatProgress||'정리하는 중...'}</span>
            </div>
          )}

          {/* 오류 */}
          {chatError&&(
            <div style={{backgroundColor:'var(--color-error-container)',borderRadius:12,padding:14,display:'flex',flexDirection:'column',gap:10}}>
              <div style={{fontSize:14,lineHeight:'20px',color:'var(--color-on-error-container)'}}>
                {chatError}
              </div>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                <button
                  onClick={()=>{
                    const lastUser=[...chatMessages].reverse().find(m=>m.role==='user');
                    if(lastUser){
                      if(chatMode==='healthcard'){
                        // 마지막 사용자 메시지를 한 번만 남기고 같은 대화로 다시 요청한다(중복 방지).
                        const target=lastUser.role+'|'+lastUser.content;
                        const at=chatMessages.map(m=>m.role+'|'+m.content).lastIndexOf(target);
                        const without=at>=0?[...chatMessages.slice(0,at),...chatMessages.slice(at+1)]:chatMessages.slice(0,-1);
                        setChatMessages(without);
                        void handleHealthCardSend(lastUser.content,{retryMessages:without});
                      }else{
                        setChatMessages(m=>m.slice(0,-1));
                        void handleSend(lastUser.content);
                      }
                    }
                  }}
                  style={{height:32,padding:'0 14px',borderRadius:9999,border:'none',backgroundColor:'var(--color-on-error-container)',color:'var(--color-error-container)',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                  다시 시도
                </button>
                {chatErrorDetail&&(
                  <button onClick={()=>setErrorDetailOpen(true)}
                    style={{background:'none',border:'none',padding:'2px 4px',fontSize:12,color:'var(--color-on-error-container)',opacity:0.75,cursor:'pointer',fontFamily:'inherit',textDecoration:'underline'}}>
                    오류 내용 보기
                  </button>
                )}
              </div>
            </div>
          )}
        </>}

        {/* ── 건강카드 Preview ───────────────────────── */}
        {chatStep==='preview'&&chatMode==='healthcard'&&hcDraft&&<>
          <span style={{fontSize:20,fontWeight:700,lineHeight:'28px',color:'var(--color-on-surface)'}}>이걸 기본 건강카드로 등록할게요!</span>
          <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline-variant)',overflow:'hidden'}}>
            {[
              {label:'복용 중인 약',items:hcDraft.medications||[]},
              {label:'알레르기',items:hcDraft.allergies||[]},
              {label:'기록한 증상·부작용',items:hcDraft.conditions||[]},
              {label:'가족력',items:hcDraft.familyHistory||[]},
              ...(hcDraft.pastMedications&&hcDraft.pastMedications.length?[{label:'과거 장기복용 약',items:hcDraft.pastMedications}]:[]),
              ...(hcDraft.supplements&&hcDraft.supplements.length?[{label:'자주 먹는 영양제',items:hcDraft.supplements}]:[]),
              ...(hcDraft.vaccinations&&hcDraft.vaccinations.length?[{label:'예방접종 이력',items:hcDraft.vaccinations}]:[]),
              ...(hcDraft.specialtyCards&&Object.keys(normalizeSpecialtyCards(hcDraft.specialtyCards)).length?[{label:'과별 건강카드',items:Object.entries(normalizeSpecialtyCards(hcDraft.specialtyCards)).map(([k,v])=>`${k}: ${v.join(', ')}`)}]:[]),
            ].map(({label,items},i)=>(
              <div key={label}>
                {i>0&&<div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>}
                <div style={{padding:'12px 16px',display:'flex',gap:12,alignItems:'flex-start'}}>
                  <span style={{fontSize:13,fontWeight:500,color:'var(--color-on-surface-muted)',width:84,flexShrink:0,paddingTop:2}}>{label}</span>
                  <span style={{fontSize:15,lineHeight:'22px',color:items.length?'var(--color-on-surface)':'var(--color-on-surface-muted)'}}>
                    {items.length?(label==='복용 중인 약'?items.map(parseMedicationEntry).map(m=>m.label?`[${m.label}] ${m.name}`:m.name).join(', '):items.join(', ')):'없음'}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <RecordReviewActions
            onCancel={()=>{setHcDraft(null);setHcPartial(null);setChatStep('greeting');}}
            onEdit={()=>{}}
            onConfirm={handleConfirm}
          />
          <span style={{fontSize:13,color:'var(--color-on-surface-muted)',lineHeight:'19px'}}>나중에 건강카드 탭에서 직접 수정할 수 있어요.</span>
        </>}

        {/* ── Preview & Edit ─────────────────────────── */}
        {(chatStep==='preview'||chatStep==='edit')&&chatMode==='record'&&draft&&<>
          <span style={{fontSize:20,fontWeight:700,lineHeight:'28px',color:'var(--color-on-surface)'}}>이렇게 기록할까요?</span>
          <RecordPreview
            title={draft.title||'건강 기록'}
            status={draft.category+' · '+recordStatusLabel(draft)}
            fields={[
              {label:'날짜',value:recordDateDisplay(draft)},
              {label:'병원',value:draft.hospital||'미등록'},
              ...(costLabel(draft.cost)?[{label:'비용',value:costLabel(draft.cost)}]:[]),
            ]}
            note={draft.dateNote||'날짜와 내용이 맞으면 저장해 주세요.'}
          />

          {chatStep==='edit'&&(
            <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',padding:'var(--spacing-lg)',display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
              <RecordEditField label="제목" value={draft.title} onChange={v=>setDraft({...draft,title:v})}/>
              <div style={{display:'flex',gap:'var(--spacing-sm)',alignItems:'flex-end'}}>
                <RecordEditField label="날짜" value={draft.date} onChange={v=>setDraft({...draft,date:v,endDate:normalizeEndDate(v,draft.endDate)||''})} type="date" style={{flex:1,minWidth:0}}/>
                <RecordEditField data-draft-end-date="" label="종료일 (선택)" value={draft.endDate||''} onChange={v=>setDraft({...draft,endDate:normalizeEndDate(draft.date,v)||''})} type="date" min={draft.date||undefined} style={{flex:1,minWidth:0}}/>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:8}}>
                <label style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)'}}>카테고리</label>
                <select data-draft-category="" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value as Category})}
                  style={{width:'100%',boxSizing:'border-box' as const,height:52,appearance:'none' as const,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:'var(--radius-md)',padding:'var(--spacing-md)',fontSize:16,lineHeight:'24px',fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}>
                  {categoryOptions(draft.category,catList.map(c=>c.name)).map(name=><option key={name} value={name}>{name}</option>)}
                </select>
              </div>
              <RecordEditField label="병원" value={draft.hospital} placeholder="병원명 입력" onChange={v=>setDraft({...draft,hospital:v})}/>
              <RecordEditField label="금액" value={draft.cost} placeholder="원 단위 숫자" onChange={v=>setDraft({...draft,cost:v})} type="number"/>
            </div>
          )}

          {/* 새 복용약 건강카드 추가 제안 — 배지를 탭해 [루틴] ↔ [간헐]을 바꾸고 '추가'로 건강카드에 저장 */}
          {(()=>{
            const visibleMeds=newMedSuggestion.map((m,i)=>({...m,idx:i})).filter(m=>!isMedNameInCard(m.name,healthCard.medications));
            if(!visibleMeds.length)return null;
            return(
              <div data-med-suggestion-box style={{backgroundColor:'var(--color-primary-container)',borderRadius:12,padding:16,display:'flex',flexDirection:'column',gap:10}}>
                <span style={{fontSize:14,fontWeight:500,color:'var(--color-on-primary-container)'}}>
                  복용약 카드에 추가할까요?
                </span>
                <div style={{display:'flex',flexDirection:'column',gap:8}}>
                  {visibleMeds.map(med=>{
                    const active=med.frequency==='routine';
                    return(
                      <div key={med.name} data-med-suggestion={med.name}
                        style={{display:'flex',alignItems:'center',gap:8,backgroundColor:'var(--color-surface)',borderRadius:12,padding:'6px 8px 6px 12px'}}>
                        <button type="button" data-med-freq={med.frequency}
                          aria-label={`${med.name} 복용 유형 ${MED_FREQ_LABEL[med.frequency]}, 눌러서 변경`}
                          onClick={()=>{
                            const nextFreq:MedFrequency=med.frequency==='routine'?'occasional':'routine';
                            const next=newMedSuggestion.map((m,i)=>i===med.idx?{...m,frequency:nextFreq}:m);
                            setNewMedSuggestion(next);
                            setDraft(d=>d?{...d,body:appendMedicationNote(d.body,next)}:d);
                          }}
                          style={{border:'none',cursor:'pointer',borderRadius:8,padding:'4px 8px',fontSize:13,fontWeight:700,fontFamily:'inherit',flexShrink:0,
                            backgroundColor:active?'var(--color-primary)':'var(--color-surface-container)',
                            color:active?'#fff':'var(--color-on-surface-variant)'}}>
                          [{MED_FREQ_LABEL[med.frequency]}]
                        </button>
                        <span style={{flex:1,minWidth:0,fontSize:14,color:'var(--color-on-surface)'}}>{med.name}</span>
                        <button type="button" aria-label={`${med.name} 복용약에 추가`}
                          onClick={()=>{
                            if(!isMedNameInCard(med.name,healthCard.medications)){
                              const updated={...healthCard,medications:[...healthCard.medications,formatMedicationEntry(med)]};
                              setHealthCard(updated);
                              upsertHealthCard(updated).catch(()=>setSnackbar('저장 중 오류가 생겼어요.'));
                            }
                            setSnackbar(`[${MED_FREQ_LABEL[med.frequency]}] ${med.name}을(를) 복용약에 추가했어요.`);
                          }}
                          style={{border:'none',background:'none',cursor:'pointer',padding:'4px 6px',display:'flex',alignItems:'center',gap:2,color:'var(--color-primary)',fontSize:14,fontWeight:600,fontFamily:'inherit',flexShrink:0}}>
                          추가{sym('add',16,'var(--color-primary)')}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button onClick={()=>setNewMedSuggestion([])}
                  style={{alignSelf:'flex-start',border:'none',background:'none',cursor:'pointer',fontSize:13,color:'var(--color-on-surface-muted)',fontFamily:'inherit',padding:0}}>
                  괜찮아요
                </button>
              </div>
            );
          })()}

          <RecordReviewActions
            onCancel={()=>{
              if(chatStep==='edit'){setChatStep('preview');}
              else{setDraft(null);setChatStep('greeting');}
            }}
            onEdit={()=>setChatStep('edit')}
            onConfirm={()=>{
              if(chatStep==='edit'){handleConfirm();}
              else{handleConfirm();}
            }}
          />

          {/* Source link */}
          <button onClick={()=>setShowSource(s=>!s)}
            style={{alignSelf:'flex-start',height:48,padding:'0 24px',border:'none',background:'none',cursor:'pointer',fontSize:16,fontWeight:500,color:'var(--color-primary)',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
            작성한 원문 {showSource?'닫기':'보기'}
          </button>
          {showSource&&draft.original&&(
            <div style={{backgroundColor:'var(--color-surface)',borderRadius:12,padding:16}}>
              <span style={{fontSize:16,fontWeight:400,lineHeight:'24px',color:'var(--color-on-surface)',whiteSpace:'pre-wrap'}}>{draft.original}</span>
            </div>
          )}
        </>}

        {/* 일괄 등록 미리보기 (여러 건 추출 시) */}
        {(chatStep==='preview')&&batchDrafts.length>0&&(
          <div style={{display:'flex',flexDirection:'column',gap:12,backgroundColor:'var(--color-surface)',borderRadius:16,padding:16,border:'1px solid var(--color-outline-variant)'}}>
            <div style={{fontSize:16,fontWeight:700,color:'var(--color-on-surface)'}}>
              총 {batchDrafts.length}건의 기록을 찾았어요
            </div>
            <div style={{display:'flex',flexDirection:'column',gap:8}}>
              {batchDrafts.map((it,idx)=>(
                <div key={it.id} style={{display:'flex',alignItems:'flex-start',gap:10,padding:'10px 12px',borderRadius:12,backgroundColor:'var(--color-surface-container)'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:500,color:catColor(it.category)}}>
                      {recordDateDisplay(it)} · {it.category}
                    </div>
                    <div style={{fontSize:15,fontWeight:600,color:'var(--color-on-surface)'}}>{it.title}</div>
                    {(it.hospital||it.cost)&&(
                      <div style={{fontSize:13,color:'var(--color-on-surface-variant)'}}>
                        {[it.hospital,costLabel(it.cost)].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <button onClick={()=>setBatchDrafts(b=>b.filter((_,j)=>j!==idx))} aria-label="제외"
                    style={{border:'none',background:'none',cursor:'pointer',padding:4,color:'var(--color-on-surface-muted)'}}>
                    {sym('close',18,'var(--color-on-surface-muted)')}
                  </button>
                </div>
              ))}
            </div>
            <div style={{display:'flex',gap:8,marginTop:4}}>
              <button onClick={()=>{setBatchDrafts([]);setChatStep('greeting');}}
                style={{flex:1,height:44,borderRadius:9999,border:'1px solid var(--color-outline)',background:'none',color:'var(--color-on-surface)',fontSize:14,fontWeight:500,whiteSpace:'nowrap',cursor:'pointer',fontFamily:'inherit'}}>
                취소
              </button>
              <button onClick={()=>{
                const savedCount=batchDrafts.length;
                if(saveRecordsBulk(batchDrafts)){
                  // 채팅 내역에 저장 완료 표시를 남기고 다음 기록은 새 주제로 이어지게 한다.
                  setChatMessages(m=>[...m,{role:'assistant',content:`✅ ${savedCount}건의 기록을 저장했어요! 다음 기록은 새로 말씀해 주세요.`,saved:true}]);
                  setBatchDrafts([]);setChatStep('greeting');setChatMode('record');setChatQuestion(null);setChatExtracted(null);setChatOpen(false);
                  setSnackbar(`${savedCount}건의 기록을 저장했어요!`);
                }
              }}
                style={{flex:2,height:44,borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:14,fontWeight:600,whiteSpace:'nowrap',cursor:'pointer',fontFamily:'inherit'}}>
                {batchDrafts.length}건 모두 저장
              </button>
            </div>
          </div>
        )}

        {/* Photos */}
        {chatPhotos.length>0&&(
          <>
          {chatMode!=='healthcard'&&<MedicalDisclaimerNote kind="attachment"/>}
          <div style={{display:'flex',gap:'var(--spacing-xs)',flexWrap:'wrap'}}>
            {chatPhotos.map((p,i)=>(
              <div key={i} data-chat-photo={isPdf(p)?'pdf':'image'} style={{position:'relative'}}>
                {isPdf(p)?(
                  <div style={{height:72,padding:'0 12px',borderRadius:'var(--radius-sm)',backgroundColor:'var(--color-surface-container)',display:'flex',alignItems:'center',gap:6,border:'1px solid var(--color-outline-variant)'}}>
                    {sym('picture_as_pdf',20,'var(--color-primary)')}
                    <span style={{fontSize:12,color:'var(--color-on-surface)',maxWidth:110,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</span>
                  </div>
                ):(
                  <img src={p.url} alt={p.name} style={{width:72,height:72,borderRadius:'var(--radius-sm)',objectFit:'cover'}}/>
                )}
                <button onClick={()=>setChatPhotos(ph=>ph.filter((_,j)=>j!==i))}
                  aria-label={`첨부 삭제 ${p.name}`}
                  style={{position:'absolute',top:-4,right:-4,width:20,height:20,borderRadius:'50%',border:'none',backgroundColor:'var(--color-on-surface)',color:'var(--color-surface)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',fontSize:12}}>✕</button>
              </div>
            ))}
          </div>
          {chatMode!=='healthcard'&&(
            <div data-chat-attachment-hint="" style={{fontSize:13,lineHeight:'18px',color:'var(--color-on-surface-variant)'}}>
              첨부한 사진·PDF는 전송하면 AI가 읽어 건강 기록으로 정리해요. (한 번에 최대 3개, PDF는 3MB까지)
            </div>
          )}
          </>
        )}

        {/* '처음 질문으로' — 이전 대화 말풍선 아래(입력창 위 스크롤 영역 맨 끝)에 4개 스타터 칩을 바로 보여 준다 */}
        {showBottomStarters&&(
          <div data-chat-starters-bottom="" style={{display:'flex',flexDirection:'column',gap:8}}>
            {StarterChips()}
          </div>
        )}

        <div ref={chatEndRef}/>
      </div>

      {/* 채팅 안 인라인 AI 동의 카드 — 마이페이지로 가지 않고 여기서 바로 동의하고 이어서 정리한다 */}
      {!guestLocked&&(<>
      {aiConsentBlocked&&(
        <div data-inline-consent-card="" role="region" aria-label="AI 전송 동의"
          style={{margin:'0 16px 10px',padding:'14px 16px',borderRadius:16,backgroundColor:'var(--color-primary-container)',border:'1px solid var(--color-primary)',display:'flex',flexDirection:'column',gap:10,flexShrink:0}}>
          <div style={{fontSize:14,lineHeight:'20px',fontWeight:700,color:'var(--color-on-primary-container)'}}>AI 기록 정리를 쓰려면 동의가 필요해요</div>
          <div style={{fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-variant)'}}>
            보낸 내용은 AI 정리를 위해 국외 서버로 전송돼요. 동의하면 바로 정리해 드려요.{' '}
            <button type="button" data-inline-consent-doc="" onClick={()=>setPolicyDoc('ai_transfer')}
              style={{background:'none',border:'none',padding:0,minHeight:'auto',minWidth:'auto',color:'var(--color-primary)',fontSize:13,lineHeight:'19px',fontWeight:600,textDecoration:'underline',cursor:'pointer',fontFamily:'inherit'}}>
              내용 보기
            </button>
          </div>
          {pendingConsentAction&&(
            <div data-inline-consent-pending="" style={{fontSize:13,lineHeight:'18px',color:'var(--color-on-surface)'}}>
              보내려던 내용은 그대로 두었어요. 동의하고 바로 정리할게요.
            </div>
          )}
          <button type="button" data-inline-consent-agree="" disabled={inlineConsentBusy} onClick={()=>{void handleInlineConsent();}}
            style={{height:44,borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'#fff',fontSize:14,fontWeight:600,cursor:inlineConsentBusy?'default':'pointer',fontFamily:'inherit',opacity:inlineConsentBusy?0.6:1}}>
            {inlineConsentBusy?'동의 저장 중…':'지금 동의하고 바로 정리하기'}
          </button>
        </div>
      )}

      {errorDetailOpen&&(
        <div onClick={()=>setErrorDetailOpen(false)}
          style={{position:'fixed',inset:0,zIndex:90,backgroundColor:'rgba(0,0,0,0.45)',display:'flex',alignItems:'center',justifyContent:'center',padding:24}}>
          <div onClick={e=>e.stopPropagation()}
            style={{width:'100%',maxWidth:340,backgroundColor:'var(--color-surface)',borderRadius:16,padding:20,display:'flex',flexDirection:'column',gap:12,boxShadow:'0 8px 32px rgba(0,0,0,0.2)'}}>
            <div style={{fontSize:16,fontWeight:700,color:'var(--color-on-surface)'}}>상세 오류 내용</div>
            <div style={{fontSize:13,lineHeight:'20px',color:'var(--color-on-surface-variant)',backgroundColor:'var(--color-surface-container)',padding:12,borderRadius:10,wordBreak:'break-word',maxHeight:180,overflowY:'auto'}}>
              {chatErrorDetail}
            </div>
            <button onClick={()=>setErrorDetailOpen(false)}
              style={{height:40,borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
              닫기
            </button>
          </div>
        </div>
      )}

      {/* AI 없이 직접 입력 — 입력창 위 작은 보조 칩(본문 흐름을 가리지 않는다, record/past 모드) */}
      {chatMode!=='healthcard'&&(
        <div style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:8,flexWrap:'wrap',padding:'0 16px 6px',flexShrink:0}}>
          {showBackToStarters&&(
            <button type="button" data-chat-back-starters="" onClick={backToStarters}
              style={{display:'inline-flex',alignItems:'center',gap:4,minHeight:36,padding:'0 12px',
                backgroundColor:'var(--color-primary-container)',border:'1px solid var(--color-primary)',
                borderRadius:9999,color:'var(--color-primary)',fontSize:13,lineHeight:'18px',fontWeight:600,
                cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
              {sym('restart_alt',16,'var(--color-primary)')}
              처음 질문으로
            </button>
          )}
          {chatStep==='greeting'&&(
            <button data-manual-entry-chat="" aria-label="직접 입력하기" onClick={openManual}
              style={{display:'inline-flex',alignItems:'center',gap:4,minHeight:36,padding:'0 12px',
                backgroundColor:'var(--color-surface)',border:'1px solid var(--color-outline-variant)',
                borderRadius:9999,color:'var(--color-on-surface-variant)',fontSize:13,lineHeight:'18px',fontWeight:500,
                cursor:'pointer',fontFamily:'inherit',WebkitTapHighlightColor:'transparent'}}>
              {sym('edit_note',16,'var(--color-on-surface-variant)')}
              AI 없이 직접 입력하기
            </button>
          )}
        </div>
      )}

      {/* AI 정리 결과 참고용 고지 — 인사·미리보기·요약 등 모든 채팅 상태에서 항상 보이게 둔다(2줄·좌측 정렬) */}
      <div style={{padding:'0 16px 6px',flexShrink:0}}>
        <MedicalDisclaimerNote kind="chat" style={{textAlign:'left'}}/>
      </div>
      {/* 평소엔 숨기고, 오늘 AI 채팅 한도를 정말 다 썼을 때만 입력창 근처에 부드럽게 안내 + 수기 입력 유도 */}
      {chatExhausted&&(
        <div data-ai-usage-badge="chat" data-ai-usage-state="exhausted"
          style={{margin:'0 16px 8px',padding:'10px 12px 10px 14px',borderRadius:14,backgroundColor:'var(--color-accent-container)',border:'1px solid var(--color-accent)',display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
          <span style={{display:'inline-flex',alignItems:'center',gap:6,flex:1,minWidth:0,fontSize:13,lineHeight:'18px',fontWeight:600,color:'var(--color-on-accent-container)'}}>
            {sym('error',16,'var(--color-on-accent-container)')}
            <span style={{minWidth:0}}>오늘 AI 채팅 한도({chatLimit}회)를 다 썼어요 · 내일 0시 초기화</span>
          </span>
          <button type="button" data-ai-usage-manual="" onClick={openManual}
            style={{flexShrink:0,minHeight:32,padding:'0 10px',borderRadius:9999,border:'1px solid var(--color-accent)',backgroundColor:'var(--color-surface)',color:'var(--color-on-accent-container)',fontSize:12,lineHeight:'16px',fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
            직접 입력하기
          </button>
        </div>
      )}
      </>)}
      </>
      )}

      {/* Composer — 비로그인·한도 소진 시에도 보여 주되 입력·음성·전송을 비활성화하고 클릭 시 로그인/수기 등록으로 안내 */}
      <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden
        onChange={e=>{void addPhotos(e.target.files).catch(()=>setSnackbar('파일을 읽지 못했어요.'));e.target.value='';}}/>
      <ChatComposerFilled
        value={chatInput}
        onChange={setChatInput}
        onSend={(v)=>{if(chatMode==='healthcard'){void handleHealthCardSend(v);return;}handleSend(v||(chatPhotos.length?ATTACHMENT_DEFAULT_PROMPT:''));}}
        onAdd={()=>fileRef.current?.click()}
        onMic={handleMic}
        isListening={isListening}
        isTranscribing={isTranscribing}
        hasAttachments={chatPhotos.length>0&&chatMode!=='healthcard'}
        disabled={composerDisabled}
        placeholder={composerPlaceholder}
        onDisabledClick={guestLocked?goToLogin:chatExhausted?openManual:undefined}
        hint={!guestLocked&&!chatExhausted?(chatMode==='healthcard'?'복용 중인 약, 알레르기, 기록한 증상·부작용':showFirstRecordHint?'오늘의 첫 기록을 해보세요':undefined):undefined}
        onDismissHint={showFirstRecordHint?dismissChatHint:undefined}
        style={{borderTop:'1px solid var(--color-outline-variant)',flexShrink:0,paddingBottom:'calc(var(--spacing-lg) + env(safe-area-inset-bottom))'}}
      />

      {/* 첫 녹음 전 1회 마이크 사용 안내 */}
      {micNoticeOpen&&(
        <div data-mic-notice-root="" onClick={()=>setMicNoticeOpen(false)}
          style={{position:'fixed',inset:0,zIndex:95,backgroundColor:'rgba(0,0,0,0.45)',display:'flex',alignItems:'center',justifyContent:'center',padding:24}}>
          <div data-mic-notice="" role="dialog" aria-modal="true" aria-label="마이크 사용 안내" onClick={e=>e.stopPropagation()}
            style={{width:'100%',maxWidth:340,boxSizing:'border-box',backgroundColor:'var(--color-surface)',borderRadius:16,padding:20,display:'flex',flexDirection:'column',gap:12,boxShadow:'0 8px 32px rgba(0,0,0,0.2)'}}>
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              {sym('mic',22,'var(--color-primary)')}
              <span style={{flex:1,fontSize:16,fontWeight:700,color:'var(--color-on-surface)'}}>마이크 사용 안내</span>
            </div>
            <div style={{fontSize:14,lineHeight:'21px',color:'var(--color-on-surface-variant)',wordBreak:'keep-all',overflowWrap:'anywhere'}}>
              음성을 텍스트로 바꾸기 위해 마이크 권한을 사용해요. 변환된 텍스트 외의 음성은 따로 저장하지 않아요.
            </div>
            <button type="button" data-mic-notice-confirm="" aria-label="확인하고 말하기" onClick={confirmMicNotice}
              style={{height:44,borderRadius:9999,border:'none',backgroundColor:'var(--color-primary)',color:'#fff',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
              확인하고 말하기
            </button>
            <button type="button" data-mic-notice-dismiss="" onClick={()=>setMicNoticeOpen(false)}
              style={{height:36,borderRadius:9999,border:'none',backgroundColor:'transparent',color:'var(--color-on-surface-variant)',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:'inherit'}}>
              취소
            </button>
          </div>
        </div>
      )}
    </div>
    );
  };

  const PolicyOverlay=()=>{
    if(!policyDoc)return null;
    const doc=POLICY_DOCS[policyDoc];
    return(
      <div style={{position:'fixed',inset:0,zIndex:70,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title={doc.title} onNavigate={()=>setPolicyDoc(null)} hideAction/>
        <div style={{flex:1,overflowY:'auto',padding:'16px 20px 40px',display:'flex',flexDirection:'column',gap:20}}>
          {doc.sections.map((sec,i)=>(
            <div key={i} style={{display:'flex',flexDirection:'column',gap:8}}>
              <h3 style={{margin:0,fontSize:16,fontWeight:700,lineHeight:'24px',color:'var(--color-on-surface)'}}>{sec.heading}</h3>
              <p style={{margin:0,fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>{sec.body}</p>
            </div>
          ))}
          {policyDoc==='privacy'&&(
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer" data-privacy-page-link=""
              style={{alignSelf:'flex-start',fontSize:13,lineHeight:'19px',fontWeight:600,color:'var(--color-primary)',textDecoration:'underline',padding:'4px 0'}}>
              개인정보처리방침 웹페이지로 새 창에서 보기
            </a>
          )}
        </div>
      </div>
    );
  };

  // ── Record Detail Overlay ───────────────────────────────────
  const DetailOverlay=()=>{
    if(!detail)return null;
    const isEditing=detailEditing&&detailEdit;
    // 날짜 미확인·연도/연월만 아는 기록 수정용 — dateNote('2022년 5월'·'2022년')에서 연도·월을 읽는다.
    const detailParsed=detailEdit?parsePartialDate(detailEdit.dateNote):{year:'',month:''};
    const detailUndated=!!detailEdit&&!detailEdit.date;

    return(
      <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar
          type="Back"
          title={isEditing?'기록 수정':'기록 상세'}
          onNavigate={()=>{
            if(isEditing)setDetailEditing(false);
            else setDetail(null);
          }}
          hideAction
        />

        <div style={{flex:1,overflowY:'auto',padding:'var(--spacing-lg)'}}>
          <div style={{marginBottom:'var(--spacing-lg)'}}>
            <div style={{display:'flex',gap:'var(--spacing-xs)',alignItems:'center',marginBottom:'var(--spacing-sm)'}}>
              <CatDot cat={detail.category}/>
              <span style={{fontSize:'var(--text-label-medium-size)',color:'var(--color-on-surface-muted)'}}>{detail.category}</span>
              {detail.planned&&<Badge color="Neutral" label="예정"/>}
            </div>
            <h1 style={{fontSize:'var(--text-headline-small-size)',fontWeight:'var(--text-headline-small-weight)',color:'var(--color-on-surface)',margin:0,lineHeight:'var(--text-headline-small-lh)'}}>{detail.title}</h1>
          </div>

          <div style={{position:'relative',backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline)',padding:'var(--spacing-lg)',display:'flex',flexDirection:'column',gap:'var(--spacing-md)',marginBottom:'var(--spacing-md)'}}>
            {!isEditing&&(
              <div ref={detailMenuRef} data-record-menu style={{position:'absolute',top:'var(--spacing-xs)',right:'var(--spacing-xs)',zIndex:10}}>
                <button type="button" aria-label="기록 메뉴" aria-haspopup="menu" aria-expanded={detailMenuOpen}
                  onClick={()=>setDetailMenuOpen(v=>!v)}
                  style={{width:48,height:48,minWidth:48,minHeight:48,padding:0,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'transparent',borderRadius:'var(--radius-full)',cursor:'pointer',color:'var(--color-on-surface-variant)',WebkitTapHighlightColor:'transparent'}}>
                  {sym('more_vert',24,'var(--color-on-surface-variant)')}
                </button>
                {detailMenuOpen&&(
                  <div role="menu" aria-label="기록 메뉴"
                    style={{position:'absolute',top:'calc(100% + 4px)',right:0,minWidth:160,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:'var(--radius-md)',boxShadow:'0 6px 20px rgba(0,0,0,0.16)',padding:'var(--spacing-xs)',display:'flex',flexDirection:'column',zIndex:20}}>
                    <button type="button" role="menuitem" onClick={()=>{setDetailMenuOpen(false);setDetailEditing(true);}}
                      style={{height:48,padding:'0 var(--spacing-lg)',display:'flex',alignItems:'center',border:'none',background:'transparent',borderRadius:'var(--radius-sm)',cursor:'pointer',fontFamily:'inherit',fontSize:'var(--text-label-large-size)',lineHeight:'var(--text-label-large-lh)',fontWeight:'var(--text-label-large-weight)',color:'var(--color-on-surface)',textAlign:'left',whiteSpace:'nowrap'}}>
                      수정하기
                    </button>
                    <button type="button" role="menuitem" onClick={()=>{setDetailMenuOpen(false);setRecordDeleteConfirm(detail);}}
                      style={{height:48,padding:'0 var(--spacing-lg)',display:'flex',alignItems:'center',border:'none',background:'transparent',borderRadius:'var(--radius-sm)',cursor:'pointer',fontFamily:'inherit',fontSize:'var(--text-label-large-size)',lineHeight:'var(--text-label-large-lh)',fontWeight:'var(--text-label-large-weight)',color:'var(--color-error)',textAlign:'left',whiteSpace:'nowrap'}}>
                      삭제하기
                    </button>
                  </div>
                )}
              </div>
            )}
            {isEditing&&detailEdit?(
              <>
                <RecordEditField label="제목" value={detailEdit.title} onChange={v=>setDetailEdit({...detailEdit,title:v})}/>
                <div style={{display:'flex',gap:'var(--spacing-sm)',alignItems:'flex-end'}}>
                  <RecordEditField label="날짜" value={detailEdit.date} onChange={v=>setDetailEdit({...detailEdit,date:v,endDate:normalizeEndDate(v,detailEdit.endDate)||'',dateNote:v?(/^(날짜 미확인|\d{4}년)/.test(detailEdit.dateNote||'')?'':detailEdit.dateNote):(detailEdit.dateNote||'날짜 미확인')})} type="date" style={{flex:1,minWidth:0}}/>
                  <RecordEditField data-detail-end-date="" label="종료일 (선택)" value={detailEdit.endDate||''} onChange={v=>setDetailEdit({...detailEdit,endDate:normalizeEndDate(detailEdit.date,v)||''})} type="date" min={detailEdit.date||undefined} style={{flex:1,minWidth:0}}/>
                </div>
                <button type="button" data-detail-date-unknown="" aria-pressed={detailUndated}
                  onClick={()=>setDetailEdit(e=>e?(e.date?{...e,date:'',endDate:'',dateNote:'날짜 미확인'}:{...e,date:today,dateNote:''}):e)}
                  style={{display:'inline-flex',alignItems:'center',gap:8,minHeight:40,padding:'0 4px',background:'none',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:14,color:detailUndated?'var(--color-primary)':'var(--color-on-surface-variant)',alignSelf:'flex-start'}}>
                  <span style={{width:20,height:20,borderRadius:4,border:`2px solid ${detailUndated?'var(--color-primary)':'var(--color-outline)'}`,backgroundColor:detailUndated?'var(--color-primary)':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                    {detailUndated&&sym('check',14,'white')}
                  </span>
                  날짜 미확인 (날짜를 모르면 체크)
                </button>
                {detailUndated&&(
                  <div data-detail-partial-date="" style={{display:'flex',flexDirection:'column',gap:8}}>
                    <div style={{display:'flex',gap:'var(--spacing-sm)',alignItems:'flex-end'}}>
                      <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:6}}>
                        <label style={{fontSize:15,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>연도 (선택)</label>
                        <input type="text" inputMode="numeric" maxLength={4} data-detail-date-year="" aria-label="연도 (선택)" placeholder="예: 2022"
                          value={detailParsed.year}
                          onChange={e=>{const y=e.target.value.replace(/\D/g,'').slice(0,4);setDetailEdit({...detailEdit,date:'',endDate:'',dateNote:partialDateNote(y,detailParsed.month)});}}
                          style={{width:'100%',boxSizing:'border-box' as const,height:52,borderRadius:'var(--radius-md)',border:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-elevated-surface)',padding:'var(--spacing-md)',fontSize:16,lineHeight:'24px',fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}/>
                      </div>
                      <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:6}}>
                        <label style={{fontSize:15,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>월 (선택)</label>
                        <select data-detail-date-month="" aria-label="월 (선택)" value={detailParsed.month}
                          onChange={e=>setDetailEdit({...detailEdit,date:'',endDate:'',dateNote:partialDateNote(detailParsed.year,e.target.value)})}
                          style={{width:'100%',boxSizing:'border-box' as const,height:52,appearance:'none' as const,borderRadius:'var(--radius-md)',border:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-elevated-surface)',padding:'var(--spacing-md)',fontSize:16,lineHeight:'24px',fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}>
                          <option value="">월 (선택)</option>
                          {Array.from({length:12},(_,i)=>String(i+1)).map(m=><option key={m} value={m}>{m}월</option>)}
                        </select>
                      </div>
                    </div>
                    <span style={{fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-variant)'}}>연도·월만 알아도 저장돼요. 모르면 비워 두면 돼요.</span>
                  </div>
                )}
                <div style={{display:'flex',flexDirection:'column',gap:8}}>
                  <label style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)'}}>카테고리</label>
                  <select data-detail-category="" value={detailEdit.category} onChange={e=>setDetailEdit({...detailEdit,category:e.target.value as Category})}
                    style={{width:'100%',boxSizing:'border-box' as const,height:52,appearance:'none' as const,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:'var(--radius-md)',padding:'var(--spacing-md)',fontSize:16,lineHeight:'24px',fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none'}}>
                    {categoryOptions(detailEdit.category,catList.map(c=>c.name)).map(name=><option key={name} value={name}>{name}</option>)}
                  </select>
                </div>
                <RecordEditField label="병원" value={detailEdit.hospital} placeholder="미등록" onChange={v=>setDetailEdit({...detailEdit,hospital:v})}/>
                <RecordEditField label="비용" value={detailEdit.cost} placeholder="원 단위" onChange={v=>setDetailEdit({...detailEdit,cost:v})} type="number"/>
                <RecordEditField label="내용" value={detailEdit.body} onChange={v=>setDetailEdit({...detailEdit,body:v})} multiline/>
                <button onClick={()=>{if(detailEdit){const next={...detailEdit,dateNote:detailEdit.date?(/^(날짜 미확인|\d{4}년)/.test(detailEdit.dateNote||'')?'':detailEdit.dateNote):(detailEdit.dateNote||'날짜 미확인')};if(saveRecord(next)){setDetail(next);setDetailEditing(false);setSnackbar('수정했어요.');}}}}
                  style={{padding:'12px',borderRadius:'var(--radius-full)',border:'none',backgroundColor:'var(--color-primary)',color:'var(--color-on-primary)',fontSize:'var(--text-label-large-size)',fontWeight:'var(--text-label-large-weight)',cursor:'pointer',fontFamily:'inherit'}}>
                  저장하기
                </button>
              </>
            ):(
              <>
                <RecordField label="날짜" value={recordDateDisplay(detail)} style={{paddingRight:'var(--spacing-3xl)'}}/>
                {detail.hospital&&<RecordField label="병원" value={detail.hospital}/>}
                {costLabel(detail.cost)&&<RecordField label="비용" value={costLabel(detail.cost)}/>}
                <RecordField label="내용" value={detail.body}/>
              </>
            )}
          </div>

          {detail.photos.length>0&&(
            <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline)',padding:'var(--spacing-lg)',marginBottom:'var(--spacing-md)'}}>
              <div style={{fontSize:'var(--text-title-small-size)',fontWeight:'var(--text-title-small-weight)',marginBottom:'var(--spacing-sm)'}}>첨부 파일</div>
              <div style={{display:'flex',gap:'var(--spacing-sm)',flexWrap:'wrap'}}>
                {detail.photos.map((p,i)=>(
                  isPdf(p)?(
                    <button key={i} onClick={()=>window.open(p.url,'_blank','noopener,noreferrer')}
                      style={{display:'flex',alignItems:'center',gap:6,padding:'10px 12px',border:'1px solid var(--color-outline-variant)',borderRadius:'var(--radius-sm)',backgroundColor:'var(--color-surface-container)',cursor:'pointer',fontFamily:'inherit'}}>
                      {sym('picture_as_pdf',20,'var(--color-primary)')}
                      <span style={{fontSize:13,color:'var(--color-on-surface)',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</span>
                    </button>
                  ):(
                    <button key={i} onClick={()=>setPhotoSrc(p.url)}
                      style={{border:'none',padding:0,cursor:'pointer',borderRadius:'var(--radius-sm)',overflow:'hidden'}}>
                      <img src={p.url} alt={p.name} style={{width:80,height:80,objectFit:'cover',display:'block'}}/>
                    </button>
                  )
                ))}
              </div>
            </div>
          )}

          {!isEditing&&(
            <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
              <button onClick={()=>{setDetailMenuOpen(false);setDetailEditing(true);}}
                style={{padding:'var(--spacing-md)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline)',background:'none',color:'var(--color-on-surface)',fontSize:'var(--text-label-large-size)',fontWeight:'var(--text-label-large-weight)',cursor:'pointer',fontFamily:'inherit'}}>
                수정하기
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── 직접 입력(수동 기록) Overlay (P0-1) ─────────────────────
  const ManualInputOverlay=()=>{
    const fieldStyle:React.CSSProperties={width:'100%',boxSizing:'border-box' as const,backgroundColor:'var(--color-elevated-surface)',border:'1px solid var(--color-outline-variant)',borderRadius:'var(--radius-md)',padding:'var(--spacing-md)',fontSize:16,lineHeight:'24px',fontWeight:400,color:'var(--color-on-surface)',fontFamily:'inherit',outline:'none'};
    return(
      <div style={{position:'fixed',inset:0,zIndex:55,backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',maxWidth:'var(--app-max-w)',margin:'0 auto',fontFamily:'var(--font-sans)'}}>
        <TopAppBar type="Back" title="직접 입력하기" onNavigate={closeManual} hideAction/>
        <div style={{flex:1,overflowY:'auto',padding:'16px 16px 24px',display:'flex',flexDirection:'column',gap:16}}>
          <div style={{fontSize:14,lineHeight:'21px',color:'var(--color-on-surface-variant)'}}>AI 없이 직접 적어서 저장해요. 제목만 있으면 날짜를 몰라도 저장할 수 있어요.</div>
          <RecordEditField data-manual-field="title" label="제목" value={manualForm.title} placeholder="예: 두통 진료" onChange={v=>{setManualForm(f=>({...f,title:v}));setManualError('');}}/>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{display:'flex',gap:'var(--spacing-sm)',alignItems:'flex-end'}}>
              <RecordEditField data-manual-field="date" label="날짜" type="date" value={manualForm.date} style={{flex:1,minWidth:0}} onChange={v=>setManualForm(f=>({...f,date:v,endDate:normalizeEndDate(v,f.endDate)||''}))}/>
              <RecordEditField data-manual-field="endDate" label="종료일 (선택)" type="date" value={manualForm.endDate} min={manualForm.dateUnknown?undefined:(manualForm.date||undefined)} style={{flex:1,minWidth:0}} onChange={v=>setManualForm(f=>({...f,endDate:normalizeEndDate(f.date,v)||''}))}/>
            </div>
            <button type="button" data-manual-date-unknown="" aria-pressed={manualForm.dateUnknown}
              onClick={()=>setManualForm(f=>({...f,dateUnknown:!f.dateUnknown}))}
              style={{display:'inline-flex',alignItems:'center',gap:8,minHeight:40,padding:'0 4px',background:'none',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:14,color:manualForm.dateUnknown?'var(--color-primary)':'var(--color-on-surface-variant)',alignSelf:'flex-start'}}>
              <span style={{width:20,height:20,borderRadius:4,border:`2px solid ${manualForm.dateUnknown?'var(--color-primary)':'var(--color-outline)'}`,backgroundColor:manualForm.dateUnknown?'var(--color-primary)':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                {manualForm.dateUnknown&&sym('check',14,'white')}
              </span>
              날짜 미확인 (날짜를 모르면 체크)
            </button>
            {manualForm.dateUnknown&&(
              <div data-manual-partial-date="" style={{display:'flex',flexDirection:'column',gap:8}}>
                <div style={{display:'flex',gap:'var(--spacing-sm)',alignItems:'flex-end'}}>
                  <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:6}}>
                    <label style={{fontSize:15,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>연도 (선택)</label>
                    <input type="text" inputMode="numeric" maxLength={4} data-manual-date-year="" aria-label="연도 (선택)" placeholder="예: 2022"
                      value={manualForm.dateYear} onChange={e=>setManualForm(f=>({...f,dateYear:e.target.value.replace(/\D/g,'').slice(0,4)}))}
                      style={fieldStyle}/>
                  </div>
                  <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:6}}>
                    <label style={{fontSize:15,lineHeight:'20px',fontWeight:500,color:'var(--color-on-surface-variant)'}}>월 (선택)</label>
                    <select data-manual-date-month="" aria-label="월 (선택)" value={manualForm.dateMonth}
                      onChange={e=>setManualForm(f=>({...f,dateMonth:e.target.value}))}
                      style={{...fieldStyle,height:52,appearance:'none' as const}}>
                      <option value="">월 (선택)</option>
                      {Array.from({length:12},(_,i)=>String(i+1)).map(m=><option key={m} value={m}>{m}월</option>)}
                    </select>
                  </div>
                </div>
                <span style={{fontSize:13,lineHeight:'19px',color:'var(--color-on-surface-variant)'}}>연도·월만 알아도 저장돼요. 모르면 비워 두면 돼요.</span>
              </div>
            )}
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <label style={{fontSize:16,lineHeight:'24px',fontWeight:500,color:'var(--color-on-surface)'}}>카테고리</label>
            <select data-manual-category="" value={manualForm.category} onChange={e=>setManualForm(f=>({...f,category:e.target.value}))} style={{...fieldStyle,height:52,appearance:'none' as const}}>
              {catList.map(c=><option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <RecordEditField data-manual-field="hospital" label="병원" value={manualForm.hospital} placeholder="미등록" onChange={v=>setManualForm(f=>({...f,hospital:v}))}/>
          <RecordEditField data-manual-field="cost" label="비용" type="number" value={manualForm.cost} placeholder="원 단위" onChange={v=>setManualForm(f=>({...f,cost:v}))}/>
          <RecordEditField data-manual-field="body" label="내용" multiline value={manualForm.body} placeholder="증상·진료 내용을 적어 주세요" onChange={v=>setManualForm(f=>({...f,body:v}))}/>
          <button type="button" aria-pressed={manualForm.planned} onClick={()=>setManualForm(f=>({...f,planned:!f.planned}))}
            style={{display:'inline-flex',alignItems:'center',gap:8,minHeight:40,padding:'0 4px',background:'none',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:14,color:manualForm.planned?'var(--color-primary)':'var(--color-on-surface-variant)',alignSelf:'flex-start'}}>
            <span style={{width:20,height:20,borderRadius:4,border:`2px solid ${manualForm.planned?'var(--color-primary)':'var(--color-outline)'}`,backgroundColor:manualForm.planned?'var(--color-primary)':'transparent',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              {manualForm.planned&&sym('check',14,'white')}
            </span>
            예정된 일정이에요
          </button>
          {manualError&&<div role="alert" data-manual-error="" style={{fontSize:13,color:'var(--color-error)',lineHeight:'18px'}}>{manualError}</div>}
        </div>
        <div style={{padding:'12px 16px calc(24px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
          <button data-manual-save="" onClick={saveManual}
            style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
            저장하기
          </button>
        </div>
      </div>
    );
  };

  // ── Auth screens ───────────────────────────────────────────
  const authInput:React.CSSProperties={width:'100%',height:56,minHeight:56,flexShrink:0,borderRadius:4,border:'1px solid #909090',backgroundColor:'transparent',padding:'0 16px',fontSize:16,fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',boxSizing:'border-box'};
  const authPrimaryBtn:React.CSSProperties={position:'absolute',left:16,right:16,width:'auto',height:48,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit'};
  const authGhostBtn:React.CSSProperties={...authPrimaryBtn,backgroundColor:'transparent',color:'var(--color-on-surface)',border:'1px solid #909090'};
  // 하단 안내 문구 옆에 붙는 텍스트 버튼 — 전역 `button{min-height:36px;min-width:36px}` 때문에
  // 버튼만 커져서 좌우 텍스트가 어긋나지 않도록 버튼 기본 최소 크기를 풀고 줄 높이를 텍스트와 맞춘다.
  const authInlineText:React.CSSProperties={fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)'};
  const authInlineLinkBtn:React.CSSProperties={background:'none',border:'none',color:'var(--color-primary)',fontSize:14,lineHeight:'22px',fontWeight:600,cursor:'pointer',fontFamily:'inherit',padding:0,minHeight:'auto',minWidth:'auto',display:'inline-flex',alignItems:'center'};
  const authInlineRow:React.CSSProperties={display:'flex',alignItems:'center',justifyContent:'center',gap:4};

  // 온보딩 카피 — 기능 나열 대신 "진료실 앞에서 기억이 안 날 때 → 한 줄만 말하면 내 몸의 기록이 완성되는 미래"가
  // 바로 그려지도록 문제 상황에서 출발한다. 보안 표현은 실제 구조에 맞게 '안전하게 보관'으로 담백하게 적는다.
  const ONBOARDING_SLIDES=[
    {img:'/assets/onboarding_1.png',title:'진료실 앞에서\n기억이 안 날 때',desc:'지난번 무슨 약을 먹었는지, 어느 병원에 갔는지\n떠오르지 않아 당황했던 적 있나요?',btn:'다음'},
    {img:'/assets/onboarding_2.png',title:'한 줄만 말하면\n내 몸의 기록이 완성돼요',desc:'“어제 내과 다녀왔어요” 한마디면\nAI가 진료 기록과 건강카드로 정리해요',btn:'다음'},
    {img:'/assets/onboarding_3.png',title:'진료실에서\n바로 꺼내 보세요',desc:'복용약·알레르기·진료 기록을 한 장에 모아,\n기기 또는 계정에 안전하게 보관해요',btn:'시작하기'},
  ];

  const OnboardingView=()=>{
    const slide=ONBOARDING_SLIDES[onboardIdx];
    const isLast=onboardIdx===ONBOARDING_SLIDES.length-1;
    return(
      <div data-onboarding-view="" style={{position:'relative',width:'100%',height:'var(--app-vh)',maxHeight:'var(--app-vh)',minHeight:0,display:'flex',flexDirection:'column',overflow:'hidden',backgroundColor:'var(--color-background)'}}>
        {/* Skip — 첫 진입에서는 별도 저장 방식 화면 대신 마지막 슬라이드(저장 방식 선택 포함)로 바로 이동한다 */}
        <div style={{display:'flex',justifyContent:'flex-end',flexShrink:0,padding:'4px 8px 0',minHeight:44}}>
          {!isLast&&<button onClick={()=>{
              if(newUserOnboarding){setNewUserOnboarding(false);localStorage.setItem(FIRST_RUN_KEY,'1');}
              else setOnboardIdx(ONBOARDING_SLIDES.length-1);
            }}
            style={{minHeight:44,background:'none',border:'none',color:'var(--color-on-surface-variant)',fontSize:14,cursor:'pointer',fontFamily:'inherit',padding:'0 8px'}}>
            건너뛰기
          </button>}
        </div>
        {/* 상단 콘텐츠 — 화면이 짧으면 이 영역만 스크롤된다 */}
        <div data-onboarding-content="" style={{flex:1,minHeight:0,overflowY:'auto',display:'flex',flexDirection:'column',alignItems:'center',padding:'8px 24px 12px',boxSizing:'border-box'}}>
          {/* Illustration */}
          <img src={slide.img} alt="" style={{width:'100%',maxWidth:342,height:'auto',aspectRatio:'390 / 400',objectFit:'cover',flexShrink:0,pointerEvents:'none'}}/>
          {/* Title */}
          <div style={{width:'100%',marginTop:16,fontSize:24,fontWeight:700,lineHeight:'34px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>
            {slide.title}
          </div>
          {/* Desc */}
          <div style={{width:'100%',marginTop:8,fontSize:15,lineHeight:'22px',color:'var(--color-on-surface-variant)',whiteSpace:'pre-line'}}>
            {slide.desc}
          </div>
          {/* Dots */}
          <div style={{display:'flex',justifyContent:'center',gap:8,marginTop:'auto',paddingTop:16}}>
            {ONBOARDING_SLIDES.map((_,i)=>(
              <div key={i} style={{width:i===onboardIdx?8:6,height:i===onboardIdx?8:6,borderRadius:'50%',backgroundColor:i===onboardIdx?'var(--color-primary)':'#BDBDBD',transition:'all .2s',alignSelf:'center',flexShrink:0}}/>
            ))}
          </div>
        </div>
        {/* 하단 CTA — 항상 뷰포트 안에 고정한다. 마지막 장에서는 저장 방식 선택을 함께 받아 화면 한 단계를 덜 거친다. */}
        <div data-onboarding-cta="" style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',backgroundColor:'var(--color-background)',display:'flex',flexDirection:'column',gap:8}}>
          {isLast&&newUserOnboarding?(
            <button data-onboarding-next="" style={{...authPrimaryBtn,position:'static',left:'auto',right:'auto',width:'100%',height:48,display:'block'}}
              onClick={()=>{setNewUserOnboarding(false);localStorage.setItem(FIRST_RUN_KEY,'1');}}>
              시작하기
            </button>
          ):isLast?(
            <>
              <button data-onboarding-device="" style={{...authPrimaryBtn,position:'static',left:'auto',right:'auto',width:'100%',height:48,display:'block'}}
                onClick={()=>{
                  localStorage.setItem('storage_mode','device');
                  localStorage.setItem(FIRST_RUN_KEY,'1');
                  setDeviceMode(true);
                  setSession(null);
                }}>
                이 기기에 저장하고 시작하기
              </button>
              <button data-onboarding-account=""
                onClick={()=>{loginFromOnboardingRef.current=true;setAuthFlow('login');}}
                style={{width:'100%',height:48,borderRadius:100,border:'1px solid #909090',background:'transparent',color:'var(--color-on-surface)',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                계정으로 저장하기
              </button>
              <div style={{fontSize:13,lineHeight:'18px',textAlign:'center',color:'var(--color-on-surface-variant)'}}>
                저장 방식은 나중에 MY에서 바꿀 수 있어요
              </div>
            </>
          ):(
            <button data-onboarding-next="" style={{...authPrimaryBtn,position:'static',left:'auto',right:'auto',width:'100%',height:48,display:'block'}}
              onClick={()=>{setOnboardIdx(i=>i+1);}}>
              {slide.btn}
            </button>
          )}
        </div>
      </div>
    );
  };

  const LoginView=()=>{
    const noticeShift=authNotice?40:0;
    return(
    <div style={{width:'100%',height:'var(--app-vh)',maxHeight:'var(--app-vh)',overflowY:'auto',backgroundColor:'var(--color-background)'}}>
      <div style={{position:'relative',width:'100%',minHeight:700,flexShrink:0}}>
      {/* 뒤로가기 — 기기 저장(게스트) 모드로 복귀 */}
      <button onClick={backToDeviceMode} aria-label="기기 저장 모드로 돌아가기"
        style={{position:'absolute',top:12,left:8,background:'none',border:'none',cursor:'pointer',display:'flex',alignItems:'center',gap:6,color:'var(--color-on-surface-variant)',fontFamily:'inherit',fontSize:14,padding:'8px',zIndex:2}}>
        {sym('arrow_back',20,'var(--color-on-surface-variant)')}
        <span>{(cameFromGuest||hasGuestRecords())?'기기 저장으로 돌아가기':''}</span>
      </button>
      {/* Title */}
      <div style={{position:'absolute',top:66,left:24,right:24,fontSize:22,fontWeight:700,lineHeight:'32px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>이메일 로그인</div>
      <div style={{position:'absolute',top:108,left:24,right:24,fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)'}}>이메일과 비밀번호로 로그인해요</div>
      {authNotice&&(
        <div data-auth-notice="" role="status" style={{position:'absolute',top:138,left:24,right:24,fontSize:13,lineHeight:'19px',fontWeight:500,color:'var(--color-primary)'}}>{authNotice}</div>
      )}
      {/* Email input */}
      <div style={{position:'absolute',top:172+noticeShift,left:24,right:24}}>
        <FloatInput label="이메일" type="email" value={authEmail} onChange={v=>{setAuthEmail(v);setAuthError('');}} autoComplete="email"/>
      </div>
      {/* Password input */}
      <div style={{position:'absolute',top:244+noticeShift,left:24,right:24}}>
        <FloatInput label="비밀번호" type="password" value={authPassword} onChange={v=>{setAuthPassword(v);setAuthError('');}} autoComplete="current-password"/>
      </div>
      {/* Find password link */}
      <div style={{position:'absolute',top:332+noticeShift,left:24,right:24,display:'flex',justifyContent:'center'}}>
        <button style={{background:'none',border:'none',color:'#909090',fontSize:13,cursor:'pointer',fontFamily:'inherit',padding:'4px 0'}}
          onClick={()=>{setAuthError('');setAuthNotice('');setAuthEmail('');setForgotTab('id');setForgotResult(null);setAuthFlow('forgot');}}>
          아이디 찾기 · 비밀번호 찾기
        </button>
      </div>
      {/* Error */}
      {authError&&<div style={{position:'absolute',top:364+noticeShift,left:24,right:24,fontSize:13,color:'var(--color-error)',lineHeight:'18px'}}>{authError}</div>}
      {/* 이메일로 로그인하기 */}
      <button style={{...authPrimaryBtn,top:376+noticeShift,opacity:authBusy?0.6:1}} disabled={authBusy}
        onClick={async()=>{
          if(!authEmail||!authPassword){setAuthError('이메일과 비밀번호를 입력해주세요.');return;}
          setAuthBusy(true);setAuthError('');
          const {error}=await supabase.auth.signInWithPassword({email:authEmail,password:authPassword});
          setAuthBusy(false);
          if(error)setAuthError(error.message==='Invalid login credentials'?'이메일 또는 비밀번호가 올바르지 않아요.':error.message);
        }}>
        {authBusy?'로그인 중…':'이메일로 로그인하기'}
      </button>
      {/* 또는 divider */}
      <div style={{position:'absolute',top:440+noticeShift,left:24,right:24,display:'flex',alignItems:'center',gap:12}}>
        <div style={{flex:1,height:1,backgroundColor:'var(--color-outline-variant)'}}/>
        <span style={{fontSize:13,color:'var(--color-on-surface-muted)'}}>또는</span>
        <div style={{flex:1,height:1,backgroundColor:'var(--color-outline-variant)'}}/>
      </div>
      {/* Google로 계속하기 */}
      <button style={{...authGhostBtn,top:480+noticeShift,display:'flex',alignItems:'center',justifyContent:'center',gap:10}}
        onClick={()=>supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}})}>
        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/><path fill="none" d="M0 0h48v48H0z"/></svg>
        Google로 계속하기
      </button>
      {/* 회원가입 */}
      <div style={{...authInlineRow,position:'absolute',top:548+noticeShift,left:0,right:0}}>
        <span style={authInlineText}>계정이 없으신가요?</span>
        <button style={authInlineLinkBtn}
          onClick={()=>{resetSignupForm();setAuthNotice('');setAuthFlow('terms');}}>
          회원가입
        </button>
      </div>
      {/* 로그인 없이 기기 저장으로 계속 */}
      <div style={{position:'absolute',top:596+noticeShift,left:24,right:24,display:'flex',justifyContent:'center'}}>
        <button onClick={backToDeviceMode}
          style={{background:'none',border:'none',color:'var(--color-on-surface-variant)',fontSize:14,cursor:'pointer',fontFamily:'inherit',padding:'8px 4px',textDecoration:'underline',textUnderlineOffset:3}}>
          로그인 없이 기기 저장으로 계속하기
        </button>
      </div>
      </div>
    </div>
  );};

  const startResendCooldown=()=>{
    setResendCooldown(60);
    const tick=setInterval(()=>setResendCooldown(n=>{if(n<=1){clearInterval(tick);return 0;}return n-1;}),1000);
  };

  const resetSignupForm=()=>{
    setAuthError('');setOtpInput('');setOtpError('');setSignupDone(false);
    setSignupNickname('');setSignupUsername('');
    setUsernameCheck('idle');setUsernameCheckMsg('');
    setTermsAgreedAt('');
    setConsentAge14(false);setConsentService(false);setConsentPrivacy(false);
    setConsentSensitive(false);setConsentAiTransfer(false);setConsentMarketing(false);
    setAuthPassword('');setAuthConfirm('');
  };

  const currentConsent=():ConsentInput=>({
    age14:consentAge14,service:consentService,privacy:consentPrivacy,sensitive:consentSensitive,
    aiTransfer:consentAiTransfer,marketing:consentMarketing,
    termsAgreedAt:termsAgreedAt||new Date().toISOString(),
    sensitiveAgreedAt:termsAgreedAt||new Date().toISOString(),
  });

  const handleUsernameCheck=async()=>{
    const err=validateUsername(signupUsername);
    if(err){setUsernameCheck('error');setUsernameCheckMsg(err);return;}
    setUsernameCheck('checking');setUsernameCheckMsg('');
    const res=await checkUsernameAvailable(signupUsername);
    if(res.available===true){setUsernameCheck('available');setUsernameCheckMsg('사용할 수 있는 아이디예요.');}
    else if(res.available===false){setUsernameCheck('taken');setUsernameCheckMsg('이미 사용 중인 아이디예요.');}
    else{setUsernameCheck('unknown');setUsernameCheckMsg('중복 확인 기능을 준비 중이에요. 가입할 때 중복 여부를 다시 확인해요.');}
  };

  const ensureUsernameOk=async():Promise<boolean>=>{
    const uErr=validateUsername(signupUsername);
    if(uErr){setAuthError(uErr);return false;}
    if(usernameCheck==='taken'){setAuthError('이미 사용 중인 아이디예요. 다른 아이디를 입력해주세요.');return false;}
    if(usernameCheck==='available'||usernameCheck==='unknown')return true;
    setUsernameCheck('checking');
    const res=await checkUsernameAvailable(signupUsername);
    if(res.available===true){setUsernameCheck('available');setUsernameCheckMsg('사용할 수 있는 아이디예요.');return true;}
    if(res.available===false){
      setUsernameCheck('taken');setUsernameCheckMsg('이미 사용 중인 아이디예요.');
      setAuthError('이미 사용 중인 아이디예요. 다른 아이디를 입력해주세요.');
      return false;
    }
    setUsernameCheck('unknown');setUsernameCheckMsg('중복 확인 기능을 준비 중이에요. 가입할 때 중복 여부를 다시 확인해요.');
    return true;
  };

  // 이미 가입된 이메일: 인증 메일을 보내지 않고 이메일은 유지한 채 로그인 화면으로 보낸다.
  const DUPLICATE_EMAIL_NOTICE='이미 가입한 적이 있어요. 로그인으로 이동할게요.';
  const moveToLoginForDuplicateEmail=()=>{
    setAuthBusy(false);
    setAuthPassword('');setAuthConfirm('');
    setSnackbar(DUPLICATE_EMAIL_NOTICE);
    setAuthFlow('login');
  };

  const submitEmailSignup=async()=>{
    const nickErr=validateNickname(signupNickname); if(nickErr){setAuthError(nickErr);return;}
    const eErr=validateEmail(authEmail); if(eErr){setAuthError(eErr);return;}
    const pErr=validatePassword(authPassword,authConfirm); if(pErr){setAuthError(pErr);return;}
    if(!termsAgreedAt){setAuthError('약관 동의를 먼저 완료해주세요.');return;}
    setAuthBusy(true);setAuthError('');
    // 가입된 이메일이면 인증 메일 발송(signUp) 전에 즉시 로그인으로 안내한다.
    const emailState=await checkEmailAvailable(authEmail);
    if(emailState==='taken'){moveToLoginForDuplicateEmail();return;}
    const ok=await ensureUsernameOk();
    if(!ok){setAuthBusy(false);return;}
    const consent=currentConsent();
    const {data,error}=await supabase.auth.signUp({
      email:authEmail.trim(),password:authPassword,
      options:{data:{nickname:signupNickname.trim(),username:signupUsername.trim().toLowerCase(),...consentMetadata(consent)}},
    });
    if(error){
      setAuthBusy(false);
      setAuthError(/already registered|already been registered/i.test(error.message)?'이미 가입된 이메일이에요. 로그인해 주세요.':error.message);
      return;
    }
    // SQL(check_email_available) 미적용 환경 방어: Supabase는 이미 가입된 이메일이면 identities가 빈 사용자를 돌려준다.
    if(data?.user&&Array.isArray((data.user as any).identities)&&(data.user as any).identities.length===0){
      moveToLoginForDuplicateEmail();return;
    }
    if(data.session?.user){
      // 이메일 인증이 생략되는 설정이면 세션이 바로 생긴다.
      const p=buildProfile(data.session.user,signupNickname,signupUsername,consent);
      const saved=await saveProfile(p);
      setProfile(p);setProfileComplete(true);setProfileChecked(true);
      setAuthBusy(false);
      if(saved.uniqueConflict)setSnackbar('아이디가 이미 사용 중이에요. 다시 가입해 주세요.');
      else{setSignupCompleteName(signupNickname.trim());setShowSignupComplete(true);}
      return;
    }
    setAuthBusy(false);
    startResendCooldown();
    setOtpInput('');setOtpError('');
    setSignupDone(true);
  };

  const verifySignupOtp=async()=>{
    setAuthBusy(true);setOtpError('');
    const {data,error}=await supabase.auth.verifyOtp({email:authEmail.trim(),token:otpInput,type:'signup'});
    if(error){
      setAuthBusy(false);
      setOtpError(error.message==='Token has expired or is invalid'?'코드가 올바르지 않거나 만료됐어요. 다시 받아주세요.':error.message);
      return;
    }
    const verifiedUser=data.session?.user||data.user;
    if(verifiedUser){
      const p=profileFromUser(verifiedUser);
      if(p){
        const saved=await saveProfile(p);
        setProfile(p);setProfileComplete(isProfileComplete(p));setProfileChecked(true);
        if(saved.uniqueConflict)setSnackbar('아이디가 이미 사용 중이에요. MY 탭에서 확인해 주세요.');
        else{setSignupCompleteName(p.nickname||signupNickname.trim());setShowSignupComplete(true);}
      }
    }
    setAuthBusy(false);
    setSignupDone(false);setOtpInput('');setOtpError('');
  };

  const submitGoogleSignup=async()=>{
    const user=session?.user;
    if(!user)return;
    const nickErr=validateNickname(signupNickname); if(nickErr){setAuthError(nickErr);return;}
    const pErr=validatePassword(authPassword,authConfirm); if(pErr){setAuthError(pErr);return;}
    if(!termsAgreedAt){setAuthError('약관 동의를 먼저 완료해주세요.');setGoogleStep('terms');return;}
    setAuthBusy(true);setAuthError('');
    const ok=await ensureUsernameOk();
    if(!ok){setAuthBusy(false);return;}
    const consent=currentConsent();
    const {data,error}=await supabase.auth.updateUser({
      password:authPassword,
      data:{nickname:signupNickname.trim(),username:signupUsername.trim().toLowerCase(),...consentMetadata(consent)},
    });
    if(error){
      setAuthBusy(false);
      setAuthError(/password|weak|same/i.test(error.message)?'비밀번호를 설정하지 못했어요. 8자 이상의 다른 비밀번호로 다시 시도해 주세요.':error.message);
      return;
    }
    const updatedUser=data.user||user;
    const p=buildProfile(updatedUser,signupNickname,signupUsername,consent);
    const saved=await saveProfile(p);
    setProfile(p);setProfileComplete(true);setProfileChecked(true);
    setAuthBusy(false);setAuthPassword('');setAuthConfirm('');
    if(saved.uniqueConflict){setSnackbar('아이디가 이미 사용 중이에요. 다른 아이디로 다시 시도해 주세요.');setProfileComplete(false);}
    else{setSignupCompleteName(signupNickname.trim());setShowSignupComplete(true);}
  };

  const ForgotView=()=>{
    const switchTab=(tab:'id'|'password')=>{setForgotTab(tab);setAuthError('');setForgotResult(null);};
    const backToLogin=()=>{setAuthError('');setForgotResult(null);setAuthPassword('');setAuthConfirm('');setAuthFlow('login');};
    const submitFindId=async()=>{
      const eErr=validateEmail(authEmail); if(eErr){setAuthError(eErr);return;}
      setAuthBusy(true);setAuthError('');setForgotResult(null);
      const res=await findUsernameByEmail(authEmail);
      setAuthBusy(false);
      if(res.username){
        setForgotResult({kind:'found',message:`가입한 아이디는 ${maskUsername(res.username)} 입니다.\n개인정보 보호를 위해 일부를 가렸어요.`});
      }else if(res.source==='rpc'){
        setForgotResult({kind:'not_found',message:'이 이메일로 가입된 아이디를 찾을 수 없어요.'});
      }else{
        setForgotResult({kind:'unavailable',message:'아이디 찾기 기능을 준비 중이에요. 비밀번호 찾기로 재설정하거나 고객센터로 문의해 주세요.'});
      }
    };
    const submitReset=async()=>{
      const eErr=validateEmail(authEmail); if(eErr){setAuthError(eErr);return;}
      setAuthBusy(true);setAuthError('');setForgotResult(null);
      const {error}=await supabase.auth.resetPasswordForEmail(authEmail.trim(),{redirectTo:window.location.origin});
      setAuthBusy(false);
      if(error)setAuthError(error.message);
      else setForgotResult({kind:'sent',message:`${authEmail.trim()}로 비밀번호 재설정 링크를 보냈어요.\n메일함을 확인해 주세요.`});
    };
    return(
      <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
        <div style={{padding:'12px 16px 0',flexShrink:0}}>
          <button onClick={backToLogin} style={{background:'none',border:'none',cursor:'pointer',padding:'8px 4px',display:'flex',alignItems:'center',gap:4,color:'var(--color-on-surface-variant)',fontFamily:'inherit',fontSize:14}}>
            {sym('arrow_back',20,'var(--color-on-surface-variant)')} 뒤로
          </button>
        </div>
        <div style={{padding:'8px 24px 0',flexShrink:0}}>
          <div style={{fontSize:24,fontWeight:700,color:'var(--color-on-surface)',letterSpacing:-0.5,lineHeight:'32px'}}>아이디·비밀번호를 잊으셨나요?</div>
        </div>
        {/* 탭: 아이디 찾기 / 비밀번호 찾기 */}
        <div style={{display:'flex',padding:'16px 24px 0',flexShrink:0}}>
          {(['id','password'] as const).map(tab=>(
            <button key={tab} onClick={()=>switchTab(tab)}
              style={{flex:1,height:44,background:'none',border:'none',borderBottom:`2px solid ${forgotTab===tab?'var(--color-primary)':'var(--color-outline-variant)'}`,color:forgotTab===tab?'var(--color-primary)':'var(--color-on-surface-muted)',fontSize:15,fontWeight:forgotTab===tab?700:500,cursor:'pointer',fontFamily:'inherit'}}>
              {tab==='id'?'아이디 찾기':'비밀번호 찾기'}
            </button>
          ))}
        </div>
        <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'20px 24px 24px',display:'flex',flexDirection:'column',gap:12}}>
          <div style={{fontSize:14,color:'var(--color-on-surface-variant)',lineHeight:'21px'}}>
            {forgotTab==='id'
              ?'가입한 이메일을 입력하면 가입한 아이디를 알려드려요.'
              :'가입한 이메일을 입력하면 비밀번호 재설정 링크를 보내드려요.'}
          </div>
          <input style={authInput} type="email" placeholder="이메일" value={authEmail}
            onChange={e=>{setAuthEmail(e.target.value);setAuthError('');setForgotResult(null);}} autoComplete="email"/>
          {authError&&<div role="alert" style={{fontSize:13,color:'var(--color-error)',lineHeight:'18px'}}>{authError}</div>}
          {forgotResult&&(
            <div style={{backgroundColor:(forgotResult.kind==='found'||forgotResult.kind==='sent')?'var(--color-surface-container)':'transparent',borderRadius:12,padding:(forgotResult.kind==='found'||forgotResult.kind==='sent')?16:0,fontSize:14,lineHeight:'22px',color:'var(--color-on-surface)',whiteSpace:'pre-line'}}>
              {forgotResult.message}
            </div>
          )}
          {(forgotResult?.kind==='found'||forgotResult?.kind==='sent')&&(
            <button style={{height:44,minHeight:44,flexShrink:0,borderRadius:100,border:'1px solid #909090',backgroundColor:'transparent',color:'var(--color-on-surface)',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}} onClick={backToLogin}>
              로그인으로 돌아가기
            </button>
          )}
        </div>
        <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
          <button style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:authBusy?0.6:1}}
            disabled={authBusy} onClick={forgotTab==='id'?submitFindId:submitReset}>
            {authBusy?'확인 중…':(forgotTab==='id'?'아이디 찾기':'재설정 링크 보내기')}
          </button>
        </div>
      </div>
    );
  };

  // P0-3: 비밀번호 재설정 링크로 들어온 사용자 전용 — 새 비밀번호 설정 화면
  const ResetPasswordView=()=>{
    const submitNewPassword=async()=>{
      const pErr=validatePassword(authPassword,authConfirm); if(pErr){setAuthError(pErr);return;}
      setAuthBusy(true);setAuthError('');
      const {error}=await supabase.auth.updateUser({password:authPassword});
      setAuthBusy(false);
      if(error){
        setAuthError(/should be different|same|weak|length|password/i.test(error.message)
          ?'비밀번호를 변경하지 못했어요. 8자 이상의 다른 비밀번호로 다시 시도해 주세요.'
          :'비밀번호를 변경하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      try{await supabase.auth.signOut();}catch{}
      setResetPasswordMode(false);
      setSession(null);
      setAuthPassword('');setAuthConfirm('');
      setAuthNotice('비밀번호를 변경했어요. 새 비밀번호로 로그인해 주세요');
      setAuthFlow('login');
    };
    return(
      <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
        <div style={{padding:'12px 24px 0',flexShrink:0}}>
          <div style={{fontSize:22,fontWeight:700,lineHeight:'32px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>새 비밀번호 설정</div>
          <div style={{fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',marginTop:4}}>새로 사용할 비밀번호를 입력해 주세요.</div>
        </div>
        <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'24px 24px 24px',display:'flex',flexDirection:'column',gap:14}}>
          <FloatInput label="새 비밀번호" hint="새 비밀번호 (8자 이상)" type="password" value={authPassword} onChange={v=>{setAuthPassword(v);setAuthError('');}} autoComplete="new-password"/>
          <FloatInput label="새 비밀번호 재입력" hint="새 비밀번호 재입력" type="password" value={authConfirm} onChange={v=>{setAuthConfirm(v);setAuthError('');}} autoComplete="new-password"/>
          {authError&&<div role="alert" style={{fontSize:13,lineHeight:'18px',color:'var(--color-error)'}}>{authError}</div>}
        </div>
        <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
          <button style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:authBusy?0.6:1}}
            disabled={authBusy} onClick={submitNewPassword}>
            {authBusy?'변경 중…':'비밀번호 변경하기'}
          </button>
        </div>
      </div>
    );
  };

  const UsernameField=()=>(
    <div style={{flexShrink:0}}>
      <div style={{display:'flex',gap:8,alignItems:'center'}}>
        <div style={{flex:1,minWidth:0}}>
          <FloatInput label="아이디" hint="아이디 (영문 소문자·숫자·_ 4~20자)" type="text" value={signupUsername}
            onChange={v=>{setSignupUsername(v);setUsernameCheck('idle');setUsernameCheckMsg('');setAuthError('');}} autoComplete="username"/>
        </div>
        <button onClick={handleUsernameCheck} disabled={usernameCheck==='checking'}
          style={{height:56,padding:'0 12px',borderRadius:8,border:'1.5px solid var(--color-primary)',backgroundColor:'transparent',color:'var(--color-primary)',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap',flexShrink:0,opacity:usernameCheck==='checking'?0.6:1}}>
          {usernameCheck==='checking'?'확인 중…':'중복 확인'}
        </button>
      </div>
      {usernameCheckMsg&&(
        <div style={{fontSize:12,lineHeight:'18px',marginTop:4,paddingLeft:4,color:usernameCheck==='available'?'var(--color-primary)':usernameCheck==='taken'||usernameCheck==='error'?'var(--color-error)':'var(--color-on-surface-muted)'}}>
          {usernameCheckMsg}
        </div>
      )}
    </div>
  );

  const SignupView=()=>signupDone?(
    <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
      <div style={{padding:'12px 16px 0',flexShrink:0}}>
        <button onClick={()=>{setSignupDone(false);setOtpInput('');setOtpError('');}} aria-label="뒤로"
          style={{background:'none',border:'none',cursor:'pointer',display:'flex',alignItems:'center',gap:4,color:'var(--color-on-surface-variant)',fontFamily:'inherit',fontSize:14,padding:'8px 4px'}}>
          {sym('arrow_back',20,'var(--color-on-surface-variant)')}
        </button>
      </div>
      <div style={{padding:'8px 24px 0',flexShrink:0}}>
        <div style={{fontSize:22,fontWeight:700,lineHeight:'32px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>인증 코드를 입력해주세요</div>
        <div style={{fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',marginTop:4}}>
          <b>{authEmail}</b>로 6자리 코드를 보냈어요. 10분 안에 입력해주세요.
        </div>
      </div>
      <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'24px 24px 24px'}}>
        <input
          style={{width:'100%',height:56,borderRadius:4,border:'1px solid #909090',backgroundColor:'transparent',fontSize:28,fontWeight:700,letterSpacing:12,textAlign:'center',fontFamily:'inherit',color:'var(--color-on-surface)',outline:'none',boxSizing:'border-box'}}
          type="text" inputMode="numeric" maxLength={6} placeholder="000000"
          value={otpInput} onChange={e=>{setOtpInput(e.target.value.replace(/\D/g,''));setOtpError('');}}/>
        {otpError&&<div style={{fontSize:13,color:'var(--color-error)',lineHeight:'18px',marginTop:12}}>{otpError}</div>}
        <button style={{marginTop:12,background:'none',border:'none',color:resendCooldown?'var(--color-on-surface-muted)':'var(--color-primary)',fontSize:14,cursor:resendCooldown?'default':'pointer',fontFamily:'inherit',padding:'4px 0'}}
          disabled={!!resendCooldown} onClick={async()=>{
            const {error}=await supabase.auth.resend({type:'signup',email:authEmail.trim()});
            if(!error)startResendCooldown();
          }}>
          {resendCooldown?`재전송 가능까지 ${resendCooldown}초`:'인증 코드 다시 받기'}
        </button>
      </div>
      <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
        <button style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:(authBusy||otpInput.length!==6)?0.6:1}}
          disabled={authBusy||otpInput.length!==6} onClick={verifySignupOtp}>
          {authBusy?'확인 중…':'인증 완료'}
        </button>
      </div>
    </div>
  ):(
    <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
      <div style={{padding:'12px 16px 0',flexShrink:0}}>
        <button onClick={()=>{setAuthError('');setAuthFlow('terms');}} aria-label="뒤로"
          style={{background:'none',border:'none',cursor:'pointer',display:'flex',alignItems:'center',gap:4,color:'var(--color-on-surface-variant)',fontFamily:'inherit',fontSize:14,padding:'8px 4px'}}>
          {sym('arrow_back',20,'var(--color-on-surface-variant)')}
        </button>
      </div>
      <div style={{padding:'8px 24px 0',flexShrink:0}}>
        <div style={{fontSize:22,fontWeight:700,lineHeight:'32px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>회원가입</div>
        <div style={{fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',marginTop:2}}>약관 동의를 마쳤어요. 계정 정보를 입력해 주세요.</div>
      </div>
      <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'16px 24px 24px',display:'flex',flexDirection:'column',gap:14}}>
        {/* 닉네임 */}
        <FloatInput label="닉네임" hint="닉네임 (2~20자)" type="text" value={signupNickname}
          onChange={v=>{setSignupNickname(v);setAuthError('');}} autoComplete="nickname"/>
        {/* 아이디 + 중복 확인 */}
        {UsernameField()}
        {/* 이메일 */}
        <FloatInput label="이메일" type="email" value={authEmail}
          onChange={v=>{setAuthEmail(v);setAuthError('');}} autoComplete="email"/>
        {/* 비밀번호 */}
        <FloatInput label="비밀번호" hint="비밀번호 (8자 이상)" type="password" value={authPassword}
          onChange={v=>{setAuthPassword(v);setAuthError('');}} autoComplete="new-password"/>
        {/* 비밀번호 재입력 */}
        <FloatInput label="비밀번호 재입력" type="password" value={authConfirm}
          onChange={v=>{setAuthConfirm(v);setAuthError('');}} autoComplete="new-password"/>
        <div style={{fontSize:13,lineHeight:'20px',color:'var(--color-on-surface-muted)',flexShrink:0}}>
          이름·전화번호·생년월일은 가입에 필요하지 않아요.
        </div>
        {authError&&<div role="alert" style={{fontSize:13,color:'var(--color-error)',lineHeight:'18px',flexShrink:0}}>{authError}</div>}
      </div>
      <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
        <button style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:authBusy?0.6:1}}
          disabled={authBusy} onClick={submitEmailSignup}>
          {authBusy?'가입 중…':'다음'}
        </button>
        <div style={{...authInlineRow,marginTop:12}}>
          <span style={authInlineText}>이미 계정이 있나요?</span>
          <button style={authInlineLinkBtn}
            onClick={()=>{setAuthError('');setAuthPassword('');setAuthConfirm('');setAuthFlow('login');}}>
            로그인
          </button>
        </div>
      </div>
    </div>
  );

  // 구글 OAuth 첫 가입 → 약관 동의 후 추가 정보(닉네임·아이디·비밀번호·재입력) 입력
  const GoogleSignupView=()=>{
    const email=session?.user?.email||'';
    return(
      <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
        <div style={{padding:'12px 16px 0',flexShrink:0,display:'flex',justifyContent:'flex-end'}}>
          <button onClick={async()=>{await supabase.auth.signOut();setAuthError('');setAuthFlow('login');}}
            style={{background:'none',border:'none',color:'var(--color-on-surface-variant)',fontSize:13,cursor:'pointer',fontFamily:'inherit',padding:'8px 4px',textDecoration:'underline'}}>
            다른 계정으로 로그인
          </button>
        </div>
        <div style={{padding:'8px 24px 0',flexShrink:0}}>
          <div style={{fontSize:22,fontWeight:700,lineHeight:'32px',color:'var(--color-on-surface)',letterSpacing:-0.5}}>가입 정보 입력</div>
          <div style={{fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',marginTop:4}}>
            <b>{email}</b> 구글 계정으로 가입해요.<br/>닉네임과 아이디, 비밀번호를 설정하면 이메일로도 로그인할 수 있어요.
          </div>
        </div>
        <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'16px 24px 24px',display:'flex',flexDirection:'column',gap:14}}>
          <FloatInput label="닉네임" hint="닉네임 (2~20자)" type="text" value={signupNickname}
            onChange={v=>{setSignupNickname(v);setAuthError('');}} autoComplete="nickname"/>
          {UsernameField()}
          <FloatInput label="비밀번호" hint="비밀번호 (8자 이상)" type="password" value={authPassword}
            onChange={v=>{setAuthPassword(v);setAuthError('');}} autoComplete="new-password"/>
          <FloatInput label="비밀번호 재입력" type="password" value={authConfirm}
            onChange={v=>{setAuthConfirm(v);setAuthError('');}} autoComplete="new-password"/>
          {authError&&<div role="alert" style={{fontSize:13,color:'var(--color-error)',lineHeight:'18px',flexShrink:0}}>{authError}</div>}
        </div>
        <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
          <button style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit',opacity:authBusy?0.6:1}}
            disabled={authBusy} onClick={submitGoogleSignup}>
            {authBusy?'저장 중…':'가입 완료'}
          </button>
        </div>
      </div>
    );
  };

  const TermsView=(forGoogle=false)=>{
    const requiredOk=consentAge14&&consentService&&consentPrivacy&&consentSensitive;
    const allChecked=requiredOk&&consentAiTransfer&&consentMarketing;
    const toggleAll=()=>{
      const v=!allChecked;
      setConsentAge14(v);setConsentService(v);setConsentPrivacy(v);setConsentSensitive(v);setConsentAiTransfer(v);setConsentMarketing(v);
    };
    const items:{key:string;required:boolean;label:string;checked:boolean;onChange:()=>void;doc?:PolicyDocType;note?:string}[]=[
      {key:'age14',required:true,label:'만 14세 이상입니다',checked:consentAge14,onChange:()=>setConsentAge14(v=>!v)},
      {key:'service',required:true,label:'서비스 이용약관 동의',checked:consentService,onChange:()=>setConsentService(v=>!v),doc:'terms'},
      {key:'privacy',required:true,label:'개인정보 수집·이용 동의',checked:consentPrivacy,onChange:()=>setConsentPrivacy(v=>!v),doc:'privacy'},
      {key:'sensitive',required:true,label:'민감정보(건강정보) 수집·이용 동의',checked:consentSensitive,onChange:()=>setConsentSensitive(v=>!v),doc:'sensitive'},
      {key:'ai',required:false,label:'AI 기록 정리·음성 입력 국외 이전 동의',checked:consentAiTransfer,onChange:()=>setConsentAiTransfer(v=>!v),doc:'ai_transfer',note:'미동의 시 AI 정리 없이 직접 입력만 사용할 수 있어요.'},
      {key:'marketing',required:false,label:'서비스 소식·업데이트 알림(마케팅) 수신 동의',checked:consentMarketing,onChange:()=>setConsentMarketing(v=>!v)},
    ];
    const goNext=()=>{
      if(!requiredOk)return;
      setTermsAgreedAt(new Date().toISOString());
      if(forGoogle)setGoogleStep('profile');
      else setAuthFlow('signup');
    };
    const Checkbox=({checked,label,onTap}:{checked:boolean;label:string;onTap:()=>void})=>(
      <button onClick={onTap} aria-label={label} aria-pressed={checked}
        style={{width:24,height:24,borderRadius:6,border:`2px solid ${checked?'var(--color-primary)':'#c0b8cc'}`,background:checked?'var(--color-primary)':'transparent',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,padding:0,marginTop:1}}>
        {checked&&<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-6" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
      </button>
    );
    return(
      <div style={{display:'flex',flexDirection:'column',height:'var(--app-vh)',maxHeight:'var(--app-vh)',backgroundColor:'var(--color-background)'}}>
        <div style={{padding:'12px 16px 0',flexShrink:0}}>
          {forGoogle
            ?<div style={{height:36}}/>
            :<button onClick={()=>setAuthFlow('login')} aria-label="뒤로"
              style={{background:'none',border:'none',cursor:'pointer',display:'flex',alignItems:'center',color:'var(--color-on-surface-variant)',fontFamily:'inherit',fontSize:14,padding:'8px 4px'}}>
              {sym('arrow_back',20,'var(--color-on-surface-variant)')}
            </button>}
        </div>
        <div style={{padding:'8px 24px 0',flexShrink:0}}>
          <div style={{fontSize:24,fontWeight:700,lineHeight:'34px',color:'var(--color-on-surface)',letterSpacing:-0.3}}>이용 약관 동의</div>
          <div style={{fontSize:14,lineHeight:'22px',color:'var(--color-on-surface-variant)',marginTop:2}}>서비스 이용을 위해 약관에 동의해 주세요.</div>
        </div>
        <div style={{flex:1,minHeight:0,overflowY:'auto',padding:'16px 16px 24px'}}>
          {/* 전체 동의 */}
          <div style={{backgroundColor:'var(--color-surface-container)',borderRadius:16,padding:'16px 20px',display:'flex',alignItems:'center',gap:12}}>
            <Checkbox checked={allChecked} label="전체 동의" onTap={toggleAll}/>
            <span style={{fontSize:16,fontWeight:600,color:'var(--color-on-surface)'}}>전체 동의</span>
          </div>
          <div style={{height:1,backgroundColor:'var(--color-outline-variant)',margin:'16px 8px'}}/>
          {/* 개별 항목: 필수 4 · 선택 2 */}
          <div style={{display:'flex',flexDirection:'column',gap:2}}>
            {items.map(it=>(
              <div key={it.key} style={{display:'flex',alignItems:'flex-start',gap:12,padding:'10px 8px'}}>
                <Checkbox checked={it.checked} label={it.label} onTap={it.onChange}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:15,lineHeight:'22px',color:'var(--color-on-surface)'}}>
                    {it.required
                      ?<span style={{color:'var(--color-primary)',fontWeight:600,marginRight:4}}>[필수]</span>
                      :<span style={{color:'var(--color-on-surface-muted)',fontWeight:400,marginRight:4}}>[선택]</span>}
                    {it.label}
                  </div>
                  {it.note&&<div style={{fontSize:12,lineHeight:'18px',color:'var(--color-on-surface-muted)',marginTop:2}}>{it.note}</div>}
                </div>
                {it.doc&&(
                  <button onClick={()=>setPolicyDoc(it.doc as PolicyDocType)}
                    style={{background:'none',border:'none',color:'#909090',fontSize:13,lineHeight:'22px',cursor:'pointer',fontFamily:'inherit',padding:'0 4px',minHeight:'auto',minWidth:'auto',display:'inline-flex',alignItems:'center',flexShrink:0,textDecoration:'underline',whiteSpace:'nowrap'}}>
                    전문 보기
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div style={{flexShrink:0,padding:'12px 16px calc(16px + env(safe-area-inset-bottom))',borderTop:'1px solid var(--color-outline-variant)',backgroundColor:'var(--color-background)'}}>
          <button disabled={!requiredOk} onClick={goNext}
            style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:requiredOk?'pointer':'default',fontFamily:'inherit',opacity:requiredOk?1:0.38}}>
            다음
          </button>
        </div>
      </div>
    );
  };

  const AuthFlowScreen=()=>{
    if(authFlow==='onboarding')return OnboardingView();
    if(authFlow==='login')return LoginView();
    if(authFlow==='terms')return TermsView();
    if(authFlow==='signup')return SignupView();
    if(authFlow==='forgot')return ForgotView();
    return null;
  };

  // ── TopAppBar title by screen ──────────────────────────────
  const screenTitle:Record<Screen,string>={home:'Healstory',calendar:'캘린더',healthcard:'건강카드',profile:'MY'};
  const showFab=screen==='home'||screen==='calendar'||screen==='healthcard';

  // ── Category management sheet ──────────────────────────────
  const CAT_PALETTE=['#E8956D','#D96B6B','#845EB0','#6E96D8','#60BFCA','#72C47A','#E4AD5F','#A0A0B0'];
  const symS=(g:string,size=20,color='var(--color-on-surface-variant)')=>(
    <span style={{fontFamily:"'Material Symbols Rounded'",fontSize:size,lineHeight:`${size}px`,fontWeight:400,fontVariationSettings:'"FILL" 0, "GRAD" 0, "opsz" 24',fontStyle:'normal',userSelect:'none' as const,color,flexShrink:0}}>{g}</span>
  );
  // ── 카테고리 삭제·포인터/터치 드래그 순서 이동 ──────────────
  const deleteCat=(name:string)=>{
    if(catList.length<=1){setSnackbar('카테고리는 최소 1개는 남겨 두어야 해요.');return;}
    const target=catList.find(c=>c.name===name);
    if(!target)return;
    updateCatList(l=>l.filter(c=>c.name!==name));
    if(calCat===name)setCalCat('전체');
    finishCatDrag();
    setSnackbar(`"${target.name}" 카테고리를 삭제했어요.`);
  };
  const swapCatList=(from:number,to:number)=>{
    updateCatList(l=>{
      if(from===to||from<0||to<0||from>=l.length||to>=l.length)return l;
      const next=[...l];
      const [moved]=next.splice(from,1);
      next.splice(to,0,moved);
      return next;
    });
  };
  const finishCatDrag=()=>{
    const st=dragCatRef.current;
    if(st?.timer)clearTimeout(st.timer);
    if(st?.docUp)st.docUp();
    dragCatRef.current=null;
    setDragCatIdx(null);
  };
  // 포인터 이벤트 하나로 PC 마우스 드래그와 모바일 터치를 함께 처리한다.
  // - 우측 drag_indicator 핸들은 즉시 드래그, 행을 꾸욱 눌러도(250ms 롱프레스) 드래그 시작.
  const startCatPointer=(i:number,e:React.PointerEvent,immediate:boolean)=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    if(dragCatRef.current)finishCatDrag();
    try{(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);}catch{}
    const st:{idx:number;pointerId:number|null;timer:ReturnType<typeof setTimeout>|null;dragging:boolean;startY:number;docUp?:()=>void}={idx:i,pointerId:e.pointerId??null,timer:null,dragging:immediate,startY:e.clientY};
    const docUp=()=>{if(dragCatRef.current===st)finishCatDrag();};
    document.addEventListener('pointerup',docUp);
    document.addEventListener('pointercancel',docUp);
    st.docUp=()=>{document.removeEventListener('pointerup',docUp);document.removeEventListener('pointercancel',docUp);};
    dragCatRef.current=st;
    if(immediate){
      setDragCatIdx(i);
    }else{
      st.timer=setTimeout(()=>{if(dragCatRef.current===st){st.dragging=true;st.timer=null;setDragCatIdx(st.idx);}},250);
    }
  };
  const moveCatPointer=(e:React.PointerEvent)=>{
    const st=dragCatRef.current;
    if(!st||!st.dragging)return;
    if(st.pointerId!==null&&e.pointerId!==undefined&&e.pointerId!==st.pointerId)return;
    const idx=st.idx;
    const rows=catRowRefs.current;
    const nextRect=idx<rows.length-1?rows[idx+1]?.getBoundingClientRect():null;
    const prevRect=idx>0?rows[idx-1]?.getBoundingClientRect():null;
    // 움직임 한 번에 한 칸씩 이웃 행의 중심선을 넘은 만큼 자리를 바꾼다.
    if(nextRect&&e.clientY>nextRect.top+nextRect.height/2){
      swapCatList(idx,idx+1);st.idx=idx+1;setDragCatIdx(idx+1);
    }else if(prevRect&&e.clientY<prevRect.top+prevRect.height/2){
      swapCatList(idx,idx-1);st.idx=idx-1;setDragCatIdx(idx-1);
    }
  };
  const closeCatSheet=()=>{finishCatDrag();setShowCatSheet(false);setShowAddCat(false);};
  const CatSheet=()=>{
    const handleAddCat=()=>{
      const name=addCatName.trim();
      if(!name)return;
      if(catList.some(c=>c.name===name)){setAddCatError('이미 있는 이름이에요. 다른 이름을 입력해 주세요.');return;}
      updateCatList(l=>[...l,{name,color:addCatColor}]);
      setAddCatName('');setAddCatColor('#E8956D');setAddCatError('');
      setShowAddCat(false);
    };
    const sheetBase:React.CSSProperties={position:'relative',width:'100%',maxWidth:'var(--app-max-w)',boxSizing:'border-box',backgroundColor:'var(--color-elevated-surface)',borderRadius:'24px 24px 0 0',paddingBottom:'env(safe-area-inset-bottom)'};
    return(
      <>
        <div style={{position:'fixed',inset:0,zIndex:50,backgroundColor:'rgba(0,0,0,0.4)'}} onClick={closeCatSheet}/>
        {/* 중앙 flex 정렬 레이어: 셸과 같은 기준으로 좌우를 맞추고, 시트 바깥 클릭은 스크림으로 통과시킨다. */}
        <div style={{position:'fixed',inset:0,zIndex:51,display:'flex',justifyContent:'center',alignItems:'flex-end',pointerEvents:'none'}}>
        {/* Main sheet */}
        {!showAddCat&&(
          <div style={{...sheetBase,pointerEvents:'auto'}} data-cat-sheet>
            <div style={{display:'flex',justifyContent:'center',padding:'12px 0 0'}}>
              <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
            </div>
            <div style={{display:'flex',alignItems:'center',padding:'8px 16px 0',height:56}}>
              <span style={{flex:1,fontSize:18,fontWeight:700,color:'var(--color-on-surface)'}}>카테고리</span>
              <button onClick={closeCatSheet} aria-label="카테고리 닫기" style={{width:40,height:40,border:'none',background:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                {symS('close',24,'var(--color-on-surface-variant)')}
              </button>
            </div>
            <div style={{fontSize:13,color:'var(--color-on-surface-muted)',padding:'0 16px 8px'}}>카테고리를 추가하고 순서를 바꿀 수 있어요</div>
            <div>
              {catList.map((cat,i)=>{
                const dragging=dragCatIdx===i;
                return(
                <div key={cat.name} data-cat-row={cat.name} data-cat-index={i} data-dragging={dragging?'true':'false'}
                  ref={el=>{catRowRefs.current[i]=el;}}
                  onPointerDown={e=>startCatPointer(i,e,false)}
                  onPointerMove={moveCatPointer}
                  onPointerUp={finishCatDrag}
                  onPointerCancel={finishCatDrag}
                  onContextMenu={e=>e.preventDefault()}
                  style={{position:'relative',display:'flex',alignItems:'center',gap:6,padding:'4px 4px 4px 16px',borderTop:'1px solid var(--color-surface-container)',
                    cursor:dragging?'grabbing':'grab',userSelect:'none',WebkitUserSelect:'none',touchAction:'none',
                    backgroundColor:dragging?'var(--color-primary-container)':'transparent',
                    boxShadow:dragging?'0 6px 18px rgba(0,0,0,0.18)':'none',
                    transform:dragging?'scale(1.02) translateY(-2px)':'none',
                    borderRadius:dragging?12:0,zIndex:dragging?2:undefined,
                    transition:dragging?'box-shadow .12s, transform .12s, background-color .12s':'none'}}>
                  <span style={{display:'inline-block',width:10,height:10,borderRadius:'50%',backgroundColor:cat.color,flexShrink:0}}/>
                  <span style={{flex:1,fontSize:16,fontWeight:500,color:'var(--color-on-surface)'}}>{cat.name}</span>
                  <button type="button" data-cat-delete={cat.name} aria-label={`${cat.name} 삭제`}
                    onPointerDown={e=>e.stopPropagation()}
                    onClick={e=>{e.stopPropagation();deleteCat(cat.name);}}
                    style={{width:44,height:48,border:'none',background:'none',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,WebkitTapHighlightColor:'transparent',touchAction:'none'}}>
                    {symS('delete_outline',20,'var(--color-on-surface-muted)')}
                  </button>
                  <button type="button" data-drag-handle={cat.name} aria-label={`${cat.name} 순서 이동`}
                    onPointerDown={e=>{e.stopPropagation();startCatPointer(i,e,true);}}
                    onClick={e=>e.stopPropagation()}
                    style={{width:44,height:48,border:'none',background:'none',cursor:dragging?'grabbing':'grab',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,WebkitTapHighlightColor:'transparent',touchAction:'none'}}>
                    {symS('drag_indicator',24,dragging?'var(--color-primary)':'var(--color-on-surface-variant)')}
                  </button>
                </div>
                );
              })}
            </div>
            <button onClick={()=>{setShowAddCat(true);setAddCatName('');setAddCatColor('#E8956D');setAddCatError('');}}
              style={{display:'flex',alignItems:'center',gap:8,width:'100%',padding:'14px 16px',border:'none',background:'none',cursor:'pointer',borderTop:'1px solid var(--color-surface-container)'}}>
              {symS('add',20,'var(--color-primary)')}
              <span style={{fontSize:15,fontWeight:600,color:'var(--color-primary)'}}>카테고리 추가</span>
            </button>
            <div style={{height:16}}/>
          </div>
        )}
        {/* Add category modal */}
        {showAddCat&&(
          <div style={{...sheetBase,zIndex:52,pointerEvents:'auto'}}>
            <div style={{display:'flex',justifyContent:'center',padding:'12px 0 0'}}>
              <div style={{width:36,height:4,borderRadius:2,backgroundColor:'var(--color-outline-variant)'}}/>
            </div>
            <div style={{display:'flex',alignItems:'center',padding:'8px 16px 0',height:56}}>
              <span style={{flex:1,fontSize:18,fontWeight:700,color:'var(--color-on-surface)'}}>카테고리 추가</span>
            </div>
            <div style={{padding:'8px 16px 24px',display:'flex',flexDirection:'column',gap:16}}>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                <input value={addCatName} onChange={e=>{setAddCatName(e.target.value);setAddCatError('');}}
                  placeholder="예. 이비인후과"
                  style={{width:'100%',boxSizing:'border-box' as const,padding:'14px 16px',borderRadius:12,border:`1.5px solid ${addCatError?'var(--color-error)':'var(--color-outline-variant)'}`,fontSize:16,outline:'none',fontFamily:'inherit',backgroundColor:'var(--color-surface)',color:'var(--color-on-surface)'}}/>
                {addCatError
                  ?<span style={{fontSize:12,color:'var(--color-error)'}}>{addCatError}</span>
                  :<span style={{fontSize:12,color:'var(--color-on-surface-muted)'}}>직접 입력보다 쉬운 이름으로 정해 주세요.</span>
                }
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:8}}>
                <span style={{fontSize:14,fontWeight:600,color:'var(--color-on-surface)'}}>표시 색상</span>
                <div style={{display:'flex',gap:8,flexWrap:'wrap' as const}}>
                  {CAT_PALETTE.map(c=>(
                    <button key={c} onClick={()=>setAddCatColor(c)}
                      style={{width:36,height:36,borderRadius:'50%',border:`3px solid ${addCatColor===c?c:'transparent'}`,outline:`2px solid ${addCatColor===c?c:'transparent'}`,outlineOffset:1,cursor:'pointer',backgroundColor:c,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,padding:0}}>
                      {addCatColor===c&&symS('check',16,'#fff')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div style={{display:'flex',gap:8,padding:'0 16px 24px'}}>
              <button onClick={()=>setShowAddCat(false)}
                style={{flex:1,height:52,borderRadius:14,border:'1.5px solid var(--color-outline-variant)',background:'none',fontSize:16,fontWeight:600,color:'var(--color-on-surface)',cursor:'pointer',fontFamily:'inherit'}}>
                취소
              </button>
              <button onClick={handleAddCat} disabled={!addCatName.trim()}
                style={{flex:1,height:52,borderRadius:14,border:'none',backgroundColor:addCatName.trim()?'var(--color-primary)':'var(--color-surface-container)',fontSize:16,fontWeight:600,color:addCatName.trim()?'#fff':'var(--color-on-surface-muted)',cursor:addCatName.trim()?'pointer':'not-allowed',fontFamily:'inherit'}}>
                추가
              </button>
            </div>
          </div>
        )}
        </div>
      </>
    );
  };

  // ── Signup complete celebration ────────────────────────────
  const CONFETTI_ITEMS=[
    {x:12,delay:0,dur:2.4,color:'#845EB0',size:8,shape:'circle'},
    {x:25,delay:0.3,dur:2.1,color:'#E8956D',size:6,shape:'rect'},
    {x:38,delay:0.1,dur:2.8,color:'#60BFCA',size:7,shape:'circle'},
    {x:52,delay:0.5,dur:2.2,color:'#E4AD5F',size:9,shape:'rect'},
    {x:65,delay:0.2,dur:2.6,color:'#72C47A',size:6,shape:'circle'},
    {x:78,delay:0.4,dur:2.3,color:'#D96B6B',size:8,shape:'rect'},
    {x:88,delay:0.1,dur:2.5,color:'#845EB0',size:7,shape:'circle'},
    {x:20,delay:0.7,dur:2.0,color:'#60BFCA',size:5,shape:'rect'},
    {x:45,delay:0.6,dur:2.7,color:'#E8956D',size:6,shape:'circle'},
    {x:72,delay:0.8,dur:2.4,color:'#E4AD5F',size:8,shape:'rect'},
    {x:33,delay:0.9,dur:2.1,color:'#72C47A',size:5,shape:'circle'},
    {x:58,delay:0.0,dur:2.9,color:'#D96B6B',size:7,shape:'rect'},
  ];
  const SignupCompleteView=()=>(
    <div style={{position:'fixed',inset:0,zIndex:120,backgroundColor:'var(--color-surface)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',overflow:'hidden',maxWidth:'var(--app-max-w)',margin:'0 auto'}}>
      <style>{`
        @keyframes confettiFall{0%{transform:translateY(-10px) rotate(0deg);opacity:1}100%{transform:translateY(110vh) rotate(540deg);opacity:0}}
        @keyframes mascotPop{0%{transform:scale(0.4) rotate(-8deg);opacity:0}55%{transform:scale(1.12) rotate(4deg);opacity:1}75%{transform:scale(0.96) rotate(-2deg)}100%{transform:scale(1) rotate(0deg);opacity:1}}
        @keyframes fadeUp{0%{opacity:0;transform:translateY(16px)}100%{opacity:1;transform:translateY(0)}}
      `}</style>
      {CONFETTI_ITEMS.map((p,i)=>(
        <div key={i} style={{position:'absolute',top:-12,left:`${p.x}%`,width:p.size,height:p.size,
          borderRadius:p.shape==='circle'?'50%':'2px',backgroundColor:p.color,
          animation:`confettiFall ${p.dur}s ${p.delay}s ease-in infinite`}}/>
      ))}
      <img src="/assets/signup_complete.png" alt=""
        style={{width:220,height:220,objectFit:'contain',
          animation:'mascotPop 0.7s cubic-bezier(0.34,1.56,0.64,1) forwards'}}/>
      <div style={{textAlign:'center',marginTop:20,padding:'0 24px',animation:'fadeUp 0.5s 0.4s ease-out both'}}>
        <div style={{fontSize:24,fontWeight:700,color:'var(--color-on-surface)',lineHeight:'32px'}}>가입이 완료됐어요</div>
        {signupCompleteName&&(
          <div style={{fontSize:15,color:'var(--color-on-surface-variant)',marginTop:8,lineHeight:'22px'}}>
            반가워요, <b style={{color:'var(--color-primary)'}}>{signupCompleteName}</b>님!
          </div>
        )}
      </div>
      <div style={{position:'absolute',bottom:'calc(32px + env(safe-area-inset-bottom))',left:16,right:16,animation:'fadeUp 0.5s 0.6s ease-out both'}}>
        <button onClick={()=>setShowSignupComplete(false)}
          style={{width:'100%',height:52,borderRadius:100,border:'none',backgroundColor:'var(--color-primary)',color:'white',fontSize:16,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
          홈으로
        </button>
      </div>
    </div>
  );

  // ── Auth gate ──────────────────────────────────────────────
  if(session===undefined){
    return(
      <div style={{...shell,alignItems:'center',justifyContent:'center',gap:16}}>
        <div style={{width:72,height:72,borderRadius:22,backgroundColor:'var(--color-primary)',display:'flex',alignItems:'center',justifyContent:'center'}}>
          {sym('favorite',36,'white')}
        </div>
        <div style={{fontSize:28,fontWeight:700,color:'var(--color-on-surface)',letterSpacing:-0.5,fontFamily:'var(--font-sans)'}}>Healstory</div>
        <div style={{fontSize:15,color:'var(--color-on-surface-variant)',fontFamily:'var(--font-sans)'}}>내 건강 기록, 더 쉽게</div>
      </div>
    );
  }
  // 비밀번호 재설정 링크(type=recovery)로 진입 — 세션 유무와 관계없이 새 비밀번호 설정 화면을 먼저 보여준다.
  if(resetPasswordMode){
    return(
      <div style={{...shell,position:'relative',paddingTop:'env(safe-area-inset-top)'}}>
        {ResetPasswordView()}
        {snackbar&&<Snackbar message={snackbar} onDismiss={()=>setSnackbar('')}/>}
      </div>
    );
  }
  if(!session&&!deviceMode){
    return(
      <div style={{...shell,position:'relative',paddingTop:'env(safe-area-inset-top)'}}>
        {AuthFlowScreen()}
        {PolicyOverlay()}
        {snackbar&&<Snackbar message={snackbar} onDismiss={()=>setSnackbar('')}/>}
      </div>
    );
  }

  // 구글 OAuth 첫 가입 → 약관 동의 + 추가 정보 입력을 마쳐야 메인으로 들어간다.
  const googleSession=!!session?.user&&isGoogleUser(session.user);
  if(googleSession&&!profileChecked){
    return(
      <div style={{...shell,alignItems:'center',justifyContent:'center',gap:16}}>
        <div style={{fontSize:15,color:'var(--color-on-surface-variant)',fontFamily:'var(--font-sans)'}}>가입 정보를 확인하고 있어요…</div>
      </div>
    );
  }
  if(googleSession&&!profileComplete){
    return(
      <div style={{...shell,position:'relative',paddingTop:'env(safe-area-inset-top)'}}>
        {googleStep==='profile'?GoogleSignupView():TermsView(true)}
        {PolicyOverlay()}
        {snackbar&&<Snackbar message={snackbar} onDismiss={()=>setSnackbar('')}/>}
      </div>
    );
  }

  // 구글 OAuth 신규 가입 → 온보딩 먼저
  if(newUserOnboarding){
    return(
      <div style={{...shell,position:'relative',paddingTop:'env(safe-area-inset-top)'}}>
        {OnboardingView()}
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────
  return(
    <div style={shell}>
      {/* Top app bar */}
      <div style={{position:'sticky',top:0,zIndex:30}}>
        <TopAppBar type="Root" title={screenTitle[screen]}
          hideAction={screen!=='calendar'}
          actionIcon={screen==='calendar'?'tune':undefined}
          actionLabel={screen==='calendar'?'카테고리 관리':undefined}
          onAction={screen==='calendar'?()=>setShowCatSheet(true):undefined}
        />
      </div>

      {/* Screen content */}
      {screen==='home'&&HomeScreen()}
      {screen==='calendar'&&CalendarScreen()}
      {screen==='healthcard'&&HealthCardScreen()}
      {screen==='profile'&&ProfileScreen()}

      {/* FAB + HintBubble */}
      {showFab&&(
        <div style={fabWrap}>
          {(fabHintPhase==='shown'||fabHintPhase==='fading')&&records.length===0&&(
            <div data-fab-hint-phase={fabHintPhase} style={{position:'relative',marginBottom:8,opacity:fabHintPhase==='fading'?0:1,transition:'opacity 0.6s ease',pointerEvents:fabHintPhase==='fading'?'none':undefined}}>
              <div style={{backgroundColor:'#141414',borderRadius:12,padding:'10px 14px',color:'white',fontSize:14,lineHeight:'20px',fontWeight:400,whiteSpace:'nowrap'}}>
                기억나는 내용을 남겨보세요
              </div>
              <div style={{position:'absolute',bottom:-8,right:68,width:0,height:0,borderLeft:'6px solid transparent',borderRight:'6px solid transparent',borderTop:'8px solid #141414'}}/>
            </div>
          )}
          <RecordFab label="기록하기" onClick={()=>openChat(screen==='calendar'?calDate:homeDate)}/>
        </div>
      )}

      {/* GNB */}
      <div style={fixedBottom}>
        <GNB
          active={screen==='home'?'Home':screen==='calendar'?'Calendar':screen==='healthcard'?'HealthCard':'Profile'}
          onTabPress={tab=>{
            if(tab==='Home')setScreen('home');
            else if(tab==='Calendar')setScreen('calendar');
            else if(tab==='HealthCard')setScreen('healthcard');
            else setScreen('profile');
          }}
        />
      </div>

      {/* Overlays */}
      {commonInfoOpen&&CommonInfoOverlay()}
      {specialtyOpen&&SpecialtyCardSheet()}
      {dataManagementOpen&&DataManagementScreen()}
      {supportOpen&&SupportScreen()}
      {consentSettingsOpen&&ConsentSettingsScreen()}
      {PolicyOverlay()}
      {chatOpen&&ChatOverlay()}
      {manualOpen&&ManualInputOverlay()}
      {undatedOpen&&UndatedSheet()}
      {recordCatOpen&&RecordGroupSheet()}
      {allRecordsOpen&&AllRecordsOverlay()}
      {detail&&DetailOverlay()}
      {aiUsageOpen&&AiUsageSheet()}
      {showCatSheet&&CatSheet()}
      {showSignupComplete&&SignupCompleteView()}

      {/* Photo viewer */}
      {photoSrc&&(
        <div style={{position:'fixed',inset:0,zIndex:80,backgroundColor:'rgba(0,0,0,0.9)',display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={()=>setPhotoSrc(null)}>
          <img src={photoSrc} alt="첨부 사진" style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/>
        </div>
      )}

      {/* Dialog */}
      <Dialog
        visible={deleteDialog}
        type="Destructive"
        title="모든 기록을 삭제할까요?"
        body="이 기기의 건강 기록과 원문, 첨부 사진, 초안, 진료 메모를 모두 삭제해요. 삭제한 내용은 되돌릴 수 없어요."
        confirmLabel="모두 삭제"
        onCancel={()=>setDeleteDialog(false)}
        onConfirm={deleteAll}
      />

      {/* 게스트 → 계정 데이터 이관 확인 모달 (P0-4) */}
      <Dialog
        visible={!!migrationPrompt}
        type="Confirm"
        title="기기 기록을 계정으로 옮길까요?"
        body={migrationPrompt
          ?(migrationPrompt.records>0&&migrationPrompt.hasCard
            ?`기기에 저장된 기록 ${migrationPrompt.records}건과 건강카드를 계정으로 옮길까요?`
            :migrationPrompt.records>0
              ?`기기에 저장된 기록 ${migrationPrompt.records}건을 계정으로 옮길까요?`
              :'기기에 저장된 건강카드를 계정으로 옮길까요?')
          :''}
        confirmLabel="옮기기"
        submitting={migrationBusy}
        onCancel={()=>setMigrationPrompt(null)}
        onConfirm={()=>{void migrateGuestData();}}
      />

      {/* 기록 1건 삭제 확인 */}
      <Dialog
        visible={!!recordDeleteConfirm}
        type="Destructive"
        title="이 기록을 삭제할까요?"
        body="내용과 첨부 사진이 함께 삭제됩니다. 삭제한 기록은 되돌릴 수 없어요."
        confirmLabel="삭제"
        onCancel={()=>setRecordDeleteConfirm(null)}
        onConfirm={()=>{
          const target=recordDeleteConfirm;
          if(!target)return;
          deleteRec(target.id);
          if(detail&&detail.id===target.id)setDetail(null);
          setRecordDeleteConfirm(null);
          setSnackbar('기록을 삭제했어요.');
        }}
      />

      {/* Snackbar */}
      {snackbar&&<Snackbar message={snackbar} onDismiss={()=>setSnackbar('')}/>}
    </div>
  );
}

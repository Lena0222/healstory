export type Category = '일상·증상' | '여성 건강' | '치과·교정' | '검사·치료';
export const categories:Category[] = ['일상·증상','여성 건강','치과·교정','검사·치료'];
export type RecordPhoto = {name:string;url:string;path?:string};
// endDate: 기간 기록의 종료일(YYYY-MM-DD). 없거나 비어 있으면 하루짜리 기록이다.
export type RecordItem = {id:string;title:string;date:string;endDate?:string;dateNote:string;category:Category;hospital:string;body:string;original:string;cost:string;planned:boolean;photos:RecordPhoto[]};
export const key='onrecord.entries.v1';
export function iso(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function dateLabel(s:string){if(!s)return '날짜 미확인';const [y,m,d]=s.split('-').map(Number);return `${y}년 ${m}월 ${d}일`;}
export function shortDateLabel(s:string){if(!isValidIsoDate(s))return '날짜 미확인';const[,m,d]=s.split('-').map(Number);return `${m}월 ${d}일`;}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 실제 달력에 있는 날짜인지까지 확인한다(2026-02-30 같은 잘못된 날짜 거르기).
export function isValidIsoDate(s:unknown):s is string{
  if(typeof s!=='string'||!ISO_DATE_RE.test(s))return false;
  const [y,m,d]=s.split('-').map(Number);
  const dt=new Date(Date.UTC(y,m-1,d));
  return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
}
// 기간 기록 종료일 정규화 — 유효한 YYYY-MM-DD이면서 시작일(date)보다 뒤일 때만 인정한다.
// 비어 있거나 형식이 틀리거나 시작일과 같거나 앞서면 null(하루짜리 기록으로 본다).
export function normalizeEndDate(date:unknown, end:unknown):string|null{
  if(!isValidIsoDate(date)||!isValidIsoDate(end))return null;
  if(end<=date)return null;
  return end;
}
export function addDaysIso(date:string, days:number):string{
  if(!isValidIsoDate(date))return '';
  const [y,m,d]=date.split('-').map(Number);
  const dt=new Date(Date.UTC(y,m-1,d+days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}-${String(dt.getUTCDate()).padStart(2,'0')}`;
}
// 기록의 마지막 날짜(기간 기록이면 end_date, 아니면 date).
export function recordEndDate(r:{date?:string;endDate?:string}):string{
  return normalizeEndDate(r.date,r.endDate)||r.date||'';
}
export function isRangeRecord(r:{date?:string;endDate?:string}):boolean{
  return !!normalizeEndDate(r.date,r.endDate);
}
// 기간 기록이 date 하루를 포함하는지(시작일~종료일 양끝 포함). 하루짜리 기록은 date와 같을 때만 true.
export function recordSpansDate(r:{date?:string;endDate?:string}, date:string):boolean{
  if(!isValidIsoDate(r.date)||!isValidIsoDate(date))return false;
  const end=normalizeEndDate(r.date,r.endDate)||r.date;
  return date>=r.date&&date<=end;
}
// 시작일~종료일 사이의 모든 날짜(양끝 포함). 종료일이 없거나 잘못되면 시작일 하루만 돌려준다.
export function eachDateInRange(start:string,end?:string):string[]{
  if(!isValidIsoDate(start))return [];
  const last=normalizeEndDate(start,end)||start;
  const out:string[]=[];
  let cur=start;
  for(let i=0;i<3700&&cur<=last;i++){out.push(cur);cur=addDaysIso(cur,1);}
  return out;
}
// 주간 달력의 한 주 안에서 기간 막대 조각의 양 끝을 둥글게 할지 판단한다.
// 시작일이거나 주 시작일이면 왼쪽 둥글게, 종료일이거나 주 종료일이면 오른쪽 둥글게(이어지는 쪽은 평평하게).
export function rangeBarEdges(start:string,end:string,date:string,weekStart:string,weekEnd:string):{leftRound:boolean;rightRound:boolean}{
  const last=normalizeEndDate(start,end)||start;
  const leftRound=date===start||date===weekStart;
  const rightRound=date===last||date===weekEnd;
  return {leftRound,rightRound};
}
// 기간 날짜 라벨 — 같은 달이면 "2026년 12월 1일 ~ 3일", 다른 달이면 각각 월까지 표시한다.
export function dateRangeLabel(start:string,end?:string):string{
  const e=normalizeEndDate(start,end);
  if(!e)return dateLabel(start);
  const [y1,m1,d1]=start.split('-').map(Number);
  const [y2,m2,d2]=e.split('-').map(Number);
  if(y1===y2&&m1===m2)return `${y1}년 ${m1}월 ${d1}일 ~ ${d2}일`;
  if(y1===y2)return `${y1}년 ${m1}월 ${d1}일 ~ ${m2}월 ${d2}일`;
  return `${dateLabel(start)} ~ ${dateLabel(e)}`;
}
export function dateRangeShort(start:string,end?:string):string{
  const e=normalizeEndDate(start,end);
  if(!e)return shortDateLabel(start);
  const [y1,m1,d1]=start.split('-').map(Number);
  const [y2,m2,d2]=e.split('-').map(Number);
  if(y1===y2&&m1===m2)return `${m1}월 ${d1}일 ~ ${d2}일`;
  if(y1===y2)return `${m1}월 ${d1}일 ~ ${m2}월 ${d2}일`;
  return `${dateLabel(start)} ~ ${dateLabel(e)}`;
}
// 기록 하나의 날짜 표시 — 기간 기록이면 "2026년 12월 1일 ~ 3일", 아니면 기존 "2026년 12월 1일".
export function recordDateLabel(r:{date?:string;endDate?:string}):string{
  if(!r.date)return '날짜 미확인';
  return normalizeEndDate(r.date,r.endDate)?dateRangeLabel(r.date,r.endDate):dateLabel(r.date);
}
export function recordShortLabel(r:{date?:string;endDate?:string}):string{
  if(!r.date)return '날짜 미확인';
  return normalizeEndDate(r.date,r.endDate)?dateRangeShort(r.date,r.endDate):shortDateLabel(r.date);
}

const KOR_REL_DAYS:Record<string,number>={'오늘':0,'어제':-1,'그제':-2,'엊그제':-2};
function ymd(y:number,m:number,d:number):string|null{
  const dt=new Date(Date.UTC(y,m-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
// 로컬 백업(Gemini 전체 장애)용 — "1일부터 3일까지", "12/1~12/3", "12월 1일 ~ 3일", "2026-12-01~2026-12-03",
// "어제부터 오늘까지" 같은 간단한 기간 표현을 시작일·종료일(YYYY-MM-DD)로 읽는다. 알아보지 못하면 null.
export function parseKoreanRangeText(text:string, today:string):{date:string;endDate:string}|null{
  const t=String(text??'').replace(/\s+/g,' ');
  const base=isValidIsoDate(today)?today:iso(new Date());
  const [ty,tm,td]=base.split('-').map(Number);
  const done=(y:number,m1:number,d1:number,m2:number,d2:number):{date:string;endDate:string}|null=>{
    let y2=y;
    if(m2<m1)y2=y+1; // 12/30~1/2 처럼 해를 넘기는 기간
    const s=ymd(y,m1,d1),e=ymd(y2,m2,d2);
    if(!s||!e||e<=s)return null;
    return {date:s,endDate:e};
  };
  let m:RegExpMatchArray|null;

  // 1) YYYY-MM-DD ~ YYYY-MM-DD
  m=t.match(/(20\d{2})-(\d{1,2})-(\d{1,2})\s*(?:~|∼|\||부터|-|–|—)\s*(20\d{2})-(\d{1,2})-(\d{1,2})/);
  if(m){
    const s=ymd(Number(m[1]),Number(m[2]),Number(m[3])),e=ymd(Number(m[4]),Number(m[5]),Number(m[6]));
    if(s&&e&&e>s)return {date:s,endDate:e};
  }
  // 2) YYYY-MM-DD ~ M-D / M월 D일
  m=t.match(/(20\d{2})-(\d{1,2})-(\d{1,2})\s*(?:~|∼|부터|-|–|—)\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})-(\d{1,2})\b/);
  if(m){
    const y=Number(m[1]),m1=Number(m[2]),d1=Number(m[3]);
    return m[4]?done(y,m1,d1,Number(m[4]),Number(m[6])):done(y,m1,d1,m1,Number(m[6]));
  }
  // 3) M/D ~ M/D (12/1~12/3, 12/1~3) · M.D ~ M.D
  m=t.match(/(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*(?:~|∼|부터|-|–|—)\s*(?:(\d{1,2})\s*[\/.]\s*)?(\d{1,2})(?!\d)/);
  if(m){
    const m1=Number(m[1]),d1=Number(m[2]);
    const m2=m[3]?Number(m[3]):m1,d2=Number(m[4]);
    return done(ty,m1,d1,m2,d2);
  }
  // 4) 1일부터 3일까지 · 12월 1일 ~ 3일 · 12월 1일부터 12월 3일까지
  m=t.match(/(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일\s*(?:부터|~|∼|-|–|—)\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일/);
  if(m){
    const m1=m[1]?Number(m[1]):tm,d1=Number(m[2]);
    const m2=m[3]?Number(m[3]):m1,d2=Number(m[4]);
    return done(ty,m1,d1,m2,d2);
  }
  // 5) 어제부터 오늘까지 · 그제 ~ 어제
  m=t.match(/(오늘|어제|그제|엊그제)\s*(?:부터|~|∼|-|–)\s*(오늘|어제|그제|엊그제)/);
  if(m){
    const s=addDaysIso(base,KOR_REL_DAYS[m[1]]),e=addDaysIso(base,KOR_REL_DAYS[m[2]]);
    if(s&&e&&e>s)return {date:s,endDate:e};
  }
  return null;
}

export function blank(date:string):RecordItem{return {id:'',date,endDate:'',dateNote:'',title:'',category:'일상·증상',hospital:'',body:'',original:'',cost:'',planned:false,photos:[]};}
export function samples(now:Date):RecordItem[]{
 const y=now.getFullYear(),m=now.getMonth();
 const rows:[number,string,Category,string,string,boolean,string][]=[
 [2,'생리 시작','여성 건강','','생리 시작. 오전에는 아랫배가 묵직했고 오후에는 조금 편안해졌다.',false,''],
 [5,'생리 종료','여성 건강','','생리 종료. 오늘은 특별히 불편한 점 없이 보냈다.',false,''],
 [8,'교정 진료','치과·교정','예시 미소치과','교정 장치 확인. 진료 후 앞니가 시렸다. 당시 느낌을 다음 진료에서 이야기하기.',false,'80000'],
 [12,'가벼운 두통','일상·증상','','오후에 두통이 있었다. 전날 늦게 잠들었다. 관련성은 아직 알 수 없다.',false,''],
 [16,'몸 상태 메모','여성 건강','','평소보다 붓는 느낌. 다음 며칠의 변화를 기록해 보기.',false,''],
 [20,'정기 검사','검사·치료','예시 온유내과','검사 결과지를 받으면 이 기록에 첨부하기.',true,''],
 [26,'교정 정기 진료','치과·교정','예시 미소치과','지난 진료 후 시렸던 증상과 장치 변경 계획 물어보기.',true,''],
 [35,'산부인과 진료','여성 건강','예시 봄의원','최근 생리 시작·종료일과 컨디션 메모 준비하기.',true,'']];
 return rows.map((r,i)=>({...blank(iso(new Date(y,m,r[0]))),id:'sample-'+i,title:r[1],category:r[2],hospital:r[3],body:r[4],original:r[4],planned:r[5],cost:r[6]}));
}
// Conservative local preview: preserves source and never guesses medical values.
export function parseEntry(text:string,date:string,photos:RecordItem['photos']):RecordItem{
 const item={...blank(date),original:text,body:text,photos};
 item.category=/생리|분비물|산부인|출혈|유방|붓기/.test(text)?'여성 건강':/치과|교정|철사|치아|앞니/.test(text)?'치과·교정':/검사|초음파|수술|접종/.test(text)?'검사·치료':'일상·증상';
 item.title=text.trim().split(/[\n.!?]/)[0].slice(0,32) || '건강 기록';
 item.hospital=text.match(/([가-힣A-Za-z]+(?:치과|의원|병원|내과))/)?.[1]||'';
 const money=text.match(/(\d[\d,]*(?:\.\d+)?)\s*(만)?\s*원/);
 if(money)item.cost=String(Number(money[1].replaceAll(',',''))*(money[2]?10000:1));
 item.planned=/예정|예약|갈 거|가기로/.test(text);
 // Any temporal expression requests confirmation rather than silently assigning today.
 if(/\d+\s*[년월일]|어제|그제|지난|내일|모레|다음|주말/.test(text)){item.date='';item.dateNote='입력한 날짜 표현을 확인해 주세요. 모르면 날짜 없이 저장할 수 있어요.';}
 return item;
}

export type Category = '일상·증상' | '여성 건강' | '치과·교정' | '검사·치료';
export const categories:Category[] = ['일상·증상','여성 건강','치과·교정','검사·치료'];
export type RecordPhoto = {name:string;url:string;path?:string};
export type RecordItem = {id:string;title:string;date:string;dateNote:string;category:Category;hospital:string;body:string;original:string;cost:string;planned:boolean;photos:RecordPhoto[]};
export const key='onrecord.entries.v1';
export function iso(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function dateLabel(s:string){if(!s)return '날짜 미확인';const [y,m,d]=s.split('-').map(Number);return `${y}년 ${m}월 ${d}일`;}
export function blank(date:string):RecordItem{return {id:'',date,dateNote:'',title:'',category:'일상·증상',hospital:'',body:'',original:'',cost:'',planned:false,photos:[]};}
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

import apiGuard from '../src/lib/apiGuard.cjs';
import aiUsage from '../src/lib/aiUsage.cjs';

// P0-7: 입력 크기 제한
// - messages 최대 30개, 메시지 1개당 최대 4000자, context(기록·건강카드) 직렬화 30,000자
// - rate limit(분당 20회)과 토큰·동의 확인은 src/lib/apiGuard.cjs 공통 가드가 맡는다.
export const MAX_CHAT_MESSAGES = 30;
export const MAX_CHAT_MESSAGE_CHARS = 4000;
export const MAX_CHAT_CONTEXT_CHARS = 30000;
// 첨부 사진·PDF 분석: 최대 3개, base64 합계 약 4.5MB 이내(Vercel 요청 본문 한도) 
export const MAX_CHAT_ATTACHMENTS = 3;
export const MAX_CHAT_ATTACHMENTS_TOTAL_BASE64 = Math.floor(4.5 * 1024 * 1024);
export const ALLOWED_ATTACHMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
export const ATTACHMENT_DEFAULT_PROMPT = '첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.';
export const SAFE_SERVER_ERROR = 'AI 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
// 오류 원인을 사용자에게 정직하게 구분해 안내한다(타임아웃 / 과부하·속도 제한 / 모델 설정 오류).
export const SAFE_TIMEOUT_ERROR = 'AI 응답이 예상보다 오래 걸려 중단됐어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_OVERLOAD_ERROR = '지금 AI 서버가 혼잡해 정리가 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_CONFIG_ERROR = 'AI 서비스 설정을 확인하고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_TOO_LARGE_ERROR = '입력 내용이 너무 길어요. 내용을 줄여 다시 시도해 주세요.';
export const SAFE_INVALID_ATTACHMENT_ERROR = '첨부 파일 형식이 올바르지 않아요. JPG·PNG·WebP·HEIC 이미지 또는 PDF만 보낼 수 있어요.';

// 모델 우선순위: 2026-12-18 Gemini API 문서 기준으로 실제로 응답하는 GA 모델 위주로 정리했다.
// - gemini-2.5-flash-lite: 응답이 가장 빠르고 기존 키로 계속 사용 가능(1순위)
// - gemini-3.5-flash-lite: 2026-07 GA, 기본 thinking MINIMAL — JSON 추출용 저지연 모델(2.5-flash의 공식 대체)
// - gemini-3.8-flash / gemini-3.6-flash: GA. 기본 thinking MEDIUM이라 thinkingLevel LOW로 지연을 줄인다.
// - gemini-2.5-flash는 2026-12-01 폐기되어 3.5-flash-lite로 자동 라우팅되고, gemini-3-flash-preview는
//   프리뷰(권장 대체 3.6-flash)라 목록에서 뺐다.
export const CHAT_MODELS = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
// 모델별 응답 대기 한도 — 시간 안에 응답이 없으면 요청을 끊고 바로 다음 모델로 넘어간다.
export const CHAT_TIMEOUT_MS = 12000; // 단일 텍스트 record 요청
// past 모드 여러 줄 과거 기록 정리·사진/PDF 판독은 오래 걸릴 수 있어 넉넉히 기다린다.
export const CHAT_PAST_TIMEOUT_MS = 25000;
export const CHAT_ATTACHMENT_TIMEOUT_MS = 25000;
// Vercel 함수 60초 제한 안에 오류 응답까지 끝내기 위한 전체 예산(남은 시간만큼만 다음 모델을 기다린다).
export const CHAT_TOTAL_TIMEOUT_MS = 53000;
// 일시적 과부하·속도 제한(429/503)일 때만 요청당 최대 1번, 짧게 쉬었다 같은 모델을 다시 시도한다.
export const CHAT_RETRY_BACKOFF_MS = 800;
// 재시도 뒤 남은 시간이 이보다 적으면(전체 예산 부족) 재시도하지 않고 다음 모델로 넘어간다.
export const CHAT_MIN_RETRY_BUDGET_MS = 8000;

// Gemini 3 모델은 thinkingLevel을, 2.5 모델은 thinkingBudget을 쓴다(섞으면 400).
// - gemini-2.5-flash: thinkingBudget 0 (과거 호환)
// - gemini-3.8-flash / gemini-3.6-flash: 기본 MEDIUM → LOW로 낮춰 응답을 빠르게
// - 3.5-flash-lite는 기본이 MINIMAL이라 별도 옵션을 넣지 않는다.
export function buildGenerationConfig(model, base = {}) {
  const config = { ...base };
  if (model === 'gemini-2.5-flash') config.thinkingConfig = { thinkingBudget: 0 };
  else if (model === 'gemini-3.8-flash' || model === 'gemini-3.6-flash') config.thinkingConfig = { thinkingLevel: 'LOW' };
  return config;
}

// 모델이 코드펜스·설명을 섞거나 배열로 답해도 안전하게 JSON만 꺼낸다.
export function parseGeminiJson(raw) {
  let t = String(raw ?? '').trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch {}
  const firstObj = t.indexOf('{');
  const firstArr = t.indexOf('[');
  let start = -1;
  if (firstObj >= 0 && (firstArr < 0 || firstObj < firstArr)) start = firstObj;
  else if (firstArr >= 0) start = firstArr;
  if (start >= 0) {
    const endChar = t[start] === '[' ? ']' : '}';
    const end = t.lastIndexOf(endChar);
    if (end > start) {
      try { return JSON.parse(t.slice(start, end + 1)); } catch {}
    }
  }
  throw new Error('invalid json');
}

// past 모드 프롬프트용 경량 컨텍스트 — 기존 기록 목록은 넣지 않고 건강카드 핵심 요약만 전달한다.
export function buildPastContextBlock(context) {
  const card = context && typeof context === 'object' && context.healthCard && typeof context.healthCard === 'object' ? context.healthCard : null;
  if (!card) return '\n\n[사용자 저장 기록 참고 데이터 — 최소 요약]\n기존 기록 목록은 과거 기록 추출에 넣지 않는다. 저장된 건강카드 없음.';
  const arr = (v) => (Array.isArray(v) ? v : []);
  const slim = {
    medications: arr(card.medications),
    allergies: arr(card.allergies),
    conditions: arr(card.conditions),
    familyHistory: arr(card.familyHistory),
    pastMedications: arr(card.pastMedications),
    supplements: arr(card.supplements),
    vaccinations: arr(card.vaccinations),
    specialtyCards: card.specialtyCards && typeof card.specialtyCards === 'object' && !Array.isArray(card.specialtyCards) ? card.specialtyCards : {},
  };
  let json = JSON.stringify(slim);
  if (json.length > 4000) json = json.slice(0, 4000);
  return `\n\n[사용자 저장 기록 참고 데이터 — 최소 요약]\n기존 기록 목록은 넣지 않았다. 기본 건강카드 핵심 요약(이미 아는 상시 이력이므로 과거 기록으로 중복 생성하지 않는다): ${json}`;
}

// ── 방법 A: 백그라운드 초안(pending_chat_drafts) 동기화 ──
// 로그인 사용자의 JWT로 Supabase REST에 직접 기록한다(service_role 불필요).
// 테이블 미생성(PGRST205/42P01)·네트워크 오류는 로그만 남기고 본 응답을 실패시키지 않는다.
export const PENDING_DRAFT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PENDING_DRAFT_SYNC_TIMEOUT_MS = 5000;

export async function syncPendingDraft(draft, patch) {
  if (!draft || !draft.id || !draft.userId || !draft.token) return false;
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) return false;
  const row = {
    id: draft.id,
    user_id: draft.userId,
    mode: draft.mode,
    status: patch.status,
    user_messages: draft.userMessages,
    result_json: patch.result_json ?? null,
    error_message: patch.error_message ?? null,
    updated_at: new Date().toISOString(),
  };
  try {
    const res = await fetch(`${url}/rest/v1/pending_chat_drafts?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${draft.token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(PENDING_DRAFT_SYNC_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn('[api/chat] pending_chat_drafts sync skipped:', res.status);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[api/chat] pending_chat_drafts sync failed:', e && e.message ? e.message : e);
    return false;
  }
}

function isTimeoutError(e) {
  return !!e && (e.name === 'TimeoutError' || e.name === 'AbortError');
}

// 업스트림 오류 메시지를 로그용으로 짧게 넘긴다. API 키(?key=...)는 남기지 않는다.
export function shortUpstreamMessage(message, max = 200) {
  let s = String(message ?? '').replace(/\s+/g, ' ').trim();
  s = s.replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
  if (s.length > max) s = `${s.slice(0, max)}…`;
  return s;
}

// timedOut이면 타임아웃, 404는 모델 ID·설정 문제, 429/503은 일시적 과부하로 구분한다.
function safeGeminiMessage(status, timedOut = false) {
  if (timedOut) return SAFE_TIMEOUT_ERROR;
  if (status === 404) return SAFE_CONFIG_ERROR;
  if (status === 429 || status === 503) return SAFE_OVERLOAD_ERROR;
  return SAFE_SERVER_ERROR;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 기록 카테고리 4종 — 앱 표시 카테고리(src/lib/categories.ts)와 같은 목록.
// 모델이 예전 6종(갑상선·내분비, 피부·기타)을 돌려줘도 응답 단계에서 4종으로 맞춘다.
export const APP_CATEGORIES = ['일상·증상', '여성 건강', '치과·교정', '검사·치료'];
const CATEGORY_ALIAS = { '갑상선·내분비': '검사·치료', '피부·기타': '일상·증상' };
export function normalizeChatCategory(raw) {
  const name = String(raw ?? '').trim();
  if (APP_CATEGORIES.includes(name)) return name;
  if (CATEGORY_ALIAS[name]) return CATEGORY_ALIAS[name];
  if (/갑상선|내분비/.test(name)) return '검사·치료';
  if (/피부/.test(name)) return '일상·증상';
  if (/여성|산부인과|생리|배란|월경|PMS|생리통/i.test(name)) return '여성 건강';
  if (/치과|교정|치아/.test(name)) return '치과·교정';
  if (/검사|치료|검진/.test(name)) return '검사·치료';
  return '일상·증상';
}

// 기간 기록 종료일(end_date) 정규화 — 유효한 YYYY-MM-DD이면서 시작일(date)보다 뒤일 때만 인정한다.
// 비어 있거나 형식이 틀리거나 시작일과 같거나 앞서면 null(하루짜리 기록).
export function normalizeEndDate(date, end) {
  const valid = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  if (!valid(date) || !valid(end)) return null;
  if (end <= date) return null;
  return end;
}

// 기간 기록(end_date) 규칙 — SYSTEM·PAST_SYSTEM 공통
function buildRangeRules(todayKST) {
  return `- end_date: 기간 기록의 종료일(YYYY-MM-DD). 시작일과 종료일이 있는 **하나의 연속된 기간·사건**을 말하면(예: "1일부터 3일까지 생리했어", "12/1~12/3 감기몸살", "어제부터 오늘까지 열 났어") intent는 "single"로 하고, date에는 시작일(YYYY-MM-DD)·end_date에는 종료일(YYYY-MM-DD)을 넣는다. 종료일을 버리거나 별개의 항목으로 쪼개지 않는다.
- 하루만 말했거나 기간이 아니면 end_date는 null이다. end_date는 date보다 뒤여야 하며, date와 같거나 앞서면 null로 한다.
- end_date도 date와 같은 연도 기준으로 계산한다: 연도를 말하지 않았으면 오늘(${todayKST})이 속한 ${todayKST.slice(0, 4)}년을 쓴다.
- 예: "1일부터 3일까지 생리했어" → date: ${todayKST.slice(0, 8)}01, end_date: ${todayKST.slice(0, 8)}03, category: "여성 건강". "어제부터 오늘까지 열 났어" → date: 어제(YYYY-MM-DD), end_date: 오늘(${todayKST}).`;
}

export const EXAM_KIND_MISSING = '검사 종류';
export const EXAM_KIND_QUESTION = '어떤 검사인지도 알려주시겠어요? (예: 피검사, 초음파, 건강검진)';
// 구체적인 검사 종류(예: 피검사, 혈액검사, 초음파, MRI, 위내시경, 종합건강검진 등)
const EXAM_SPECIFIC_RE = /피\s*검사|혈액\s*검사|채혈|초음파|MRI|MRA|CT|PET|엑스레이|X-?ray|내시경|건강\s*검진|종합\s*검진|종합\s*건강\s*검진|소변\s*검사|요\s*검사|심전도|맘모그래피|유방\s*촬영|조직\s*검사|세포\s*검사|자궁경부|골밀도|폐기능|청력\s*검사|시력\s*검사|혈당\s*검사|콜레스테롤|간기능|신기능|알레르기\s*검사|유전자\s*검사|정밀\s*검사|홀터|Holter/i;

// 복용약 루틴/간헐 빈도 판정 — 프론트(src/lib/medication.ts)와 같은 규칙을 서버 방어용으로도 둔다.
const MED_OCCASIONAL_RE = /간헐|필요할\s*때|아플\s*때|가끔|단기|일시|두통|진통|타이레놀|아세트아미노펜|부루펜|이부프로펜|감기|항생제|알레르기|소염|진해|지사제|멀미|수면제/;
const MED_ROUTINE_RE = /루틴|매일|꾸준|장기|상시|정기|혈압|갑상선|당뇨|영양제|피임|유산균|비타민|오메가|철분|호르몬|스타틴|고지혈/;
const MED_LABEL = { routine: '루틴', occasional: '간헐' };

function normalizeMedFrequency(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^(routine|regular|daily|maintenance)$/.test(s) || /루틴|매일|꾸준/.test(s)) return 'routine';
  if (/^(occasional|prn|as[-_ ]?needed|temporary|short)$/.test(s) || /간헐|필요|가끔|단기/.test(s)) return 'occasional';
  return null;
}

function inferMedFrequency(text) {
  const t = String(text ?? '');
  if (/\[간헐\]/.test(t)) return 'occasional';
  if (/\[루틴\]/.test(t)) return 'routine';
  if (MED_OCCASIONAL_RE.test(t)) return 'occasional';
  if (MED_ROUTINE_RE.test(t)) return 'routine';
  return 'routine';
}

// new_medications 응답을 [{name, frequency}] 로 정규화한다. 문자열·한글 라벨도 호환한다.
function normalizeNewMedications(raw) {
  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' && raw.trim() ? [raw] : []);
  const out = [];
  for (const item of list) {
    let name = '';
    let freq = null;
    if (typeof item === 'string') {
      let s = item.trim();
      if (!s) continue;
      const tag = s.match(/^\[(루틴|간헐)\]\s*(.+)$/);
      const tail = !tag ? s.match(/^(.+?)\s*[\(\[（]\s*(루틴|간헐|routine|occasional)\s*[\)\]）]$/i) : null;
      if (tag) { freq = tag[1] === '루틴' ? 'routine' : 'occasional'; s = tag[2].trim(); }
      else if (tail) { name = tail[1].trim(); freq = normalizeMedFrequency(tail[2]); }
      if (!name) name = s;
      if (!freq) freq = inferMedFrequency(item);
    } else if (item && typeof item === 'object') {
      name = String(item.name ?? item.medication ?? item.med ?? '').trim();
      if (!name) continue;
      freq = normalizeMedFrequency(item.frequency ?? item.freq ?? item.type ?? item.kind);
      if (!freq) freq = inferMedFrequency(`${item.frequency ?? ''} ${name}`);
    }
    name = name.replace(/^\[(루틴|간헐)\]\s*/, '').trim();
    if (!name) continue;
    if (out.some(m => m.name === name)) continue;
    out.push({ name, frequency: freq ?? 'routine' });
  }
  return out;
}

// 기록 body 에 복용약 정보가 없으면 "[복용약] 이름(루틴/간헐)" 줄을 덧붙인다(기존 [복용약] 줄은 교체).
function appendMedicationNote(body, meds) {
  const base = String(body ?? '').replace(/(^|\n)\s*\[복용약\][^\n]*/g, '').trim();
  const list = (meds || []).filter(m => m && m.name);
  if (!list.length) return base;
  const missing = list.filter(m => !base.includes(m.name));
  if (!missing.length) return base;
  const line = `[복용약] ${missing.map(m => `${m.name}(${MED_LABEL[m.frequency] ?? MED_LABEL.routine})`).join(', ')}`;
  return base ? `${base}\n${line}` : line;
}

// 첨부 이미지·PDF 판독 규칙 — SYSTEM·PAST_SYSTEM 공통
const ATTACHMENT_RULES = `- 첨부 이미지·PDF 판독(약봉투, 처방전, 진료비 영수증·계산서, 검사 결과지): 사용자 메시지에 사진이나 PDF가 첨부되어 있으면 첨부된 파일을 직접 읽고 건강 기록으로 정리한다.
  - 사진·문서에서 읽어낼 항목: 날짜(진료일·처방일·검사일·결제일), 병원명(약국명 포함), 진료·검사 내용, 검사 종류와 주요 수치(검사 결과지의 항목·수치·참고치·정상/이상 표시는 해석하지 말고 body에 원문 그대로), 처방약(new_medications에 [{ "name": "약이름", "frequency": "routine" | "occasional" }] 형식으로 빠짐없이 — 매일/장기 복용은 루틴, 필요 시·단기 복용은 간헐), 비용(cost — 영수증·계산서의 총 결제금액을 원 단위 정수만).
  - 날짜는 문서에 인쇄된 날짜를 그대로 date로 쓴다. 문서에 연도가 있으면 그 연도를 사용한다. 날짜가 여러 개면 진료일·처방일을 우선한다.
  - 첨부 문서에 날짜나 병원이 다른 진료·검사·처방이 2건 이상 있으면 intent를 "batch"로 하고 items 배열에 빠짐없이 모두 넣는다.
  - 글씨가 흐리거나 잘려서 안 보이는 항목은 절대 추측해서 지어내지 말고, missing에 그 항목명을 넣고 question으로 한 번에 한 가지만 묻는다. (예: "첨부하신 사진에서 진료 날짜가 잘 안 보여요. 언제 방문하셨나요?")
  - 첨부 파일에서 읽은 사실만 옮기고, 의학적 해석·진단·처방 판단·약 추천은 하지 않는다. 정상/이상 여부를 새로 판단하지 말고 문서에 적힌 내용만 기록한다.
  - 사용자 텍스트가 첨부 파일과 무관하면 첨부 판독 결과를 억지로 만들지 않는다.`;

const MED_RULES = `- new_medications: 진료·일정·증상 기록을 말할 때 복용한 약이나 처방받은 약이 언급되면 new_medications 배열에 [{ "name": "약이름", "frequency": "routine" | "occasional" }] 형식으로 빠짐없이 추출한다. 언급이 없으면 [].
  - 루틴화된 약(매일/꾸준히 먹는 약: 혈압약, 갑상선약, 당뇨약, 매일 먹는 영양제, 장기 처방약) → frequency: "routine" (라벨 "[루틴]")
  - 간헐적으로 먹는 약(아플 때만/단기/필요 시 먹는 약: 진통제, 두통약, 항생제 3일치, 감기약, 알레르기약) → frequency: "occasional" (라벨 "[간헐]")
  - 문맥이 분명하면 바로 추출한다: "두통 있어서 타이레놀 먹음" → occasional, "매일 먹는 혈압약 처방받음" → routine.
  - 사용자가 약을 언급했는데 루틴인지 간헐적인지 문맥으로 전혀 알 수 없으면, 필요하면 한 번 가볍게 묻는다: "말씀하신 약은 매일 드시는 루틴 약인가요, 필요할 때만 드시는 약인가요?"
  - 일정·기록 자체의 body에도 복용·처방 약 정보를 자연스럽게 포함해 어떤 약과 관련된 기록인지 한눈에 보이게 한다. (예: "혈압약 처방", "두통으로 타이레놀 복용")`;

// 기본 건강카드 확장 필드 안내 — 건강카드 참고 데이터에 pastMedications·supplements·vaccinations·specialtyCards가 함께 들어 있다.
const HEALTH_CARD_RULES = `- 기본 건강카드 참고: [사용자 저장 기록 참고 데이터]의 기본 건강카드에는 medications(현재 복용약), allergies(알레르기), conditions(진단·부작용), familyHistory(가족력)와 함께 선택 필드인 pastMedications(과거 장기복용 약 — 목적·기간), supplements(자주 먹는 영양제), vaccinations(예방접종·주사 이력), specialtyCards(과별 상시 이력 — 예: {"치과·교정":["임플란트 1개","교정 치료 2년"],"여성 건강":["가다실9 접종","피임약 장기복용 이력"]})가 있다.
  - 사용자가 영양제·예방접종·과거 장기복용 약·치과(임플란트·교정·사랑니)·산부인과(가다실·피임약) 같은 상시 이력을 말하면 건강카드의 해당 확장 필드에 들어갈 내용으로 이해한다.
  - 요약·질문(summary)에서는 건강카드의 확장 필드도 함께 참고해 답하고, 기록(body)을 정리할 때도 해당 내용이 자연스럽게 드러나게 한다.
  - 확장 필드에 이미 적힌 상시 이력(예: 임플란트 개수, 교정 기간)은 새 진료 기록이 아니므로 같은 내용을 새 기록으로 중복 생성하지 않는다.`;

// 검사·검진 기록인데 구체적인 검사 종류가 빠졌는지 판별한다.
function isExamKindMissing(item, userText) {
  if (!item || typeof item !== 'object') return false;
  const text = `${item.category || ''} ${item.title || ''} ${item.body || ''}`;
  const looksExam = item.category === '검사·치료' || /검사|검진/.test(text) || /검사|검진|검사를\s*받/.test(userText || '');
  if (!looksExam) return false;
  return !EXAM_SPECIFIC_RE.test(`${text} ${userText || ''}`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // 토큰 검증(필수 — 비로그인 차단 401) → IP/유저 rate limit → AI 국외이전 동의 확인
  const guard = await apiGuard.guardAiRequest(req, res, {consent: true, requireAuth: true});
  if (!guard.ok) return;

  const { messages, mode, context, attachments: rawAttachments, draftId: rawDraftId } = req.body || {};
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages required' });
  }
  if (messages.length > MAX_CHAT_MESSAGES) {
    return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
  }

  // ── 첨부 사진·PDF 검증: 최대 3개, 허용 MIME·base64 형식, 총 base64 4.5MB 이내 ──
  const attachments = [];
  if (rawAttachments !== undefined && rawAttachments !== null) {
    if (!Array.isArray(rawAttachments)) {
      return res.status(400).json({ error: SAFE_INVALID_ATTACHMENT_ERROR });
    }
    if (rawAttachments.length > MAX_CHAT_ATTACHMENTS) {
      return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
    }
    let totalBase64 = 0;
    for (const att of rawAttachments) {
      if (!att || typeof att !== 'object' || Array.isArray(att)) {
        return res.status(400).json({ error: SAFE_INVALID_ATTACHMENT_ERROR });
      }
      const mimeType = typeof att.mimeType === 'string' ? att.mimeType.split(';')[0].trim().toLowerCase() : '';
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(mimeType)) {
        return res.status(400).json({ error: SAFE_INVALID_ATTACHMENT_ERROR });
      }
      if (typeof att.data !== 'string' || !att.data) {
        return res.status(400).json({ error: SAFE_INVALID_ATTACHMENT_ERROR });
      }
      // data: 접두사 없는 순수 base64만 허용한다.
      const data = att.data.replace(/\s+/g, '');
      if (data.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        return res.status(400).json({ error: SAFE_INVALID_ATTACHMENT_ERROR });
      }
      totalBase64 += data.length;
      if (totalBase64 > MAX_CHAT_ATTACHMENTS_TOTAL_BASE64) {
        return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
      }
      attachments.push({ mimeType, data });
    }
  }

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    // 첨부가 있으면 사용자 메시지의 content는 비어 있어도 된다(기본 안내 문구로 채운다).
    const emptyAllowed = attachments.length > 0 && !!m && m.role !== 'assistant' && (m.content === undefined || m.content === null);
    if (!m || (typeof m.content !== 'string' && !emptyAllowed)) {
      return res.status(400).json({ error: 'messages required' });
    }
    if (typeof m.content === 'string' && m.content.length > MAX_CHAT_MESSAGE_CHARS) {
      return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
    }
  }
  // 첨부도 없고 사용자 텍스트도 비어 있으면 빈 입력으로 Gemini를 부르지 않는다.
  const hasUserText = messages.some(m => m && m.role !== 'assistant' && typeof m.content === 'string' && m.content.trim());
  if (!attachments.length && !hasUserText) {
    return res.status(400).json({ error: 'messages required' });
  }
  if (context !== undefined && context !== null) {
    let contextSize = 0;
    try { contextSize = JSON.stringify(context).length; } catch { return res.status(400).json({ error: 'invalid context' }); }
    if (contextSize > MAX_CHAT_CONTEXT_CHARS) {
      return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[api/chat] GEMINI_API_KEY is not configured');
    return res.status(500).json({ error: apiGuard.MESSAGES.CONFIG_ERROR });
  }

  // 일일 사용량 사전 차단 — Gemini 호출 전에 확인만 하고, 차감(+1)은 응답 성공 뒤에만 한다.
  const usageCheck = await aiUsage.checkAiUsage('chat', guard.token);
  if (!usageCheck.ok) {
    console.error('[api/chat] usage check failed:', usageCheck.error, usageCheck.status || '');
    return res.status(503).json({ error: aiUsage.MESSAGES.USAGE_UNAVAILABLE });
  }
  if (!usageCheck.allowed) {
    return res.status(429).json(aiUsage.limitExceededBody('chat', usageCheck));
  }

  // 방법 A: 로그인 사용자 + 유효한 draftId + Bearer 토큰이 있으면 백그라운드 초안 행을 동기화한다.
  const pendingUserId = guard.userId || (guard.user && guard.user.id ? String(guard.user.id) : '');
  const pendingToken = apiGuard.getBearerToken(req);
  const pendingDraft = (typeof rawDraftId === 'string' && PENDING_DRAFT_ID_RE.test(rawDraftId) && pendingUserId && pendingToken)
    ? {
        id: rawDraftId,
        userId: pendingUserId,
        token: pendingToken,
        mode: mode === 'past' ? 'past' : 'record',
        userMessages: messages.map(m => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', content: typeof m?.content === 'string' ? m.content : '' })),
      }
    : null;

  const todayKST = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

  const PAST_SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다. 오늘 날짜는 ${todayKST}입니다. 사용자가 과거 기억을 떠올릴 수 있도록 단계적으로 질문하세요.

규칙:
- 열린 질문("어떻게 지내셨어요?") 금지. 반드시 구체적 질문만 한다.
- 기억 유도 순서: 가장 먼저 떠오르는 병원·증상 → 대략적인 연도·계절 → 치료 내용
- 날짜는 "결혼 전이면 2022년쯤"처럼 연도·계절 수준도 충분하다고 안내한다.
- 연도 없이 월/일만 말하면 오늘(${todayKST}) 기준으로 가장 가까운 과거 또는 현재 연도로 추출한다.
- 사용자가 "오늘"이라고 했으면 date는 반드시 ${todayKST}이다. cost는 원 단위 정수만("원"·콤마 없이) 쓴다.
- 사용자가 검사·검진("검사", "검진", "검사를 받", "검사 예약" 등이거나 category가 "검사·치료")을 말했는데 구체적인 검사 종류(예: 피검사, 혈액검사, 초음파, MRI, 위내시경, 종합건강검진 등)가 빠진 경우, 바로 확정하지 말고 missing에 "${EXAM_KIND_MISSING}"를 넣고 question에 "${EXAM_KIND_QUESTION}"처럼 한 문장으로 묻는다. 검사 종류를 답 받으면 title(예: "갑상선 초음파 검사", "피검사 예정") 또는 body에 구체적인 검사명을 추출한다.
- 충분한 정보가 모이면 아래 JSON을 반환한다.
- 질문·안내 문구에는 마크다운 헤딩 기호(###, ## 등)를 남발하지 말고 깔끔한 문단과 핵심 단어 **강조**만 쓴다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.
${HEALTH_CARD_RULES}
${ATTACHMENT_RULES}
${buildRangeRules(todayKST)}
${buildPastContextBlock(context)}

추출 필드와 응답 형식은 아래 동일:
- date: YYYY-MM-DD. 모호하면 추정값. 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로. 확실하면 null.
- end_date: 기간 기록의 종료일(YYYY-MM-DD). 하루짜리면 null.
- category: "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" 중 하나 (갑상선·내분비 진료·검사는 "검사·치료", 피부 증상은 "일상·증상")
- 생리·배란기·월경·생리통 등 병원 방문 없는 여성 주기 기록은 category를 "여성 건강", hospital: null, planned: false(과거·오늘)로 추출한다.
- title, hospital, body, cost, planned, missing, question, new_medications
${MED_RULES}

응답 형식 (JSON만):
{"extracted":{date,date_note,end_date,category,title,hospital,body,cost,planned},"missing":[],"question":null,"new_medications":[{"name":"약이름","frequency":"routine"|"occasional"}]}`;

  const contextBlock = context?.records?.length || context?.healthCard
    ? `\n\n[사용자 저장 기록 참고 데이터]\n기본 건강카드(현재 복용약·알레르기·진단·가족력 + 확장: 과거 장기복용 약 pastMedications, 영양제 supplements, 예방접종 vaccinations, 과별 상시 이력 specialtyCards): ${JSON.stringify(context.healthCard || {})}\n저장된 진료 기록(${(context.records || []).length}건): ${JSON.stringify((context.records || []).slice(0, 60))}`
    : '\n\n[사용자 저장 기록 참고 데이터]\n저장된 기록 없음.';

  const SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다. 오늘 날짜는 ${todayKST}입니다.
사용자의 메시지를 보고 아래 3가지 의도 중 하나로 처리해 JSON으로만 반환하세요.

1) **요약·질문 (intent: "summary")**: 사용자가 저장된 기록을 모아서 요약·정리·조회해 달라고 요청한 경우 (예: "기록 모아서 요약해줘", "치과 기록만 정리해줘", "내 기록 보여줘")
   → [사용자 저장 기록 참고 데이터]를 바탕으로 보기 좋게 줄바꿈·불릿으로 정리해 summary에 넣고, question은 null로 반환한다. 기록이 없으면 아직 저장된 기록이 없다고 안내한다.
   → summary에는 마크다운 헤딩 기호(###, ## 등)를 남발하지 말고, 짧은 소제목이 꼭 필요할 때만 한두 개 쓰고 나머지는 깔끔한 문단과 "- " 불릿, 핵심 단어 **강조**만 사용한다.
2) **여러 건 일괄 등록 (intent: "batch")**: 사용자가 날짜나 방문이 다른 **2건 이상의 진료·건강 기록**을 한꺼번에 입력·붙여넣기한 경우
   → 각 건을 items 배열에 모두 추출해 넣고, question은 null로 반환한다.
3) **단일 기록 등록 (intent: "single")**: 1건의 진료·증상 기록을 입력하는 경우
   → extracted에 추출하고, 부족한 필수 정보가 있으면 question에 한 문장 질문한다.

추출 필드(extracted 및 items[] 각 항목 공통):
- date: YYYY-MM-DD 형식. 모호하면 추정값 제안 (예: "겨울쯤"→해당 연도 12-01). 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로 (예: "2023년 겨울쯤"). 확실하면 null.
- end_date: 기간 기록의 종료일(YYYY-MM-DD). 하루짜리 기록이면 null.
${MED_RULES}
- category: 반드시 아래 4개 중 하나 — "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" (갑상선·내분비 진료·검사는 "검사·치료", 피부 증상은 "일상·증상")
- 생리·배란기·월경·생리통 등 병원 방문 없는 여성 주기 기록은 category를 "여성 건강", hospital: null, planned: false(과거·오늘)로 추출한다.
- title: 한 줄 제목 (예: "혈압약 처방", "갑상선 초음파 검사", "피검사 예정")
- hospital: 병원명. 없으면 null.
- body: 상세 메모. 없으면 null.
- cost: 원 단위 정수만. "원"·콤마·문자 없이 숫자만 쓴다 (예: 15000). 없으면 null.
- planned: 예정 진료이면 true, 다녀온 진료이면 false.
- date는 사용자가 말한 날짜만 쓴다. 연도를 말하지 않았으면 반드시 오늘(${todayKST})이 속한 ${todayKST.slice(0, 4)}년을 기준으로 계산한다. 다른 연도를 임의로 넣지 않는다.
- 사용자가 "오늘"이라고 했으면 date는 반드시 ${todayKST}이다.

응답 형식 (JSON만, 설명 없이):
{
  "intent": "single" | "batch" | "summary",
  "summary": null,
  "items": [],
  "extracted": { "date": null, "date_note": null, "end_date": null, "category": "일상·증상", "title": "", "hospital": null, "body": null, "cost": null, "planned": false },
  "missing": [],
  "question": null,
  "new_medications": [{ "name": "약이름", "frequency": "routine" | "occasional" }]
}

규칙:
- 오늘 날짜는 ${todayKST}입니다. 사용자가 연도를 빼고 "12월 4일", "어제", "지난주"처럼 말하면 오늘(${todayKST}) 기준으로 가장 가까운 과거 또는 현재 연도(예: ${todayKST.slice(0, 4)}년)의 YYYY-MM-DD로 추출한다.
- 사용자가 "오늘", "방금", "아까"라고 했으면 date는 반드시 ${todayKST}이다. 절대 다른 연도로 바꾸지 않는다.
- 연도를 말하지 않은 날짜에 ${todayKST.slice(0, 4)}년이 아닌 연도(예: 2025년, 2024년)를 넣지 않는다. 과거 연도는 사용자가 직접 말했을 때만 쓴다.
- cost는 원 단위 정수만("원"·콤마 없이, 예: 15000) 쓴다. "만오천원"·"1.5만" 은 15000으로 바꾼다.
- 오타, 맞춤법 오류, 띄어쓰기 생략, 구어체(예: "어재 치과 갓다왓는데 만팔천원나옴", "내과감기약")가 있어도 문맥으로 병원·증상·치료·비용을 유연하게 해석해 추출한다.
- 여러 건이 섞여 있으면(날짜나 병원이 2개 이상) 반드시 intent를 "batch"로 하고 items 배열에 빠짐없이 모두 넣는다. (items가 비어 있으면 안 됨)
- 단 1건의 기록이면 intent를 "single"로 하고 extracted에 넣는다.
- 날짜가 모호하면 대략적인 날짜를 추정해 date에 넣고 date_note에 원문을 기록한다.
- 한 번에 하나씩만 질문한다.
- summary에는 마크다운 헤딩 기호(### 등)를 남발하지 말고 깔끔한 문단과 "- " 불릿, 핵심 단어 **강조**만 쓴다.
- 사용자가 검사·검진("검사", "검진", "검사를 받", "검사 예약" 등이거나 category가 "검사·치료")을 말했는데 구체적인 검사 종류(예: 피검사, 혈액검사, 초음파, MRI, 위내시경, 종합건강검진 등)가 빠진 경우, 바로 확정하지 말고 missing에 "${EXAM_KIND_MISSING}"를 넣고 question에 "${EXAM_KIND_QUESTION}"처럼 한 문장으로 묻는다. 검사 종류를 답 받으면 title(예: "갑상선 초음파 검사", "피검사 예정") 또는 body에 구체적인 검사명을 추출한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.
${HEALTH_CARD_RULES}
${ATTACHMENT_RULES}
${buildRangeRules(todayKST)}
- 사용자가 "저장"이나 "맞아"라고 하면 question을 null로 반환한다.${contextBlock}`;

  // 첨부 사진·PDF는 마지막 user 메시지의 parts에 inline_data로 붙인다.
  // 사용자 텍스트가 비어 있으면 기본 안내 문구로 채워 Gemini가 바로 첨부를 판독하게 한다.
  let lastUserIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role !== 'assistant') { lastUserIndex = i; break; }
  }
  const contents = messages.map((m, idx) => {
    const rawText = typeof m.content === 'string' ? m.content : '';
    const text = idx === lastUserIndex && attachments.length && !rawText.trim() ? ATTACHMENT_DEFAULT_PROMPT : rawText;
    const parts = [{ text }];
    if (idx === lastUserIndex && attachments.length) {
      for (const att of attachments) {
        parts.push({ inline_data: { mime_type: att.mimeType, data: att.data } });
      }
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });

  try {
    const startedAt = Date.now();
    if (pendingDraft) await syncPendingDraft(pendingDraft, { status: 'processing' });
    // past 모드(여러 줄 과거 기록 정리)·첨부 판독은 모델당 25초, 단일 텍스트는 12초까지 기다린다.
    const perModelTimeoutMs = attachments.length
      ? CHAT_ATTACHMENT_TIMEOUT_MS
      : mode === 'past' ? CHAT_PAST_TIMEOUT_MS : CHAT_TIMEOUT_MS;
    let data = null;
    let lastStatus = 500;
    let lastTimedOut = false;
    // 429/503 같은 일시적 실패는 요청 전체에서 최대 1번만 짧게 재시도한다.
    let retryUsed = false;
    let finished = false;
    for (const model of CHAT_MODELS) {
      let attempt = 0;
      while (true) {
        // 전체 예산을 넘기면 함수 타임아웃에 걸리므로 남은 시간만큼만 기다린다.
        const remainingMs = CHAT_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
        if (remainingMs <= 0) { lastStatus = 503; lastTimedOut = true; finished = true; break; }
        const timeoutMs = Math.min(perModelTimeoutMs, remainingMs);
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        try {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: mode === 'past' ? PAST_SYSTEM : SYSTEM }] },
                contents,
                generationConfig: buildGenerationConfig(model, { responseMimeType: 'application/json' }),
              }),
              // 모델이 응답하지 않으면 timeoutMs 뒤 요청을 끊어(TimeoutError) 다음 모델로 넘어간다.
              signal: timeoutSignal,
            }
          );
          data = await response.json();
          lastStatus = response.status;
          lastTimedOut = false;
          if (response.ok) { finished = true; break; }
          const msg = (data?.error?.message || '').toLowerCase();
          const missingModel = response.status === 404;
          const overloaded = response.status === 503 || response.status === 429 || msg.includes('high demand') || msg.includes('overloaded');
          if (missingModel || overloaded) {
            // 어떤 모델이 왜 실패했는지(429 할당량·503 과부하·404 모델 ID) Runtime Logs에 바로 보이게 남긴다.
            // API 키·사용자 메시지·건강 데이터는 남기지 않고 업스트림 오류 메시지만 짧게 자른다.
            console.warn(`[api/chat] gemini ${model} attempt=${attempt + 1} status=${response.status} msg=${shortUpstreamMessage(data?.error?.message)}`);
            // 404(모델 ID 오류)는 재시도해도 같으므로 재시도하지 않는다.
            // 429/503은 남은 예산이 충분하고 아직 재시도하지 않았을 때만 같은 모델을 1번 더 시도한다.
            const retryRemainingMs = CHAT_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
            if (!missingModel && overloaded && !retryUsed && retryRemainingMs > CHAT_MIN_RETRY_BUDGET_MS) {
              retryUsed = true;
              attempt += 1;
              await sleep(CHAT_RETRY_BACKOFF_MS);
              continue;
            }
            break; // 다음 모델로 넘어간다.
          }
          // 업스트림(Gemini) 원문 오류는 로그에만 남기고 응답에는 노출하지 않는다.
          console.error('[api/chat] gemini upstream error:', response.status, data?.error?.message || '');
          if (pendingDraft) await syncPendingDraft(pendingDraft, { status: 'error', error_message: safeGeminiMessage(response.status) });
          return res.status(response.status).json({ error: safeGeminiMessage(response.status) });
        } catch (modelErr) {
          // 타임아웃·네트워크 예외는 재시도하지 않고 다음 모델로 넘어간다. 원문은 서버 로그에만 남긴다.
          const timedOut = isTimeoutError(modelErr) || timeoutSignal.aborted;
          console.error(`[api/chat] gemini ${model} ${timedOut ? `timeout after ${timeoutMs}ms` : 'error'}:`, modelErr?.message || String(modelErr));
          lastStatus = 503;
          lastTimedOut = timedOut;
          data = { error: { message: modelErr?.message || 'request failed' } };
          break; // 다음 모델로
        }
      }
      if (finished) break;
    }

    if (!data?.candidates?.[0]?.content?.parts?.[0]?.text) {
      console.error('[api/chat] empty gemini response:', lastStatus, lastTimedOut ? 'timeout' : (data?.error?.message || ''));
      const errMsg = safeGeminiMessage(lastStatus, lastTimedOut);
      if (pendingDraft) await syncPendingDraft(pendingDraft, { status: 'error', error_message: errMsg });
      return res.status(lastStatus).json({ error: errMsg });
    }

    const text = data.candidates[0].content.parts[0].text;
    let parsed = parseGeminiJson(text);
    // 모델이 배열([{...}, ...])로 답하면 여러 건(batch) 응답으로 정규화한다.
    if (Array.isArray(parsed)) {
      const rawItems = parsed
        .map((p) => (p && typeof p === 'object' && p.extracted && typeof p.extracted === 'object' ? p.extracted : p))
        .filter((p) => p && typeof p === 'object' && !Array.isArray(p));
      const mergedMeds = parsed.flatMap((p) => (
        p && typeof p === 'object' && !Array.isArray(p) && p.new_medications
          ? (Array.isArray(p.new_medications) ? p.new_medications : [p.new_medications])
          : []
      ));
      parsed = {
        intent: rawItems.length > 1 ? 'batch' : 'single',
        summary: null,
        items: rawItems.length > 1 ? rawItems : [],
        extracted: rawItems.length === 1 ? rawItems[0] : null,
        missing: [],
        question: null,
        new_medications: mergedMeds,
      };
    }
    if (!parsed || typeof parsed !== 'object') throw new Error('unexpected gemini json');

    // ── 응답 방어: 비용 문자열 → 숫자, "오늘"인데 다른 연도로 추출된 날짜 → 오늘 ──
    const userText = (messages || [])
      .filter(m => m.role !== 'assistant')
      .map(m => (typeof m.content === 'string' && m.content.trim()) ? m.content : (attachments.length ? ATTACHMENT_DEFAULT_PROMPT : ''))
      .join(' ');

    const normalizeCost = (v) => {
      if (v === null || v === undefined || v === '') return null;
      if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v)) : null;
      const s = String(v).trim();
      const man = s.match(/^(\d+(?:\.\d+)?)\s*만\s*원?$/);
      if (man) return String(Math.round(Number(man[1]) * 10000));
      const digits = s.replace(/[^0-9]/g, '');
      return digits || null;
    };

    const fixDates = (obj, allowTodayFill) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
      obj.cost = normalizeCost(obj.cost);
      obj.category = normalizeChatCategory(obj.category);
      const saidToday = /오늘|방금|아까|지금/.test(userText);
      if (allowTodayFill && !obj.date && saidToday) obj.date = todayKST;
      if (typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)) {
        if (saidToday && obj.date !== todayKST && obj.date.slice(0, 4) !== todayKST.slice(0, 4)) {
          obj.date_note = '오늘';
          obj.date = todayKST;
        }
      }
      // end_date 방어: 유효한 YYYY-MM-DD이면서 date보다 뒤일 때만 남긴다(모델이 endDate로 보내도 호환).
      const rawEnd = obj.end_date !== undefined ? obj.end_date : obj.endDate;
      obj.end_date = normalizeEndDate(obj.date, rawEnd);
      delete obj.endDate;
    };

    if (parsed && typeof parsed === 'object') {
      const recordMode = mode !== 'past';
      if (parsed.extracted) fixDates(parsed.extracted, recordMode);
      // 일괄(batch) 항목은 건마다 날짜가 다를 수 있어 비어 있는 날짜를 오늘로 채우지 않는다.
      if (Array.isArray(parsed.items)) parsed.items.forEach(it => fixDates(it, false));

      // ── 응답 방어: 검사·검진 기록인데 구체적인 검사 종류가 없으면 바로 확정하지 않고 검사 종류를 묻는다 ──
      const singleItem = !parsed.extracted && Array.isArray(parsed.items) && parsed.items.length === 1 ? parsed.items[0] : null;
      const target = parsed.extracted || singleItem;
      if (target && !parsed.question && isExamKindMissing(target, userText)) {
        if (!Array.isArray(parsed.missing)) parsed.missing = [];
        if (!parsed.missing.includes(EXAM_KIND_MISSING)) parsed.missing.push(EXAM_KIND_MISSING);
        parsed.question = EXAM_KIND_QUESTION;
      }

      // ── 응답 방어: new_medications 를 [{name, frequency}] 로 정규화하고, 기록 body 에 복용약 정보가 없으면 [복용약] 줄을 남긴다 ──
      const meds = normalizeNewMedications(parsed.new_medications);
      parsed.new_medications = meds;
      if (target && meds.length) {
        target.body = appendMedicationNote(target.body, meds);
      }
    }

    if (pendingDraft) await syncPendingDraft(pendingDraft, { status: 'ready', result_json: parsed });
    // Gemini 응답이 성공했을 때만 +1 차감하고 이번 요청 기준 usage를 내려준다.
    const usage = await aiUsage.recordSuccessUsage('chat', guard.token, usageCheck);
    return res.status(200).json({ ...parsed, usage });
  } catch (e) {
    console.error('[api/chat] handler error:', e && e.stack ? e.stack : e);
    if (pendingDraft) await syncPendingDraft(pendingDraft, { status: 'error', error_message: SAFE_SERVER_ERROR });
    return res.status(500).json({ error: SAFE_SERVER_ERROR });
  }
}

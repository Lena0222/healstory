export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  // 기록 저장 완료 표시 — 대화 내역에는 남기고 /api/chat에는 보내지 않으며, 다음 주제의 경계로 쓴다.
  saved?: boolean;
}

export interface ExtractedRecord {
  date: string | null;
  date_note: string | null;
  // 기간 기록 종료일(YYYY-MM-DD). 하루짜리 기록이거나 잘못된 값이면 null.
  end_date: string | null;
  category: string;
  title: string;
  hospital: string | null;
  body: string | null;
  cost: string | null;
  planned: boolean;
}

export interface ChatResponse {
  intent?: 'single' | 'batch' | 'summary';
  summary?: string | null;
  items?: ExtractedRecord[];
  extracted: ExtractedRecord | null;
  missing: string[];
  question: string | null;
  new_medications?: string[];
  // 이번 요청 기준 오늘 AI 사용량(서버가 성공 응답에만 내려준다).
  usage?: {kind?: string; used: number; limit: number; remaining: number; date?: string};
}

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
  familyHistory: string[];
  pastMedications: string[];
  supplements: string[];
  vaccinations: string[];
  specialtyCards: Record<string, string[]>;
}

// 서버가 확장 필드를 내려준 경우에만 채운다(구버전 응답과 하위 호환 — 없으면 키를 만들지 않는다).
export interface HealthCardExtraction extends Omit<HealthCard, 'pastMedications' | 'supplements' | 'vaccinations' | 'specialtyCards'> {
  pastMedications?: string[];
  supplements?: string[];
  vaccinations?: string[];
  specialtyCards?: Record<string, string[]>;
  /** 1차 답변 뒤 '이런 내용도 등록 가능해요' 유도 질문. 없으면 null */
  question: string | null;
  /** false면 아직 유도 질문 단계(프리뷰로 넘어가지 않음), true면 최종 추출 완료 */
  done: boolean;
  /** 이번 요청 기준 오늘 AI 사용량(health_card) */
  usage?: {kind?: string; used: number; limit: number; remaining: number; date?: string};
}

import {supabase} from './supabase';
import type {AiAttachment} from './chatAttachments';
import {normalizeEndDate} from '../model';

// 모든 AI 호출은 서버 API(/api/*)를 거친다.
// - 비밀 키(GEMINI_API_KEY)를 브라우저 번들에 넣지 않는다.
// - 현재 Supabase 세션이 있으면 Authorization: Bearer <access_token> 을 붙여
//   서버가 토큰·AI 국외이전 동의·요청 한도를 계정 단위로 확인할 수 있게 한다(P0-7).
async function authHeaders(): Promise<Record<string, string>> {
  try {
    const {data} = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) return {Authorization: `Bearer ${token}`};
  } catch {/* 비로그인·모킹 환경 */}
  return {};
}

async function postJson(url: string, body: unknown): Promise<any> {
  const extra = await authHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...extra},
    body: JSON.stringify(body),
  });
  let data: any = null;
  try {data = await res.json();} catch {data = null;}
  if (!res.ok) {
    // 상태 코드·일일 한도 코드·usage를 오류 객체에 실어 화면에서 남은 횟수를 바로 갱신할 수 있게 한다.
    const err: any = new Error(data?.error || `요청을 처리하지 못했어요 (${res.status})`);
    err.status = res.status;
    if (data?.code) err.code = data.code;
    if (data?.scope) err.scope = data.scope;
    if (data?.usage) err.usage = data.usage;
    throw err;
  }
  if (!data) throw new Error('응답이 비어 있어요.');
  return data;
}

// 응답 정규화 — end_date는 date(시작일)보다 뒤의 유효한 YYYY-MM-DD일 때만 남기고 아니면 null.
// 모델이 endDate(camelCase)로 보내도 end_date 하나로 통일한다.
function normalizeExtracted(raw: any): any {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const date = typeof raw.date === 'string' ? raw.date : null;
  const endRaw = raw.end_date ?? raw.endDate ?? null;
  const out = {...raw, end_date: normalizeEndDate(date, endRaw)};
  delete out.endDate;
  return out;
}

export function normalizeChatResponse(data: any): ChatResponse {
  if (!data || typeof data !== 'object') return data;
  const out: any = {...data};
  if (data.extracted && typeof data.extracted === 'object') out.extracted = normalizeExtracted(data.extracted);
  if (Array.isArray(data.items)) out.items = data.items.map(normalizeExtracted);
  return out;
}

export async function sendChat(
  messages: ChatMessage[],
  mode: 'record' | 'past' = 'record',
  context?: { records?: any[]; healthCard?: HealthCard },
  attachments?: AiAttachment[],
  draftId?: string,
): Promise<ChatResponse> {
  // saved 표시 같은 UI용 필드는 서버로 보내지 않는다(role·content만).
  const payloadMessages = messages.map(({role, content}) => ({role, content}));
  const body: Record<string, unknown> = {messages: payloadMessages, mode, context};
  // 사진·PDF 첨부가 있을 때만 attachments를 싣는다([{ mimeType, data(base64) }], 최대 3개).
  if (attachments && attachments.length) body.attachments = attachments;
  // 로그인 사용자의 백그라운드 초안 추적용 id — 서버는 토큰·id가 있을 때만 pending_chat_drafts에 기록한다.
  if (draftId) body.draftId = draftId;
  return normalizeChatResponse(await postJson('/api/chat', body));
}

/**
 * 녹음한 음성(MediaRecorder Blob의 base64)을 서버 /api/transcribe에서 한국어 텍스트로 받아쓴다.
 * 무음·인식 불가면 빈 문자열을 돌려준다.
 */
export async function transcribeAudio(audioBase64: string, mimeType: string): Promise<string> {
  const data = await postJson('/api/transcribe', {audioBase64, mimeType});
  return typeof data?.text === 'string' ? data.text : '';
}

const strArr = (v: unknown): string[] => (
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim()) : []
);

/**
 * 건강카드 온보딩 추출(2단계 유도).
 * - 1차 답변: 서버가 추출 결과와 함께 후속 유도 질문(`question`)을 내려준다.
 * - 2차 답변(또는 '없어요/이대로 저장'): `done: true`, `question: null`과 합쳐진 최종 카드.
 * 기존 호출 호환을 위해 문자열 한 개(text)도 받는다.
 */
export async function extractHealthCard(
  input: ChatMessage[] | string,
  previous?: Partial<HealthCard> | null,
): Promise<HealthCardExtraction> {
  const body = typeof input === 'string'
    ? {text: input, previous: previous ?? undefined}
    : {messages: input, previous: previous ?? undefined};
  const data = await postJson('/api/health-card', body);
  const question = typeof data?.question === 'string' && data.question.trim() ? data.question.trim() : null;
  const done = data?.done === undefined ? !question : !!data.done;
  const out: HealthCardExtraction = {
    medications: strArr(data?.medications),
    allergies: strArr(data?.allergies),
    conditions: strArr(data?.conditions),
    familyHistory: strArr(data?.familyHistory ?? data?.family_history),
    question: done ? null : question,
    done,
  };
  if (data?.usage && typeof data.usage === 'object') out.usage = data.usage;
  const hasKey = (camel: string, snake: string) => !!data && typeof data === 'object' && (camel in data || snake in data);
  const past = strArr(data?.pastMedications ?? data?.past_medications);
  if (past.length || hasKey('pastMedications', 'past_medications')) out.pastMedications = past;
  const supp = strArr(data?.supplements);
  if (supp.length || hasKey('supplements', 'supplements')) out.supplements = supp;
  const vacc = strArr(data?.vaccinations);
  if (vacc.length || hasKey('vaccinations', 'vaccinations')) out.vaccinations = vacc;
  const rawSpecialty = data?.specialtyCards ?? data?.specialty_cards;
  if (rawSpecialty && typeof rawSpecialty === 'object' && !Array.isArray(rawSpecialty)) {
    const specialty: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(rawSpecialty as Record<string, unknown>)) {
      const name = String(k ?? '').trim();
      const list = strArr(v);
      if (name && list.length) specialty[name] = list;
    }
    if (Object.keys(specialty).length || hasKey('specialtyCards', 'specialty_cards')) out.specialtyCards = specialty;
  } else if (hasKey('specialtyCards', 'specialty_cards')) {
    out.specialtyCards = {};
  }
  return out;
}

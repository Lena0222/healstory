import {supabase} from './supabase';

// AI 일일 사용량(계정당, KST 00:00 초기화) — 서버 상한과 같은 값.
// 서버(src/lib/aiUsage.cjs)·Supabase RPC(public.get_my_ai_usage_today)와 한도가 일치해야 한다.
// 테스트/관리자 면제 계정(public.ai_usage_exempt)은 unlimited: true, remaining: null로 내려온다.
export type AiUsageKind = 'chat' | 'transcribe' | 'health_card';
export interface AiUsageCount {used: number; limit: number; remaining: number | null;}
export interface AiUsageSnapshot {date: string; unlimited: boolean; chat: AiUsageCount; transcribe: AiUsageCount; health_card: AiUsageCount;}
export interface AiUsagePayload {kind?: AiUsageKind; used: number; limit: number; remaining: number | null; date?: string; unlimited?: boolean;}

export const AI_USAGE_LIMITS: Record<AiUsageKind, number> = {chat: 50, transcribe: 50, health_card: 15};
export const AI_USAGE_LABELS: Record<AiUsageKind, string> = {chat: 'AI 채팅', transcribe: '음성 인식', health_card: '건강카드 정리'};
// 남은 횟수가 이 값 이하이면 주황(경고) 톤으로 강조한다.
export const AI_USAGE_LOW_THRESHOLD = 5;

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function kindCount(raw: any, kind: AiUsageKind, unlimited: boolean): AiUsageCount {
  const limit = AI_USAGE_LIMITS[kind];
  const src = raw && typeof raw === 'object' ? raw[kind] : null;
  if (!src || typeof src !== 'object') return {used: 0, limit, remaining: unlimited ? null : limit};
  const lim = Math.min(Math.max(num(src.limit) || limit, 1), 1000);
  const used = Math.min(num(src.used), lim);
  return {used, limit: lim, remaining: unlimited ? null : Math.max(lim - used, 0)};
}

// get_my_ai_usage_today() RPC(jsonb) 응답 정규화. 형식이 아니면 null.
export function normalizeUsageSnapshot(raw: any): AiUsageSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!raw.chat && !raw.transcribe && !raw.health_card) return null;
  const unlimited = raw.unlimited === true
    || !!(raw.chat && raw.chat.unlimited === true)
    || !!(raw.transcribe && raw.transcribe.unlimited === true)
    || !!(raw.health_card && raw.health_card.unlimited === true);
  return {
    date: typeof raw.date === 'string' ? raw.date : '',
    unlimited,
    chat: kindCount(raw, 'chat', unlimited),
    transcribe: kindCount(raw, 'transcribe', unlimited),
    health_card: kindCount(raw, 'health_card', unlimited),
  };
}

// /api/chat · /api/transcribe · /api/health-card 응답(또는 429 오류 본문)의 usage 객체 정규화.
export function normalizeUsagePayload(raw: any): AiUsagePayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind: AiUsageKind | undefined = raw.kind === 'chat' || raw.kind === 'transcribe' || raw.kind === 'health_card' ? raw.kind as AiUsageKind : undefined;
  const limit = num(raw.limit) || (kind ? AI_USAGE_LIMITS[kind] : 0);
  if (!limit) return null;
  const unlimited = raw.unlimited === true;
  const used = Math.min(num(raw.used), limit);
  const remaining = unlimited ? null : (raw.remaining !== undefined ? Math.min(num(raw.remaining), limit) : Math.max(limit - used, 0));
  const out: AiUsagePayload = {kind, used, limit, remaining, date: typeof raw.date === 'string' ? raw.date : undefined};
  if (unlimited) out.unlimited = true;
  return out;
}

// 오늘 본인 AI 사용량 — SECURITY DEFINER RPC(본인 행만). SQL 미실행·오프라인이면 null을 돌려준다.
export async function fetchMyAiUsage(): Promise<AiUsageSnapshot | null> {
  try {
    const {data, error} = await (supabase as any).rpc('get_my_ai_usage_today');
    if (error) return null;
    return normalizeUsageSnapshot(data);
  } catch {
    return null;
  }
}

export function applyUsageToSnapshot(prev: AiUsageSnapshot | null, payload: AiUsagePayload | null): AiUsageSnapshot | null {
  if (!payload || !payload.kind) return prev;
  const base: AiUsageSnapshot = prev || {
    date: payload.date || '',
    unlimited: false,
    chat: {used: 0, limit: AI_USAGE_LIMITS.chat, remaining: AI_USAGE_LIMITS.chat},
    transcribe: {used: 0, limit: AI_USAGE_LIMITS.transcribe, remaining: AI_USAGE_LIMITS.transcribe},
    health_card: {used: 0, limit: AI_USAGE_LIMITS.health_card, remaining: AI_USAGE_LIMITS.health_card},
  };
  const unlimited = base.unlimited || payload.unlimited === true;
  const next: AiUsageSnapshot = {...base, date: payload.date || base.date, unlimited};
  if (unlimited) {
    next.chat = {...next.chat, remaining: null};
    next.transcribe = {...next.transcribe, remaining: null};
    next.health_card = {...next.health_card, remaining: null};
  }
  next[payload.kind] = {
    used: payload.used,
    limit: payload.limit,
    remaining: unlimited ? null : payload.remaining,
  };
  return next;
}

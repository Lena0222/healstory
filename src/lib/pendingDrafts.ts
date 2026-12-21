import {supabase} from './supabase';

// 방법 A — 앱을 닫아도 분석 결과가 남는 백그라운드 초안(pending_chat_drafts).
// - api/chat.js 가 로그인 사용자의 JWT로 status: processing → ready/error 를 기록한다.
// - 앱은 로그인 상태에서 최신 processing/ready 건을 조회해, ready 건을 미리보기로 복원한다.
// - 테이블이 아직 없거나(42P01/PGRST205) 네트워크 오류여도 조용히 null/false로 지나간다.

export type PendingDraftStatus = 'processing' | 'ready' | 'error' | 'dismissed';

export interface PendingDraftMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface PendingDraftRow {
  id: string;
  mode: string;
  status: PendingDraftStatus;
  user_messages: PendingDraftMessage[];
  result_json: any;
  error_message: string | null;
  created_at?: string;
  updated_at?: string;
}

export const PENDING_DRAFT_STATUSES = ['processing', 'ready'];

export function createDraftId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

export async function fetchLatestPendingDraft(): Promise<PendingDraftRow | null> {
  try {
    const q = (supabase as any)
      .from('pending_chat_drafts')
      .select('id, mode, status, user_messages, result_json, error_message, created_at, updated_at')
      .in('status', PENDING_DRAFT_STATUSES)
      .order('created_at', {ascending: false})
      .limit(1);
    const {data, error} = await q;
    if (error || !data) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object' || typeof row.id !== 'string') return null;
    return row as PendingDraftRow;
  } catch {
    // 테이블 미생성(42P01/PGRST205)·모킹 환경 등 — 조용히 무시한다.
    return null;
  }
}

export async function updatePendingDraftStatus(id: string, status: 'dismissed' | 'error' | 'ready'): Promise<boolean> {
  if (!id) return false;
  try {
    const {error} = await (supabase as any)
      .from('pending_chat_drafts')
      .update({status, updated_at: new Date().toISOString()})
      .eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

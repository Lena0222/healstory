import type {ChatMessage} from './gemini';
import type {MedSuggestion} from './medication';
import type {RecordItem} from '../model';

// 채팅 대화·미리보기 초안을 사용자별 localStorage 키에 보관한다.
// 계정 전환 시 다른 사람 대화가 섞이지 않도록 사용자 id(또는 guest)로 키를 나눈다.
export const CHAT_SESSION_PREFIX = 'healstory.chat_session.';
// /api/chat에 보내는 대화는 현재 진행 중인 주제의 최근 6개 메시지만 사용한다.
export const CHAT_API_MAX_MESSAGES = 6;

export type ChatStepValue = 'greeting' | 'preview' | 'edit';
export type ChatModeValue = 'record' | 'healthcard' | 'past';

export interface ChatSessionState {
  chatMessages: ChatMessage[];
  draft: RecordItem | null;
  batchDrafts: RecordItem[];
  newMedSuggestion: MedSuggestion[];
  chatStep: ChatStepValue;
  chatMode: ChatModeValue;
  chatQuestion: string | null;
  chatExtracted: any;
}

export function chatSessionKey(userId?: string | null): string {
  return `${CHAT_SESSION_PREFIX}${userId || 'guest'}`;
}

export function emptyChatSession(): ChatSessionState {
  return {
    chatMessages: [],
    draft: null,
    batchDrafts: [],
    newMedSuggestion: [],
    chatStep: 'greeting',
    chatMode: 'record',
    chatQuestion: null,
    chatExtracted: null,
  };
}

function isRecordLike(v: any): v is RecordItem {
  return !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.id === 'string' && typeof v.title === 'string';
}

// 저장된 세션이 없거나 형식이 깨졌으면 null을 돌려준다.
export function loadChatSession(key: string): ChatSessionState | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const base = emptyChatSession();
    const chatMessages: ChatMessage[] = Array.isArray(p.chatMessages)
      ? p.chatMessages
          .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .map((m: any) => (m.saved ? {role: m.role, content: m.content, saved: true} : {role: m.role, content: m.content}))
      : [];
    const draft = isRecordLike(p.draft) ? p.draft as RecordItem : null;
    const batchDrafts: RecordItem[] = Array.isArray(p.batchDrafts) ? p.batchDrafts.filter(isRecordLike) : [];
    const newMedSuggestion: MedSuggestion[] = Array.isArray(p.newMedSuggestion)
      ? p.newMedSuggestion.filter((m: any) => m && typeof m.name === 'string')
      : [];
    let chatStep: ChatStepValue = p.chatStep === 'preview' || p.chatStep === 'edit' ? p.chatStep : 'greeting';
    // 초안 없이 preview/edit 상태면 greeting으로 되돌린다.
    if (chatStep !== 'greeting' && !draft && batchDrafts.length === 0) chatStep = 'greeting';
    const chatMode: ChatModeValue = p.chatMode === 'past' || p.chatMode === 'healthcard' ? p.chatMode : 'record';
    const chatQuestion = typeof p.chatQuestion === 'string' && p.chatQuestion ? p.chatQuestion : null;
    const chatExtracted = p.chatExtracted && typeof p.chatExtracted === 'object' ? p.chatExtracted : null;
    const out: ChatSessionState = {
      chatMessages, draft, batchDrafts, newMedSuggestion, chatStep, chatMode, chatQuestion, chatExtracted,
    };
    // 빈 세션은 저장된 것으로 보지 않는다.
    if (!out.chatMessages.length && !out.draft && !out.batchDrafts.length && !out.newMedSuggestion.length && out.chatStep === 'greeting') return null;
    return out;
  } catch {
    return null;
  }
}

export function saveChatSession(key: string, state: ChatSessionState): void {
  try {
    const empty = !state.chatMessages.length && !state.draft && !state.batchDrafts.length
      && !state.newMedSuggestion.length && state.chatStep === 'greeting';
    if (empty) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(state));
  } catch {/* 저장 공간 부족·비공개 모드 */}
}

export function clearChatSession(key: string): void {
  try {localStorage.removeItem(key);} catch {}
}

// /api/chat에 보낼 대화를 자른다.
// - 마지막 '저장 완료' 표시(saved) 이후 = 새 주제만
// - 최근 CHAT_API_MAX_MESSAGES(6)개까지만
// - 맨 앞의 assistant 말풍선은 떼고 user 메시지로 시작하게 한다(Gemini contents 규칙).
export function sliceMessagesForChatApi(messages: ChatMessage[], max = CHAT_API_MAX_MESSAGES): ChatMessage[] {
  let start = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].saved) {start = i + 1; break;}
  }
  let out = messages
    .slice(start)
    .filter(m => m && !m.saved && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({role: m.role, content: m.content}));
  if (out.length > max) out = out.slice(-max);
  while (out.length > 1 && out[0].role === 'assistant') out = out.slice(1);
  return out;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ExtractedRecord {
  date: string | null;
  date_note: string | null;
  category: string;
  title: string;
  hospital: string | null;
  body: string | null;
  cost: string | null;
  planned: boolean;
}

export interface ChatResponse {
  extracted: ExtractedRecord;
  missing: string[];
  question: string | null;
  new_medications?: string[];
}

export async function sendChat(messages: ChatMessage[], mode?: 'record'|'past'): Promise<ChatResponse> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, mode }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '채팅 오류가 발생했어요.');
  }
  return res.json();
}

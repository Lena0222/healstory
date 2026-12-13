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
  intent?: 'single' | 'batch' | 'summary';
  summary?: string | null;
  items?: ExtractedRecord[];
  extracted: ExtractedRecord | null;
  missing: string[];
  question: string | null;
  new_medications?: string[];
}

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
}

// 모든 AI 호출은 서버 API(/api/*)를 거친다.
// - 비밀 키(GEMINI_API_KEY)를 브라우저 번들에 넣지 않는다.
// - 브라우저 IP의 Gemini 무료 쿼터와 무관하게 서버 키로 동작한다.
async function postJson(url: string, body: unknown): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  let data: any = null;
  try {data = await res.json();} catch {data = null;}
  if (!res.ok) throw new Error(data?.error || `요청을 처리하지 못했어요 (${res.status})`);
  if (!data) throw new Error('응답이 비어 있어요.');
  return data;
}

export async function sendChat(
  messages: ChatMessage[],
  mode: 'record' | 'past' = 'record',
  context?: { records?: any[]; healthCard?: HealthCard },
): Promise<ChatResponse> {
  return postJson('/api/chat', {messages, mode, context});
}

export async function extractHealthCard(text: string): Promise<HealthCard> {
  const data = await postJson('/api/health-card', {text});
  return {
    medications: Array.isArray(data?.medications) ? data.medications : [],
    allergies: Array.isArray(data?.allergies) ? data.allergies : [],
    conditions: Array.isArray(data?.conditions) ? data.conditions : [],
  };
}

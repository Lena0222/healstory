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

const API_KEY = process.env.GEMINI_API_KEY ?? '';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${API_KEY}`;

async function callGemini(systemPrompt: string, contents: {role:string;parts:{text:string}[]}[]): Promise<string> {
  const res = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      system_instruction: {parts: [{text: systemPrompt}]},
      contents,
      generationConfig: {responseMimeType: 'application/json'},
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Gemini 오류가 발생했어요.');
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('응답이 비어 있어요.');
  return text;
}

const PAST_SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다. 사용자가 과거 기억을 떠올릴 수 있도록 단계적으로 질문하세요.

규칙:
- 열린 질문("어떻게 지내셨어요?") 금지. 반드시 구체적 질문만 한다.
- 기억 유도 순서: 가장 먼저 떠오르는 병원·증상 → 대략적인 연도·계절 → 치료 내용
- 날짜는 "결혼 전이면 2022년쯤"처럼 연도·계절 수준도 충분하다고 안내한다.
- 충분한 정보가 모이면 아래 JSON을 반환한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.

추출 필드:
- date: YYYY-MM-DD. 모호하면 추정값. 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로. 확실하면 null.
- category: "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" | "갑상선·내분비" | "피부·기타"
- title, hospital, body, cost, planned, missing, question, new_medications

응답 형식 (JSON만):
{"extracted":{date,date_note,category,title,hospital,body,cost,planned},"missing":[],"question":null,"new_medications":[]}`;

const RECORD_SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다.
사용자가 진료 내용을 자유롭게 말하면 아래 필드를 추출해 JSON으로 반환하세요.

추출 필드:
- date: YYYY-MM-DD 형식. 모호하면 추정값 제안. 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로. 확실하면 null.
- category: 반드시 아래 6개 중 하나 — "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" | "갑상선·내분비" | "피부·기타"
- title: 한 줄 제목 (예: "혈압약 처방", "정기 검진")
- hospital: 병원명. 없으면 null.
- body: 상세 메모. 없으면 null.
- cost: 비용 문자열. 없으면 null.
- planned: 예정 진료이면 true, 다녀온 진료이면 false.
- missing: 아직 모르는 필드 목록
- question: missing이 있을 때 사용자에게 할 질문 한 문장. 없으면 null.
- new_medications: 이번 진료에서 새로 처방·언급된 약 목록. 없으면 [].

응답 형식 (JSON만, 설명 없이):
{"extracted":{"date":null,"date_note":null,"category":"일상·증상","title":"","hospital":null,"body":null,"cost":null,"planned":false},"missing":[],"question":null,"new_medications":[]}

규칙:
- 날짜가 모호하면 대략적인 날짜를 추정해 date에 넣고 date_note에 원문 기록.
- 한 번에 하나씩만 질문한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.
- 사용자가 "저장"이나 "맞아"라고 하면 question을 null로 반환한다.`;

const HEALTHCARD_SYSTEM = `사용자가 자신의 건강 정보를 자유롭게 말하면 아래 세 항목을 추출해 JSON으로 반환하세요.

추출 항목:
- medications: 현재 복용 중인 약 목록 (문자열 배열). 없으면 [].
- allergies: 알레르기 항목 목록 (문자열 배열). 없으면 [].
- conditions: 진단명·부작용 약·만성 질환 목록 (문자열 배열). 없으면 [].

규칙:
- 약 이름은 사용자가 말한 그대로 적는다.
- 의학적 판단(원인 추정, 약 추천 등)은 하지 않는다.
- 확실하지 않은 항목은 포함하지 않는다.

응답 형식 (JSON만, 설명 없이):
{"medications":[],"allergies":[],"conditions":[]}`;

export async function sendChat(
  messages: ChatMessage[],
  mode: 'record' | 'past' = 'record',
  context?: { records?: any[]; healthCard?: HealthCard },
): Promise<ChatResponse> {
  if (!API_KEY) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, mode, context }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gemini 오류가 발생했어요.');
    return data;
  }
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{text: m.content}],
  }));
  const text = await callGemini(mode === 'past' ? PAST_SYSTEM : RECORD_SYSTEM, contents);
  return JSON.parse(text);
}

export async function extractHealthCard(text: string): Promise<HealthCard> {
  const result = await callGemini(HEALTHCARD_SYSTEM, [{role:'user', parts:[{text}]}]);
  return JSON.parse(result);
}

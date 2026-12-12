export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { messages, mode } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages required' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  const todayKST = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

  const PAST_SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다. 오늘 날짜는 ${todayKST}입니다. 사용자가 과거 기억을 떠올릴 수 있도록 단계적으로 질문하세요.

규칙:
- 열린 질문("어떻게 지내셨어요?") 금지. 반드시 구체적 질문만 한다.
- 기억 유도 순서: 가장 먼저 떠오르는 병원·증상 → 대략적인 연도·계절 → 치료 내용
- 날짜는 "결혼 전이면 2022년쯤"처럼 연도·계절 수준도 충분하다고 안내한다.
- 연도 없이 월/일만 말하면 오늘(${todayKST}) 기준으로 가장 가까운 과거 또는 현재 연도로 추출한다.
- 충분한 정보가 모이면 아래 JSON을 반환한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.

추출 필드와 응답 형식은 아래 동일:
- date: YYYY-MM-DD. 모호하면 추정값. 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로. 확실하면 null.
- category: "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" | "갑상선·내분비" | "피부·기타"
- title, hospital, body, cost, planned, missing, question, new_medications

응답 형식 (JSON만):
{"extracted":{date,date_note,category,title,hospital,body,cost,planned},"missing":[],"question":null,"new_medications":[]}`;

  const SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다. 오늘 날짜는 ${todayKST}입니다.
사용자가 진료 내용을 자유롭게 말하면 아래 필드를 추출해 JSON으로 반환하세요.

추출 필드:
- date: YYYY-MM-DD 형식. 모호하면 추정값 제안 (예: "겨울쯤"→해당 연도 12-01). 전혀 모르면 null.
- date_note: 날짜 불확실 시 원문 그대로 (예: "2023년 겨울쯤"). 확실하면 null.
- category: 반드시 아래 6개 중 하나 — "일상·증상" | "여성 건강" | "치과·교정" | "검사·치료" | "갑상선·내분비" | "피부·기타"
- title: 한 줄 제목 (예: "혈압약 처방", "정기 검진")
- hospital: 병원명. 없으면 null.
- body: 상세 메모. 없으면 null.
- cost: 비용 문자열. 없으면 null.
- planned: 예정 진료이면 true, 다녀온 진료이면 false.
- missing: 아직 모르는 필드 목록 (예: ["hospital", "date"])
- question: missing이 있을 때 사용자에게 할 질문 한 문장. 없으면 null.
- new_medications: 이번 진료에서 새로 처방·언급된 약 이름 목록 (문자열 배열). 없으면 [].

응답 형식 (JSON만, 설명 없이):
{
  "extracted": { date, date_note, category, title, hospital, body, cost, planned },
  "missing": [],
  "question": null,
  "new_medications": []
}

규칙:
- 오늘 날짜는 ${todayKST}입니다. 사용자가 연도를 빼고 "12월 4일", "어제", "지난주"처럼 말하면 오늘(${todayKST}) 기준으로 가장 가까운 과거 또는 현재 연도(예: ${todayKST.slice(0, 4)}년)의 YYYY-MM-DD로 추출한다.
- 날짜가 모호하면 대략적인 날짜를 추정해 date에 넣고 date_note에 원문을 기록한다.
- 한 번에 하나씩만 질문한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.
- 사용자가 "저장"이나 "맞아"라고 하면 question을 null로 반환한다.`;

  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    const MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3-flash-preview'];
    let data = null;
    let lastStatus = 500;
    for (const model of MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: mode === 'past' ? PAST_SYSTEM : SYSTEM }] },
            contents,
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      data = await response.json();
      lastStatus = response.status;
      if (response.ok) break;
      const msg = (data?.error?.message || '').toLowerCase();
      if (response.status === 503 || response.status === 429 || response.status === 404 || msg.includes('high demand') || msg.includes('overloaded')) {
        continue;
      }
      return res.status(response.status).json({ error: data.error?.message || 'Gemini error' });
    }

    if (!data?.candidates?.[0]?.content?.parts?.[0]?.text) {
      return res.status(lastStatus).json({ error: data?.error?.message || 'Empty response' });
    }

    const text = data.candidates[0].content.parts[0].text;
    const parsed = JSON.parse(text);
    return res.status(200).json(parsed);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

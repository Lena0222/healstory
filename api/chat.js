export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages required' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  const SYSTEM = `당신은 힐스토리의 건강 기록 도우미입니다.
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
- 날짜가 모호하면 대략적인 날짜를 추정해 date에 넣고 date_note에 원문을 기록한다.
- 한 번에 하나씩만 질문한다.
- 의학적 판단(진단, 원인, 약 추천)은 절대 하지 않는다.
- 사용자가 "저장"이나 "맞아"라고 하면 question을 null로 반환한다.`;

  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM }] },
          contents,
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Gemini error' });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return res.status(500).json({ error: 'Empty response' });

    const parsed = JSON.parse(text);
    return res.status(200).json(parsed);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

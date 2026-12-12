export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'});

  const {text} = req.body;
  if (!text) return res.status(400).json({error: 'text required'});

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({error: 'API key not configured'});

  const SYSTEM = `사용자가 자신의 건강 정보를 자유롭게 말하면 아래 세 항목을 추출해 JSON으로 반환하세요.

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

  try {
    const MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview'];
    let data = null;
    let lastStatus = 500;
    for (const model of MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            system_instruction: {parts: [{text: SYSTEM}]},
            contents: [{role: 'user', parts: [{text}]}],
            generationConfig: {responseMimeType: 'application/json'},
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
      return res.status(response.status).json({error: data.error?.message || 'Gemini error'});
    }
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return res.status(lastStatus).json({error: data?.error?.message || 'Empty response'});
    return res.status(200).json(JSON.parse(raw));
  } catch (e) {
    return res.status(500).json({error: e.message});
  }
}

// /api/transcribe — 브라우저에서 녹음한 음성(MediaRecorder)을 Gemini로 보내 한국어 그대로 받아쓴다.
// 비밀 키(GEMINI_API_KEY)는 서버 환경변수에만 둔다.
export const MAX_AUDIO_BASE64_LENGTH = 12 * 1024 * 1024; // base64 문자열 기준 약 12MB
export const TRANSCRIBE_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview'];
export const DEFAULT_AUDIO_MIME = 'audio/webm';

export const TRANSCRIBE_PROMPT = [
  '당신은 힐스토리의 한국어 음성 받아쓰기 도우미입니다.',
  '첨부된 음성을 듣고, 화자가 말한 진료·증상·약 복용 이야기를 들리는 그대로 자연스럽게 한국어로 받아적으세요.',
  '',
  '규칙:',
  '- 화자가 말한 내용을 요약하거나 해석하지 말고 들리는 그대로 받아적는다. 진단·원인·투약 권고를 덧붙이지 않는다.',
  '- 병원명, 약 이름, 날짜, 숫자는 들리는 대로 정확하게 적는다. (예: "온유내과", "갑상선 약", "12월 19일", "15000원")',
  '- 인식된 텍스트만 출력한다. 불필요한 설명, 인사말, 따옴표, 마크다운, 코드펜스, 라벨을 붙이지 않는다.',
  '- 무음이거나 알아들을 수 없으면 빈 문자열만 출력한다.',
].join('\n');

// MediaRecorder의 mimeType에는 codec 파라미터가 붙는다(예: "audio/webm;codecs=opus").
// Gemini inlineData에는 기본 미디어 타입만 넘긴다.
export function cleanAudioMimeType(mimeType) {
  const base = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!base) return DEFAULT_AUDIO_MIME;
  // 비정상적으로 긴 값·제어문자가 들어오면 기본값으로 대체한다.
  if (base.length > 64 || !/^audio\/[a-z0-9.+-]+$/.test(base)) return DEFAULT_AUDIO_MIME;
  return base;
}

// 모델이 따옴표·코드펜스로 감싸 보내거나 앞뒤 공백이 있으면 벗겨 낸다.
export function cleanTranscriptText(raw) {
  let t = String(raw ?? '').trim();
  if (!t) return '';
  const fence = t.match(/^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/);
  if (fence) t = fence[1].trim();
  const pairs = [
    ['"', '"'], ["'", "'"], ['“', '”'], ['‘', '’'], ['「', '」'], ['『', '』'],
  ];
  for (const [open, close] of pairs) {
    if (t.length >= 2 && t.startsWith(open) && t.endsWith(close)) {
      const inner = t.slice(open.length, t.length - close.length);
      // 안쪽에 같은 따옴표가 없을 때만 감싼 따옴표로 판단한다.
      if (!inner.includes(open) && !inner.includes(close)) {
        t = inner.trim();
        break;
      }
    }
  }
  return t;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { audioBase64, mimeType } = body;

  if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
    return res.status(400).json({ error: 'audioBase64 required' });
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
    return res.status(413).json({ error: 'Audio is too large' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  const cleanMimeType = cleanAudioMimeType(mimeType);

  try {
    let data = null;
    let lastStatus = 500;
    let ok = false;

    for (const model of TRANSCRIBE_MODELS) {
      let response = null;
      try {
        response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType: cleanMimeType, data: audioBase64 } },
                  { text: TRANSCRIBE_PROMPT },
                ],
              },
            ],
            generationConfig: { temperature: 0 },
          }),
        }
        );
      } catch (fetchErr) {
        // 네트워크 예외는 다음 모델로 넘어가 본다.
        lastStatus = 503;
        data = { error: { message: fetchErr?.message || 'network error' } };
        continue;
      }
      try { data = await response.json(); } catch { data = null; }
      lastStatus = response.status;
      if (response.ok) { ok = true; break; }
      const msg = (data?.error?.message || '').toLowerCase();
      if (
        response.status === 503 || response.status === 429 || response.status === 404 ||
        msg.includes('high demand') || msg.includes('overloaded') ||
        msg.includes('not found') || msg.includes('not supported') || msg.includes('unsupported')
      ) {
        continue;
      }
      return res.status(response.status).json({ error: data?.error?.message || 'Gemini error' });
    }

    if (!ok) {
      return res.status(lastStatus).json({ error: data?.error?.message || 'Empty response' });
    }

    // 무음·인식 불가 등으로 텍스트가 비어 있으면 빈 문자열을 내려준다.
    const parts = data?.candidates?.[0]?.content?.parts;
    const raw = Array.isArray(parts) ? parts.map(p => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
    const text = cleanTranscriptText(raw);

    return res.status(200).json({ text });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

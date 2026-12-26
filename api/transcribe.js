// /api/transcribe — 브라우저에서 녹음한 음성(MediaRecorder)을 Gemini로 보내 한국어 그대로 받아쓴다.
// 비밀 키(GEMINI_API_KEY)는 서버 환경변수에만 둔다.
import apiGuard from '../src/lib/apiGuard.cjs';
import aiUsage from '../src/lib/aiUsage.cjs';

// P0-7: base64 문자열 기준 4.5MB 이내로 입력 크기를 제한한다.
export const MAX_AUDIO_BASE64_LENGTH = Math.floor(4.5 * 1024 * 1024); // 4,718,592자
export const SAFE_SERVER_ERROR = '음성 인식 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
// 오류 원인을 사용자에게 정직하게 구분해 안내한다(타임아웃 / 과부하·속도 제한 / 모델 설정 오류).
export const SAFE_TIMEOUT_ERROR = '음성 인식 응답이 예상보다 오래 걸려 중단됐어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_OVERLOAD_ERROR = '지금 AI 서버가 혼잡해 음성 인식이 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_CONFIG_ERROR = 'AI 서비스 설정을 확인하고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_TOO_LARGE_ERROR = '음성 파일이 너무 커요. 짧게 나눠서 다시 말씀해 주세요.';

// 업스트림 오류 메시지를 로그용으로 짧게 넘긴다. API 키(?key=...)는 남기지 않는다.
export function shortUpstreamMessage(message, max = 200) {
  let s = String(message ?? '').replace(/\s+/g, ' ').trim();
  s = s.replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
  if (s.length > max) s = `${s.slice(0, max)}…`;
  return s;
}

// timedOut이면 타임아웃, 404·not found/not supported는 모델 ID·설정 문제, 429/503은 일시적 과부하로 구분한다.
function safeGeminiMessage(status, {timedOut = false, configError = false} = {}) {
  if (timedOut) return SAFE_TIMEOUT_ERROR;
  if (configError || status === 404) return SAFE_CONFIG_ERROR;
  if (status === 429 || status === 503) return SAFE_OVERLOAD_ERROR;
  return SAFE_SERVER_ERROR;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 음성 받아쓰기처럼 단순한 작업은 응답이 가장 빠른 Flash Lite를 최우선으로 두고,
// 실패·과부하·무응답 시에만 다음 모델로 넘어간다(2026-12-18 Gemini API 문서 기준 GA 모델 위주).
export const TRANSCRIBE_MODELS = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
// 모델별 응답 대기 한도 — 시간 안에 응답이 없으면 요청을 끊고 바로 다음 모델로 넘어간다.
export const TRANSCRIBE_TIMEOUT_MS = 15000;
// Vercel 함수 60초 제한 안에 오류 응답까지 끝내기 위한 전체 예산.
export const TRANSCRIBE_TOTAL_TIMEOUT_MS = 45000;
// 일시적 과부하·속도 제한(429/503)일 때만 요청당 최대 1번, 짧게 쉬었다 같은 모델을 다시 시도한다.
export const TRANSCRIBE_RETRY_BACKOFF_MS = 800;
// 재시도 뒤 남은 시간이 이보다 적으면(전체 예산 부족) 재시도하지 않고 다음 모델로 넘어간다.
export const TRANSCRIBE_MIN_RETRY_BUDGET_MS = 8000;

// Gemini 3 모델은 thinkingLevel을, 2.5 모델은 thinkingBudget을 쓴다(섞으면 400).
export function buildTranscribeGenerationConfig(model, base = {}) {
  const config = { ...base };
  if (model === 'gemini-2.5-flash') config.thinkingConfig = { thinkingBudget: 0 };
  else if (model === 'gemini-3.8-flash' || model === 'gemini-3.6-flash') config.thinkingConfig = { thinkingLevel: 'LOW' };
  return config;
}
export const DEFAULT_AUDIO_MIME = 'audio/webm';

export const TRANSCRIBE_PROMPT = [
  '당신은 힐스토리의 한국어 음성 받아쓰기 도우미입니다.',
  '첨부된 음성을 듣고, 화자가 말한 진료·증상·약 복용 이야기를 들리는 그대로 자연스럽게 한국어로 받아적으세요.',
  '',
  '규칙:',
  '- 화자가 말한 내용을 요약하거나 해석하지 말고 들리는 그대로 받아적는다. 진단·원인·투약 권고를 덧붙이지 않는다.',
  '- 병원명, 약 이름, 날짜, 숫자는 들리는 대로 정확하게 적는다. (예: "온유내과", "갑상선 약", "12월 19일", "15000원")',
  '- 음성이 들리지 않거나 무음·배경 잡음만 있으면 절대 단어를 추측하거나 지어내지 말고 빈 문자열 ""만 반환한다.',
  '- 들리지 않는 단어를 상상해서 채우거나 인사말("감사합니다" 등)을 지어내지 않는다.',
  '- 인식된 텍스트만 출력한다. 불필요한 설명, 인사말, 따옴표, 마크다운, 코드펜스, 라벨을 붙이지 않는다.',
  '- 알아들을 수 없는 부분만 있으면 빈 문자열만 출력한다.',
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

// 무음·배경 잡음에서 모델이 지어내기 쉬운 의미 없는 문장(환각) 패턴.
// 진짜 발화일 수 있는 내용은 건드리지 않도록 짧고 전형적인 패턴만 잡는다.
export const SILENT_HALLUCINATION_PATTERNS = [
  /^[\s.,!?~…·\-_()[\]{}<>"'“”‘’]+$/,
  /^[(\[【]?\s*(무음|정적|소음|잡음|silence|no\s*speech|background\s*noise|inaudible)\s*[)\]】]?[.!]?$/i,
  /^(네\s*)?(감사합니다|고맙습니다)[.!]?$/,
  /(시청해\s*주셔서\s*감사합니다|구독과\s*좋아요|좋아요와\s*구독|다음\s*시간에\s*뵙겠습니다|자막\s*(제공|by)|이상입니다)[.!]?$/i,
  /^(thank\s*you(\s*for\s*watching)?|thanks(\s*for\s*watching)?|please\s*subscribe)[.!]?$/i,
  /^(빈\s*문자열|빈문자열|empty|none|null)[.!]?$/i,
];
export function isSilentHallucination(text) {
  const t = String(text ?? '').trim();
  if (!t) return true;
  return SILENT_HALLUCINATION_PATTERNS.some(re => re.test(t));
}
// 정리를 마친 뒤 무음 환각이면 빈 문자열로 바꿔 클라이언트가 입력창을 채우지 않게 한다.
export function sanitizeTranscriptText(raw) {
  const t = cleanTranscriptText(raw);
  if (!t || isSilentHallucination(t)) return '';
  return t;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // 토큰 검증(필수 — 비로그인 차단 401) → IP/유저 rate limit → AI 국외이전 동의 확인
  const guard = await apiGuard.guardAiRequest(req, res, {consent: true, requireAuth: true});
  if (!guard.ok) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { audioBase64, mimeType } = body;

  if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
    return res.status(400).json({ error: 'audioBase64 required' });
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
    return res.status(413).json({ error: SAFE_TOO_LARGE_ERROR });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[api/transcribe] GEMINI_API_KEY is not configured');
    return res.status(500).json({ error: apiGuard.MESSAGES.CONFIG_ERROR });
  }

  // 일일 사용량 사전 차단 — Gemini 호출 전에 확인만 하고, 차감(+1)은 응답 성공 뒤에만 한다.
  const usageCheck = await aiUsage.checkAiUsage('transcribe', guard.token);
  if (!usageCheck.ok) {
    console.error('[api/transcribe] usage check failed:', usageCheck.error, usageCheck.status || '');
    return res.status(503).json({ error: aiUsage.MESSAGES.USAGE_UNAVAILABLE });
  }
  if (!usageCheck.allowed) {
    return res.status(429).json(aiUsage.limitExceededBody('transcribe', usageCheck));
  }

  const cleanMimeType = cleanAudioMimeType(mimeType);

  try {
    const startedAt = Date.now();
    let data = null;
    let lastStatus = 500;
    let lastTimedOut = false;
    let lastConfigError = false;
    let ok = false;
    // 429/503 같은 일시적 실패는 요청 전체에서 최대 1번만 짧게 재시도한다.
    let retryUsed = false;

    for (const model of TRANSCRIBE_MODELS) {
      let attempt = 0;
      let stop = false;
      while (true) {
        // 전체 예산을 넘기면 함수 타임아웃에 걸리므로 남은 시간만큼만 기다린다.
        const remainingMs = TRANSCRIBE_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
        if (remainingMs <= 0) { lastStatus = 503; lastTimedOut = true; stop = true; break; }
        const timeoutMs = Math.min(TRANSCRIBE_TIMEOUT_MS, remainingMs);
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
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
              generationConfig: buildTranscribeGenerationConfig(model, { temperature: 0 }),
            }),
            // 모델이 응답하지 않으면 timeoutMs 뒤 요청을 끊어(TimeoutError) 다음 모델로 넘어간다.
            signal: timeoutSignal,
          }
          );
          try { data = await response.json(); } catch (parseErr) {
            // 응답 본문을 읽다 타임아웃된 경우도 다음 모델로 넘긴다.
            if (parseErr && (parseErr.name === 'TimeoutError' || parseErr.name === 'AbortError')) throw parseErr;
            data = null;
          }
        } catch (fetchErr) {
          // 타임아웃·네트워크 예외는 재시도하지 않고 로그만 남기고 다음 모델로 넘어간다.
          const timedOut = (!!fetchErr && (fetchErr.name === 'TimeoutError' || fetchErr.name === 'AbortError')) || timeoutSignal.aborted;
          console.error(`[api/transcribe] gemini ${model} ${timedOut ? `timeout after ${timeoutMs}ms` : 'error'}:`, fetchErr?.message || String(fetchErr));
          lastStatus = 503;
          lastTimedOut = timedOut;
          lastConfigError = false;
          data = { error: { message: fetchErr?.message || 'network error' } };
          break; // 다음 모델로
        }
        lastStatus = response.status;
        lastTimedOut = false;
        if (response.ok) { ok = true; stop = true; break; }
        const msg = (data?.error?.message || '').toLowerCase();
        const missingModel = response.status === 404 || msg.includes('not found') || msg.includes('not supported') || msg.includes('unsupported');
        const overloaded = response.status === 503 || response.status === 429 || msg.includes('high demand') || msg.includes('overloaded');
        lastConfigError = missingModel;
        if (missingModel || overloaded) {
          // 어떤 모델이 왜 실패했는지(429 할당량·503 과부하·404 모델 ID) Runtime Logs에 바로 보이게 남긴다.
          // API 키·음성 내용은 남기지 않고 업스트림 오류 메시지만 짧게 자른다.
          console.warn(`[api/transcribe] gemini ${model} attempt=${attempt + 1} status=${response.status} msg=${shortUpstreamMessage(data?.error?.message)}`);
          // 404·not found(모델 ID 오류)는 재시도해도 같으므로 재시도하지 않는다.
          // 429/503은 남은 예산이 충분하고 아직 재시도하지 않았을 때만 같은 모델을 1번 더 시도한다.
          const retryRemainingMs = TRANSCRIBE_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
          if (!missingModel && overloaded && !retryUsed && retryRemainingMs > TRANSCRIBE_MIN_RETRY_BUDGET_MS) {
            retryUsed = true;
            attempt += 1;
            await sleep(TRANSCRIBE_RETRY_BACKOFF_MS);
            continue;
          }
          break; // 다음 모델로 넘어간다.
        }
        // 업스트림 원문 오류는 로그에만 남기고 응답에는 노출하지 않는다.
        console.error('[api/transcribe] gemini upstream error:', response.status, data?.error?.message || '');
        return res.status(response.status).json({ error: safeGeminiMessage(response.status) });
      }
      if (stop) break;
    }

    if (!ok) {
      console.error('[api/transcribe] gemini failed:', lastStatus, lastTimedOut ? 'timeout' : (lastConfigError ? 'model config' : (data?.error?.message || '')));
      return res.status(lastStatus).json({ error: safeGeminiMessage(lastStatus, { timedOut: lastTimedOut, configError: lastConfigError }) });
    }

    // 무음·인식 불가 등으로 텍스트가 비어 있으면 빈 문자열을 내려준다.
    const parts = data?.candidates?.[0]?.content?.parts;
    const raw = Array.isArray(parts) ? parts.map(p => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
    const text = sanitizeTranscriptText(raw);
    // Gemini 응답이 성공했을 때만 +1 차감하고 이번 요청 기준 usage를 내려준다.
    const usage = await aiUsage.recordSuccessUsage('transcribe', guard.token, usageCheck);

    return res.status(200).json({ text, usage });
  } catch (e) {
    console.error('[api/transcribe] handler error:', e && e.stack ? e.stack : e);
    return res.status(500).json({ error: SAFE_SERVER_ERROR });
  }
}

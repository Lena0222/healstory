import apiGuard from '../src/lib/apiGuard.cjs';
import aiUsage from '../src/lib/aiUsage.cjs';

// P0-7: 입력 크기 제한
export const MAX_HEALTH_CARD_MESSAGES = 30;
export const MAX_HEALTH_CARD_MESSAGE_CHARS = 4000;
export const MAX_HEALTH_CARD_DATA_CHARS = 20000;
export const SAFE_SERVER_ERROR = 'AI 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
// 오류 원인을 사용자에게 정직하게 구분해 안내한다(타임아웃 / 과부하·속도 제한 / 모델 설정 오류).
export const SAFE_TIMEOUT_ERROR = 'AI 응답이 예상보다 오래 걸려 중단됐어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_OVERLOAD_ERROR = '지금 AI 서버가 혼잡해 정리가 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_CONFIG_ERROR = 'AI 서비스 설정을 확인하고 있어요. 잠시 후 다시 시도해 주세요.';
export const SAFE_TOO_LARGE_ERROR = '입력 내용이 너무 길어요. 내용을 줄여 다시 시도해 주세요.';

// 모델 우선순위: 응답이 가장 빠른 Flash Lite를 1순위로 두고, 실패·과부하·무응답이면 다음 GT 모델로 넘어간다(2026-12-18 Gemini API 문서 기준 GA 모델 위주).
export const HEALTH_CARD_MODELS = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
// 모델별 응답 대기 한도 — 시간 안에 응답이 없으면 요청을 끊고 바로 다음 모델로 넘어간다.
export const HEALTH_CARD_TIMEOUT_MS = 10000;
// Vercel 함수 60초 제한 안에 오류 응답까지 끝내기 위한 전체 예산(남은 시간만큼만 다음 모델을 기다린다).
export const HEALTH_CARD_TOTAL_TIMEOUT_MS = 40000;
// 일시적 과부하·속도 제한(429/503)일 때만 요청당 최대 1번, 짧게 쉬었다 같은 모델을 다시 시도한다.
export const HEALTH_CARD_RETRY_BACKOFF_MS = 800;
// 재시도 뒤 남은 시간이 이보다 적으면(전체 예산 부족) 재시도하지 않고 다음 모델로 넘어간다.
export const HEALTH_CARD_MIN_RETRY_BUDGET_MS = 8000;

// Gemini 3 모델은 thinkingLevel을, 2.5 모델은 thinkingBudget을 쓴다(섞으면 400).
// - gemini-2.5-flash: thinkingBudget 0 (과거 호환)
// - gemini-3.8-flash / gemini-3.6-flash: 기본 MEDIUM → LOW로 낮춰 응답을 빠르게
// - 3.5-flash-lite는 기본이 MINIMAL이라 별도 옵션을 넣지 않는다.
export function buildGenerationConfig(model, base = {}) {
  const config = { ...base };
  if (model === 'gemini-2.5-flash') config.thinkingConfig = { thinkingBudget: 0 };
  else if (model === 'gemini-3.8-flash' || model === 'gemini-3.6-flash') config.thinkingConfig = { thinkingLevel: 'LOW' };
  return config;
}

function isTimeoutError(e) {
  return !!e && (e.name === 'TimeoutError' || e.name === 'AbortError');
}

// 업스트림 오류 메시지를 로그용으로 짧게 넘긴다. API 키(?key=...)는 남기지 않는다.
export function shortUpstreamMessage(message, max = 200) {
  let s = String(message ?? '').replace(/\s+/g, ' ').trim();
  s = s.replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
  if (s.length > max) s = `${s.slice(0, max)}…`;
  return s;
}

// timedOut이면 타임아웃, 404는 모델 ID·설정 문제, 429/503은 일시적 과부하로 구분한다.
function safeGeminiMessage(status, timedOut = false) {
  if (timedOut) return SAFE_TIMEOUT_ERROR;
  if (status === 404) return SAFE_CONFIG_ERROR;
  if (status === 429 || status === 503) return SAFE_OVERLOAD_ERROR;
  return SAFE_SERVER_ERROR;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const HEALTH_CARD_FOLLOWUP_QUESTION =
  "좋아요, 기록해 둘게요! 혹시 이런 내용도 같이 등록해 두실래요?\n" +
  "• 알레르기 세부 — 급성·지연성 알레르기, 피부·화장품에 안 맞는 성분\n" +
  "• 가족력(집안 내력) — 부모님·가족의 고혈압, 당뇨, 질환 내력\n" +
  "• 과거 장기복용 약·영양제·예방접종 — 예전에 오래 먹은 약, 자주 먹는 영양제, 맞은 주사\n" +
  "• 과별 상시 이력 — 치과(임플란트·교정·사랑니), 여성 건강(가다실·피임약)처럼 진료과마다 늘 알려 둘 것\n" +
  "생각나는 게 있으면 편하게 말해주시고, 없으면 '없어요'라고 해주세요.";

export function normalizeAllergyTag(tag) {
  const t = String(tag ?? '').trim();
  if (/^(급성|즉시|즉각)/.test(t)) return '급성';
  if (/^(지연)/.test(t)) return '지연성';
  if (/^(피부|성분|화장품)/.test(t)) return '피부';
  if (/^(약물|음식)/.test(t)) return '약물·음식';
  return t;
}

function parseAllergyEntry(entry) {
  const s = String(entry ?? '').trim().replace(/\s+/g, ' ');
  const m = s.match(/^\[([^\]]+)\]\s*(.*)$/);
  if (!m) return {tag: null, name: s};
  return {tag: normalizeAllergyTag(m[1]), name: m[2].trim()};
}

export function normalizeAllergyList(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const s = raw.trim().replace(/\s+/g, ' ');
    if (!s) continue;
    const p = parseAllergyEntry(s);
    const item = p.tag ? (p.name ? `[${p.tag}] ${p.name}` : `[${p.tag}]`) : p.name;
    if (item && !out.includes(item)) out.push(item);
  }
  return out;
}

function sanitizeList(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const s = raw.trim().replace(/\s+/g, ' ');
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** previous(이전 추출분)와 모델이 새로 뽑은 목록을 합친다. 알레르기는 같은 이름이면 새 태그로 교체. */
export function mergeLists(previous, next, allergy = false) {
  const base = allergy ? normalizeAllergyList(previous) : sanitizeList(previous);
  const add = allergy ? normalizeAllergyList(next) : sanitizeList(next);
  const out = [...base];
  for (const item of add) {
    if (out.includes(item)) continue;
    if (allergy) {
      const name = parseAllergyEntry(item).name;
      const idx = out.findIndex(x => parseAllergyEntry(x).name === name);
      if (idx >= 0) {
        const prevItem = out[idx];
        const prevTagged = /^\[[^\]]+\]/.test(prevItem);
        const newTagged = /^\[[^\]]+\]/.test(item);
        // 유형이 새로 밝혀졌거나 다른 유형으로 정정된 경우 최신 항목으로 교체
        if (newTagged) {out[idx] = item; continue;}
        if (prevTagged) continue; // 기존 태그 유지
        continue;
      }
    }
    out.push(item);
  }
  return out;
}

export function normalizeSpecialtyCards(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, list] of Object.entries(raw)) {
    const name = String(key ?? '').trim();
    if (!name) continue;
    const items = sanitizeList(list);
    if (!items.length) continue;
    out[name] = mergeLists(out[name] || [], items, false);
  }
  return out;
}

/** 과별 카드 객체를 합친다 — 과 이름 기준으로 항목 목록을 중복 없이 합친다. */
export function mergeSpecialtyCards(previous, next) {
  const out = {};
  for (const [key, list] of Object.entries(normalizeSpecialtyCards(previous))) out[key] = [...list];
  for (const [key, list] of Object.entries(normalizeSpecialtyCards(next))) {
    out[key] = mergeLists(out[key] || [], list, false);
  }
  return out;
}

export function normalizeCard(card) {
  const c = card && typeof card === 'object' ? card : {};
  const family = c.familyHistory ?? c.family_history;
  return {
    medications: sanitizeList(c.medications),
    allergies: normalizeAllergyList(c.allergies),
    conditions: sanitizeList(c.conditions),
    familyHistory: sanitizeList(family),
    pastMedications: sanitizeList(c.pastMedications ?? c.past_medications),
    supplements: sanitizeList(c.supplements),
    vaccinations: sanitizeList(c.vaccinations),
    specialtyCards: normalizeSpecialtyCards(c.specialtyCards ?? c.specialty_cards),
  };
}

// 사용자가 추가 등록을 명확히 거절/종료한 경우 ("없어요", "됐어요", "이대로 저장" 등)
export function isDecline(text) {
  const t = String(text ?? '').trim();
  if (!t) return false;
  if (/(이대로|그냥)\s*(저장|등록)/.test(t)) return true;
  if (/(됐어요|됐어|그만할게|그만할게요|끝낼게|끝낼게요|끝이에요|그만)[\s.!~]*$/.test(t) && t.length <= 20) return true;
  const DECLINE_RE = /^(?:네|예|응|어|음)?\s*(?:다\s*)?(?:따로\s*|별로\s*|아무것도\s*|특별히\s*)?(?:없어요|없어|없음|없습니다|없어용|없는데요|아니요|아니에요|아니|됐어요|됐어|됐습니다|끝|그만|이대로|이대로요|저장|저장해줘|저장해\s*주세요|저장할게|저장할게요|패스|건너뛰기|건너뛸게요)[\s.!~ㅋㅎ]*$/;
  return DECLINE_RE.test(t);
}

function isAllergyAddressed(text, allergies) {
  const t = String(text ?? '');
  if (allergies.some(a => /^\[[^\]]+\]/.test(a))) return true; // 유형까지 답함
  if (/알레르기[^.!?\n]{0,20}(없|안\s*맞|없어)/.test(t)) return true;
  if (/(급성|지연성|피부|성분|화장품)[^.!?\n]{0,15}알레르기|알레르기[^.!?\n]{0,15}(급성|지연성|피부|성분|화장품)/.test(t)) return true;
  return false;
}

function isFamilyAddressed(text, familyHistory) {
  if (familyHistory.length > 0) return true;
  const t = String(text ?? '');
  if (/(가족력|집안\s*내력|집안력)[^.!?\n]{0,20}(없|안\s*있|없어)/.test(t)) return true;
  if (/(아버지|아빠|어머니|엄마|부모|할머니|할아버지|형|오빠|언니|누나|동생|가족)[^.!?\n]{0,25}(고혈압|당뇨|질환|병|암|수술|내력)/.test(t)) return true;
  return false;
}

/** 1차 답변만으로 유도 질문을 건너뛰어도 되는지(명확한 종료 또는 알레르기 세부·가족력까지 모두 답함) */
export function shouldSkipFollowup(card, lastUserText) {
  if (isDecline(lastUserText)) return true;
  return isAllergyAddressed(lastUserText, card.allergies) && isFamilyAddressed(lastUserText, card.familyHistory);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'});

  // 토큰 검증(필수 — 비로그인 차단 401) → IP/유저 rate limit → AI 국외이전 동의 확인
  const guard = await apiGuard.guardAiRequest(req, res, {consent: true, requireAuth: true});
  if (!guard.ok) return;

  const body = req.body || {};
  if (Array.isArray(body.messages)) {
    if (body.messages.length > MAX_HEALTH_CARD_MESSAGES) {
      return res.status(413).json({error: SAFE_TOO_LARGE_ERROR});
    }
    for (const m of body.messages) {
      if (m && typeof m.content === 'string' && m.content.length > MAX_HEALTH_CARD_MESSAGE_CHARS) {
        return res.status(413).json({error: SAFE_TOO_LARGE_ERROR});
      }
    }
  }
  if (typeof body.text === 'string' && body.text.length > MAX_HEALTH_CARD_MESSAGE_CHARS) {
    return res.status(413).json({error: SAFE_TOO_LARGE_ERROR});
  }
  if (body.previous !== undefined && body.previous !== null) {
    let prevSize = 0;
    try { prevSize = JSON.stringify(body.previous).length; } catch { return res.status(400).json({error: 'invalid previous'}); }
    if (prevSize > MAX_HEALTH_CARD_DATA_CHARS) {
      return res.status(413).json({error: SAFE_TOO_LARGE_ERROR});
    }
  }
  let conversation = [];
  if (Array.isArray(body.messages) && body.messages.length) {
    conversation = body.messages
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .map(m => ({role: m.role, content: m.content.trim()}));
  } else if (typeof body.text === 'string' && body.text.trim()) {
    conversation = [{role: 'user', content: body.text.trim()}];
  }
  const userMessages = conversation.filter(m => m.role === 'user');
  if (!userMessages.length) return res.status(400).json({error: 'text required'});

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[api/health-card] GEMINI_API_KEY is not configured');
    return res.status(500).json({error: apiGuard.MESSAGES.CONFIG_ERROR});
  }

  // 일일 사용량 사전 차단 — Gemini 호출 전에 확인만 하고, 차감(+1)은 응답 성공 뒤에만 한다.
  const usageCheck = await aiUsage.checkAiUsage('health_card', guard.token);
  if (!usageCheck.ok) {
    console.error('[api/health-card] usage check failed:', usageCheck.error, usageCheck.status || '');
    return res.status(503).json({error: aiUsage.MESSAGES.USAGE_UNAVAILABLE});
  }
  if (!usageCheck.allowed) {
    return res.status(429).json(aiUsage.limitExceededBody('health_card', usageCheck));
  }

  const lastUserText = userMessages[userMessages.length - 1].content;
  const previousCard = normalizeCard(body.previous ?? body.draft);

  const SYSTEM = `사용자가 자신의 건강 정보를 자유롭게 말하면 아래 항목을 추출해 JSON으로만 반환하세요.

기본 항목(항상 포함):
- medications: 현재 복용 중인 약 이름 목록 (문자열 배열). 없으면 [].
- allergies: 알레르기·불내성 항목 목록 (문자열 배열). 없으면 [].
  · 유형이 분명하면 이름 앞에 태그를 붙인다:
    - 급성(먹거나 접촉한 직후 바로 나타남): "[급성] 새우"
    - 지연성(몇 시간~며칠 뒤 나타남): "[지연성] 유제품"
    - 피부·화장품·성분이 안 맞음: "[피부] 나이아신아마이드"
    - 약물·음식 등 그 밖의 분류가 분명함: "[약물·음식] 진통제"
    - 유형을 알 수 없으면 태그 없이 이름만: "복숭아"
  · 사용자가 이미 말한 항목에 유형을 새로 밝히면, 태그가 붙은 항목으로 바꿔 적는다.
- conditions: 진단명·부작용 약·만성 질환 목록 (문자열 배열). 없으면 [].
- familyHistory: 가족력·집안 내력 목록 (문자열 배열). 없으면 [].
  · "관계 - 질환" 형식으로 적는다. 예: "부 - 고혈압", "모 - 당뇨". (아버지=부, 어머니=모, 할아버지=조부, 할머니=조모, 형제·자매는 그대로)

확장 항목(언급이 있을 때만 채우고, 없으면 빈 배열/빈 객체):
- pastMedications: 과거에 장기간(몇 달~몇 년) 복용했던 약 목록 (문자열 배열). 지금은 안 먹어도 된다. 없으면 [].
  · "목적 - 약 이름 (기간)" 형식 권장. 예: "갑상선 저하증 - 씬지로이드 (2년)", "피임약 (1년)"
  · 현재 복용 중인 약은 medications에 넣고, pastMedications에는 중복해 넣지 않는다.
- supplements: 자주 먹는 영양제 목록 (문자열 배열). 예: "유산균", "비타민D", "오메가3". 없으면 [].
  · 매일 먹는 영양제를 현재 복용약(medications)으로 말해도 supplements에도 함께 적어 준다.
- vaccinations: 예방접종·주사 이력 목록 (문자열 배열). 예: "가다실9 접종", "독감", "갑상선 주사". 없으면 [].
- specialtyCards: 진료과/카테고리별로 늘 기억해 둘 상시 이력 태그 객체. 없으면 {}.
  · 키는 "치과·교정", "여성 건강", "갑상선·내분비", "피부·기타", "검사·치료" 중 하나(없는 과면 자연스러운 과 이름).
  · 값은 문자열 배열. 예: {"치과·교정":["임플란트 1개","교정 치료 2년","사랑니 제거"],"여성 건강":["가다실9 접종","피임약 장기복용 이력"]}
  · 과거의 개별 진료 기록이 아니라, 어느 병원에서나 알려 줘야 할 과별 상시 이력만 적는다.

이전까지 정리한 내용(previous): ${JSON.stringify(previousCard)}

규칙:
- previous에 있는 항목은 유지하고, 사용자가 새로 말한 내용을 합쳐 중복 없이 전체 목록을 다시 반환한다.
- 대화가 여러 번 이어졌다면 전체 대화에서 언급된 내용을 모두 반영한다.
- 약 이름·병명은 사용자가 말한 그대로 적는다.
- 의학적 판단(원인 추정, 약 추천, 진단 등)은 하지 않는다.
- 확실하지 않은 항목은 포함하지 않는다.
- 사용자가 "없어요", "됐어요"라고 답해도 previous에 있던 내용은 그대로 둔다.

응답 형식 (JSON만, 설명 없이):
{"medications":[],"allergies":[],"conditions":[],"familyHistory":[],"pastMedications":[],"supplements":[],"vaccinations":[],"specialtyCards":{}}`;

  const contents = conversation.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{text: m.content}],
  }));

  try {
    const startedAt = Date.now();
    let data = null;
    let lastStatus = 500;
    let lastTimedOut = false;
    // 429/503 같은 일시적 실패는 요청 전체에서 최대 1번만 짧게 재시도한다.
    let retryUsed = false;
    let finished = false;
    for (const model of HEALTH_CARD_MODELS) {
      let attempt = 0;
      while (true) {
        // 전체 예산을 넘기면 함수 타임아웃에 걸리므로 남은 시간만큼만 기다린다.
        const remainingMs = HEALTH_CARD_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
        if (remainingMs <= 0) { lastStatus = 503; lastTimedOut = true; finished = true; break; }
        const timeoutMs = Math.min(HEALTH_CARD_TIMEOUT_MS, remainingMs);
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        try {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                system_instruction: {parts: [{text: SYSTEM}]},
                contents,
                generationConfig: buildGenerationConfig(model, {responseMimeType: 'application/json'}),
              }),
              // 모델이 응답하지 않으면 timeoutMs 뒤 요청을 끊어(TimeoutError) 다음 모델로 넘어간다.
              signal: timeoutSignal,
            }
          );
          data = await response.json();
          lastStatus = response.status;
          lastTimedOut = false;
          if (response.ok) { finished = true; break; }
          const msg = (data?.error?.message || '').toLowerCase();
          const missingModel = response.status === 404;
          const overloaded = response.status === 503 || response.status === 429 || msg.includes('high demand') || msg.includes('overloaded');
          if (missingModel || overloaded) {
            // 어떤 모델이 왜 실패했는지(429 할당량·503 과부하·404 모델 ID) Runtime Logs에 바로 보이게 남긴다.
            // API 키·사용자 메시지·건강 데이터는 남기지 않고 업스트림 오류 메시지만 짧게 자른다.
            console.warn(`[api/health-card] gemini ${model} attempt=${attempt + 1} status=${response.status} msg=${shortUpstreamMessage(data?.error?.message)}`);
            // 404(모델 ID 오류)는 재시도해도 같으므로 재시도하지 않는다.
            // 429/503은 남은 예산이 충분하고 아직 재시도하지 않았을 때만 같은 모델을 1번 더 시도한다.
            const retryRemainingMs = HEALTH_CARD_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
            if (!missingModel && overloaded && !retryUsed && retryRemainingMs > HEALTH_CARD_MIN_RETRY_BUDGET_MS) {
              retryUsed = true;
              attempt += 1;
              await sleep(HEALTH_CARD_RETRY_BACKOFF_MS);
              continue;
            }
            break; // 다음 모델로 넘어간다.
          }
          // 업스트림 원문 오류는 로그에만 남기고 응답에는 노출하지 않는다.
          console.error('[api/health-card] gemini upstream error:', response.status, data?.error?.message || '');
          return res.status(response.status).json({error: safeGeminiMessage(response.status)});
        } catch (modelErr) {
          // 타임아웃·네트워크 예외는 재시도하지 않고 다음 모델로 넘어간다. 원문은 서버 로그에만 남긴다.
          const timedOut = isTimeoutError(modelErr) || timeoutSignal.aborted;
          console.error(`[api/health-card] gemini ${model} ${timedOut ? `timeout after ${timeoutMs}ms` : 'error'}:`, modelErr?.message || String(modelErr));
          lastStatus = 503;
          lastTimedOut = timedOut;
          data = {error: {message: modelErr?.message || 'request failed'}};
          break; // 다음 모델로
        }
      }
      if (finished) break;
    }
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      console.error('[api/health-card] empty gemini response:', lastStatus, lastTimedOut ? 'timeout' : (data?.error?.message || ''));
      return res.status(lastStatus).json({error: safeGeminiMessage(lastStatus, lastTimedOut)});
    }

    const extracted = normalizeCard(JSON.parse(raw));
    const merged = {
      medications: mergeLists(previousCard.medications, extracted.medications, false),
      allergies: mergeLists(previousCard.allergies, extracted.allergies, true),
      conditions: mergeLists(previousCard.conditions, extracted.conditions, false),
      familyHistory: mergeLists(previousCard.familyHistory, extracted.familyHistory, false),
      pastMedications: mergeLists(previousCard.pastMedications, extracted.pastMedications, false),
      supplements: mergeLists(previousCard.supplements, extracted.supplements, false),
      vaccinations: mergeLists(previousCard.vaccinations, extracted.vaccinations, false),
      specialtyCards: mergeSpecialtyCards(previousCard.specialtyCards, extracted.specialtyCards),
    };
    // 기존 4항목 응답 형식은 그대로 두고, 확장 항목은 값이 있을 때만 덧붙인다(하위 호환).
    const base = {
      medications: merged.medications,
      allergies: merged.allergies,
      conditions: merged.conditions,
      familyHistory: merged.familyHistory,
    };
    const ext = {};
    if (merged.pastMedications.length) ext.pastMedications = merged.pastMedications;
    if (merged.supplements.length) ext.supplements = merged.supplements;
    if (merged.vaccinations.length) ext.vaccinations = merged.vaccinations;
    if (Object.keys(merged.specialtyCards).length) ext.specialtyCards = merged.specialtyCards;

    // 1차 답변만 왔고(아직 유도 질문 전) 명확한 종료·전체 답변이 아니면 후속 유도 질문을 던진다.
    const firstTurn = userMessages.length <= 1;
    const needsFollowup = firstTurn && !shouldSkipFollowup(merged, lastUserText);
    // Gemini 응답이 성공했을 때만 +1 차감하고 이번 요청 기준 usage를 내려준다.
    const usage = await aiUsage.recordSuccessUsage('health_card', guard.token, usageCheck);
    if (needsFollowup) {
      const partial = {...base, ...ext};
      return res.status(200).json({
        done: false,
        question: HEALTH_CARD_FOLLOWUP_QUESTION,
        ...partial,
        partial,
        usage,
      });
    }
    return res.status(200).json({done: true, question: null, ...base, ...ext, usage});
  } catch (e) {
    console.error('[api/health-card] handler error:', e && e.stack ? e.stack : e);
    return res.status(500).json({error: SAFE_SERVER_ERROR});
  }
}

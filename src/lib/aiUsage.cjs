// AI API 일일 사용량 가드 (api/chat.js, api/transcribe.js, api/health-card.js 에서 사용)
// - 계정당 하루 상한(A안): chat 50회 · transcribe 50회 · health_card 15회 (KST 날짜, 매일 00:00 KST 초기화)
// - 서비스 전체 하루 상한: chat + transcribe + health_card 합산 1,000회
// - 사전 차단은 Gemini 호출 전(check_ai_usage), +1 차감은 Gemini 응답이 성공했을 때만(increment_ai_usage).
//   → 오류·타임아웃·429/503 응답은 절대 차감하지 않는다(실패 미차감).
// - Supabase는 사용자 JWT(anon key + Bearer access_token)로 SECURITY DEFINER RPC만 호출한다.
//   service_role 키나 새 Vercel 환경변수가 필요 없다. 한도는 RPC 안에 고정되어 있고 서버가 종류를 정해 부른다.
// - 사용량 테이블/함수가 아직 없는 환경에서는 fail-closed(503 USAGE_UNAVAILABLE)로 막는다(상한 우회 금지).

const KIND_LIMITS = Object.freeze({chat: 50, transcribe: 50, health_card: 15});
const GLOBAL_DAILY_LIMIT = 1000;
const RPC_TIMEOUT_MS = 5000;

const KIND_LABELS = Object.freeze({chat: 'AI 채팅', transcribe: '음성 인식', health_card: '건강카드 AI 정리'});

const MESSAGES = Object.freeze({
  USAGE_UNAVAILABLE: 'AI 사용량을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
  GLOBAL_LIMIT: '지금 이용자가 많아 오늘 AI 사용 한도를 모두 썼어요. 내일 0시에 초기화돼요. 잠시 후 다시 시도해 주세요.',
  USER_LIMIT: Object.freeze({
    chat: '오늘 AI 채팅 사용 한도(50회)를 다 썼어요. 내일 0시에 초기화돼요. 직접 입력으로 기록을 남겨 주세요.',
    transcribe: '오늘 음성 인식 사용 한도(50회)를 다 썼어요. 내일 0시에 초기화돼요.',
    health_card: '오늘 건강카드 AI 정리 사용 한도(15회)를 다 썼어요. 내일 0시에 초기화돼요.',
  }),
});

function isKind(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(KIND_LIMITS, kind);
}

// KST(UTC+9) 기준 오늘 날짜 YYYY-MM-DD
function kstDate(nowMs = Date.now()) {
  return new Date(nowMs + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function toCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function supabaseConfig() {
  return {
    url: String(process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || '',
  };
}

// Supabase PostgREST RPC 호출 — anon key + 사용자 JWT(RLS·auth.uid() 통과)
async function callRpc(name, args, token) {
  const {url, anonKey} = supabaseConfig();
  if (!url || !anonKey || !token) return {ok: false, error: 'not_configured'};
  const controller = new AbortController();
  const timer = setTimeout(() => { try {controller.abort();} catch {/* 무시 */} }, RPC_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) return {ok: false, error: 'rpc_failed', status: res.status};
    let data = null;
    try {data = await res.json();} catch {data = null;}
    if (!data || typeof data !== 'object') return {ok: false, error: 'invalid_response'};
    return {ok: true, data};
  } catch (e) {
    console.error('[aiUsage] rpc error:', name, e && e.message ? e.message : e);
    return {ok: false, error: 'network'};
  } finally {
    clearTimeout(timer);
  }
}

// check_ai_usage / increment_ai_usage 응답을 서버가 신뢰할 수 있는 형태로 정규화한다.
// RPC 응답이 종류가 다르거나 숫자가 이상하면 null(→ 호출부에서 fail-closed).
// unlimited: true(면제 계정)이면 개인·전체 상한을 무시하고 allowed로 본다. 사용 횟수는 그대로 기록·반환.
function normalizeUsageResult(raw, kind) {
  const limit = KIND_LIMITS[kind];
  if (!limit || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.kind !== undefined && raw.kind !== kind) return null;
  const unlimited = raw.unlimited === true;
  const used = toCount(raw.used);
  const globalUsed = toCount(raw.global_used);
  const globalLimit = toCount(raw.global_limit) || GLOBAL_DAILY_LIMIT;
  const overUser = !unlimited && used >= limit;
  const overGlobal = !unlimited && globalUsed >= globalLimit;
  const allowed = raw.allowed === true && !overUser && !overGlobal;
  let reason = 'ok';
  if (!allowed) reason = overUser ? 'user_limit' : overGlobal ? 'global_limit' : (raw.reason === 'global_limit' ? 'global_limit' : 'user_limit');
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : kstDate();
  return {
    allowed,
    reason,
    kind,
    unlimited,
    used,
    limit,
    remaining: unlimited ? null : Math.max(limit - used, 0),
    globalUsed,
    globalLimit,
    globalRemaining: unlimited ? null : Math.max(globalLimit - globalUsed, 0),
    incremented: raw.incremented === true,
    date,
  };
}

// 응답 JSON·오류 본문에 싣는 usage 객체. 면제 계정은 unlimited: true와 remaining: null을 함께 내려준다.
function usagePayload(kind, info) {
  const unlimited = info && info.unlimited === true;
  const payload = {
    kind,
    used: Math.max(0, toCount(info && info.used)),
    limit: KIND_LIMITS[kind] || 0,
    remaining: unlimited ? null : Math.max(0, toCount(info && info.remaining)),
    date: (info && info.date) || kstDate(),
  };
  if (unlimited) payload.unlimited = true;
  return payload;
}

// Gemini 호출 전 사전 차단. 차감하지 않는다.
async function checkAiUsage(kind, token) {
  if (!isKind(kind)) return {ok: false, error: 'invalid_kind'};
  const rpc = await callRpc('check_ai_usage', {p_kind: kind}, token);
  if (!rpc.ok) return rpc;
  const info = normalizeUsageResult(rpc.data, kind);
  if (!info) return {ok: false, error: 'invalid_response'};
  return {ok: true, ...info};
}

// Gemini 응답이 성공했을 때만 +1 차감.
async function incrementAiUsage(kind, token) {
  if (!isKind(kind)) return {ok: false, error: 'invalid_kind'};
  const rpc = await callRpc('increment_ai_usage', {p_kind: kind}, token);
  if (!rpc.ok) return rpc;
  const info = normalizeUsageResult({...rpc.data, allowed: true}, kind);
  if (!info) return {ok: false, error: 'invalid_response'};
  return {ok: true, ...info, usage: usagePayload(kind, info)};
}

// 상한 초과 429 응답 본문
function limitExceededBody(kind, check) {
  const scope = check && check.reason === 'global_limit' ? 'global' : 'user';
  return {
    error: scope === 'global' ? MESSAGES.GLOBAL_LIMIT : (MESSAGES.USER_LIMIT[kind] || MESSAGES.GLOBAL_LIMIT),
    code: 'AI_DAILY_LIMIT',
    scope,
    usage: usagePayload(kind, check),
  };
}

// 성공 응답에 싣는 usage 객체. 차감 호출이 실패했어도 이번 요청은 성공했으므로
// 사전 체크 값 + 1로 계산해 내려준다(실제 차감은 다음 요청의 사전 체크가 다시 막는다).
async function recordSuccessUsage(kind, token, check) {
  const inc = await incrementAiUsage(kind, token);
  if (inc.ok && inc.usage) return inc.usage;
  console.warn('[aiUsage] increment failed after success:', kind, inc && inc.error ? inc.error : 'unknown');
  const base = check || {used: 0, limit: KIND_LIMITS[kind] || 0, remaining: KIND_LIMITS[kind] || 0, date: kstDate()};
  const used = toCount(base.used) + 1;
  const unlimited = base.unlimited === true;
  return usagePayload(kind, {
    used,
    unlimited,
    remaining: unlimited ? null : Math.max((KIND_LIMITS[kind] || 0) - used, 0),
    date: base.date || kstDate(),
  });
}

module.exports = {
  KIND_LIMITS,
  GLOBAL_DAILY_LIMIT,
  RPC_TIMEOUT_MS,
  KIND_LABELS,
  MESSAGES,
  isKind,
  kstDate,
  normalizeUsageResult,
  usagePayload,
  checkAiUsage,
  incrementAiUsage,
  limitExceededBody,
  recordSuccessUsage,
};

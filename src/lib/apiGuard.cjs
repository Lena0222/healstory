// AI API 공용 보안 가드 (api/chat.js, api/transcribe.js, api/health-card.js, api/support.js 에서 사용)
// - Authorization: Bearer <Supabase access_token> 토큰 검증
//   · guardAiRequest의 requireAuth: true(AI API 3종)는 토큰이 없거나 유효하지 않으면 무조건 401
//   · authenticate()는 토큰이 없으면 익명으로 통과(api/support.js 등 비로그인 허용 엔드포인트용)
// - 메모리 기반 IP/유저 rate limit (분당 20회) — 일일 사용량 상한(src/lib/aiUsage.cjs)의 2차 방어선
// - 로그인 사용자의 profiles.ai_transfer_agreed 확인 (false면 403, profiles 행이 없는 레거시 계정은 허용)
// - 업스트림(Gemini) 원문 오류를 노출하지 않기 위한 공통 안전 메시지

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;

const MESSAGES = {
  UNAUTHORIZED: '로그인이 필요하거나 세션이 만료됐어요. 다시 로그인해 주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  CONSENT_REQUIRED: 'AI 국외이전 동의가 필요한 기능이에요. 마이 > 약관 동의 설정 또는 직접 입력을 이용해 주세요',
  SERVER_ERROR: 'AI 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.',
  CONFIG_ERROR: 'AI 설정을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
};

// 요청 시각(ms) 목록을 key 별로 보관하는 슬라이딩 윈도 카운터
const buckets = new Map();

function resetRateLimit() {
  buckets.clear();
}

function getClientIp(req) {
  const headers = (req && req.headers) || {};
  let ip = headers['x-forwarded-for'] || headers['X-Forwarded-For'] || headers['x-real-ip'] || headers['X-Real-IP'] || '';
  if (Array.isArray(ip)) ip = ip[0];
  ip = String(ip || '').split(',')[0].trim();
  if (!ip) {
    ip = (req && req.ip) || (req && req.socket && req.socket.remoteAddress) || (req && req.connection && req.connection.remoteAddress) || 'unknown';
  }
  return String(ip || 'unknown');
}

function checkRateLimit(req, userId, now = Date.now()) {
  const key = userId ? `u:${userId}` : `ip:${getClientIp(req)}`;
  const prev = buckets.get(key) || [];
  const recent = prev.filter(t => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    buckets.set(key, recent);
    const retryAfterSec = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - recent[0])) / 1000));
    return {allowed: false, key, retryAfterSec};
  }
  recent.push(now);
  buckets.set(key, recent);
  return {allowed: true, key};
}

function getBearerToken(req) {
  const headers = (req && req.headers) || {};
  let raw = headers.authorization || headers.Authorization || '';
  if (Array.isArray(raw)) raw = raw[0];
  if (typeof raw !== 'string') return '';
  const m = raw.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function supabaseUrl() {
  return String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
}

// Supabase Auth REST(/auth/v1/user)로 액세스 토큰을 검증한다.
async function verifyToken(token) {
  const url = supabaseUrl();
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) return {ok: false, status: 401};
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {apikey: anonKey, Authorization: `Bearer ${token}`},
    });
    if (!res.ok) return {ok: false, status: 401};
    let user = null;
    try {user = await res.json();} catch {user = null;}
    if (!user || typeof user !== 'object' || !user.id) return {ok: false, status: 401};
    return {ok: true, user};
  } catch (e) {
    console.error('[apiGuard] token verify error:', e && e.message ? e.message : e);
    return {ok: false, status: 401};
  }
}

// Authorization 헤더가 있으면 토큰을 검증한다. 헤더가 없으면 익명 요청으로 통과.
async function authenticate(req) {
  const token = getBearerToken(req);
  if (!token) return {ok: true, anonymous: true, token: '', user: null};
  const verified = await verifyToken(token);
  if (!verified.ok) return {ok: false, status: 401};
  return {ok: true, anonymous: false, token, user: verified.user};
}

// profiles.ai_transfer_agreed 확인.
// - profiles 행이 없거나 테이블을 읽을 수 없으면 레거시 계정으로 보고 허용한다.
// - 행이 있고 ai_transfer_agreed가 true가 아니면 차단한다.
async function checkAiConsent(userId, token) {
  const url = supabaseUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const key = serviceKey || anonKey;
  if (!url || !key || !userId) return {allowed: true, legacy: true};
  const auth = serviceKey ? serviceKey : token;
  try {
    const endpoint = `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=ai_transfer_agreed`;
    const res = await fetch(endpoint, {
      headers: {apikey: key, Authorization: `Bearer ${auth}`, Accept: 'application/json'},
    });
    if (!res.ok) {
      console.error('[apiGuard] profile consent lookup failed:', res.status);
      return {allowed: true, legacy: true};
    }
    let rows = null;
    try {rows = await res.json();} catch {rows = null;}
    if (!Array.isArray(rows) || rows.length === 0) return {allowed: true, legacy: true};
    return {allowed: !!(rows[0] && rows[0].ai_transfer_agreed === true), legacy: false};
  } catch (e) {
    console.error('[apiGuard] profile consent lookup error:', e && e.message ? e.message : e);
    return {allowed: true, legacy: true};
  }
}

// AI 핸들러 공통 진입 가드: 토큰 검증 → rate limit → (옵션) AI 국외이전 동의 확인.
// opts.requireAuth: true면 토큰이 없거나 유효하지 않을 때 401로 막는다(AI API 3종 — 비로그인 AI 차단).
// 차단되면 응답을 직접 보내고 {ok:false}를 돌려준다.
async function guardAiRequest(req, res, opts = {}) {
  const auth = await authenticate(req);
  if (!auth.ok || (opts.requireAuth && auth.anonymous)) {
    res.status(401).json({error: MESSAGES.UNAUTHORIZED});
    return {ok: false};
  }
  const userId = auth.user && auth.user.id ? String(auth.user.id) : '';
  const rl = checkRateLimit(req, userId);
  if (!rl.allowed) {
    try {if (typeof res.setHeader === 'function') res.setHeader('Retry-After', String(rl.retryAfterSec));} catch {}
    res.status(429).json({error: MESSAGES.RATE_LIMITED});
    return {ok: false};
  }
  if (opts.consent && userId) {
    const consent = await checkAiConsent(userId, auth.token);
    if (!consent.allowed) {
      res.status(403).json({error: MESSAGES.CONSENT_REQUIRED});
      return {ok: false};
    }
  }
  return {ok: true, user: auth.user, userId, token: auth.token};
}

module.exports = {
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  MESSAGES,
  resetRateLimit,
  getClientIp,
  checkRateLimit,
  getBearerToken,
  verifyToken,
  authenticate,
  checkAiConsent,
  guardAiRequest,
};

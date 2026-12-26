// 테스트용 Supabase AI 사용량 RPC 모의 응답 (docs/supabase-ai-usage-daily.sql의 RPC 계약과 같은 모양)
const USAGE_LIMITS = {chat: 50, transcribe: 50, health_card: 15, global: 1000};

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload, text: async () => JSON.stringify(payload)};
}

function usageCheckResponse(kind, over = {}) {
  const limit = USAGE_LIMITS[kind] || 50;
  const unlimited = over.unlimited === true;
  const used = over.used ?? 0;
  const globalUsed = over.global_used ?? 0;
  const globalLimit = over.global_limit ?? USAGE_LIMITS.global;
  const overUser = !unlimited && used >= limit;
  const overGlobal = !unlimited && globalUsed >= globalLimit;
  const allowed = over.allowed !== undefined ? over.allowed : (!overUser && !overGlobal);
  const reason = over.reason || (allowed ? 'ok' : overUser ? 'user_limit' : 'global_limit');
  return {
    allowed, reason, kind, unlimited, used, limit, remaining: unlimited ? null : Math.max(limit - used, 0),
    global_used: globalUsed, global_limit: globalLimit, global_remaining: unlimited ? null : Math.max(globalLimit - globalUsed, 0),
    date: '2026-12-26',
  };
}

function usageIncrementResponse(kind, over = {}) {
  const limit = USAGE_LIMITS[kind] || 50;
  const unlimited = over.unlimited === true;
  const used = over.used ?? 1;
  const globalUsed = over.global_used ?? used;
  return {
    incremented: over.incremented !== undefined ? over.incremented : true,
    kind, unlimited, used, limit, remaining: unlimited ? null : Math.max(limit - used, 0),
    global_used: globalUsed, global_limit: USAGE_LIMITS.global, global_remaining: unlimited ? null : Math.max(USAGE_LIMITS.global - globalUsed, 0),
    date: '2026-12-26',
  };
}

function usageTodayResponse(over = {}) {
  const unlimited = over.unlimited === true;
  const one = (kind, src = {}) => {
    const limit = src.limit ?? USAGE_LIMITS[kind];
    const used = src.used ?? 0;
    const remaining = src.remaining !== undefined ? src.remaining : Math.max(limit - used, 0);
    return {...src, used, limit, unlimited, remaining: unlimited ? null : remaining};
  };
  return {
    date: '2026-12-26',
    unlimited,
    chat: one('chat', over.chat),
    transcribe: one('transcribe', over.transcribe),
    health_card: one('health_card', over.health_card),
  };
}

// Supabase /rest/v1/rpc/* 호출이면 모의 응답 객체를, 아니면 null을 돌려준다.
// over: {check: {...}, increment: {...}, today: {...}, fail: true, incrementFail: true, calls: []}
function usageRpcResponse(url, init = {}, over = {}) {
  const u = String(url);
  if (!u.includes('/rest/v1/rpc/')) return null;
  const name = u.split('/rest/v1/rpc/')[1].split('?')[0];
  let body = {};
  try {body = init && init.body ? JSON.parse(init.body) : {};} catch {/* 무시 */}
  if (Array.isArray(over.calls)) over.calls.push({name, args: body, headers: (init && init.headers) || {}});
  if (over.fail) return jsonRes(503, {message: 'rpc unavailable'});
  if (name === 'check_ai_usage') return jsonRes(200, usageCheckResponse(body.p_kind, over.check || {}));
  if (name === 'increment_ai_usage') {
    if (over.incrementFail) return jsonRes(500, {message: 'increment failed'});
    return jsonRes(200, usageIncrementResponse(body.p_kind, over.increment || {}));
  }
  if (name === 'get_my_ai_usage_today') return jsonRes(200, usageTodayResponse(over.today || {}));
  return jsonRes(404, {message: 'unknown rpc ' + name});
}

module.exports = {
  USAGE_LIMITS,
  jsonRes,
  usageCheckResponse,
  usageIncrementResponse,
  usageTodayResponse,
  usageRpcResponse,
};

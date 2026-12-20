// 구글 OAuth 복귀 · 웹 새로고침 시 세션/기기 저장 모드 전환 판단 순수 함수.
// App.tsx 의 Auth init 에서 사용한다.

export const OAUTH_CALLBACK_PARAMS = ['access_token', 'refresh_token', 'code'] as const;

// URL 해시("#access_token=...") 또는 쿼리("?code=..."), 전체 URL 문자열에서 파라미터를 읽는다.
function readParams(raw: string | null | undefined): URLSearchParams {
  const s = String(raw || '');
  if (/^https?:\/\//i.test(s)) {
    try {
      const url = new URL(s);
      const merged = new URLSearchParams(url.search);
      new URLSearchParams(url.hash.replace(/^#/, '')).forEach((value, key) => merged.set(key, value));
      return merged;
    } catch {
      // URL 파싱 실패 시 일반 문자열로 처리
    }
  }
  return new URLSearchParams(s.replace(/^[#?]/, ''));
}

// 비밀번호 재설정(비밀번호 찾기 → 새 비밀번호 설정) 링크로 돌아온 URL인지 판별한다.
// Supabase recovery 링크는 해시 또는 쿼리에 type=recovery 를 붙인다.
export function hasRecoveryParams(hash?: string | null, search?: string | null): boolean {
  for (const part of [hash, search]) {
    const params = readParams(part);
    if ((params.get('type') || '').toLowerCase() === 'recovery') return true;
  }
  return false;
}

// 구글 OAuth(암시적 그랜트 해시 토큰 또는 PKCE code) 콜백 파라미터가 URL에 남아 있는지 판별한다.
export function hasOAuthCallbackParams(hash?: string | null, search?: string | null): boolean {
  for (const part of [hash, search]) {
    const params = readParams(part);
    for (const key of OAUTH_CALLBACK_PARAMS) {
      const value = params.get(key);
      if (value !== null && value !== '') return true;
    }
  }
  return false;
}

export interface AuthInitInput {
  storageMode?: string | null;
  hash?: string | null;
  search?: string | null;
}

export interface AuthInitPlan {
  // OAuth 콜백 파라미터가 있는 URL로 돌아왔는지
  oauthCallback: boolean;
  // 처음 렌더에서 기기 저장 모드로 시작할지
  deviceMode: boolean;
  // 남아 있는 storage_mode='device' 표시를 지워야 하는지
  clearStorageMode: boolean;
  // getSession() 으로 세션을 확인해야 하는지 (항상 true — 기기 모드라도 유효한 세션이 있으면 복구한다)
  restoreSession: boolean;
}

// 앱이 다시 뜰 때(새로고침·OAuth 복귀) 기기 저장 모드 표시와 세션 복구를 어떻게 할지 정한다.
// - OAuth 콜백 파라미터가 있으면 storage_mode==='device' 를 무시·정리하고 세션을 복구한다.
// - 기기 저장 모드여도 getSession() 을 실행해, 직접 로그아웃하지 않은 유효한 세션이 있으면 세션을 유지한다.
export function planAuthInit(input: AuthInitInput): AuthInitPlan {
  const oauthCallback = hasOAuthCallbackParams(input.hash, input.search);
  const storedDevice = input.storageMode === 'device';
  if (oauthCallback) {
    return {oauthCallback: true, deviceMode: false, clearStorageMode: storedDevice, restoreSession: true};
  }
  return {oauthCallback: false, deviceMode: storedDevice, clearStorageMode: false, restoreSession: true};
}

export interface SessionRestoreInput {
  hasSession: boolean;
  deviceMode: boolean;
}

export interface SessionRestoreResult {
  // 유효한 세션을 세션 상태로 반영할지
  applySession: boolean;
  // 기기 저장 모드 표시(storage_mode)를 지울지
  clearStorageMode: boolean;
  // 최종 기기 저장 모드 여부
  deviceMode: boolean;
}

// getSession() 결과에 따라 세션/기기 모드를 확정한다.
// - 유효한 세션(s.user)이 있으면 storage_mode 가 남아 있어도 세션을 덮어쓰지 않는다.
// - 세션이 없을 때만 기기 저장 모드를 유지한다.
export function resolveSessionRestore(input: SessionRestoreInput): SessionRestoreResult {
  if (input.hasSession) {
    return {applySession: true, clearStorageMode: input.deviceMode, deviceMode: false};
  }
  return {applySession: false, clearStorageMode: false, deviceMode: input.deviceMode};
}

// '로그인 없이 기기 저장으로 계속하기' 는 세션이 없을 때만 기기 모드로 전환한다.
export function canSwitchToDeviceMode(hasSession: boolean): boolean {
  return !hasSession;
}

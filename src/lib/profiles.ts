import type {User} from '@supabase/supabase-js';
import {supabase} from './supabase';

// 회원 프로필(닉네임·아이디·약관 동의 내역)을 Supabase profiles 테이블과
// user_metadata + localStorage에 함께 보관한다.
// profiles 테이블이나 RPC가 아직 없어도(SQL 실행 전) 가입·로그인·아이디 찾기가 깨지지 않게 한다.

export type UserProfile = {
  id: string;
  email: string;
  username: string;
  nickname: string;
  terms_agreed_at: string | null;
  sensitive_agreed_at: string | null;
  ai_transfer_agreed: boolean;
  marketing_agreed: boolean;
};

export type ConsentInput = {
  age14: boolean;
  service: boolean;
  privacy: boolean;
  sensitive: boolean;
  aiTransfer: boolean;
  marketing: boolean;
  termsAgreedAt: string;
  sensitiveAgreedAt: string;
};

export type ResolvedProfile = {
  profile: UserProfile | null;
  complete: boolean;
  legacy?: boolean;
};

// 이 가입 완료 플로우가 배포되기 전에 만들어진 기존 회원(특히 구글 로그인)은
// 닉네임·아이디·약관 정보가 없어도 추가 입력 없이 바로 메인으로 들어갈 수 있게 한다.
export const SIGNUP_FLOW_CUTOFF_MS = Date.parse('2026-12-16T13:30:00.000Z');

const PROFILE_CACHE_KEY = 'healstory.profile_cache';
const PROFILE_COLUMNS = 'id,email,username,nickname,terms_agreed_at,sensitive_agreed_at,ai_transfer_agreed,marketing_agreed';

// ── localStorage fallback cache ─────────────────────────────────

function cacheAll(): Record<string, UserProfile> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed as Record<string, UserProfile> : {};
  } catch { return {}; }
}

export function readCachedProfile(id: string): UserProfile | null {
  if (!id) return null;
  const p = cacheAll()[id];
  return p && typeof p === 'object' ? p : null;
}

export function writeCachedProfile(profile: UserProfile) {
  try {
    if (typeof localStorage === 'undefined') return;
    const all = cacheAll();
    all[profile.id] = profile;
    localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(all));
  } catch { /* 저장 공간 부족 등은 무시 */ }
}

export function findCachedUsernameByEmail(email: string): string | null {
  const target = (email || '').trim().toLowerCase();
  if (!target) return null;
  const all = cacheAll();
  for (const p of Object.values(all)) {
    if (p && typeof p.email === 'string' && p.email.trim().toLowerCase() === target && p.username) return p.username;
  }
  return null;
}

// ── 오류 판별 ───────────────────────────────────────────────────

export function isMissingSchemaError(error: unknown): boolean {
  if (!error) return false;
  const e = error as any;
  const code = String(e.code || '');
  const text = [e.message, e.details, e.hint].filter(Boolean).join(' ');
  if (['42P01', 'PGRST205', 'PGRST202', '42703', 'PGRST204', '42883'].includes(code)) return true;
  return /Could not find the table|Could not find the function|does not exist|schema cache|not find the function/i.test(text);
}

export function isDuplicateKeyError(error: unknown): boolean {
  if (!error) return false;
  const e = error as any;
  return String(e.code || '') === '23505' || /duplicate key value|unique constraint/i.test(String(e.message || ''));
}

// ── 입력값 검사 ─────────────────────────────────────────────────

export const USERNAME_RULE = /^[a-z0-9_]{4,20}$/;

export function validateNickname(v: string): string {
  const t = (v || '').trim();
  if (!t) return '닉네임을 입력해주세요.';
  if (t.length < 2 || t.length > 20) return '닉네임은 2~20자로 입력해주세요.';
  return '';
}

export function validateUsername(v: string): string {
  const t = (v || '').trim();
  if (!t) return '아이디를 입력해주세요.';
  if (!USERNAME_RULE.test(t)) return '아이디는 영문 소문자·숫자·_로 4~20자 입력해주세요.';
  return '';
}

export function validateEmail(v: string): string {
  const t = (v || '').trim();
  if (!t) return '이메일을 입력해주세요.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return '이메일 형식을 확인해주세요.';
  return '';
}

export function validatePassword(v: string, confirm: string): string {
  if (!v) return '비밀번호를 입력해주세요.';
  if (v.length < 8) return '비밀번호는 8자 이상이어야 해요.';
  if (v !== confirm) return '비밀번호가 일치하지 않아요.';
  return '';
}

export function maskUsername(username: string): string {
  const u = (username || '').trim();
  if (!u) return '';
  if (u.length <= 2) return u[0] + '*';
  if (u.length <= 5) return u.slice(0, 1) + '*'.repeat(u.length - 2) + u.slice(-1);
  return u.slice(0, 2) + '*'.repeat(u.length - 4) + u.slice(-2);
}

// ── 메타데이터 / 프로필 변환 ────────────────────────────────────

function metaString(meta: any, key: string): string {
  return typeof meta?.[key] === 'string' ? meta[key].trim() : '';
}

export function consentMetadata(consent: ConsentInput): Record<string, unknown> {
  const termsAt = consent.termsAgreedAt || new Date().toISOString();
  return {
    age14_agreed: !!consent.age14,
    service_terms_agreed: !!consent.service,
    privacy_agreed: !!consent.privacy,
    terms_agreed_at: termsAt,
    sensitive_agreed_at: consent.sensitive ? (consent.sensitiveAgreedAt || termsAt) : null,
    ai_transfer_agreed: !!consent.aiTransfer,
    marketing_agreed: !!consent.marketing,
  };
}

export function buildProfile(user: User, nickname: string, username: string, consent: ConsentInput): UserProfile {
  const termsAt = consent.termsAgreedAt || new Date().toISOString();
  return {
    id: user.id,
    email: user.email || '',
    username: (username || '').trim().toLowerCase(),
    nickname: (nickname || '').trim(),
    terms_agreed_at: termsAt,
    sensitive_agreed_at: consent.sensitive ? (consent.sensitiveAgreedAt || termsAt) : null,
    ai_transfer_agreed: !!consent.aiTransfer,
    marketing_agreed: !!consent.marketing,
  };
}

// user_metadata(가입 시 signUp/updateUser로 저장)에서 프로필을 복원한다. 없으면 null.
export function profileFromUser(user: User | null | undefined): UserProfile | null {
  if (!user) return null;
  const meta: any = user.user_metadata || {};
  const cached = readCachedProfile(user.id);
  const username = metaString(meta, 'username') || cached?.username || '';
  const nickname = metaString(meta, 'nickname') || cached?.nickname || '';
  const terms = metaString(meta, 'terms_agreed_at') || cached?.terms_agreed_at || null;
  const sensitive = metaString(meta, 'sensitive_agreed_at') || cached?.sensitive_agreed_at || null;
  if (!username && !nickname && !terms) return null;
  return {
    id: user.id,
    email: user.email || cached?.email || '',
    username,
    nickname,
    terms_agreed_at: terms,
    sensitive_agreed_at: sensitive,
    ai_transfer_agreed: typeof meta.ai_transfer_agreed === 'boolean' ? meta.ai_transfer_agreed : !!cached?.ai_transfer_agreed,
    marketing_agreed: typeof meta.marketing_agreed === 'boolean' ? meta.marketing_agreed : !!cached?.marketing_agreed,
  };
}

export function isProfileComplete(profile: UserProfile | null | undefined): boolean {
  return !!(profile && profile.username && profile.nickname && profile.terms_agreed_at);
}

// ── 구글 계정 판별 ──────────────────────────────────────────────

export function isGoogleUser(user: User | null | undefined): boolean {
  if (!user) return false;
  const app: any = user.app_metadata || {};
  if (app.provider === 'google') return true;
  if (Array.isArray(app.providers) && app.providers.length > 0 && app.providers.every((p: string) => p === 'google')) return true;
  const identities: any[] = Array.isArray(user.identities) ? user.identities : [];
  return identities.length > 0 && identities.every(i => i?.provider === 'google');
}

export function isLegacyGoogleUser(user: User): boolean {
  if (!isGoogleUser(user)) return false;
  const created = Date.parse(String(user.created_at || ''));
  return Number.isFinite(created) && created < SIGNUP_FLOW_CUTOFF_MS;
}

// ── Supabase profiles 연동 (테이블·함수 미존재 시에도 안전) ──────

function normalizeRow(row: any): UserProfile {
  return {
    id: String(row.id || ''),
    email: typeof row.email === 'string' ? row.email : '',
    username: typeof row.username === 'string' ? row.username : '',
    nickname: typeof row.nickname === 'string' ? row.nickname : '',
    terms_agreed_at: typeof row.terms_agreed_at === 'string' ? row.terms_agreed_at : null,
    sensitive_agreed_at: typeof row.sensitive_agreed_at === 'string' ? row.sensitive_agreed_at : null,
    ai_transfer_agreed: !!row.ai_transfer_agreed,
    marketing_agreed: !!row.marketing_agreed,
  };
}

export async function fetchProfile(userId: string): Promise<UserProfile | null> {
  if (!userId) return null;
  try {
    const {data, error} = await (supabase as any)
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .maybeSingle();
    if (error) return null;
    return data ? normalizeRow(data) : null;
  } catch { return null; }
}

export type SaveProfileResult = {error: unknown; uniqueConflict: boolean; skipped: boolean};

export async function saveProfile(profile: UserProfile): Promise<SaveProfileResult> {
  // 항상 로컬 캐시에 먼저 백업한다 — 테이블이 아직 없어도 이 기기에서 가입 완료 상태를 유지한다.
  writeCachedProfile(profile);
  try {
    const {error} = await (supabase as any).from('profiles').upsert(profile, {onConflict: 'id'});
    if (error) {
      if (isMissingSchemaError(error)) return {error: null, uniqueConflict: false, skipped: true};
      return {error, uniqueConflict: isDuplicateKeyError(error), skipped: false};
    }
    return {error: null, uniqueConflict: false, skipped: false};
  } catch (e) {
    // 테이블 접근 자체가 불가능한 환경(오프라인/모킹)에서도 가입은 계속 진행한다.
    return {error: null, uniqueConflict: false, skipped: true};
  }
}

export type UsernameCheckResult = {available: boolean | null; checked: boolean; source: 'rpc' | 'table' | 'none'};

export async function checkUsernameAvailable(username: string): Promise<UsernameCheckResult> {
  const name = (username || '').trim().toLowerCase();
  if (!name) return {available: null, checked: false, source: 'none'};
  try {
    const {data, error} = await (supabase as any).rpc('check_username_available', {target_username: name});
    if (!error && typeof data === 'boolean') return {available: data, checked: true, source: 'rpc'};
  } catch { /* RPC 없음 → 아래 fallback */ }
  try {
    const {data, error} = await (supabase as any).from('profiles').select('id').eq('username', name).limit(1);
    if (!error) {
      const taken = Array.isArray(data) && data.length > 0;
      // profiles RLS는 본인 행만 조회되므로, 행이 보이면 '사용 중'은 확실하지만
      // 0건이어도 다른 사람 아이디가 가려진 것일 수 있어 '사용 가능'으로 단정하지 않는다.
      // RPC가 없는 환경에서는 확인 불가(unknown)로 두고, 가입 시 unique 제약으로 다시 막는다.
      if (taken) return {available: false, checked: true, source: 'table'};
      return {available: null, checked: false, source: 'none'};
    }
  } catch { /* 테이블도 없음 */ }
  return {available: null, checked: false, source: 'none'};
}

export type EmailAvailability = 'available' | 'taken' | 'unknown';

// 이메일 가입 전 이미 가입된 이메일인지 확인한다.
// RPC(check_email_available)가 아직 없거나 실패하면 'unknown' → 가입은 그대로 진행하고
// signUp 응답의 identities 로 중복을 다시 판별한다.
export async function checkEmailAvailable(email: string): Promise<EmailAvailability> {
  const target = (email || '').trim().toLowerCase();
  if (!target) return 'unknown';
  try {
    const {data, error} = await (supabase as any).rpc('check_email_available', {p_email: target});
    if (error) return 'unknown';
    if (data === true) return 'available';
    if (data === false) return 'taken';
  } catch { /* RPC 없음 → 확인 불가 */ }
  return 'unknown';
}

export type FindUsernameResult = {username: string | null; source: 'rpc' | 'local' | 'none'};

export async function findUsernameByEmail(email: string): Promise<FindUsernameResult> {
  const target = (email || '').trim().toLowerCase();
  if (!target) return {username: null, source: 'none'};
  try {
    const {data, error} = await (supabase as any).rpc('find_username_by_email', {target_email: target});
    if (!error && typeof data === 'string' && data.trim()) return {username: data.trim(), source: 'rpc'};
    if (!error) {
      // RPC는 동작했고 결과가 null → 가입된 아이디 없음(로컬 캐시는 보조로 확인)
      const local = findCachedUsernameByEmail(target);
      return local ? {username: local, source: 'local'} : {username: null, source: 'rpc'};
    }
  } catch { /* RPC 없음 → 로컬 캐시 fallback */ }
  const local = findCachedUsernameByEmail(target);
  if (local) return {username: local, source: 'local'};
  return {username: null, source: 'none'};
}

// metadata/DB/캐시를 차례로 확인해 현재 로그인 사용자의 프로필과 '가입 완료' 여부를 판정한다.
export async function resolveUserProfile(user: User): Promise<ResolvedProfile> {
  const meta: any = user.user_metadata || {};
  const metaProfile = profileFromUser(user);
  const metaHasAll = !!(metaString(meta, 'username') && metaString(meta, 'nickname') && metaString(meta, 'terms_agreed_at'));
  if (metaHasAll && metaProfile) {
    writeCachedProfile(metaProfile);
    return {profile: metaProfile, complete: true};
  }

  const dbProfile = await fetchProfile(user.id);
  if (isProfileComplete(dbProfile)) {
    const merged: UserProfile = {
      ...(metaProfile || {id: user.id, email: user.email || '', username: '', nickname: '', terms_agreed_at: null, sensitive_agreed_at: null, ai_transfer_agreed: false, marketing_agreed: false}),
      ...dbProfile!,
      email: (dbProfile && dbProfile.email) || user.email || '',
    };
    writeCachedProfile(merged);
    return {profile: merged, complete: true};
  }

  const cached = readCachedProfile(user.id);
  if (isProfileComplete(cached)) {
    return {profile: {...(metaProfile || cached!), ...cached!}, complete: true};
  }

  if (isLegacyGoogleUser(user)) {
    const legacy: UserProfile = metaProfile || {
      id: user.id,
      email: user.email || '',
      username: '',
      nickname: metaString(meta, 'nickname') || metaString(meta, 'full_name') || metaString(meta, 'name') || '',
      terms_agreed_at: null,
      sensitive_agreed_at: null,
      ai_transfer_agreed: false,
      marketing_agreed: false,
    };
    return {profile: legacy, complete: true, legacy: true};
  }

  return {profile: metaProfile, complete: false};
}

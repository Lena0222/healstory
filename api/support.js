// /api/support — 고객센터 문의 접수(P0-5)
// 1) email/title/body 검증, 선택적 Authorization 토큰 검증
// 2) Supabase support_inquiries 테이블에 실제 저장(저장 실패 시 500 — 가짜 접수 금지)
// 3) SMTP_USER & SMTP_PASS 가 있으면 Gmail SMTP(smtp.gmail.com)로 운영자(jgim53722@gmail.com)에게 알림 메일 발송
//    - 메일 발송 실패는 로그만 남기고 DB 저장 성공 응답을 막지 않는다.
import nodemailer from 'nodemailer';
import apiGuard from '../src/lib/apiGuard.cjs';

export const SUPPORT_NOTIFY_EMAIL = 'jgim53722@gmail.com';
export const SUPPORT_TABLE = 'support_inquiries';
export const MAX_SUPPORT_TITLE_CHARS = 200;
export const MAX_SUPPORT_BODY_CHARS = 5000;
export const SAFE_SUPPORT_ERROR = '문의 접수 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(res, status, payload) {
  res.status(status).json(payload);
}

// 문의 내용을 Supabase support_inquiries 테이블에 insert 한다. (REST)
async function saveInquiry({email, title, body, userId}) {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error('[api/support] SUPABASE_URL / SUPABASE key not configured');
    return {ok: false, error: 'not_configured'};
  }
  try {
    const res = await fetch(`${url}/rest/v1/${SUPPORT_TABLE}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        email,
        title,
        body,
        user_id: userId || null,
      }),
    });
    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch {/* 무시 */}
      console.error('[api/support] insert failed:', res.status, detail.slice(0, 500));
      return {ok: false, error: 'insert_failed', status: res.status};
    }
    return {ok: true};
  } catch (e) {
    console.error('[api/support] insert error:', e && e.message ? e.message : e);
    return {ok: false, error: 'network'};
  }
}

// SMTP_USER/SMTP_PASS 가 있으면 Gmail SMTP로 운영자에게 알림 메일을 보낸다.
// 어떤 실패도 던지지 않고 {sent:boolean}만 돌려준다.
export async function sendSupportNotificationMail({email, title, body, userId}, opts = {}) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass) return {sent: false, skipped: true};
  const factory = opts.transporterFactory || (cfg => nodemailer.createTransport(cfg));
  try {
    const transporter = factory({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {user: smtpUser, pass: smtpPass},
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
    });
    const text = [
      '새 고객센터 문의가 접수되었습니다.',
      '',
      `유형: ${title}`,
      `답변 이메일: ${email}`,
      userId ? `회원 ID: ${userId}` : '회원 ID: 비로그인 문의',
      '',
      '문의 내용:',
      body,
    ].join('\n');
    await transporter.sendMail({
      from: smtpUser,
      to: SUPPORT_NOTIFY_EMAIL,
      subject: `[Healstory 문의] ${title}`,
      text,
    });
    return {sent: true};
  } catch (e) {
    console.error('[api/support] email notify failed:', e && e.message ? e.message : e);
    return {sent: false};
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return jsonResponse(res, 405, {error: 'Method not allowed'});
  }

  // 선택적 Authorization 토큰: 헤더가 있으면 검증하고, 잘못된 토큰이면 401.
  const auth = await apiGuard.authenticate(req);
  if (!auth.ok) {
    return jsonResponse(res, 401, {error: apiGuard.MESSAGES.UNAUTHORIZED});
  }
  const userId = auth.user && auth.user.id ? String(auth.user.id) : null;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.body === 'string' ? body.body.trim() : '';

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return jsonResponse(res, 400, {error: '답변 받을 이메일을 정확히 입력해 주세요.'});
  }
  if (!title) {
    return jsonResponse(res, 400, {error: '문의 유형을 입력해 주세요.'});
  }
  if (title.length > MAX_SUPPORT_TITLE_CHARS) {
    return jsonResponse(res, 413, {error: '문의 유형이 너무 길어요.'});
  }
  if (!content) {
    return jsonResponse(res, 400, {error: '문의 내용을 입력해 주세요.'});
  }
  if (content.length > MAX_SUPPORT_BODY_CHARS) {
    return jsonResponse(res, 413, {error: '문의 내용이 너무 길어요. 내용을 줄여 다시 보내 주세요.'});
  }

  const saved = await saveInquiry({email, title, body: content, userId});
  if (!saved.ok) {
    return jsonResponse(res, 500, {error: SAFE_SUPPORT_ERROR});
  }

  // DB 저장 성공 후 알림 메일 시도(실패해도 접수 성공 응답은 유지).
  const mail = await sendSupportNotificationMail({email, title, body: content, userId});
  return jsonResponse(res, 200, {ok: true, notified: !!mail.sent});
}

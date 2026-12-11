// Small helpers shared by every handler.
export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const fail = (status, message, code = 'error') => { throw new ApiError(status, message, code); };

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};
export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...SECURITY_HEADERS, ...extra } });

export const now = () => new Date().toISOString();
export const epoch = () => Math.floor(Date.now() / 1000);
export const id = () => crypto.randomUUID();

export async function payload(req, limit = 32768) {
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
    fail(415, 'Send JSON.', 'bad_content_type');
  const text = await req.text();
  if (text.length > limit) fail(413, 'That is too large.', 'too_large');
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {}
  fail(400, 'That could not be read.', 'bad_json');
}

// Trim, cap length, and drop control characters except new lines and tabs.
export function field(value, max = 200, multiline = false) {
  if (value === undefined || value === null) return '';
  let s = String(value).replace(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, '').trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function requireRole(identity, roles) {
  if (!identity) fail(401, 'Sign in first.', 'unauthenticated');
  if (!roles.includes(identity.role)) fail(403, 'Your role cannot do that.', 'forbidden');
}

export const auditStatement = (db, actor, action, kind, resourceId, detail = '') =>
  db.prepare('INSERT INTO audit(at_utc,actor_id,actor_role,action,resource_kind,resource_id,detail) VALUES(?,?,?,?,?,?,?)')
    .bind(now(), actor?.id || null, actor?.role || null, action, kind, resourceId || null, typeof detail === 'string' ? detail : JSON.stringify(detail));

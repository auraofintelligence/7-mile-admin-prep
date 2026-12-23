// Accounts, sessions and one-time invitations. Pattern follows Sandy Sports:
// peppered PBKDF2, hashed session tokens, 24-hour invitation links shared by hand.
import { fail, json, now, epoch, id, payload, field, requireRole, auditStatement } from './shared.mjs';
import { ROLE_KEYS, CULTURAL_ROLE } from './model.mjs';
import { mailReady, emailOwner } from './mailer.mjs';

const enc = new TextEncoder();
export const COOKIE = '__Host-sm_session';
const SESSION_HOURS = 8, INVITE_HOURS = 24, SETUP_MINUTES = 24 * 60, SETUP_GAP_MINUTES = 10, PBKDF2 = 100000;
const hex = buf => Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const hash = async v => hex(await crypto.subtle.digest('SHA-256', enc.encode(v)));
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
const validName = x => /^[a-z0-9][a-z0-9._-]{2,39}$/.test(x);
const strong = x => typeof x === 'string' && x.length >= 10 && x.length <= 256;

function constantEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let v = 0; for (let i = 0; i < a.length; i++) v |= a.charCodeAt(i) ^ b.charCodeAt(i); return v === 0;
}
async function verifier(password, salt, pepper) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mixed = await crypto.subtle.sign('HMAC', key, enc.encode(password));
  const base = await crypto.subtle.importKey('raw', mixed, 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2 }, base, 256));
}
const configured = env => typeof env.AUTH_PEPPER === 'string' && env.AUTH_PEPPER.length >= 32;
const requireConfigured = env => { if (!configured(env)) fail(503, 'Sign-in is not set up yet. Add AUTH_PEPPER in Cloudflare secrets.', 'auth_not_configured'); };

function sessionToken(req) {
  const parts = (req.headers.get('cookie') || '').split(';').map(x => x.trim()).filter(x => x.startsWith(COOKIE + '='));
  const v = parts.length === 1 ? parts[0].slice(COOKIE.length + 1) : '';
  return /^[a-f0-9]{64}$/.test(v) ? v : null;
}

export async function identityFor(req, env) {
  if (!env.DB || !configured(env)) return null;
  const token = sessionToken(req); if (!token) return null;
  const row = await env.DB.prepare("SELECT a.id,a.username,a.display_name,a.role FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=? AND s.expires_epoch>? AND a.state='active'")
    .bind(await hash(token), epoch()).first();
  return row ? { id: row.id, username: row.username, name: row.display_name || row.username, role: row.role } : null;
}

// Fixed 15-minute windows. Counts per source and per source+subject.
async function rateLimit(req, db, subject, limit = 8) {
  const t = epoch(), bucket = Math.floor(t / 900), expiry = (bucket + 1) * 900, ip = req.headers.get('cf-connecting-ip') || 'local';
  const keys = [[await hash(`rl/${bucket}/${ip}/${subject}`), limit], [await hash(`rl/${bucket}/${ip}`), 40]];
  const stmts = [db.prepare('DELETE FROM login_attempts WHERE expires_epoch<=?').bind(t)];
  for (const [k] of keys) stmts.push(db.prepare('INSERT INTO login_attempts(key,count,expires_epoch) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(k, expiry));
  const res = await db.batch(stmts);
  if (res.slice(1).some((r, i) => (r.results?.[0]?.count || 0) > keys[i][1])) fail(429, 'Too many attempts. Try again in 15 minutes.', 'rate_limited');
}

const safeAccount = r => ({ id: r.id, username: r.username, displayName: r.display_name, role: r.role, state: r.state,
  createdAt: r.created_utc, activatedAt: r.activated_utc, lastLoginAt: r.last_login_utc, alertsOn: !!r.alerts_on,
  inviteExpiresAt: r.invite_expires ? new Date(r.invite_expires * 1000).toISOString() : null });

export async function authRoutes(req, env, path, me) {
  const db = env.DB, m = req.method;

  if (path === '/api/session' && m === 'GET') {
    const accounts = env.DB ? (await db.prepare('SELECT COUNT(*) AS n FROM accounts').first())?.n || 0 : 0;
    return json({ authenticated: !!me, identity: me, authReady: configured(env), needsSetup: accounts === 0,
      setupByEmail: accounts === 0 && mailReady(env), setupByKey: accounts === 0 && typeof env.BOOTSTRAP_KEY === 'string' && env.BOOTSTRAP_KEY.length >= 32 });
  }

  // First use: email a one-time setup link to the owner's verified address. Nobody else can receive it.
  if (path === '/api/auth/setup-link' && m === 'POST') {
    requireConfigured(env);
    if (!mailReady(env)) fail(503, 'Email is not set up for this workbench.', 'mail_off');
    if ((await db.prepare('SELECT COUNT(*) AS n FROM accounts').first())?.n) fail(409, 'The Webmaster already exists. Sign in instead.', 'already_set_up');
    await rateLimit(req, db, 'setup-link', 3);
    const prev = await db.prepare("SELECT value FROM settings WHERE key='setup_link'").first();
    const sentAt = prev ? JSON.parse(prev.value).sent : 0;
    if (epoch() - sentAt < SETUP_GAP_MINUTES * 60) fail(429, 'A setup link was sent in the last 10 minutes. Check the inbox, including spam.', 'recently_sent');
    const token = random(32), t = epoch();
    await db.prepare("INSERT INTO settings(key,value,updated_utc,updated_by) VALUES('setup_link',?,?,'system') ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_utc=excluded.updated_utc")
      .bind(JSON.stringify({ digest: await hash(token), expires: t + SETUP_MINUTES * 60, sent: t }), now()).run();
    const link = new URL(req.url).origin + '/#setup=' + token;
    await emailOwner(env, { subject: '7 Mile Workbench: set up the Webmaster account',
      text: `Open this link to create the Webmaster account for the 7 Mile Workbench:\n\n${link}\n\nIt works once, expires in 24 hours, and stops working as soon as a Webmaster exists.\nIf you didn't ask for this, ignore it; nothing happens until the link is used.` });
    await auditStatement(db, null, 'setup_link_emailed', 'account', null).run();
    return json({ ok: true, sent: true });
  }

  if (path === '/api/auth/bootstrap' && m === 'POST') {
    requireConfigured(env);
    const b = await payload(req), username = field(b.username, 40).toLowerCase();
    if (!validName(username) || !strong(b.password)) fail(400, 'Choose a username and a password of at least 10 characters.', 'invalid_setup');
    await rateLimit(req, db, 'bootstrap', 5);
    const setupToken = field(b.setupToken, 100);
    if (/^[a-f0-9]{64}$/.test(setupToken)) {
      const row = await db.prepare("SELECT value FROM settings WHERE key='setup_link'").first();
      const v = row ? JSON.parse(row.value) : null;
      if (!v || v.expires <= epoch() || !constantEqual(await hash(setupToken), v.digest)) fail(403, 'This setup link has expired or was already used. Ask for a new one.', 'bad_setup_link');
    } else {
      if (typeof env.BOOTSTRAP_KEY !== 'string' || env.BOOTSTRAP_KEY.length < 32) fail(503, 'Use the emailed setup link.', 'bootstrap_off');
      if (!constantEqual(await hash(field(b.bootstrapKey, 500)), await hash(env.BOOTSTRAP_KEY))) fail(403, 'The setup key is incorrect.', 'bad_key');
    }
    const salt = random(16), at = now(), uid = id();
    const [ins] = await db.batch([
      db.prepare("INSERT INTO accounts(id,username,display_name,role,state,password_salt,password_verifier,created_utc,activated_utc) SELECT ?,?,?,'webmaster','active',?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM accounts)")
        .bind(uid, username, field(b.displayName, 80) || 'Webmaster', salt, await verifier(b.password, salt, env.AUTH_PEPPER), at, at),
      auditStatement(db, { id: uid, role: 'webmaster' }, 'webmaster_set_up', 'account', uid),
      db.prepare("DELETE FROM settings WHERE key='setup_link'")
    ]);
    if (ins.meta.changes !== 1) fail(409, 'The Webmaster already exists. Sign in instead.', 'already_set_up');
    return json({ ok: true, notice: env.BOOTSTRAP_KEY ? 'Webmaster created. Remove BOOTSTRAP_KEY from Cloudflare secrets now.' : 'Webmaster created. Sign in below.' }, 201);
  }

  if (path === '/api/auth/login' && m === 'POST') {
    requireConfigured(env);
    const b = await payload(req), username = field(b.username, 40).toLowerCase();
    if (!validName(username) || typeof b.password !== 'string' || b.password.length > 256) fail(400, 'Enter your username and password.', 'invalid_credentials');
    await rateLimit(req, db, 'login/' + username);
    const u = await db.prepare('SELECT id,role,state,password_salt,password_verifier FROM accounts WHERE username=?').bind(username).first();
    const expected = await verifier(b.password, u?.password_salt || 'no-such-account', env.AUTH_PEPPER);
    if (!u || u.state !== 'active' || !constantEqual(expected, u.password_verifier || '0'.repeat(64))) fail(401, 'The username or password is incorrect.', 'invalid_credentials');
    const token = random(32), t = epoch();
    await db.batch([
      db.prepare('INSERT INTO sessions(digest,account_id,created_epoch,expires_epoch) VALUES(?,?,?,?)').bind(await hash(token), u.id, t, t + SESSION_HOURS * 3600),
      db.prepare('UPDATE accounts SET last_login_utc=? WHERE id=?').bind(now(), u.id),
      db.prepare('DELETE FROM sessions WHERE expires_epoch<=?').bind(t),
      auditStatement(db, { id: u.id, role: u.role }, 'signed_in', 'account', u.id)
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(token, SESSION_HOURS * 3600) });
  }

  if (path === '/api/auth/logout' && m === 'POST') {
    const token = sessionToken(req);
    if (token && db) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(await hash(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  }

  if (path === '/api/auth/activate' && m === 'POST') {
    requireConfigured(env);
    const b = await payload(req), token = field(b.token, 100);
    if (!/^[a-f0-9]{64}$/.test(token) || !strong(b.password)) fail(400, 'Use your invitation link and a password of at least 10 characters.', 'invalid_activation');
    await rateLimit(req, db, 'activate', 10);
    const digest = await hash(token), t = epoch();
    const inv = await db.prepare("SELECT i.account_id,a.role FROM invites i JOIN accounts a ON a.id=i.account_id WHERE i.digest=? AND i.redeemed_epoch IS NULL AND i.expires_epoch>? AND a.state='reserved'").bind(digest, t).first();
    if (!inv) fail(400, 'This invitation has expired or was already used. Ask the Webmaster for a new one.', 'invalid_activation');
    const salt = random(16);
    const [upd] = await db.batch([
      db.prepare("UPDATE accounts SET password_salt=?,password_verifier=?,state='active',activated_utc=? WHERE id=? AND state='reserved'").bind(salt, await verifier(b.password, salt, env.AUTH_PEPPER), now(), inv.account_id),
      db.prepare('UPDATE invites SET redeemed_epoch=? WHERE digest=? AND redeemed_epoch IS NULL').bind(t, digest),
      auditStatement(db, { id: inv.account_id, role: inv.role }, 'account_activated', 'account', inv.account_id)
    ]);
    if (upd.meta.changes !== 1) fail(409, 'This invitation was already used.', 'invite_used');
    return json({ ok: true });
  }

  if (path === '/api/accounts' && m === 'GET') {
    requireRole(me, ['webmaster']);
    const rows = await db.prepare('SELECT a.*,(SELECT MAX(expires_epoch) FROM invites i WHERE i.account_id=a.id AND i.redeemed_epoch IS NULL AND i.expires_epoch>?) AS invite_expires FROM accounts a ORDER BY a.created_utc').bind(epoch()).all();
    return json({ accounts: rows.results.map(safeAccount) });
  }

  if (path === '/api/accounts' && m === 'POST') {
    requireRole(me, ['webmaster']);
    const b = await payload(req), username = field(b.username, 40).toLowerCase(), role = field(b.role, 40);
    if (!validName(username)) fail(400, 'Usernames are 3 to 40 lowercase letters, numbers, dots, dashes or underscores.', 'invalid_username');
    if (!ROLE_KEYS.includes(role) || role === 'webmaster') fail(400, 'Choose a committee role.', 'invalid_role');
    if (role === CULTURAL_ROLE) {
      const held = await db.prepare("SELECT 1 FROM accounts WHERE role=? AND state!='disabled'").bind(CULTURAL_ROLE).first();
      if (held) fail(409, 'Only one account holds cultural authority. Disable the current one first.', 'cultural_role_held');
    }
    const uid = id();
    try {
      await db.batch([
        db.prepare("INSERT INTO accounts(id,username,display_name,role,state,created_utc) VALUES(?,?,?,?,'reserved',?)").bind(uid, username, field(b.displayName, 80), role, now()),
        auditStatement(db, me, 'account_reserved', 'account', uid, { username, role })
      ]);
    } catch { fail(409, 'That username is taken.', 'username_taken'); }
    return json({ ok: true, id: uid }, 201);
  }

  const inviteMatch = path.match(/^\/api\/accounts\/([0-9a-f-]{36})\/(invite|disable)$/);
  if (inviteMatch && m === 'POST') {
    requireRole(me, ['webmaster']);
    const [, aid, action] = inviteMatch;
    const acct = await db.prepare('SELECT id,role,state FROM accounts WHERE id=?').bind(aid).first();
    if (!acct) fail(404, 'No such account.', 'not_found');
    if (action === 'invite') {
      if (acct.state !== 'reserved') fail(409, 'Only a reserved account can be invited.', 'not_reserved');
      const token = random(32), t = epoch();
      await db.batch([
        db.prepare('DELETE FROM invites WHERE account_id=? AND redeemed_epoch IS NULL').bind(aid),
        db.prepare('INSERT INTO invites(digest,account_id,expires_epoch,created_by,created_utc) VALUES(?,?,?,?,?)').bind(await hash(token), aid, t + INVITE_HOURS * 3600, me.id, now()),
        auditStatement(db, me, 'invite_prepared', 'account', aid)
      ]);
      // The token is shown once and never stored in readable form.
      return json({ ok: true, token, expiresAt: new Date((t + INVITE_HOURS * 3600) * 1000).toISOString() });
    }
    if (acct.role === 'webmaster') fail(409, 'The Webmaster account cannot disable itself here.', 'protected');
    await db.batch([
      db.prepare("UPDATE accounts SET state='disabled' WHERE id=?").bind(aid),
      db.prepare('DELETE FROM sessions WHERE account_id=?').bind(aid),
      db.prepare('DELETE FROM invites WHERE account_id=? AND redeemed_epoch IS NULL').bind(aid),
      auditStatement(db, me, 'account_disabled', 'account', aid)
    ]);
    return json({ ok: true });
  }
  return null;
}

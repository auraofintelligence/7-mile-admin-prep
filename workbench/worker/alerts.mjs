// Weekly grants watch. People opt in with their own email address; a weekly cron sends a short digest
// of grant windows opening or closing soon, plus grants the committee is tracking in its register.
import { fail, json, payload, field, requireRole, now, auditStatement } from './shared.mjs';
import { GRANT_PATHS, GRANTS_LAB, COFUND, pathWindow } from './grant-paths.mjs';
import { ROLES } from './model.mjs';

const ROLE_KEYS = ROLES.map(r => r.key);
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
const OPEN_SOON_DAYS = 14, CLOSING_DAYS = 21;
const bytesHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => bytesHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Brisbane has no daylight saving, so a fixed +10 hours gives its calendar day.
export const brisbaneDay = (d = new Date()) => new Date(d.getTime() + 10 * 3600e3).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const nice = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
const BODY = { community: 'Community body', commercial: 'Commercial company', either: 'Either body', pbc: 'Native title body only' };

export const alertsReady = env => typeof env.MAILER?.send === 'function' && !!env.MAIL_FROM;

export async function buildDigest(env, today = brisbaneDay()) {
  const soon = addDays(today, OPEN_SOON_DAYS), closing = addDays(today, CLOSING_DAYS);
  const opening = GRANT_PATHS.filter(p => p.opens && p.opens >= today && p.opens <= soon)
    .map(p => ({ title: p.name, funder: p.funder, amount: p.amount, body: `${BODY[p.body]} · ${COFUND[p.cofund]}`, url: p.url, when: `Opens ${nice(p.opens)}${p.closes ? `, closes ${nice(p.closes)}` : ''}` }));
  const closingSoon = GRANT_PATHS.filter(p => p.closes && p.closes >= today && p.closes <= closing && pathWindow(p, today) === 'open')
    .map(p => ({ title: p.name, funder: p.funder, amount: p.amount, body: `${BODY[p.body]} · ${COFUND[p.cofund]}`, url: p.url, when: `Closes ${nice(p.closes)}` }));
  const rows = await env.DB.prepare("SELECT title,body,status FROM records WHERE kind='grant' AND status IN ('Watching','Open','Applying')").all();
  const tracked = rows.results.map(r => ({ ...r, b: (() => { try { return JSON.parse(r.body || '{}'); } catch { return {}; } })() }))
    .filter(r => (r.b.closes && r.b.closes >= today && r.b.closes <= addDays(today, 28)) || (r.b.opens && r.b.opens >= today && r.b.opens <= soon))
    .map(r => ({ title: r.title, funder: r.b.funder || '', amount: r.b.amount || '', status: r.status,
      when: r.b.opens && r.b.opens >= today ? `Opens ${nice(r.b.opens)}` : `Closes ${nice(r.b.closes)}` }));
  const count = opening.length + closingSoon.length + tracked.length;
  return { today, count, opening, closing: closingSoon, tracked };
}

function render(d, origin, unsubUrl) {
  const section = (title, list, extra = () => '') => list.length ? { title, list, extra } : null;
  const parts = [section('Opening in the next two weeks', d.opening), section('Closing in the next three weeks', d.closing),
    section('In the committee’s grant register', d.tracked)].filter(Boolean);
  const text = [`7 Mile grants watch, week of ${nice(d.today)}`, '',
    ...parts.flatMap(s => [s.title.toUpperCase(), ...s.list.map(i => `- ${i.title}${i.funder ? ` (${i.funder})` : ''}. ${i.when}.${i.amount ? ` ${i.amount}.` : ''}${i.body ? ` ${i.body}.` : ''}${i.status ? ` Status: ${i.status}.` : ''}${i.url ? `\n  ${i.url}` : ''}`), '']),
    `Open the workbench: ${origin}/#grants`, `Grants research: ${GRANTS_LAB}`, '',
    'Check every date on the funder’s own page before applying.', `Stop these emails: ${unsubUrl}`].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;color:#172b26;max-width:620px">
<p style="font-size:12px;letter-spacing:.1em;color:#b8701f;font-weight:bold;margin:0">7 MILE · GRANTS WATCH</p>
<h1 style="font-size:22px;margin:4px 0 14px;color:#163d32">Week of ${esc(nice(d.today))}</h1>
${parts.map(s => `<h2 style="font-size:16px;color:#163d32;margin:18px 0 6px">${esc(s.title)}</h2>
<ul style="padding-left:18px;margin:0">${s.list.map(i => `<li style="margin:0 0 10px"><strong>${i.url ? `<a href="${esc(i.url)}" style="color:#1f5a45">${esc(i.title)}</a>` : esc(i.title)}</strong>${i.funder ? `, ${esc(i.funder)}` : ''}<br>
<span style="color:#5b6c64">${esc(i.when)}${i.amount ? ` · ${esc(i.amount)}` : ''}${i.body ? ` · ${esc(i.body)}` : ''}${i.status ? ` · ${esc(i.status)}` : ''}</span></li>`).join('')}</ul>`).join('')}
<p style="margin:20px 0"><a href="${esc(origin)}/#grants" style="background:#1f5a45;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open Grants and investment</a></p>
<p style="font-size:12px;color:#5b6c64">Check every date on the funder’s own page before applying. Research from the <a href="${GRANTS_LAB}" style="color:#1f5a45">Stradbroke Grants Lab</a>.<br>
You get this because you switched on the weekly grants watch in the 7 Mile Workbench. <a href="${esc(unsubUrl)}" style="color:#1f5a45">Stop these emails</a>.</p></div>`;
  return { subject: `7 Mile grants watch: ${d.count} to look at this week`, text, html };
}

async function sendTo(env, origin, row, d) {
  const token = bytesHex(crypto.getRandomValues(new Uint8Array(24)));
  await env.DB.prepare('UPDATE accounts SET unsub_digest=? WHERE id=?').bind(await sha(token), row.id).run();
  const unsubUrl = `${origin}/api/alerts/unsubscribe?t=${token}`;
  const m = render(d, origin, unsubUrl);
  await env.MAILER.send({ from: { email: env.MAIL_FROM, name: '7 Mile Workbench' }, to: row.alert_email, subject: m.subject, text: m.text, html: m.html,
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
}

// The weekly run. Sends nothing when there is nothing to report, and never twice on one day.
export async function runWeekly(env, { force = false } = {}) {
  if (!alertsReady(env) || !env.DB) return { sent: 0, skipped: 'not_ready' };
  const d = await buildDigest(env);
  const last = (await env.DB.prepare("SELECT value FROM settings WHERE key='digest_last'").first())?.value;
  if (!force && last === d.today) return { sent: 0, skipped: 'already_sent' };
  if (!d.count) return { sent: 0, skipped: 'nothing_to_report' };
  const origin = env.PUBLIC_ORIGIN || 'https://seven-mile-workbench.auraofintelligence.workers.dev';
  const people = await env.DB.prepare("SELECT id,alert_email FROM accounts WHERE state='active' AND alerts_on=1 AND alert_email IS NOT NULL").all();
  let sent = 0, failed = 0;
  for (const p of people.results) { try { await sendTo(env, origin, p, d); sent++; } catch (e) { failed++; console.error('digest', e?.code || e?.message); } }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO settings(key,value,updated_utc,updated_by) VALUES('digest_last',?,?,'system') ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_utc=excluded.updated_utc").bind(d.today, now()),
    auditStatement(env.DB, null, 'digest_sent', 'alerts', null, { items: d.count, sent, failed })]);
  return { sent, failed, items: d.count };
}

const page = (title, body) => new Response(`<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | 7 Mile</title><link rel="stylesheet" href="/app.css"></head><body><main class="wb-app"><div class="wb-panel narrow"><p class="eyebrow">7 MILE · GRANTS WATCH</p><h1>${esc(title)}</h1>${body}</div></main></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function alertRoutes(req, env, path, me) {
  const db = env.DB, m = req.method, url = new URL(req.url);

  // One-click unsubscribe. GET shows a button so link scanners can't switch people off; POST does it.
  if (path === '/api/alerts/unsubscribe') {
    const t = url.searchParams.get('t') || '';
    if (!/^[a-f0-9]{48}$/.test(t)) return page('Link not recognised', '<p>This stop link is not valid. You can switch the grants watch off in the workbench under My alerts.</p>');
    if (m === 'GET') return page('Stop the weekly grants email?', `<form method="post" action="/api/alerts/unsubscribe?t=${t}"><button type="submit">Stop these emails</button></form><p class="small">You can switch it back on any time under My alerts in the workbench.</p>`);
    if (m === 'POST') {
      const row = await db.prepare('SELECT id FROM accounts WHERE unsub_digest=?').bind(await sha(t)).first();
      if (row) await db.batch([db.prepare('UPDATE accounts SET alerts_on=0,unsub_digest=NULL WHERE id=?').bind(row.id),
        auditStatement(db, { id: row.id, role: null }, 'alerts_unsubscribed', 'account', row.id)]);
      return page('Done', '<p>You won’t get the weekly grants email any more.</p>');
    }
  }

  if (path === '/api/alerts/me' && m === 'GET') {
    requireRole(me, ROLE_KEYS);
    const row = await db.prepare('SELECT alert_email,alerts_on FROM accounts WHERE id=?').bind(me.id).first();
    return json({ email: row?.alert_email || '', on: !!row?.alerts_on, ready: alertsReady(env) });
  }
  if (path === '/api/alerts/me' && m === 'PUT') {
    requireRole(me, ROLE_KEYS);
    const b = await payload(req), email = field(b.email, 254).toLowerCase(), on = b.on === true;
    if (email && !EMAIL_RE.test(email)) fail(400, 'That email address does not look right.', 'bad_email');
    if (on && !email) fail(400, 'Add an email address to switch the grants watch on.', 'no_email');
    await db.batch([db.prepare('UPDATE accounts SET alert_email=?,alerts_on=? WHERE id=?').bind(email || null, on ? 1 : 0, me.id),
      auditStatement(db, me, on ? 'alerts_on' : 'alerts_off', 'account', me.id)]);
    return json({ ok: true, email, on });
  }

  if (path === '/api/alerts/preview' && m === 'GET') {
    requireRole(me, ['webmaster']);
    const d = await buildDigest(env);
    const people = await db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE state='active' AND alerts_on=1 AND alert_email IS NOT NULL").first();
    const last = (await db.prepare("SELECT value FROM settings WHERE key='digest_last'").first())?.value || '';
    return json({ digest: d, recipients: people?.n || 0, lastSent: last, ready: alertsReady(env) });
  }
  if (path === '/api/alerts/test' && m === 'POST') {
    requireRole(me, ['webmaster']);
    if (!alertsReady(env)) fail(503, 'Email sending is not connected yet.', 'mail_off');
    const row = await db.prepare('SELECT id,alert_email FROM accounts WHERE id=?').bind(me.id).first();
    if (!row?.alert_email) fail(400, 'Add your own email under My alerts first.', 'no_email');
    const d = await buildDigest(env);
    try { await sendTo(env, env.PUBLIC_ORIGIN || url.origin, row, d); }
    catch (e) { fail(502, `The email service refused it (${field(e?.code || 'error', 60)}).`, 'mail_failed'); }
    await auditStatement(db, me, 'digest_test_sent', 'alerts', null, { items: d.count }).run();
    return json({ ok: true, items: d.count });
  }
  return null;
}

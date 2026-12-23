import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteD1 } from './helpers/sqlite-d1.mjs';
import worker from '../worker/index.mjs';
import { runWeekly, brisbaneDay } from '../worker/alerts.mjs';

function makeEnv() {
  const raw = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(f, dir), 'utf8'));
  return { raw, env: { DB: createSqliteD1(raw), AUTH_PEPPER: 'p'.repeat(40), BOOTSTRAP_KEY: 'k'.repeat(40),
    ASSETS: { fetch: () => new Response('asset', { headers: { 'content-type': 'text/html' } }) } } };
}
function client(env, ip = '1.1.1.1') {
  let cookie = '';
  const call = async (method, path, body, extra = {}) => {
    const headers = { 'cf-connecting-ip': extra.ip || ip, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(extra.headers || {}) };
    const res = await worker.fetch(new Request('https://wb.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text(), headers: res.headers };
  };
  return { call, login: (username, password) => call('POST', '/api/auth/login', { username, password }) };
}
async function setup() {
  const { env, raw } = makeEnv();
  const wm = client(env);
  assert.equal((await wm.call('POST', '/api/auth/bootstrap', { username: 'webmaster', password: 'correct horse', bootstrapKey: 'k'.repeat(40) })).status, 201);
  assert.equal((await wm.login('webmaster', 'correct horse')).status, 200);
  async function invite(username, role) {
    const r = await wm.call('POST', '/api/accounts', { username, role, displayName: username });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const inv = await wm.call('POST', `/api/accounts/${r.body.id}/invite`);
    const c = client(env);
    assert.equal((await c.call('POST', '/api/auth/activate', { token: inv.body.token, password: 'a long password' })).status, 200);
    assert.equal((await c.login(username, 'a long password')).status, 200);
    return { c, id: r.body.id };
  }
  return { env, raw, wm, invite };
}

test('bootstrap once, then sign-in is required', async () => {
  const { env, wm } = await setup();
  const anon = client(env);
  assert.equal((await anon.call('GET', '/api/model')).status, 401);
  assert.equal((await anon.call('POST', '/api/auth/bootstrap', { username: 'other', password: 'correct horse', bootstrapKey: 'k'.repeat(40) })).status, 409);
  const s = await wm.call('GET', '/api/session');
  assert.equal(s.body.identity.role, 'webmaster');
  assert.ok((await wm.call('GET', '/api/model')).body.tasks.length > 80);
});

test('wrong passwords are limited and pages carry security headers', async () => {
  const { env } = await setup();
  const c = client(env, '9.9.9.9');
  for (let i = 0; i < 8; i++) assert.equal((await c.login('webmaster', 'nope nope nope')).status, 401);
  assert.equal((await c.login('webmaster', 'nope nope nope')).status, 429);
  const page = await c.call('GET', '/');
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('invitations are one-time and only the Webmaster manages accounts', async () => {
  const { env, wm, invite } = await setup();
  const { c } = await invite('chair1', 'chair');
  assert.equal((await c.call('GET', '/api/accounts')).status, 403);
  const r = await wm.call('POST', '/api/accounts', { username: 'sec1', role: 'secretary' });
  const inv = await wm.call('POST', `/api/accounts/${r.body.id}/invite`);
  const x = client(env);
  assert.equal((await x.call('POST', '/api/auth/activate', { token: inv.body.token, password: 'a long password' })).status, 200);
  assert.equal((await x.call('POST', '/api/auth/activate', { token: inv.body.token, password: 'a long password' })).status, 400);
  assert.equal((await wm.call('POST', '/api/accounts', { username: 'wm2', role: 'webmaster' })).status, 400);
});

test('only one cultural authority, and the Webmaster cannot decide sharing', async () => {
  const { wm, invite } = await setup();
  await invite('elder', 'cultural_authority');
  assert.equal((await wm.call('POST', '/api/accounts', { username: 'second', role: 'cultural_authority' })).status, 409);
});

test('tasks need a version, and done needs evidence', async () => {
  const { invite } = await setup();
  const { c } = await invite('member1', 'committee');
  assert.equal((await c.call('PUT', '/api/tasks/T01', { status: 'Done', note: '', version: 0 })).status, 400);
  const a = await c.call('PUT', '/api/tasks/T01', { status: 'In progress', owner: 'member1', note: '', version: 0 });
  assert.equal(a.body.version, 1);
  assert.equal((await c.call('PUT', '/api/tasks/T01', { status: 'Blocked', note: '', version: 0 })).status, 409);
  assert.equal((await c.call('PUT', '/api/tasks/T01', { status: 'Done', note: 'Minutes 3 March', version: 1 })).status, 200);
  const st = await c.call('GET', '/api/state');
  assert.equal(st.body.tasks.find(t => t.task_id === 'T01').status, 'Done');
});

test('observers read but cannot change anything', async () => {
  const { invite } = await setup();
  const { c } = await invite('watcher', 'observer');
  assert.equal((await c.call('GET', '/api/state')).status, 200);
  assert.equal((await c.call('PUT', '/api/desks/land', { status: 'Committee holding', version: 0 })).status, 403);
  assert.equal((await c.call('POST', '/api/records', { kind: 'note', desk: 'land', entity: 'founding', title: 'x' })).status, 403);
});

test('formation steps track each body separately', async () => {
  const { wm } = await setup();
  assert.equal((await wm.call('PUT', '/api/formation/community/rule-book', { status: 'In progress', version: 0 })).status, 200);
  assert.equal((await wm.call('PUT', '/api/formation/commercial/rule-book', { status: 'In progress', version: 0 })).status, 404);
  assert.equal((await wm.call('PUT', '/api/formation/commercial/constitution', { status: 'Done', evidence: '', version: 0 })).status, 400);
});

test('nothing leaves the committee without the cultural authority', async () => {
  const { env, wm, invite } = await setup();
  const { c: member } = await invite('member2', 'committee');
  const { c: elder } = await invite('elder', 'cultural_authority');
  const anon = client(env);
  const rec = await member.call('POST', '/api/records', { kind: 'decision', desk: 'meetings', entity: 'founding', title: 'Purpose agreed', body: { summary: 'Short public summary' } });
  assert.equal(rec.status, 201);
  assert.equal((await anon.call('GET', '/api/feed/public')).body.items.length, 0);
  const req = await member.call('POST', `/api/records/${rec.body.id}/share`, { scope: 'island', reason: 'Island update' });
  assert.equal(req.status, 201);
  assert.equal((await wm.call('POST', `/api/consents/${req.body.id}/decide`, { outcome: 'approved' })).status, 403);
  assert.equal((await member.call('POST', `/api/consents/${req.body.id}/decide`, { outcome: 'approved' })).status, 403);
  assert.equal((await elder.call('POST', `/api/consents/${req.body.id}/decide`, { outcome: 'approved', note: 'Fine to share' })).status, 200);
  const feed = await anon.call('GET', '/api/feed/public');
  assert.deepEqual(feed.body.items.map(i => i.title), ['Purpose agreed']);
  assert.equal(feed.body.items[0].summary, 'Short public summary');
  // Island feed stays off until the cultural authority switches it on.
  assert.equal((await anon.call('GET', '/api/feed/island')).body.enabled, false);
  assert.equal((await wm.call('PUT', '/api/settings/island-sharing', { value: 'on' })).status, 403);
  assert.equal((await elder.call('PUT', '/api/settings/island-sharing', { value: 'on' })).status, 200);
  assert.equal((await anon.call('GET', '/api/feed/island')).body.items.length, 1);
  // Editing approved words takes the record back to the committee.
  const edit = await member.call('PUT', `/api/records/${rec.body.id}`, { version: 2, title: 'Purpose agreed (edited)', body: { summary: 'Changed' } });
  assert.equal(edit.body.sharingReset, true);
  assert.equal((await anon.call('GET', '/api/feed/public')).body.items.length, 0);
  // Revoke works at any time.
  const req2 = await member.call('POST', `/api/records/${rec.body.id}/share`, { scope: 'public' });
  await elder.call('POST', `/api/consents/${req2.body.id}/decide`, { outcome: 'approved' });
  assert.equal((await anon.call('GET', '/api/feed/public')).body.items.length, 1);
  assert.equal((await elder.call('POST', `/api/records/${rec.body.id}/unshare`)).status, 200);
  assert.equal((await anon.call('GET', '/api/feed/public')).body.items.length, 0);
});

test('export is complete, stable and carries no passwords', async () => {
  const { wm, invite } = await setup();
  const { c } = await invite('member3', 'committee');
  assert.equal((await c.call('GET', '/api/export')).status, 403);
  await wm.call('POST', '/api/records', { kind: 'grant', desk: 'grants', entity: 'community', title: 'Round A', body: { funder: 'Example fund', link: 'javascript:alert(1)', closes: '2027-03-01' } });
  const ex = await wm.call('GET', '/api/export');
  assert.equal(ex.status, 200);
  assert.equal(ex.body.format, 'seven-mile-workbench/v1');
  assert.equal(ex.body.records[0].body.link, '');
  const text = JSON.stringify(ex.body);
  assert.ok(!text.includes('password_verifier') && !text.includes('password_salt'));
  assert.ok(ex.body.audit.some(a => a.action === 'record_created'));
});

test('audit history cannot be rewritten', async () => {
  const { raw, wm } = await setup();
  await wm.call('PUT', '/api/desks/land', { status: 'Invitation prepared', version: 0 });
  assert.throws(() => raw.exec('DELETE FROM audit'));
  assert.throws(() => raw.exec("UPDATE audit SET action='x'"));
});

test('cross-site writes are refused', async () => {
  const { wm } = await setup();
  const r = await wm.call('PUT', '/api/desks/land', { status: 'Invitation prepared', version: 0 }, { headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('first-use setup link goes only to the owner and works once', async () => {
  const { env } = makeEnv();
  const sent = [];
  Object.assign(env, { BOOTSTRAP_KEY: undefined, MAIL_FROM: 'alerts@example.org', OWNER_ADDRESS: 'owner@example.org', OWNER_EMAIL: { send: async m => sent.push(m) } });
  const c = client(env);
  const s = await c.call('GET', '/api/session');
  assert.equal(s.body.setupByEmail, true); assert.equal(s.body.setupByKey, false);
  assert.equal((await c.call('POST', '/api/auth/setup-link', {})).status, 200);
  assert.equal(sent.length, 1); assert.equal(sent[0].to, 'owner@example.org');
  assert.equal((await c.call('POST', '/api/auth/setup-link', {})).status, 429);
  const token = sent[0].raw.match(/#setup=([a-f0-9]{64})/)[1];
  assert.equal((await c.call('POST', '/api/auth/bootstrap', { username: 'webmaster', password: 'correct horse', setupToken: 'a'.repeat(64) })).status, 403);
  assert.equal((await c.call('POST', '/api/auth/bootstrap', { username: 'webmaster', password: 'correct horse', setupToken: token })).status, 201);
  assert.equal((await c.call('POST', '/api/auth/bootstrap', { username: 'other', password: 'correct horse', setupToken: token })).status, 403);
  assert.equal((await c.call('POST', '/api/auth/setup-link', {})).status, 409);
  assert.equal((await c.login('webmaster', 'correct horse')).status, 200);
  const ex = await c.call('GET', '/api/export');
  assert.ok(!JSON.stringify(ex.body).includes(token) && !ex.body.settings.some(s => s.key === 'setup_link'));
});

test('grant pathways come with the model', async () => {
  const { wm } = await setup();
  const m = await wm.call('GET', '/api/model');
  assert.ok(m.body.grantPaths.length >= 10);
  assert.ok(m.body.grantPaths.every(p => p.url.startsWith('https://') && /^\d{4}-\d{2}-\d{2}$/.test(p.checked)));
  assert.ok(m.body.grantPaths.every(p => m.body.cofund[p.cofund] && p.cofundNote));
  assert.equal(m.body.docs.length, 43); assert.ok(m.body.docs[0].sections.length && m.body.refs.length);
  const b = await wm.call('GET', '/api/briefs/D01');
  assert.equal(b.status, 200); assert.match(b.body.prompt, /7 Mile/);
  assert.equal((await wm.call('GET', '/api/briefs/D99')).status, 404);
});

test('weekly grants watch: opt in, preview, test, cron and unsubscribe', async () => {
  const { env, raw, wm, invite } = await setup();
  const mail = [];
  Object.assign(env, { MAIL_FROM: 'alerts@example.org', PUBLIC_ORIGIN: 'https://wb.test', MAILER: { send: async m => { mail.push(m); return { messageId: 'x' }; } } });
  const { c } = await invite('treas', 'treasurer');
  assert.equal((await c.call('PUT', '/api/alerts/me', { email: 'not an email', on: true })).status, 400);
  assert.equal((await c.call('PUT', '/api/alerts/me', { email: '', on: true })).status, 400);
  assert.equal((await c.call('PUT', '/api/alerts/me', { email: 'Treas@Example.org', on: true })).status, 200);
  assert.deepEqual((await c.call('GET', '/api/alerts/me')).body, { email: 'treas@example.org', on: true, ready: true });
  // Only the Webmaster previews and tests; the Webmaster never sees addresses.
  assert.equal((await c.call('GET', '/api/alerts/preview')).status, 403);
  const accts = await wm.call('GET', '/api/accounts');
  assert.ok(!JSON.stringify(accts.body).includes('treas@example.org'));
  assert.equal(accts.body.accounts.find(a => a.username === 'treas').alertsOn, true);
  // A tracked grant closing soon makes the digest non-empty.
  const closes = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  assert.equal((await c.call('POST', '/api/records', { kind: 'grant', title: 'Local fund', entity: 'community', desk: 'grants', status: 'Watching', body: { closes, funder: 'Council' } })).status, 201);
  const pv = await wm.call('GET', '/api/alerts/preview');
  assert.equal(pv.status, 200); assert.ok(pv.body.digest.tracked.some(t => t.title === 'Local fund')); assert.equal(pv.body.recipients, 1);
  assert.equal((await wm.call('POST', '/api/alerts/test')).status, 400);
  await wm.call('PUT', '/api/alerts/me', { email: 'wm@example.org', on: false });
  assert.equal((await wm.call('POST', '/api/alerts/test')).status, 200);
  assert.equal(mail.at(-1).to, 'wm@example.org');
  // Cron: sends to opted-in people only, once a day.
  mail.length = 0;
  const r = await runWeekly(env);
  assert.equal(r.sent, 1); assert.equal(mail.length, 1); assert.equal(mail[0].to, 'treas@example.org');
  assert.match(mail[0].text, /Local fund/); assert.match(mail[0].headers['List-Unsubscribe'], /unsubscribe\?t=/);
  assert.equal((await runWeekly(env)).skipped, 'already_sent');
  assert.equal(raw.prepare("SELECT value FROM settings WHERE key='digest_last'").get().value, brisbaneDay());
  // Unsubscribe: GET only confirms, POST switches off.
  const link = mail[0].headers['List-Unsubscribe'].slice(1, -1).replace('https://wb.test', '');
  const get = await worker.fetch(new Request('https://wb.test' + link), env);
  assert.equal(get.status, 200); assert.match(await get.text(), /Stop these emails/);
  assert.equal(raw.prepare("SELECT alerts_on FROM accounts WHERE username='treas'").get().alerts_on, 1);
  const post = await worker.fetch(new Request('https://wb.test' + link, { method: 'POST' }), env);
  assert.match(await post.text(), /any more/);
  assert.equal(raw.prepare("SELECT alerts_on FROM accounts WHERE username='treas'").get().alerts_on, 0);
  // Nothing to send when nobody has it on.
  raw.exec("DELETE FROM settings WHERE key='digest_last'"); mail.length = 0;
  assert.equal((await runWeekly(env)).sent, 0); assert.equal(mail.length, 0);
});

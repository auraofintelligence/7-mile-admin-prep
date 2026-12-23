// Working records for the committee. Every write carries a version check and an audit line.
import { fail, json, now, id, payload, field, requireRole, auditStatement } from './shared.mjs';
import PROMPTS from './prompt-data.mjs';
import { DESKS, ENTITIES, FORMATION, TASKS, TASK_STATUS, DESK_STATUS, FORMATION_STATUS, RECORD_KINDS,
  EDIT_ROLES, EXPORT_ROLES, ROLE_KEYS, CULTURAL_ROLE, taskById, publicModel } from './model.mjs';

export const EXPORT_FORMAT = 'seven-mile-workbench/v1';
const ENTITY_KEYS = ENTITIES.map(e => e.key);
const DESK_KEYS = DESKS.map(d => d.key);
const RECORD_STATUS = { decision: ['Draft', 'For meeting', 'Adopted', 'Set aside'], meeting: ['Planned', 'Held', 'Minutes approved'],
  grant: ['Watching', 'Open', 'Applying', 'Submitted', 'Closed', 'Not for us'], note: ['Open', 'Done'] };
const version = v => { const n = Number(v); if (!Number.isInteger(n) || n < 0) fail(400, 'Missing version.', 'bad_version'); return n; };
const conflict = () => fail(409, 'Someone else saved this first. Reload to see their change; nothing was overwritten.', 'version_conflict');
const parseBody = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const recordOut = r => ({ ...r, body: parseBody(r.body) });

function cleanRecordBody(kind, b) {
  const out = { summary: field(b.summary, 4000, true) };
  if (kind === 'meeting') { out.date = field(b.date, 10); out.attendees = field(b.attendees, 1000, true); out.minutes = field(b.minutes, 20000, true); }
  if (kind === 'decision') { out.meetingDate = field(b.meetingDate, 10); out.body = ENTITY_KEYS.includes(b.body) ? b.body : ''; }
  if (kind === 'grant') { out.funder = field(b.funder, 160); out.amount = field(b.amount, 60); out.opens = field(b.opens, 10); out.closes = field(b.closes, 10); out.link = /^https:\/\//.test(b.link || '') ? field(b.link, 500) : ''; out.route = field(b.route, 400, true); }
  for (const k of ['date', 'meetingDate', 'opens', 'closes']) if (out[k] && !/^\d{4}-\d{2}-\d{2}$/.test(out[k])) out[k] = '';
  return out;
}

export async function workRoutes(req, env, path, me) {
  const db = env.DB, m = req.method;

  // Public feeds: no sign-in, only what the cultural authority approved, minimal fields.
  if (path === '/api/feed/public' && m === 'GET') {
    const rows = await db.prepare("SELECT id,kind,entity,title,body,status,updated_utc FROM records WHERE share_scope IN ('public','island') ORDER BY updated_utc DESC LIMIT 100").all();
    return json({ items: rows.results.map(r => ({ id: r.id, kind: r.kind, entity: r.entity, title: r.title, status: r.status, summary: parseBody(r.body).summary || '', updated: r.updated_utc })) },
      200, { 'Access-Control-Allow-Origin': '*' });
  }
  if (path === '/api/feed/island' && m === 'GET') {
    const on = (await db.prepare("SELECT value FROM settings WHERE key='island_sharing'").first())?.value === 'on';
    if (!on) return json({ enabled: false, items: [] }, 200, { 'Access-Control-Allow-Origin': '*' });
    const rows = await db.prepare("SELECT id,kind,entity,title,body,updated_utc FROM records WHERE share_scope='island' ORDER BY updated_utc DESC LIMIT 100").all();
    return json({ enabled: true, items: rows.results.map(r => ({ id: r.id, kind: r.kind, entity: r.entity, title: r.title, summary: parseBody(r.body).summary || '', updated: r.updated_utc })) },
      200, { 'Access-Control-Allow-Origin': '*' });
  }

  if (!path.startsWith('/api/')) return null;
  const readable = () => requireRole(me, ROLE_KEYS);
  const editable = () => requireRole(me, EDIT_ROLES);

  if (path === '/api/model' && m === 'GET') { readable(); return json(publicModel()); }
  const bm = path.match(/^\/api\/briefs\/(D\d{2})$/);
  if (bm && m === 'GET') { readable(); const prompt = PROMPTS[bm[1]]; if (!prompt) fail(404, 'No such brief.', 'not_found'); return json({ id: bm[1], prompt }); }

  if (path === '/api/state' && m === 'GET') {
    readable();
    const [tasks, desks, formation, settings, pending] = await Promise.all([
      db.prepare('SELECT * FROM task_state').all(), db.prepare('SELECT * FROM desk_state').all(),
      db.prepare('SELECT * FROM formation_state').all(), db.prepare("SELECT key,value FROM settings WHERE key!='setup_link'").all(),
      db.prepare("SELECT COUNT(*) AS n FROM consents WHERE outcome='pending'").first()]);
    return json({ tasks: tasks.results, desks: desks.results, formation: formation.results,
      settings: Object.fromEntries(settings.results.map(s => [s.key, s.value])), pendingConsents: pending?.n || 0 });
  }

  let mt;
  if ((mt = path.match(/^\/api\/tasks\/(T\d{2})$/)) && m === 'PUT') {
    editable();
    const t = taskById(mt[1]); if (!t) fail(404, 'No such task.', 'not_found');
    const b = await payload(req), v = version(b.version);
    const status = TASK_STATUS.includes(b.status) ? b.status : fail(400, 'Choose a status.', 'bad_status');
    const owner = field(b.owner, 120), note = field(b.note, 4000, true), at = now();
    if (status === 'Done' && !note) fail(400, 'Note the evidence before marking a task done.', 'evidence_needed');
    const stmt = v === 0
      ? db.prepare('INSERT INTO task_state(task_id,status,owner,note,version,updated_utc,updated_by) VALUES(?,?,?,?,1,?,?) ON CONFLICT(task_id) DO NOTHING').bind(t.id, status, owner, note, at, me.id)
      : db.prepare('UPDATE task_state SET status=?,owner=?,note=?,version=version+1,updated_utc=?,updated_by=? WHERE task_id=? AND version=?').bind(status, owner, note, at, me.id, t.id, v);
    const [r] = await db.batch([stmt, auditStatement(db, me, 'task_updated', 'task', t.id, { status })]);
    if (r.meta.changes !== 1) conflict();
    return json({ ok: true, version: v + 1 });
  }

  if ((mt = path.match(/^\/api\/desks\/([a-z]+)$/)) && m === 'PUT') {
    editable();
    if (!DESK_KEYS.includes(mt[1])) fail(404, 'No such desk.', 'not_found');
    const b = await payload(req), v = version(b.version);
    const status = DESK_STATUS.includes(b.status) ? b.status : fail(400, 'Choose a desk status.', 'bad_status');
    const holder = field(b.holder, 120), note = field(b.note, 4000, true), at = now();
    const stmt = v === 0
      ? db.prepare('INSERT INTO desk_state(desk,status,holder,note,version,updated_utc,updated_by) VALUES(?,?,?,?,1,?,?) ON CONFLICT(desk) DO NOTHING').bind(mt[1], status, holder, note, at, me.id)
      : db.prepare('UPDATE desk_state SET status=?,holder=?,note=?,version=version+1,updated_utc=?,updated_by=? WHERE desk=? AND version=?').bind(status, holder, note, at, me.id, mt[1], v);
    const [r] = await db.batch([stmt, auditStatement(db, me, 'desk_updated', 'desk', mt[1], { status, holder })]);
    if (r.meta.changes !== 1) conflict();
    return json({ ok: true, version: v + 1 });
  }

  if ((mt = path.match(/^\/api\/formation\/([a-z]+)\/([a-z-]+)$/)) && m === 'PUT') {
    editable();
    const [, entity, step] = mt;
    if (!FORMATION[entity]?.some(s => s.key === step)) fail(404, 'No such formation step.', 'not_found');
    const b = await payload(req), v = version(b.version);
    const status = FORMATION_STATUS.includes(b.status) ? b.status : fail(400, 'Choose a status.', 'bad_status');
    const evidence = field(b.evidence, 4000, true), at = now();
    if (status === 'Done' && !evidence) fail(400, 'Note the evidence before marking a step done.', 'evidence_needed');
    const stmt = v === 0
      ? db.prepare('INSERT INTO formation_state(entity,step,status,evidence,version,updated_utc,updated_by) VALUES(?,?,?,?,1,?,?) ON CONFLICT(entity,step) DO NOTHING').bind(entity, step, status, evidence, at, me.id)
      : db.prepare('UPDATE formation_state SET status=?,evidence=?,version=version+1,updated_utc=?,updated_by=? WHERE entity=? AND step=? AND version=?').bind(status, evidence, at, me.id, entity, step, v);
    const [r] = await db.batch([stmt, auditStatement(db, me, 'formation_updated', 'formation', entity + '/' + step, { status })]);
    if (r.meta.changes !== 1) conflict();
    return json({ ok: true, version: v + 1 });
  }

  if (path === '/api/records' && m === 'GET') {
    readable();
    const kind = new URL(req.url).searchParams.get('kind');
    const rows = RECORD_KINDS.includes(kind)
      ? await db.prepare('SELECT * FROM records WHERE kind=? ORDER BY updated_utc DESC LIMIT 500').bind(kind).all()
      : await db.prepare('SELECT * FROM records ORDER BY updated_utc DESC LIMIT 500').all();
    return json({ records: rows.results.map(recordOut), statuses: RECORD_STATUS });
  }

  if (path === '/api/records' && m === 'POST') {
    editable();
    const b = await payload(req, 65536);
    const kind = RECORD_KINDS.includes(b.kind) ? b.kind : fail(400, 'Choose a record type.', 'bad_kind');
    const desk = DESK_KEYS.includes(b.desk) ? b.desk : fail(400, 'Choose a desk.', 'bad_desk');
    const entity = ENTITY_KEYS.includes(b.entity) ? b.entity : fail(400, 'Choose which body this is for.', 'bad_entity');
    const title = field(b.title, 200) || fail(400, 'Give it a title.', 'title_needed');
    const status = RECORD_STATUS[kind].includes(b.status) ? b.status : RECORD_STATUS[kind][0];
    const rid = id(), at = now();
    await db.batch([
      db.prepare('INSERT INTO records(id,kind,desk,entity,title,body,status,created_utc,created_by,updated_utc,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .bind(rid, kind, desk, entity, title, JSON.stringify(cleanRecordBody(kind, b.body || {})), status, at, me.id, at, me.id),
      auditStatement(db, me, 'record_created', kind, rid, { title })]);
    return json({ ok: true, id: rid, version: 1 }, 201);
  }

  if ((mt = path.match(/^\/api\/records\/([0-9a-f-]{36})$/)) && m === 'PUT') {
    editable();
    const cur = await db.prepare('SELECT * FROM records WHERE id=?').bind(mt[1]).first();
    if (!cur) fail(404, 'No such record.', 'not_found');
    const b = await payload(req, 65536), v = version(b.version);
    const entity = ENTITY_KEYS.includes(b.entity) ? b.entity : cur.entity;
    const desk = DESK_KEYS.includes(b.desk) ? b.desk : cur.desk;
    const title = field(b.title, 200) || cur.title;
    const status = RECORD_STATUS[cur.kind].includes(b.status) ? b.status : cur.status;
    // Consent covers the words that were approved. A change takes the record back to the committee.
    const reset = cur.share_scope !== 'committee';
    const [r] = await db.batch([
      db.prepare("UPDATE records SET entity=?,desk=?,title=?,body=?,status=?,share_scope='committee',version=version+1,updated_utc=?,updated_by=? WHERE id=? AND version=?")
        .bind(entity, desk, title, JSON.stringify(cleanRecordBody(cur.kind, b.body || {})), status, now(), me.id, cur.id, v),
      auditStatement(db, me, reset ? 'record_updated_sharing_reset' : 'record_updated', cur.kind, cur.id, { status })]);
    if (r.meta.changes !== 1) conflict();
    return json({ ok: true, version: v + 1, sharingReset: reset });
  }

  if ((mt = path.match(/^\/api\/records\/([0-9a-f-]{36})\/share$/)) && m === 'POST') {
    editable();
    const rec = await db.prepare('SELECT id,share_scope FROM records WHERE id=?').bind(mt[1]).first();
    if (!rec) fail(404, 'No such record.', 'not_found');
    const b = await payload(req), scope = ['public', 'island'].includes(b.scope) ? b.scope : fail(400, 'Choose public or island.', 'bad_scope');
    const open = await db.prepare("SELECT 1 FROM consents WHERE record_id=? AND outcome='pending'").bind(rec.id).first();
    if (open) fail(409, 'A request for this record is already waiting.', 'already_pending');
    const cid = id();
    await db.batch([
      db.prepare('INSERT INTO consents(id,record_id,scope,reason,requested_by,requested_utc) VALUES(?,?,?,?,?,?)').bind(cid, rec.id, scope, field(b.reason, 1000, true), me.id, now()),
      auditStatement(db, me, 'share_requested', 'consent', cid, { record: rec.id, scope })]);
    return json({ ok: true, id: cid }, 201);
  }

  if (path === '/api/consents' && m === 'GET') {
    readable();
    const rows = await db.prepare('SELECT c.*,r.title,r.kind,r.entity,r.share_scope,a.display_name AS requested_by_name,d.display_name AS decided_by_name FROM consents c JOIN records r ON r.id=c.record_id LEFT JOIN accounts a ON a.id=c.requested_by LEFT JOIN accounts d ON d.id=c.decided_by ORDER BY c.requested_utc DESC LIMIT 300').all();
    return json({ consents: rows.results });
  }

  if ((mt = path.match(/^\/api\/consents\/([0-9a-f-]{36})\/(decide|withdraw)$/)) && m === 'POST') {
    const c = await db.prepare('SELECT * FROM consents WHERE id=?').bind(mt[1]).first();
    if (!c) fail(404, 'No such request.', 'not_found');
    if (c.outcome !== 'pending') fail(409, 'This request has already been settled.', 'settled');
    const b = await payload(req), at = now();
    if (mt[2] === 'withdraw') {
      requireRole(me, EDIT_ROLES);
      if (c.requested_by !== me.id) fail(403, 'Only the person who asked can withdraw a request.', 'forbidden');
      await db.batch([db.prepare("UPDATE consents SET outcome='withdrawn',decided_utc=? WHERE id=? AND outcome='pending'").bind(at, c.id),
        auditStatement(db, me, 'share_withdrawn', 'consent', c.id)]);
      return json({ ok: true });
    }
    requireRole(me, [CULTURAL_ROLE]);
    const outcome = ['approved', 'declined'].includes(b.outcome) ? b.outcome : fail(400, 'Approve or decline.', 'bad_outcome');
    const stmts = [db.prepare("UPDATE consents SET outcome=?,decided_by=?,decided_utc=?,decision_note=? WHERE id=? AND outcome='pending'").bind(outcome, me.id, at, field(b.note, 2000, true), c.id)];
    if (outcome === 'approved') stmts.push(db.prepare("UPDATE records SET share_scope=?,version=version+1,updated_utc=? WHERE id=? AND changes()=1").bind(c.scope, at, c.record_id));
    stmts.push(auditStatement(db, me, 'share_' + outcome, 'consent', c.id, { record: c.record_id, scope: c.scope }));
    const [r] = await db.batch(stmts);
    if (r.meta.changes !== 1) fail(409, 'This request was settled elsewhere.', 'settled');
    return json({ ok: true });
  }

  // The cultural authority can take anything back to the committee at any time.
  if ((mt = path.match(/^\/api\/records\/([0-9a-f-]{36})\/unshare$/)) && m === 'POST') {
    requireRole(me, [CULTURAL_ROLE]);
    const [r] = await db.batch([
      db.prepare("UPDATE records SET share_scope='committee',version=version+1,updated_utc=? WHERE id=? AND share_scope!='committee'").bind(now(), mt[1]),
      auditStatement(db, me, 'share_revoked', 'record', mt[1])]);
    if (r.meta.changes !== 1) fail(409, 'That record is not shared.', 'not_shared');
    return json({ ok: true });
  }

  if (path === '/api/settings/island-sharing' && m === 'PUT') {
    requireRole(me, [CULTURAL_ROLE]);
    const b = await payload(req), value = b.value === 'on' ? 'on' : 'off';
    await db.batch([
      db.prepare('INSERT INTO settings(key,value,updated_utc,updated_by) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_utc=excluded.updated_utc,updated_by=excluded.updated_by').bind('island_sharing', value, now(), me.id),
      auditStatement(db, me, 'island_sharing_' + value, 'setting', 'island_sharing')]);
    return json({ ok: true, value });
  }

  if (path === '/api/audit' && m === 'GET') {
    readable();
    const rows = await db.prepare('SELECT x.seq,x.at_utc,x.actor_role,x.action,x.resource_kind,x.resource_id,x.detail,a.display_name AS actor FROM audit x LEFT JOIN accounts a ON a.id=x.actor_id ORDER BY x.seq DESC LIMIT 300').all();
    return json({ audit: rows.results });
  }

  if (path === '/api/export' && m === 'GET') {
    requireRole(me, EXPORT_ROLES);
    const q = sql => db.prepare(sql).all().then(r => r.results);
    const [tasks, desks, formation, records, consents, settings, accounts, audit] = await Promise.all([
      q('SELECT * FROM task_state'), q('SELECT * FROM desk_state'), q('SELECT * FROM formation_state'), q('SELECT * FROM records'),
      q('SELECT * FROM consents'), q("SELECT * FROM settings WHERE key!='setup_link'"),
      q('SELECT id,username,display_name,role,state,created_utc,activated_utc FROM accounts'), q('SELECT * FROM audit ORDER BY seq')]);
    await auditStatement(db, me, 'exported', 'workbench', null).run();
    return json({ format: EXPORT_FORMAT, exportedAt: now(), planTasks: TASKS.length, tasks, desks, formation,
      records: records.map(recordOut), consents, settings, accounts, audit }, 200,
      { 'Content-Disposition': `attachment; filename="7-mile-workbench-${now().slice(0, 10)}.json"` });
  }

  return null;
}

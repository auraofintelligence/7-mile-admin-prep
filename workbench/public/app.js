// 7 Mile Workbench client. Same habits as Sandy's My Clubhouse:
// a menu of working areas, a committee room of desks, list on the left and record on the right.
const $ = s => document.querySelector(s);
const view = $('#wb-view'), statusEl = $('#wb-status');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const say = (msg, bad = false) => { statusEl.textContent = msg; statusEl.classList.toggle('bad', bad); };
const pill = (t, cls = '') => `<span class="pill ${cls}">${esc(t)}</span>`;
const opts = (list, cur) => list.map(v => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');

async function api(path, method = 'GET', body) {
  const res = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : {};
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong.'); e.status = res.status; e.code = data.code; throw e; }
  return data;
}

let me = null, M = null, S = null, tab = 'overview';
const can = {
  edit: () => me && me.role !== 'observer',
  wm: () => me?.role === 'webmaster',
  ca: () => me?.role === 'cultural_authority',
  exp: () => ['webmaster', 'chair', 'secretary'].includes(me?.role)
};
const taskState = id => S.tasks.find(t => t.task_id === id) || { status: 'To do', owner: '', note: '', version: 0 };
const deskState = key => S.desks.find(d => d.desk === key) || { status: 'Webmaster holding', holder: '', note: '', version: 0 };
const stepState = (e, k) => S.formation.find(f => f.entity === e && f.step === k) || { status: 'Not started', evidence: '', version: 0 };
const roleTitle = r => M?.roles.find(x => x.key === r)?.title || r;
const entityTitle = k => M.entities.find(e => e.key === k)?.title || k;
const deskTitle = k => M.desks.find(d => d.key === k)?.title || k;

async function save(fn, okMsg) {
  try { const r = await fn(); say(okMsg); return r; }
  catch (e) { say(e.message, true); if (e.code === 'version_conflict') { await reload(); render(); } return null; }
}
async function reload() { S = await api('/api/state'); const b = $('#badge-consent'); b.hidden = !S.pendingConsents; b.textContent = S.pendingConsents; }

// ---------- Sign in, invitation, first-time setup ----------
async function boot() {
  const s = await api('/api/session').catch(() => null);
  if (!s) return say('The workbench could not be reached.', true);
  const invite = (location.hash.match(/^#invite=([a-f0-9]{64})$/) || [])[1];
  if (s.authenticated) return start(s.identity);
  $('#wb-signin').hidden = false; $('#wb-user').textContent = 'Not signed in';
  if (!s.authReady) return say('Sign-in is not set up yet. The Webmaster needs to add the Cloudflare secrets.', true);
  if (invite) { $('#form-activate').hidden = false; say('Welcome. Set your password to finish joining.'); }
  else if (s.needsSetup) {
    const setupToken = (location.hash.match(/^#setup=([a-f0-9]{64})$/) || [])[1];
    $('#form-setup').hidden = false;
    if (setupToken) { $('#setup-fields').hidden = false; $('#form-setup').dataset.token = setupToken; say('Choose the Webmaster username and password.'); }
    else {
      $('#setup-email').hidden = !s.setupByEmail; $('#use-key').hidden = !s.setupByKey;
      say(s.setupByEmail ? 'First use: email yourself a setup link.' : 'First use: create the Webmaster with the setup key.');
      if (!s.setupByEmail && s.setupByKey) { $('#setup-fields').hidden = false; $('#key-label').hidden = false; }
    }
    $('#send-setup').onclick = async () => {
      try { await api('/api/auth/setup-link', 'POST', {}); say('Sent. Open the link in the email on this device. Check spam if it is not there in a minute.'); $('#send-setup').disabled = true; }
      catch (e) { say(e.message, true); } };
    $('#use-key-link').onclick = ev => { ev.preventDefault(); $('#setup-fields').hidden = false; $('#key-label').hidden = false; $('#setup-email').hidden = true; };
  }
  else { $('#form-login').hidden = false; say('Sign in to the workbench.'); }
  $('#form-login').onsubmit = async ev => { ev.preventDefault(); const f = new FormData(ev.target);
    try { await api('/api/auth/login', 'POST', Object.fromEntries(f)); location.reload(); } catch (e) { say(e.message, true); } };
  $('#form-setup').onsubmit = async ev => { ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.target)); if (ev.target.dataset.token) body.setupToken = ev.target.dataset.token;
    try { const r = await api('/api/auth/bootstrap', 'POST', body); history.replaceState(null, '', location.pathname); say(r.notice); ev.target.hidden = true; $('#form-login').hidden = false; } catch (e) { say(e.message, true); } };
  $('#form-activate').onsubmit = async ev => { ev.preventDefault();
    try { await api('/api/auth/activate', 'POST', { token: invite, password: new FormData(ev.target).get('password') });
      history.replaceState(null, '', location.pathname); ev.target.hidden = true; $('#form-login').hidden = false; say('Password set. Sign in with the username the Webmaster gave you.'); }
    catch (e) { say(e.message, true); } };
}

async function start(identity) {
  me = identity;
  $('#wb-user').textContent = `${me.name} · ${roleTitle(me.role)}`;
  $('#wb-logout').hidden = false;
  $('#wb-logout').onclick = async () => { await api('/api/auth/logout', 'POST').catch(() => {}); location.reload(); };
  [M] = await Promise.all([api('/api/model'), reload()]);
  $('#wb-user').textContent = `${me.name} · ${roleTitle(me.role)}`;
  document.querySelectorAll('[data-role="webmaster"]').forEach(b => b.hidden = !can.wm());
  document.querySelectorAll('[data-export]').forEach(b => b.hidden = !can.exp());
  document.querySelectorAll('.wb-tabs button').forEach(b => b.onclick = () => go(b.dataset.tab));
  $('#wb-console').hidden = false;
  window.addEventListener('hashchange', route); route();
}
function go(t, extra = '') { location.hash = t + extra; }
function route() {
  const [t, arg] = location.hash.slice(1).split('/');
  tab = ['overview', 'committee', 'bodies', 'decisions', 'grants', 'consent', 'audit', 'people', 'export'].includes(t) ? t : 'overview';
  document.querySelectorAll('.wb-tabs button').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === tab));
  $('#wb-current').textContent = document.querySelector(`.wb-tabs [data-tab="${tab}"]`)?.firstChild.textContent.trim();
  if (matchMedia('(max-width: 760px)').matches) $('#wb-menu').open = false;
  render(arg);
}
function render(arg) {
  say(can.edit() ? 'Connected to the 7 Mile workbench records. Proposals are not legal decisions.' : 'View only: observers read everything and change nothing.');
  startCard();
  document.body.classList.toggle('desk-focus', tab === 'committee' && !!arg);
  const out = ({ overview, committee, bodies, decisions: () => records(['decision', 'meeting'], arg), grants: () => records(['grant'], arg), consent, audit, people, export: exporter })[tab](arg);
  Promise.resolve(out).then(() => {
    if (view.querySelector('.view-title, .desk-head')) return;
    view.insertAdjacentHTML('afterbegin', `<h2 class="view-title">${esc($('#wb-current').textContent)}</h2>`);
  }).catch(() => {});
}

// ---------- Overview ----------
function nextTask(n) {
  const open = M.tasks.filter(t => t.stage === n && taskState(t.id).status !== 'Done');
  return open.find(t => t.depends.every(d => taskState(d).status === 'Done')) || open[0];
}
function ready(t) { const s = taskState(t.id).status; return s !== 'Done' && t.depends.every(d => taskState(d).status === 'Done'); }
function startCard() {
  const el = $('#start-card'), nt = M.stages.map(st => nextTask(st.n)).find(Boolean);
  if (!nt) { el.hidden = true; return; }
  const st = M.stages.find(x => x.n === nt.stage);
  el.innerHTML = `<div><strong>Start here</strong><p>Next task: ${nt.id} · ${esc(nt.title)}. Stage ${st.n}, ${esc(st.title.toLowerCase())}.</p></div>
    <div class="link-row"><a class="button pill-btn ochre" href="#committee/${nt.desk}:${nt.id}">Open next task</a><a class="button pill-btn outline" href="#committee">Committee room</a><a class="button pill-btn outline" href="#consent">Cultural consent</a></div>`;
  el.hidden = false;
}
function overview() {
  const desksHeld = M.desks.filter(d => deskState(d.key).status === 'Committee holding').length;
  const done = M.tasks.filter(t => taskState(t.id).status === 'Done').length;
  view.innerHTML = `
  <h2 class="view-title">Workbench overview</h2><p class="lead">Everything here is saved to the 7 Mile workbench records, with who changed what and when.</p>
  <div class="summary">
    <div><strong>${done} / ${M.tasks.length}</strong><span>Founding tasks done</span></div>
    <div><strong>${desksHeld} / ${M.desks.length}</strong><span>Desks held by the committee</span></div>
    <div><strong>${S.pendingConsents}</strong><span>Sharing requests for the cultural authority</span></div>
    <div><strong>Not formed</strong><span>Community body and company</span></div>
  </div>
  <nav class="quick-desks" aria-label="Committee desks">
    <h3>Your committee workbench</h3><p>Numbers show tasks ready to start on each desk.</p>
    <div class="quick-grid">${M.desks.map(d => { const n = M.tasks.filter(t => t.desk === d.key && ready(t)).length;
      return `<a href="#committee/${d.key}" class="${d.key === 'culture' ? 'culture' : ''}"><span>${esc(d.title)}</span>${n ? `<span class="count">${n}</span>` : ''}</a>`; }).join('')}
      <a href="#decisions"><span>Decision and meeting records</span></a>${can.wm() ? '<a href="#people"><span>People and invitations</span></a>' : ''}</div>
  </nav>
  <h3 class="section-title">Five stages, in order</h3>
  <div class="cards">${M.stages.map(st => {
    const ts = M.tasks.filter(t => t.stage === st.n), d = ts.filter(t => taskState(t.id).status === 'Done').length, nt = nextTask(st.n);
    return `<article class="card"><div class="card-head">${pill('Stage ' + st.n)}${pill(d + ' / ' + ts.length + ' done', d === ts.length ? 'good' : '')}</div>
      <h3>${esc(st.title)}</h3>${nt ? `<p class="small">Next: <a href="#committee/${nt.desk}:${nt.id}">${nt.id} · ${esc(nt.title)}</a></p>` : '<p class="small">All done.</p>'}</article>`;
  }).join('')}</div>
  <div class="pair">
    <div class="wb-panel"><h3>Webmaster / committee</h3><p>Reserve an account for each person the 7 Mile group names, then give them their one-time invitation. The Webmaster holds each desk until the group hands it to someone.</p>
      <p><a href="#committee">Committee room</a> · ${can.wm() ? '<a href="#people">People and invitations</a> · ' : ''}<a href="#audit">Audit history</a></p></div>
    <div class="wb-panel accent-panel"><h3>Cultural authority</h3><p>The claim holder, one of the main directors, decides what leaves the committee. Island sharing is <strong>${S.settings.island_sharing === 'on' ? 'on' : 'off'}</strong>, and ${S.pendingConsents} request${S.pendingConsents === 1 ? ' is' : 's are'} waiting.</p>
      <p><a href="#consent">Cultural consent</a> · <a href="#bodies">Two bodies</a></p></div>
  </div>`;
}

// ---------- Committee room ----------
function committee(arg) {
  const [deskKey, taskId] = (arg || '').split(':');
  if (deskKey && M.desks.some(d => d.key === deskKey)) return desk(deskKey, taskId);
  const groups = [...new Set(M.desks.map(d => d.group))];
  view.innerHTML = `<p class="lead">Each desk keeps its tasks, records and handover notes together. Until the 7 Mile group names someone, the Webmaster holds it.</p>
  ${groups.map(g => `<h2 class="section-title">${esc(g)}</h2><div class="cards">${M.desks.filter(d => d.group === g).map(d => {
    const ds = deskState(d.key), ts = M.tasks.filter(t => t.desk === d.key), open = ts.filter(t => taskState(t.id).status !== 'Done').length;
    return `<a class="card link-card ${d.key === 'culture' ? 'accent' : ''}" href="#committee/${d.key}">
      <div class="card-head">${pill(d.office)}${pill(ds.status, ds.status === 'Committee holding' ? 'good' : '')}</div>
      <h3>${esc(d.title)}</h3><p>${esc(d.text)}</p><p class="meta">${ts.length ? `${open} open of ${ts.length} tasks` : 'Records only'}${ds.holder ? ' · ' + esc(ds.holder) : ''}</p></a>`;
  }).join('')}</div>`).join('')}`;
}

function desk(key, taskId) {
  const d = M.desks.find(x => x.key === key), ds = deskState(key);
  const ts = M.tasks.filter(t => t.desk === key);
  const sel = ts.find(t => t.id === taskId) || ts.find(t => taskState(t.id).status !== 'Done') || ts[0];
  view.innerHTML = `
  <div class="desk-nav"><a href="#committee">← Back to committee room</a>
    <label>Switch desk <select id="desk-switch">${M.desks.map(x => `<option value="${x.key}" ${x.key === key ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label></div>
  <header class="desk-head"><div><p class="eyebrow">${esc(d.group.toUpperCase())} · ${esc(d.office.toUpperCase())}</p><h2>${esc(d.title)}</h2><p>${esc(d.text)}</p></div>
    <form class="wb-panel holder" id="holder-form"><h3>Who holds this desk</h3>
      <label>Status<select name="status" ${can.edit() ? '' : 'disabled'}>${opts(M.deskStatus, ds.status)}</select></label>
      <label>Holder (name or role)<input name="holder" value="${esc(ds.holder)}" maxlength="120" placeholder="Webmaster" ${can.edit() ? '' : 'disabled'}></label>
      <label>Handover note<textarea name="note" rows="3" ${can.edit() ? '' : 'disabled'}>${esc(ds.note)}</textarea></label>
      ${can.edit() ? '<button>Save desk</button>' : ''}<p class="small">A desk holder is a working arrangement, not an appointment.</p></form></header>
  ${ts.length ? `<div class="split">
    <ul class="list" aria-label="Tasks on this desk">${ts.map(t => { const s = taskState(t.id);
      return `<li><a href="#committee/${key}:${t.id}" ${t.id === sel?.id ? 'aria-current="true"' : ''}><span>${t.id} · ${esc(t.title)}</span>${pill(s.status, s.status === 'Done' ? 'good' : s.status === 'Blocked' ? 'warn' : '')}</a></li>`; }).join('')}</ul>
    <div class="wb-panel">${sel ? taskForm(sel) : ''}</div></div>` : ''}
  <h3 class="section-title">Records on this desk</h3><div id="desk-records" class="small">Loading…</div>`;
  $('#desk-switch').onchange = e => go('committee', '/' + e.target.value);
  $('#holder-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    if (await save(() => api('/api/desks/' + key, 'PUT', { ...f, version: ds.version }), 'Desk saved.')) { await reload(); desk(key, sel?.id); } };
  if (sel) bindTaskForm(sel, () => desk(key, sel.id));
  api('/api/records').then(r => {
    const mine = r.records.filter(x => x.desk === key);
    $('#desk-records').innerHTML = mine.length ? `<ul class="plain">${mine.map(x => `<li><a href="#${x.kind === 'grant' ? 'grants' : 'decisions'}/${x.id}">${esc(x.title)}</a> · ${esc(x.kind)} · ${esc(x.status)} · ${esc(entityTitle(x.entity))}</li>`).join('')}</ul>`
      : 'None yet. Decisions, meetings and grants filed against this desk will show here.';
  }).catch(() => {});
}
function taskForm(t) {
  const s = taskState(t.id), docs = (t.document ? [t.document] : []).map(id => M.docs.find(d => d.id === id)).filter(Boolean);
  return `<form id="task-form"><div class="card-head">${pill(t.id)}${pill('Stage ' + t.stage)}${pill(entityTitle(t.entity))}</div>
    <h3>${esc(t.title)}</h3>
    <p class="small"><strong>Done when:</strong> ${esc(t.acceptance || '—')}</p>
    ${t.depends.length ? `<p class="small"><strong>Waits on:</strong> ${t.depends.map(id => { const x = M.tasks.find(y => y.id === id); return `<a href="#committee/${x.desk}:${id}">${id}</a> ${pill(taskState(id).status)}`; }).join(' ')}</p>` : ''}
    ${docs.map(d => `<p class="small"><strong>Brief:</strong> <a href="https://auraofintelligence.github.io/7-mile-admin-prep/document-${d.id}.html" target="_blank" rel="noopener noreferrer">${d.id} · ${esc(d.title)} ↗</a></p>`).join('')}
    <label>Status<select name="status" ${can.edit() ? '' : 'disabled'}>${opts(M.taskStatus, s.status)}</select></label>
    <label>Owner<input name="owner" value="${esc(s.owner)}" maxlength="120" ${can.edit() ? '' : 'disabled'}></label>
    <label>Notes and evidence<textarea name="note" rows="5" ${can.edit() ? '' : 'disabled'}>${esc(s.note)}</textarea></label>
    ${can.edit() ? '<button>Save task</button><p class="small">Marking a task done needs the evidence noted.</p>' : ''}
    ${s.updated_utc ? `<p class="meta">Last saved ${esc(s.updated_utc.slice(0, 16).replace('T', ' '))} UTC</p>` : ''}</form>`;
}
function bindTaskForm(t, after) {
  const f = $('#task-form'); if (!f) return;
  f.onsubmit = async ev => { ev.preventDefault(); const v = Object.fromEntries(new FormData(f));
    if (await save(() => api('/api/tasks/' + t.id, 'PUT', { ...v, version: taskState(t.id).version }), 'Task saved.')) { await reload(); after(); } };
}

// ---------- Two bodies ----------
function bodies() {
  view.innerHTML = `<p class="lead">Three tracks, kept apart: shared founding work, the community body and the commercial company. Private consents and IDs are held off-system by their custodian; only their status is recorded here.</p>
  <div class="tracks">${M.entities.map(e => `<section class="wb-panel track"><h2>${esc(e.title)}</h2><p class="small">${esc(e.text)}</p>
    <ol>${M.formation[e.key].map(st => { const s = stepState(e.key, st.key);
      return `<li><form data-step="${e.key}/${st.key}"><div class="card-head">${pill(s.status, s.status === 'Done' ? 'good' : s.status === 'Not needed' ? 'muted' : '')}</div>
        <strong>${esc(st.title)}</strong>
        <p class="small">Tasks: ${st.tasks.map(id => { const t = M.tasks.find(x => x.id === id); return `<a href="#committee/${t.desk}:${id}">${id}</a>`; }).join(', ')}</p>
        <details><summary>Update</summary>
          <label>Status<select name="status" ${can.edit() ? '' : 'disabled'}>${opts(M.formationStatus, s.status)}</select></label>
          <label>Evidence<textarea name="evidence" rows="2" ${can.edit() ? '' : 'disabled'}>${esc(s.evidence)}</textarea></label>
          ${can.edit() ? '<button>Save step</button>' : ''}</details></form></li>`; }).join('')}</ol></section>`).join('')}</div>`;
  view.querySelectorAll('form[data-step]').forEach(f => f.onsubmit = async ev => { ev.preventDefault();
    const [e, k] = f.dataset.step.split('/'), v = Object.fromEntries(new FormData(f));
    if (await save(() => api(`/api/formation/${e}/${k}`, 'PUT', { ...v, version: stepState(e, k).version }), 'Step saved.')) { await reload(); bodies(); } });
}

// ---------- Decisions, meetings, grants ----------
const FIELDS = {
  decision: [['summary', 'What was decided, in plain words', 'area'], ['meetingDate', 'Meeting date', 'date']],
  meeting: [['date', 'Date', 'date'], ['attendees', 'Who was there', 'area'], ['summary', 'Summary', 'area'], ['minutes', 'Minutes', 'big']],
  grant: [['funder', 'Funder', 'text'], ['amount', 'Amount', 'text'], ['opens', 'Opens', 'date'], ['closes', 'Closes', 'date'], ['link', 'Link (https)', 'url'], ['route', 'Which body could apply, or an auspice', 'area'], ['summary', 'Notes', 'area']]
};
async function records(kinds, selId) {
  view.innerHTML = '<p class="small">Loading…</p>';
  const r = await api('/api/records').catch(e => (say(e.message, true), null)); if (!r) return;
  const list = r.records.filter(x => kinds.includes(x.kind));
  const sel = selId === 'new-decision' || selId === 'new-meeting' || selId === 'new-grant' ? { kind: selId.slice(4), new: true } : list.find(x => x.id === selId) || list[0];
  const base = tab;
  view.innerHTML = `<div class="desk-nav">${can.edit() ? kinds.map(k => `<a class="button secondary" href="#${base}/new-${k}">New ${k}</a>`).join(' ') : ''}</div>
  <div class="split"><ul class="list">${list.length ? list.map(x => `<li><a href="#${base}/${x.id}" ${x.id === sel?.id ? 'aria-current="true"' : ''}><span>${esc(x.title)}<small>${esc(x.kind)} · ${esc(entityTitle(x.entity))}</small></span>${pill(x.status)}${x.share_scope !== 'committee' ? pill(x.share_scope, 'accent') : ''}</a></li>`).join('') : '<li class="empty">Nothing yet.</li>'}</ul>
  <div class="wb-panel">${sel ? recordForm(sel, r.statuses) : '<p>Choose a record, or start a new one.</p>'}</div></div>`;
  if (sel) bindRecordForm(sel, base);
}
function recordForm(x, statuses) {
  const b = x.body || {}, ro = can.edit() ? '' : 'disabled';
  const input = ([k, label, type]) => type === 'area' || type === 'big' ? `<label>${label}<textarea name="b.${k}" rows="${type === 'big' ? 10 : 3}" ${ro}>${esc(b[k])}</textarea></label>`
    : `<label>${label}<input name="b.${k}" type="${type}" value="${esc(b[k])}" ${ro}></label>`;
  return `<form id="rec-form"><div class="card-head">${pill(x.kind)}${x.new ? pill('New') : pill('Shared with: ' + x.share_scope, x.share_scope === 'committee' ? '' : 'accent')}</div>
    <label>Title<input name="title" value="${esc(x.title)}" maxlength="200" required ${ro}></label>
    <div class="row"><label>Which body<select name="entity" ${ro}>${M.entities.map(e => `<option value="${e.key}" ${e.key === (x.entity || 'founding') ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select></label>
    <label>Desk<select name="desk" ${ro}>${M.desks.map(d => `<option value="${d.key}" ${d.key === (x.desk || (x.kind === 'grant' ? 'grants' : 'meetings')) ? 'selected' : ''}>${esc(d.title)}</option>`).join('')}</select></label>
    <label>Status<select name="status" ${ro}>${opts(statuses[x.kind], x.status)}</select></label></div>
    ${FIELDS[x.kind].map(input).join('')}
    ${can.edit() ? `<button>${x.new ? 'Create' : 'Save'}</button>` : ''}
    ${!x.new && x.share_scope !== 'committee' ? '<p class="small">Saving a change takes this back to the committee only; it needs approving again to be shared.</p>' : ''}</form>
  ${!x.new && can.edit() ? `<form id="share-form" class="share"><h3>Share beyond the committee</h3>
    <p class="small">Goes to the cultural authority. Nothing is shared until he approves.</p>
    <div class="row"><label>Share with<select name="scope"><option value="public">Public feed</option><option value="island">Public and island feed</option></select></label>
    <label>Why<input name="reason" maxlength="500"></label></div><button class="secondary">Ask to share</button></form>` : ''}
  ${!x.new && can.ca() && x.share_scope !== 'committee' ? '<button type="button" id="unshare" class="secondary">Take back to committee only</button>' : ''}`;
}
function bindRecordForm(x, base) {
  const f = $('#rec-form'); if (!f) return;
  f.onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(f), body = {}, top = {};
    for (const [k, v] of fd) k.startsWith('b.') ? body[k.slice(2)] = v : top[k] = v;
    const r = x.new ? await save(() => api('/api/records', 'POST', { ...top, kind: x.kind, body }), 'Created.')
      : await save(() => api('/api/records/' + x.id, 'PUT', { ...top, body, version: x.version }), 'Saved.');
    if (r) { if (r.sharingReset) say('Saved. Sharing was reset to committee only because the words changed.'); location.hash = base + '/' + (r.id || x.id); if (!x.new) records(base === 'grants' ? ['grant'] : ['decision', 'meeting'], x.id); } };
  const sf = $('#share-form');
  if (sf) sf.onsubmit = async ev => { ev.preventDefault();
    if (await save(() => api(`/api/records/${x.id}/share`, 'POST', Object.fromEntries(new FormData(sf))), 'Request sent to the cultural authority.')) await reload(); };
  const un = $('#unshare');
  if (un) un.onclick = async () => { if (await save(() => api(`/api/records/${x.id}/unshare`, 'POST'), 'Back to committee only.')) records(base === 'grants' ? ['grant'] : ['decision', 'meeting'], x.id); };
}

// ---------- Cultural consent ----------
async function consent() {
  const r = await api('/api/consents').catch(e => (say(e.message, true), null)); if (!r) return;
  const pending = r.consents.filter(c => c.outcome === 'pending'), done = r.consents.filter(c => c.outcome !== 'pending');
  view.innerHTML = `<section class="wb-grid"><div class="wb-panel accent-panel"><p class="eyebrow">CULTURAL AUTHORITY</p>
    <h2>Nothing leaves the committee without his approval.</h2>
    <p>The claim holder, as cultural authority, decides every request to share a record publicly or with the island network, and can take anything back at any time.</p></div>
    <div class="wb-panel"><h3>Island sharing</h3><p>Island feed is <strong>${S.settings.island_sharing === 'on' ? 'on' : 'off'}</strong>. While it is off, nothing goes to the island network even if approved.</p>
    ${can.ca() ? `<button type="button" id="island-toggle">${S.settings.island_sharing === 'on' ? 'Switch off' : 'Switch on'}</button>` : '<p class="small">Only the cultural authority can change this.</p>'}</div></section>
  <h2 class="section-title">Waiting (${pending.length})</h2>
  <div class="cards">${pending.map(c => `<article class="card"><div class="card-head">${pill(c.scope === 'island' ? 'Public and island' : 'Public', 'accent')}${pill(entityTitle(c.entity))}</div>
    <h3>${esc(c.title)}</h3><p class="small">Asked by ${esc(c.requested_by_name || 'a member')} · ${esc(c.requested_utc.slice(0, 10))}</p>${c.reason ? `<p>${esc(c.reason)}</p>` : ''}
    <p><a href="#${c.kind === 'grant' ? 'grants' : 'decisions'}/${c.record_id}">Read the record</a></p>
    ${can.ca() ? `<form data-consent="${c.id}"><label>Note<input name="note" maxlength="500"></label><div class="row"><button name="outcome" value="approved">Approve</button><button name="outcome" value="declined" class="secondary">Decline</button></div></form>`
      : c.requested_by === me.id ? `<button type="button" class="secondary" data-withdraw="${c.id}">Withdraw request</button>` : ''}</article>`).join('') || '<p class="small">No requests waiting.</p>'}</div>
  <h2 class="section-title">Settled</h2>
  <table class="stack"><thead><tr><th>Record</th><th>Asked for</th><th>Outcome</th><th>Note</th><th>Date</th></tr></thead><tbody>${done.map(c => `<tr><td>${esc(c.title)}</td><td>${esc(c.scope)}</td><td>${esc(c.outcome)}</td><td>${esc(c.decision_note)}</td><td>${esc((c.decided_utc || '').slice(0, 10))}</td></tr>`).join('') || '<tr><td colspan="5">None yet.</td></tr>'}</tbody></table>`;
  const t = $('#island-toggle');
  if (t) t.onclick = async () => { if (await save(() => api('/api/settings/island-sharing', 'PUT', { value: S.settings.island_sharing === 'on' ? 'off' : 'on' }), 'Island sharing changed.')) { await reload(); consent(); } };
  view.querySelectorAll('form[data-consent]').forEach(f => f.onsubmit = async ev => { ev.preventDefault();
    const outcome = ev.submitter?.value === 'declined' ? 'declined' : 'approved';
    if (await save(() => api(`/api/consents/${f.dataset.consent}/decide`, 'POST', { outcome, note: new FormData(f).get('note') }), outcome === 'approved' ? 'Approved.' : 'Declined.')) { await reload(); consent(); } });
  view.querySelectorAll('[data-withdraw]').forEach(b => b.onclick = async () => { if (await save(() => api(`/api/consents/${b.dataset.withdraw}/withdraw`, 'POST', {}), 'Request withdrawn.')) { await reload(); consent(); } });
}

// ---------- Audit, people, export ----------
async function audit() {
  const r = await api('/api/audit').catch(e => (say(e.message, true), null)); if (!r) return;
  view.innerHTML = `<p class="lead">Every change, who made it and when. This history cannot be edited or deleted.</p>
  <table class="stack"><thead><tr><th>When (UTC)</th><th>Who</th><th>What</th><th>On</th></tr></thead><tbody>${r.audit.map(a => `<tr><td>${esc(a.at_utc.slice(0, 16).replace('T', ' '))}</td><td>${esc(a.actor || 'Someone')} <small>${esc(roleTitle(a.actor_role))}</small></td><td>${esc(a.action.replaceAll('_', ' '))}</td><td>${esc(a.resource_kind)} ${esc(a.resource_id && a.resource_id.length < 20 ? a.resource_id : '')}</td></tr>`).join('')}</tbody></table>`;
}
async function people() {
  if (!can.wm()) return go('overview');
  const r = await api('/api/accounts').catch(e => (say(e.message, true), null)); if (!r) return;
  view.innerHTML = `<section class="wb-grid"><form class="wb-panel" id="reserve"><h2>Reserve an account</h2>
    <p class="small">Only for people the 7 Mile group has named. Then prepare their private invitation and give it to them by hand.</p>
    <label>Username<input name="username" required pattern="[a-z0-9][a-z0-9._\\-]{2,39}"></label>
    <label>Display name<input name="displayName" maxlength="80"></label>
    <label>Role<select name="role">${M.roles.filter(x => x.key !== 'webmaster').map(x => `<option value="${x.key}">${esc(x.title)}</option>`).join('')}</select></label>
    <button>Reserve</button></form>
    <div class="wb-panel" id="invite-out" hidden></div></section>
  <table class="stack"><thead><tr><th>Name</th><th>Role</th><th>State</th><th>Last sign-in</th><th></th></tr></thead><tbody>${r.accounts.map(a => `<tr><td>${esc(a.displayName || a.username)} <small>${esc(a.username)}</small></td><td>${esc(roleTitle(a.role))}</td><td>${esc(a.state)}${a.inviteExpiresAt ? ' · invitation open' : ''}</td><td>${esc((a.lastLoginAt || '').slice(0, 10))}</td>
    <td>${a.state === 'reserved' ? `<button type="button" class="secondary" data-invite="${a.id}">Prepare invitation</button>` : ''} ${a.state !== 'disabled' && a.role !== 'webmaster' ? `<button type="button" class="secondary" data-disable="${a.id}">Disable</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
  $('#reserve').onsubmit = async ev => { ev.preventDefault(); if (await save(() => api('/api/accounts', 'POST', Object.fromEntries(new FormData(ev.target))), 'Account reserved.')) people(); };
  view.querySelectorAll('[data-invite]').forEach(b => b.onclick = async () => {
    const r2 = await save(() => api(`/api/accounts/${b.dataset.invite}/invite`, 'POST'), 'Invitation prepared. It is shown once.'); if (!r2) return;
    const link = `${location.origin}/#invite=${r2.token}`, out = $('#invite-out'); out.hidden = false;
    out.innerHTML = `<h2>Private invitation</h2><p>Give this to the person directly. It works once and expires ${esc(r2.expiresAt.slice(0, 16).replace('T', ' '))} UTC. It won't be shown again.</p><input readonly value="${esc(link)}" id="invite-link"><button type="button" id="copy-link">Copy</button>`;
    $('#copy-link').onclick = () => navigator.clipboard?.writeText(link).then(() => say('Copied.'), () => $('#invite-link').select());
  });
  view.querySelectorAll('[data-disable]').forEach(b => b.onclick = async () => { if (await save(() => api(`/api/accounts/${b.dataset.disable}/disable`, 'POST'), 'Account disabled and signed out.')) people(); });
}
function exporter() {
  if (!can.exp()) return go('overview');
  view.innerHTML = `<div class="wb-panel narrow"><h2>Export everything</h2>
    <p>One file in the <code>seven-mile-workbench/v1</code> format: task, desk and formation status, every record and consent, settings, account names and roles (never passwords), and the audit history.</p>
    <p>Every rebuild of the workbench must import this file. It is also what moves to the 7 Mile entity's own Cloudflare account at handover.</p>
    <button type="button" id="do-export">Download export</button></div>`;
  $('#do-export').onclick = async () => {
    try { const data = await api('/api/export'); const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = `7-mile-workbench-${data.exportedAt.slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(a.href); say('Export downloaded.'); }
    catch (e) { say(e.message, true); } };
}

boot();

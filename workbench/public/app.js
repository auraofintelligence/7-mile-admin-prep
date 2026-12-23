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
  tab = ['overview', 'committee', 'bodies', 'decisions', 'grants', 'consent', 'audit', 'people', 'export', 'sheets', 'briefs'].includes(t) ? t : 'overview';
  document.querySelectorAll('.wb-tabs button').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === tab));
  $('#wb-current').textContent = document.querySelector(`.wb-tabs [data-tab="${tab}"]`)?.firstChild.textContent.trim();
  if (matchMedia('(max-width: 760px)').matches) $('#wb-menu').open = false;
  render(arg);
}
function render(arg) {
  say(can.edit() ? 'Connected to the 7 Mile workbench records. Proposals are not legal decisions.' : 'View only: observers read everything and change nothing.');
  startCard();
  document.body.classList.toggle('desk-focus', tab === 'committee' && !!arg);
  const out = ({ overview, committee, bodies, decisions: () => records(['decision', 'meeting'], arg), grants: () => grants(arg), sheets: () => sheets(arg), briefs: () => briefs(arg), consent, audit, people, export: exporter })[tab](arg);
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

// ---------- Grants and investment ----------
let grantFilter = 'all', fundFilter = 'all', grantGroup = 'cofund';
const bneToday = () => new Date(Date.now() + 10 * 3600e3).toISOString().slice(0, 10);
const niceDay = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function pathWindow(p, today) {
  if (p.closes && p.closes < today) return 'closed';
  if (p.opens && p.opens > today) return 'soon';
  if (p.rolling || p.opens || p.closes) return 'open';
  return 'later';
}
async function grants(arg) {
  const r = await api('/api/records').catch(e => (say(e.message, true), null)); if (!r) return;
  const today = bneToday(), tracked = new Set(r.records.filter(x => x.kind === 'grant').map(x => x.body?.link).filter(Boolean));
  const shown = M.grantPaths.filter(p => (grantFilter === 'all' || p.body === grantFilter) && (fundFilter === 'all' || p.cofund === fundFilter));
  const groups = grantGroup === 'cofund' ? Object.entries(M.cofund) : [['open', 'Open or rolling now'], ['soon', 'Opening soon'], ['later', 'Not scheduled yet']];
  const groupOf = p => grantGroup === 'cofund' ? p.cofund : pathWindow(p, today);
  const card = p => { const w = pathWindow(p, today);
    const dates = p.opens && p.opens > today ? `Opens ${niceDay(p.opens)}${p.closes ? ` · closes ${niceDay(p.closes)}` : ''}` : p.closes ? `${p.rolling ? 'Rolling until' : 'Closes'} ${niceDay(p.closes)}` : p.rolling ? 'Rolling, no closing date' : 'Dates not published';
    return `<article class="card grant-card"><div class="card-head">${pill(BODY_LABEL[p.body], p.body === 'pbc' ? 'warn' : '')}${pill(M.cofund[p.cofund], p.cofund === 'none' ? 'good' : p.cofund === 'required' ? 'accent' : '')}${w === 'soon' ? pill('Opening soon', 'accent') : ''}${tracked.has(p.url) ? pill('Tracked', 'good') : ''}</div>
      <h3>${esc(p.name)}</h3><p class="meta">${esc(p.funder)}</p><p><strong>${esc(p.amount)}</strong><br><span class="meta">${esc(dates)}</span></p>
      <p>${esc(p.fit)}</p><p class="small"><strong>Needs first:</strong> ${esc(p.needs)}</p><p class="small"><strong>Matched funding:</strong> ${esc(p.cofundNote)}</p>
      <div class="link-row"><a class="button secondary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Funder page ↗</a>${can.edit() && !tracked.has(p.url) ? `<a class="button" href="#grants/track-${p.key}">Track this</a>` : ''}</div>
      <p class="small">Checked ${esc(niceDay(p.checked))}</p></article>`; };
  view.innerHTML = `<h2 class="view-title">Grants and investment</h2>
  <p class="lead">Pathways that fit 7 Mile, taken from the <a href="${esc(M.grantsLab)}" target="_blank" rel="noopener noreferrer">Stradbroke Grants Lab</a> and checked against each funder's page. Neither body exists yet, so each card says what has to be in place first. Track one to add it to the committee's register.</p>
  <div id="alerts-panel" class="wb-panel accent-panel alerts-panel"><p class="small">Loading the weekly grants watch…</p></div>
  <div class="chip-row" role="group" aria-label="Which body could apply">${[['all', 'All'], ['community', 'Community body'], ['commercial', 'Commercial company'], ['either', 'Either body'], ['pbc', 'Native title body']].map(([k, l]) => `<button type="button" class="chip" data-filter="${k}" ${grantFilter === k ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${l}</button>`).join('')}</div>
  <div class="chip-row" role="group" aria-label="Matched funding">${[['all', 'Any funding type'], ...Object.entries(M.cofund)].map(([k, l]) => `<button type="button" class="chip" data-fund="${k}" aria-pressed="${fundFilter === k}">${esc(l)}</button>`).join('')}</div>
  <p class="group-by small">Group by <button type="button" class="chip" data-group="cofund" aria-pressed="${grantGroup === 'cofund'}">Matched funding</button> <button type="button" class="chip" data-group="timing" aria-pressed="${grantGroup === 'timing'}">Timing</button></p>
  ${groups.map(([k, title]) => { const list = shown.filter(p => groupOf(p) === k); return list.length ? `<h3 class="section-title">${title} <span class="count">${list.length}</span></h3><div class="cards">${list.map(card).join('')}</div>` : ''; }).join('')}
  <h3 class="section-title" id="register-title">The committee's grant register</h3>
  <p class="small">Your own list of grants to watch, apply for and report on. Status, dates and which body could apply live here.</p>
  <div id="grant-register"></div>`;
  view.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { grantFilter = b.dataset.filter; grants(arg); });
  view.querySelectorAll('[data-fund]').forEach(b => b.onclick = () => { fundFilter = b.dataset.fund; grants(arg); });
  view.querySelectorAll('[data-group]').forEach(b => b.onclick = () => { grantGroup = b.dataset.group; grants(arg); });
  records(['grant'], arg, $('#grant-register'), r);
  alertsPanel();
}
async function alertsPanel() {
  const el = $('#alerts-panel'); if (!el) return;
  const a = await api('/api/alerts/me').catch(() => null); if (!a) { el.hidden = true; return; }
  el.innerHTML = `<div class="alerts-grid"><div><h3>Weekly grants watch</h3>
      <p class="small">An email on Monday mornings when a grant window opens or closes soon, or a grant in the register has a date coming up. No email in weeks with nothing to report. Only you see your address.</p></div>
    <form id="alerts-form"><label>Your email<input name="email" type="email" autocomplete="email" maxlength="254" value="${esc(a.email)}" placeholder="name@example.com"></label>
      <label class="check"><input type="checkbox" name="on" ${a.on ? 'checked' : ''}> Send me the weekly grants watch</label>
      <div class="link-row"><button>Save</button>${can.wm() ? '<button type="button" class="secondary" id="alerts-preview">Preview this week</button><button type="button" class="secondary" id="alerts-test">Email me a test</button>' : ''}</div></form></div>
  <div id="alerts-out" class="small"></div>`;
  $('#alerts-form').onsubmit = async ev => { ev.preventDefault(); const f = new FormData(ev.target);
    await save(() => api('/api/alerts/me', 'PUT', { email: f.get('email'), on: f.get('on') === 'on' }), f.get('on') === 'on' ? 'Weekly grants watch switched on.' : 'Saved. The weekly grants watch is off.'); };
  if (!can.wm()) return;
  $('#alerts-preview').onclick = async () => { const p = await api('/api/alerts/preview').catch(e => (say(e.message, true), null)); if (!p) return;
    const d = p.digest, line = i => `<li>${esc(i.title)} · ${esc(i.when)}</li>`;
    $('#alerts-out').innerHTML = `<p><strong>${d.count}</strong> item${d.count === 1 ? '' : 's'} this week · <strong>${p.recipients}</strong> ${p.recipients === 1 ? 'person has' : 'people have'} it switched on${p.lastSent ? ` · last sent ${esc(niceDay(p.lastSent))}` : ''}${p.ready ? '' : ' · email sending is not connected'}.</p>
      ${d.count ? `<ul class="plain">${[...d.opening, ...d.closing, ...d.tracked].map(line).join('')}</ul>` : '<p>Nothing to report, so no email would go out this week.</p>'}`; };
  $('#alerts-test').onclick = async () => { const r = await save(() => api('/api/alerts/test', 'POST'), 'Test email sent to your address.'); if (r) $('#alerts-out').textContent = `Test sent with ${r.items} item${r.items === 1 ? '' : 's'}. Check spam if it doesn't arrive.`; };
}

// ---------- Document briefs ----------
let briefStage = 'all';
function docStage(d) {
  const st = M.tasks.filter(t => t.document === d.id).map(t => t.stage);
  return st.length ? Math.min(...st) : 0;
}
async function briefs(arg) {
  const d = M.docs.find(x => x.id === arg);
  if (d) return brief(d);
  const list = M.docs.filter(x => briefStage === 'all' || String(docStage(x)) === briefStage);
  view.innerHTML = `<h2 class="view-title">Document briefs</h2>
  <p class="lead">One brief for each document the two bodies will need: what it is for, what goes in it, the checks before anyone signs, and a drafting aid. Each brief links to the tasks that use it.</p>
  <div class="chip-row" role="group" aria-label="Show briefs for stage"><button type="button" class="chip" data-bstage="all" aria-pressed="${briefStage === 'all'}">All stages</button>${M.stages.map(s => `<button type="button" class="chip" data-bstage="${s.n}" aria-pressed="${briefStage === String(s.n)}">Stage ${s.n} · ${esc(s.title)}</button>`).join('')}</div>
  ${M.stages.map(s => { const ds = list.filter(x => docStage(x) === s.n); return ds.length ? `<h3 class="section-title">Stage ${s.n} · ${esc(s.title)} <span class="count">${ds.length}</span></h3>
    <div class="cards">${ds.map(x => `<a class="card link-card" href="#briefs/${x.id}"><div class="card-head">${pill(x.id)}${pill(x.group)}</div><h3>${esc(x.title)}</h3><p>${esc(x.purpose)}</p><p class="meta">${esc(x.owner || '')}</p></a>`).join('')}</div>` : ''; }).join('')}
  ${list.some(x => !docStage(x)) ? `<h3 class="section-title">Supporting briefs</h3><div class="cards">${list.filter(x => !docStage(x)).map(x => `<a class="card link-card" href="#briefs/${x.id}"><div class="card-head">${pill(x.id)}${pill(x.group)}</div><h3>${esc(x.title)}</h3><p>${esc(x.purpose)}</p></a>`).join('')}</div>` : ''}`;
  view.querySelectorAll('[data-bstage]').forEach(b => b.onclick = () => { briefStage = b.dataset.bstage; briefs(); });
}
function brief(d) {
  const ts = M.tasks.filter(t => t.document === d.id), src = (d.sources || []).map(id => M.refs.find(r => r.id === id)).filter(Boolean);
  const deps = (d.depends || []).map(id => M.docs.find(x => x.id === id)).filter(Boolean);
  const ul = a => (a || []).filter(Boolean).length ? `<ul class="plain">${a.filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="small">None listed.</p>';
  view.innerHTML = `<div class="desk-nav"><a href="#briefs">← All document briefs</a>
    <label>Switch brief <select id="brief-switch">${M.docs.map(x => `<option value="${x.id}" ${x.id === d.id ? 'selected' : ''}>${x.id} · ${esc(x.title)}</option>`).join('')}</select></label></div>
  <header class="desk-head"><div><p class="eyebrow">${esc(d.id)} · ${esc(d.group.toUpperCase())}${docStage(d) ? ` · STAGE ${docStage(d)}` : ''}</p><h2>${esc(d.title)}</h2><p>${esc(d.purpose)}</p><p class="meta">Prepared by: ${esc(d.owner || 'Founding group')}</p></div>
    <div class="wb-panel"><h3>Tasks that use it</h3>${ts.length ? `<ul class="plain">${ts.map(t => `<li><a href="#committee/${t.desk}:${t.id}">${t.id} · ${esc(t.title)}</a> ${pill(taskState(t.id).status, taskState(t.id).status === 'Done' ? 'good' : '')}</li>`).join('')}</ul>` : '<p class="small">No task links to this brief.</p>'}
      ${deps.length ? `<h3>Read first</h3><ul class="plain">${deps.map(x => `<li><a href="#briefs/${x.id}">${x.id} · ${esc(x.title)}</a></li>`).join('')}</ul>` : ''}</div></header>
  <div class="wb-grid"><div class="wb-panel"><h3>What goes in</h3>${ul(d.inputs)}</div><div class="wb-panel"><h3>Sections</h3>${ul(d.sections)}</div></div>
  <div class="wb-grid"><div class="wb-panel accent-panel"><h3>Checks before anyone signs</h3>${ul(d.checks)}</div>
    <div class="wb-panel"><h3>Sources</h3>${src.length ? `<ul class="plain">${src.map(r => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a></li>`).join('')}</ul>` : '<p class="small">None listed.</p>'}</div></div>
  <details class="wb-panel prompt-panel" id="prompt-panel"><summary><strong>Drafting aid</strong> <span class="small">A prompt to paste into an AI assistant for a first draft. A person checks every line.</span></summary>
    <div id="prompt-body" class="small">Open to load.</div></details>`;
  $('#brief-switch').onchange = e => go('briefs', '/' + e.target.value);
  $('#prompt-panel').addEventListener('toggle', async ev => {
    if (!ev.target.open || ev.target.dataset.loaded) return;
    const r = await api('/api/briefs/' + d.id).catch(e => (say(e.message, true), null)); if (!r) return;
    ev.target.dataset.loaded = '1';
    $('#prompt-body').innerHTML = `<div class="link-row"><button type="button" class="secondary" id="copy-prompt">Copy prompt</button></div><pre class="prompt-text"></pre>`;
    $('.prompt-text').textContent = r.prompt;
    $('#copy-prompt').onclick = () => navigator.clipboard?.writeText(r.prompt).then(() => say('Prompt copied.'), () => say('Copy did not work here; select the text instead.', true));
  });
}

// ---------- Cheat sheets ----------
const SHEETS = {
  webmaster: { title: 'Webmaster', who: ['webmaster'], intro: 'You hold the system and any desk nobody has taken yet. You never hold the decisions.',
    flowTitle: 'Bring someone into the workbench', flow: [
      ['Reserve their account', 'People and invitations: choose a username and role for someone the 7 Mile group has named, then press Reserve.', '#people'],
      ['Prepare their invitation', 'Press Prepare invitation. The link shows once and lasts 24 hours. Give it to them in person or by a message only they read.', '#people'],
      ['They set a password', 'They open the link and choose a password of at least 10 characters. Their account turns active.', '#people'],
      ['Hand over a desk', 'Committee room: open the desk, set Who holds this desk to Committee holding, add their name and a handover note.', '#committee'],
      ['When someone steps back', 'Press Disable. They are signed out at once and the history stays.', '#people']],
    jobs: [['Keep the grants watch going', 'Add your email, preview the week, send yourself a test.', '#grants'], ['Export once a month', 'Download everything and keep it somewhere safe.', '#export'],
      ['Check who changed what', 'Audit history cannot be edited or deleted.', '#audit'], ['Draft notices', 'Notices desk. Nothing goes public without the cultural authority.', '#committee/notices'],
      ['Keep desks moving', 'Overview shows the next task and the desks with work ready.', '#overview']],
    notYours: ['Decisions belong to the committee.', 'Cultural approvals belong to the cultural authority. The Webmaster can never hold that role.', 'Member, share and ID registers, consents and bank details are never kept here.'] },
  chair: { title: 'Chair and Deputy Chair', who: ['chair', 'deputy_chair'], intro: 'You steer the founding decisions and keep the two bodies on track.',
    flowTitle: 'Steer a founding decision', flow: [
      ['Pick the next task', 'Overview: Start here shows the next task that is ready.', '#overview'],
      ['Put it on the agenda', 'Ask the Secretary to add it to the next meeting.', '#decisions'],
      ['Record the decision', 'Decisions and meetings: New decision. Write what was decided in plain words and the meeting date.', '#decisions/new-decision'],
      ['Mark it adopted', 'Set the status to Adopted once the meeting agrees.', '#decisions'],
      ['Move the bodies forward', 'Two bodies: update the formation step with its evidence.', '#bodies']],
    jobs: [['Entities and agreements desk', 'Rule book, constitution, shareholders agreement.', '#committee/entities'], ['Ask to share', 'On a record, ask the cultural authority to share it publicly.', '#decisions'],
      ['Grants that need a decision', 'Look at Opening soon with the Treasurer.', '#grants'], ['Export', 'The Chair can download everything.', '#export']],
    notYours: ['Cultural decisions rest with the cultural authority.', 'The Webmaster prepares accounts; the committee names the people.'] },
  secretary: { title: 'Secretary', who: ['secretary'], intro: 'You keep the meetings, the minutes and the decision register.',
    flowTitle: 'Run a committee meeting', flow: [
      ['Set up the meeting', 'Decisions and meetings: New meeting, status Planned, with the date.', '#decisions/new-meeting'],
      ['Write the agenda', 'Put the agenda in the Summary box. Add the next tasks from Overview.', '#overview'],
      ['After the meeting', 'Add who was there, the minutes, and set status Held.', '#decisions'],
      ['One record per decision', 'New decision for each thing agreed, with the meeting date.', '#decisions/new-decision'],
      ['Approve the minutes', 'At the next meeting, set the last one to Minutes approved.', '#decisions']],
    jobs: [['Meetings and decisions desk', 'Tasks for agendas, minutes and the register.', '#committee/meetings'], ['Ask to share', 'Public updates go to the cultural authority first.', '#decisions'],
      ['Export', 'The Secretary can download everything.', '#export'], ['Audit history', 'Who changed what, and when.', '#audit']],
    notYours: ['Membership and director consents are held privately off-system, not here.'] },
  treasurer: { title: 'Treasurer', who: ['treasurer'], intro: 'You look after money, records and grants for both bodies, kept separate.',
    flowTitle: 'Take a grant from idea to report', flow: [
      ['Find a fit', 'Grants and investment: filter by body and read Needs first.', '#grants'],
      ['Track it', 'Press Track this. It lands in the register as Watching with the dates filled in.', '#grants'],
      ['Work the application', 'Move the status to Open, Applying, then Submitted. Note which body applies or the auspice.', '#grants'],
      ['Close it off', 'Set Closed or Not for us, with a note on why.', '#grants'],
      ['Report on spending', 'Add a task note on the Money desk for the report due afterwards.', '#committee/money']],
    jobs: [['Weekly grants watch', 'Switch on the Monday email for yourself.', '#grants'], ['Money, records and policy desk', 'Separate accounts, bookkeeping, policies.', '#committee/money'],
      ['Grants and investment desk', 'Tasks for the funding plan.', '#committee/grants']],
    notYours: ['Bank details, account numbers and statements are never kept here.', 'Spending decisions are made by the committee.'] },
  cultural_authority: { title: 'Cultural authority', who: ['cultural_authority'], intro: 'The claim holder, one of the main directors. Nothing leaves the committee without your approval.',
    flowTitle: 'Decide a sharing request', flow: [
      ['See what is waiting', 'The Cultural consent tile shows a number when a request is waiting.', '#consent'],
      ['Read the record', 'Open it from the request to read exactly what would be shared.', '#consent'],
      ['Approve or decline', 'Add a note if you want, then press Approve or Decline.', '#consent'],
      ['Change your mind any time', 'On a shared record, press Take back to committee only.', '#decisions'],
      ['Island feed', 'The island sharing switch is yours alone. It starts off.', '#consent']],
    jobs: [['Cultural direction desk', 'Your tasks, records and handover notes.', '#committee/culture'], ['Cultural process step', 'Two bodies: how cultural decisions and permissions are made.', '#bodies']],
    notYours: ['Restricted cultural knowledge stays off-system entirely.', 'Any edit to a shared record takes it back to committee only until you approve again.'] },
  committee: { title: 'Committee member', who: ['committee', 'observer'], intro: 'You work a desk. Observers can read everything and change nothing.',
    flowTitle: 'Work a task on your desk', flow: [
      ['Open your desk', 'Committee room: choose your desk.', '#committee'],
      ['Pick a task', 'Tasks are listed on the left. The first open one is selected.', '#committee'],
      ['Start it', 'Set In progress and put your name as owner.', '#committee'],
      ['Keep notes', 'Write what you did and where the evidence is kept.', '#committee'],
      ['Finish it', 'Set For review, or Done once the evidence is noted.', '#committee']],
    jobs: [['File a record', 'A decision or note against your desk.', '#decisions'], ['Weekly grants watch', 'Switch on the Monday email.', '#grants'], ['Audit history', 'See what changed.', '#audit']],
    notYours: ['Sharing anything publicly needs the cultural authority.'] }
};
function sheets(arg) {
  const mine = Object.keys(SHEETS).find(k => SHEETS[k].who.includes(me.role)) || 'committee';
  const key = SHEETS[arg] ? arg : mine, sh = SHEETS[key];
  view.innerHTML = `<h2 class="view-title">Cheat sheets</h2>
  <div class="chip-row" role="group" aria-label="Choose a role">${Object.entries(SHEETS).map(([k, x]) => `<a class="chip" href="#sheets/${k}" ${k === key ? 'aria-current="true"' : ''}>${esc(x.title)}${k === mine ? ' (you)' : ''}</a>`).join('')}</div>
  <article class="sheet"><div class="sheet-head"><div><p class="eyebrow">MY WORKBENCH · CHEAT SHEET</p><h3>${esc(sh.title)}</h3><p>${esc(sh.intro)} Tap a card to open the screen.</p></div><button type="button" class="secondary" id="print-sheet">Print or save as PDF</button></div>
  <h4>${esc(sh.flowTitle)}</h4><ol class="sheet-cards">${sh.flow.map(([t, d, h], i) => `<li><a href="${h}"><span class="num">${i + 1}</span><span><strong>${esc(t)}</strong>${esc(d)}</span></a></li>`).join('')}</ol>
  <h4>Common jobs</h4><ol class="sheet-cards letters">${sh.jobs.map(([t, d, h], i) => `<li><a href="${h}"><span class="num">${'ABCDEFGH'[i]}</span><span><strong>${esc(t)}</strong>${esc(d)}</span></a></li>`).join('')}</ol>
  <div class="wb-panel accent-panel"><h4>Not yours, or never here</h4><ul class="plain">${sh.notYours.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <p class="small">7 Mile is a proposal. Records here are drafts until the group makes them decisions.</p></article>`;
  $('#print-sheet').onclick = () => window.print();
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
    ${docs.map(d => `<p class="small"><strong>Brief:</strong> <a href="#briefs/${d.id}">${d.id} · ${esc(d.title)}</a></p>`).join('')}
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
async function records(kinds, selId, el = view, pre = null) {
  if (!pre) el.innerHTML = '<p class="small">Loading…</p>';
  const r = pre || await api('/api/records').catch(e => (say(e.message, true), null)); if (!r) return;
  const list = r.records.filter(x => kinds.includes(x.kind));
  const path = selId && selId.startsWith('track-') ? M.grantPaths.find(p => 'track-' + p.key === selId) : null;
  const sel = path ? trackDraft(path) : selId === 'new-decision' || selId === 'new-meeting' || selId === 'new-grant' ? { kind: selId.slice(4), new: true } : list.find(x => x.id === selId) || list[0];
  const base = tab;
  el.innerHTML = `<div class="desk-nav">${can.edit() ? kinds.map(k => `<a class="button secondary" href="#${base}/new-${k}">New ${k}</a>`).join(' ') : ''}</div>
  <div class="split"><ul class="list">${list.length ? list.map(x => `<li><a href="#${base}/${x.id}" ${x.id === sel?.id ? 'aria-current="true"' : ''}><span>${esc(x.title)}<small>${esc(x.kind)} · ${esc(entityTitle(x.entity))}</small></span>${pill(x.status)}${x.share_scope !== 'committee' ? pill(x.share_scope, 'accent') : ''}</a></li>`).join('') : '<li class="empty">Nothing yet.</li>'}</ul>
  <div class="wb-panel">${sel ? recordForm(sel, r.statuses) : '<p>Choose a record, or start a new one.</p>'}</div></div>`;
  if (sel) bindRecordForm(sel, base);
  if (selId && el !== view) el.scrollIntoView({ block: 'start' });
}
const BODY_LABEL = { community: 'Community body', commercial: 'Commercial company', either: 'Either body', pbc: 'Native title body only' };
function trackDraft(p) {
  return { kind: 'grant', new: true, title: p.name, entity: p.body === 'commercial' ? 'commercial' : p.body === 'community' ? 'community' : 'founding', desk: 'grants', status: 'Watching',
    body: { funder: p.funder, amount: p.amount, opens: p.opens, closes: p.closes, link: p.url, route: `${BODY_LABEL[p.body]}. ${p.needs}`, summary: p.fit } };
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
    ${can.edit() ? `<div class="link-row"><button>${x.new ? 'Create' : 'Save'}</button>${x.new ? '<button type="button" class="secondary" id="rec-clear">Clear</button>' : ''}</div>` : ''}
    ${x.new ? '<p class="small">Nothing is saved until you press Create. Clear throws this draft away.</p>' : ''}
    ${!x.new && x.share_scope !== 'committee' ? '<p class="small">Saving a change takes this back to the committee only; it needs approving again to be shared.</p>' : ''}</form>
  ${!x.new && can.edit() ? `<form id="share-form" class="share"><h3>Share beyond the committee</h3>
    <p class="small">Goes to the cultural authority. Nothing is shared until he approves.</p>
    <div class="row"><label>Share with<select name="scope"><option value="public">Public feed</option><option value="island">Public and island feed</option></select></label>
    <label>Why<input name="reason" maxlength="500"></label></div><button class="secondary">Ask to share</button></form>` : ''}
  ${!x.new && can.ca() && x.share_scope !== 'committee' ? '<button type="button" id="unshare" class="secondary">Take back to committee only</button>' : ''}`;
}
function bindRecordForm(x, base) {
  const f = $('#rec-form'); if (!f) return;
  const clr = $('#rec-clear');
  if (clr) clr.onclick = () => { location.hash = base; setTimeout(() => say('Draft cleared. Nothing was saved.'), 300); if (base === 'grants') view.scrollIntoView({ block: 'start' }); };
  f.onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(f), body = {}, top = {};
    for (const [k, v] of fd) k.startsWith('b.') ? body[k.slice(2)] = v : top[k] = v;
    const r = x.new ? await save(() => api('/api/records', 'POST', { ...top, kind: x.kind, body }), 'Created.')
      : await save(() => api('/api/records/' + x.id, 'PUT', { ...top, body, version: x.version }), 'Saved.');
    if (r) { if (r.sharingReset) say('Saved. Sharing was reset to committee only because the words changed.'); location.hash = base + '/' + (r.id || x.id); if (!x.new) (base === 'grants' ? grants(x.id) : records(['decision', 'meeting'], x.id)); } };
  const sf = $('#share-form');
  if (sf) sf.onsubmit = async ev => { ev.preventDefault();
    if (await save(() => api(`/api/records/${x.id}/share`, 'POST', Object.fromEntries(new FormData(sf))), 'Request sent to the cultural authority.')) await reload(); };
  const un = $('#unshare');
  if (un) un.onclick = async () => { if (await save(() => api(`/api/records/${x.id}/unshare`, 'POST'), 'Back to committee only.')) (base === 'grants' ? grants(x.id) : records(['decision', 'meeting'], x.id)); };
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

// ---------- Back to top ----------
{
  const btn = $('#to-top');
  if (btn) {
    const show = () => { btn.hidden = window.scrollY < 600; };
    window.addEventListener('scroll', show, { passive: true }); show();
    btn.onclick = () => { window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('#main')?.focus({ preventScroll: true }); };
  }
}

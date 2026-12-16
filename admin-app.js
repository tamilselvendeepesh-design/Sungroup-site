// Admin panel on a phone: bottom bar, "More" sheet, Back button support, tidier forms, search boxes,
// and file sharing inside the home-screen app. Everything here is additive: without this file the page
// still works with its original menu.
const $ = id => document.getElementById(id);
const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const baseShowTab = window.showTab;
const TABS = ['dash', 'projects', 'reports', 'detail', 'supervisors', 'manpower', 'equipment', 'attendance', 'logs', 'invoices', 'leads'];

// ---------- phones are view-only: attendance, projects and project reports. Everything else is on the PC (and tablet). ----------
const LITE = matchMedia('(max-width: 640px), (pointer: coarse) and (max-height: 500px)');
const LITE_TABS = ['attendance', 'projects', 'reports', 'detail'];
const LITE_HINT = { attendance: 'Who worked, where and for how long.', projects: 'Tap a project to see its reports and progress.', reports: 'What each supervisor sent in for the day.', detail: 'Daily reports and work items.' };
const lite = () => LITE.matches;
document.body.classList.toggle('app-lite', lite());

// ---------- bottom bar, More sheet, refresh button ----------
const bar = make('nav', 'app-bar'); bar.setAttribute('aria-label', 'Main');
bar.innerHTML = [['dash', 'fa-house', 'Home'], ['attendance', 'fa-calendar-check', 'Attendance'], ['projects', 'fa-ship', 'Projects'], ['reports', 'fa-clipboard-list', 'Reports'], ['manpower', 'fa-users', 'Manpower'], ['more', 'fa-ellipsis', 'More']]
    .map(([id, ic, t]) => `<button type="button" data-tab="${id}"><i class="fas ${ic}"></i>${t}</button>`).join('');
const sheet = make('div', 'app-sheet');
sheet.innerHTML = `<div class="app-sheet-card" role="dialog" aria-label="More"><div class="app-sheet-head"><strong>More</strong><button type="button" class="btn-edit" data-x>Close</button></div><div class="app-sheet-grid">`
    + [['projects', 'fa-ship', 'Projects'], ['invoices', 'fa-file-invoice-dollar', 'Invoices'], ['supervisors', 'fa-user-shield', 'Supervisors'], ['equipment', 'fa-tools', 'Equipment'], ['logs', 'fa-history', 'Report Logs'], ['leads', 'fa-inbox', 'Inquiries']]
        .map(([id, ic, t]) => `<button type="button" data-tab="${id}"><i class="fas ${ic}"></i>${t}</button>`).join('')
    + `<a href="/project-report/" target="_blank" rel="noopener"><i class="fas fa-external-link-alt"></i>Supervisor Page</a><button type="button" data-refresh><i class="fas fa-rotate-right"></i>Refresh app</button><button type="button" class="out" data-out><i class="fas fa-power-off"></i>Logout</button></div></div>`;
document.body.append(bar, sheet);
const refreshBtn = make('button', 'app-refresh', '<i class="fas fa-rotate-right"></i>');
refreshBtn.type = 'button'; refreshBtn.title = 'Refresh'; refreshBtn.setAttribute('aria-label', 'Refresh');
const outBtn = make('button', 'app-refresh app-out', '<i class="fas fa-power-off"></i>');
outBtn.type = 'button'; outBtn.title = 'Log out'; outBtn.setAttribute('aria-label', 'Log out');
outBtn.onclick = () => { if (confirm('Log out?')) $('logoutBtn').click(); };
document.querySelector('.side-logo').append(refreshBtn, outBtn);

// Hidden on the sign-in screen, like the rest of the panel.
const gate = $('auth-gate');
const syncGate = () => document.body.classList.toggle('app-nav', getComputedStyle(gate).display === 'none');
new MutationObserver(syncGate).observe(gate, { attributes: true, attributeFilter: ['style', 'class'] }); syncGate();

// ---------- invoice: warn before losing typed details ----------
let invoiceDirty = false;
$('iv-form').addEventListener('input', () => { invoiceDirty = true; });
new MutationObserver(() => { if ($('iv-msg').textContent.startsWith('Saved')) invoiceDirty = false; }).observe($('iv-msg'), { childList: true, characterData: true, subtree: true });
const unsaved = () => !$('iv-editor').hidden && invoiceDirty;
const leaveOk = () => !unsaved() || confirm('This invoice has changes that are not saved. Leave without saving?');
window.addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault(); });
$('iv-cancel').addEventListener('click', e => { if (!leaveOk()) { e.stopImmediatePropagation(); e.preventDefault(); } else invoiceDirty = false; }, true);

const refresh = () => location.reload();
refreshBtn.onclick = refresh;

// ---------- Back button: closes a pop-up first, then goes to the previous screen ----------
const overlays = [
    { open: () => !$('att-modal').classList.contains('hidden'), close: () => window.closeAttEdit(), watch: $('att-modal') },
    { open: () => !$('rep-modal').classList.contains('hidden'), close: () => window.closeReportEdit(), watch: $('rep-modal') },
    { open: () => sheet.classList.contains('open'), close: () => sheet.classList.remove('open'), watch: sheet },
    { open: () => !$('iv-editor').hidden, close: () => { invoiceDirty = false; $('iv-cancel').click(); }, watch: $('iv-editor'), ask: leaveOk }
];
let current = 'dash', detail = null, skipPop = false;
function watchOverlay(o) {
    o.was = false;
    new MutationObserver(() => {
        const now = o.open(); if (now === o.was) return; o.was = now;
        if (now) { if (o.watch === $('iv-editor')) invoiceDirty = false; history.pushState({ tab: current, detail, over: true }, ''); }
        else if (history.state && history.state.over) { skipPop = true; history.back(); } // closed with its own button
    }).observe(o.watch, { attributes: true, attributeFilter: ['class', 'hidden'] });
}
overlays.forEach(watchOverlay);
const closeOverlay = o => { o.was = false; o.close(); };

function mark(id) {
    current = id;
    const nav = id === 'detail' ? (lite() ? 'projects' : 'reports') : id;
    document.querySelectorAll('.sidebar .nav-item').forEach(n => n.classList.toggle('active', (n.getAttribute('onclick') || '').includes(`'${nav}'`)));
    const onBar = !!bar.querySelector(`[data-tab="${nav}"]`)?.offsetParent;
    if (lite() && LITE_HINT[id]) $('page-sub').textContent = LITE_HINT[id];
    bar.querySelectorAll('button').forEach(b => { const on = b.dataset.tab === (onBar ? nav : 'more'); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
window.showTab = (id, btn) => {
    if (lite() && !LITE_TABS.includes(id)) id = 'attendance';
    if (!leaveOk()) return;
    const open = overlays.filter(o => o.open());
    open.forEach(closeOverlay);
    const same = id === current && id !== 'detail';
    baseShowTab(id, btn); mark(id);
    if (id !== 'detail') detail = null;
    const state = { tab: id, detail };
    if (same || (history.state && history.state.over)) history.replaceState(state, ''); else history.pushState(state, '');
};
const baseViewProject = window.viewProject;
window.viewProject = id => { detail = id; baseViewProject(id); };
window.addEventListener('popstate', e => {
    if (skipPop) { skipPop = false; return; }
    const open = overlays.filter(o => o.open());
    if (open.length) {
        if (open.some(o => o.ask && !o.ask())) { history.pushState({ tab: current, detail, over: true }, ''); return; }
        open.forEach(closeOverlay);
        return;
    }
    const s = e.state; if (!s || !TABS.includes(s.tab)) return;
    detail = s.detail || null;
    if (s.tab === 'detail' && detail) { const keep = window.showTab; window.showTab = (id, b) => { baseShowTab(id, b); mark(id); }; try { baseViewProject(detail); } finally { window.showTab = keep; } }
    else { baseShowTab(s.tab === 'detail' ? 'reports' : s.tab); mark(s.tab === 'detail' ? 'reports' : s.tab); }
});
history.replaceState({ tab: 'dash', detail: null }, '', location.pathname + location.search);
mark('dash');

bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab === 'more') sheet.classList.add('open'); else window.showTab(b.dataset.tab); };
sheet.onclick = e => {
    const b = e.target.closest('button, a');
    if (e.target === sheet || (b && 'x' in b.dataset)) { sheet.classList.remove('open'); return; }
    if (!b) return;
    if (b.dataset.tab) window.showTab(b.dataset.tab);
    else if ('refresh' in b.dataset) refresh();
    else if ('out' in b.dataset) { if (confirm('Log out of the admin panel?')) $('logoutBtn').click(); }
};

// ---------- long sections fold away ----------
function fold(card, title, open) {
    const d = make('details', 'card app-fold'); d.open = !!open;
    d.appendChild(make('summary', '', title)); card.replaceWith(d);
    while (card.firstChild) d.appendChild(card.firstChild);
    return d;
}
const phone = matchMedia('(max-width: 900px)').matches;
fold($('dashStandbyBody').closest('.card'), 'Not marked today', !phone);
fold($('attendTableBody').closest('.card'), 'Attendance history — last 60 days', !phone);
{
    const range = document.querySelector('.ts-range'), d = make('details', 'app-fold app-range');
    range.before(d); d.append(make('summary', '', 'Download several days'), range);
}
if (phone) {
    // A project on a phone: reports first, everything else one tap away.
    const tab = $('tab-detail'), part = (id, t) => { const d = fold($(id).closest('.card'), t, false); tab.append(d); return d; };
    const blocks = part('dBlockBody', 'Blocks and work items');
    part('dAccessList', 'Supervisors with access'); part('dManBody', 'Manpower'); part('dEqBody', 'Equipment'); part('dAttBody', 'Recent attendance');
    tab.querySelector('.card').after($('dFeed').closest('.card'));
    const baseEditBlock = window.editBlock; if (baseEditBlock) window.editBlock = no => { blocks.open = true; baseEditBlock(no); };
    part('ovTableBody', 'All projects and completion'); $('tab-reports').append(tab.lastElementChild);
}
if (phone) {
    // Invoice on a phone: the boxes you rarely need are folded away.
    const tuck = (title, ids, extra) => {
        const cells = ids.map(id => $(id).closest('.grid-inputs > div')), grid = cells[0].parentElement, d = make('details', 'app-fold app-more'), g = make('div', 'grid-inputs');
        g.append(...cells); d.append(make('summary', '', title), g); grid.after(d);
    };
    tuck('PO, PR, vessel and GST number', ['iv-po', 'iv-pr', 'iv-vessel', 'iv-requestor', 'iv-showgst']);
    tuck('Phone, fax and contact person', ['iv-to-tel', 'iv-to-fax', 'iv-to-hp', 'iv-to-attn']);
}
const reset = document.querySelector('[onclick="resetAttendance()"]');

if (reset) { const c = reset.closest('.card'); c.removeAttribute('style'); fold(c, 'Danger zone', false); }

// ---------- small confirmation message ----------
function toast(text) {
    document.querySelector('.app-toast')?.remove();
    const t = make('div', 'app-toast'); t.setAttribute('role', 'status'); t.innerHTML = '<i class="fas fa-circle-check"></i>'; t.append(text);
    document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}
const confirmAfter = (fn, modal, text) => { const base = window[fn]; window[fn] = async (...a) => { await base(...a); if ($(modal).classList.contains('hidden')) toast(text); }; };
confirmAfter('saveAttEntry', 'att-modal', 'Time sheet updated');
confirmAfter('saveReportEdit', 'rep-modal', 'Report updated');

// ---------- add / edit forms: the list comes first, the form slides in from the side ----------
const backdrop = make('div', 'app-backdrop'); document.body.appendChild(backdrop);
const forms = {}; let panel = null;
function form(key, anchorId, addText, editFn, saveFn, nameField, done, after) {
    const card = $(anchorId).closest('.card'), h = card.querySelector('h3');
    const add = make('button', 'btn-main app-add', `<i class="fas fa-plus"></i> ${addText}`); add.type = 'button';
    const head = make('div', 'app-form-head'), close = make('button', 'app-x', '<i class="fas fa-xmark"></i>'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
    card.before(add); h.before(head); head.append(h, close); card.classList.add('app-drawer');
    const clear = () => {
        card.querySelectorAll('input:not([type=checkbox]), textarea').forEach(i => { i.value = ''; });
        card.querySelectorAll('select').forEach(s => { s.selectedIndex = 0; });
        card.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = c.id === 'mLeaveNA'; });
        dirty = false; if (after) after();
    };
    let dirty = false;
    card.addEventListener('input', () => { dirty = true; });
    const api = {
        add() { clear(); api.show(addText); },
        show(title) { h.textContent = title; if (del) del.hidden = !$(idField).value; card.hidden = false; panel = api; backdrop.classList.add('on'); setTimeout(() => { if (matchMedia('(min-width: 901px)').matches) $(nameField).focus({ preventScroll: true }); }, 60); },
        hide() { card.hidden = true; if (panel === api) panel = null; backdrop.classList.remove('on'); },
        ok: () => !dirty || confirm('Close without saving what you typed?'),
        shut() { clear(); api.hide(); }
    };
    const [idField, coll, noun] = { projects: ['editProjId', 'projects', 'project'], manpower: ['editManId', 'manpower', 'person'], equipment: ['editEqId', 'equipment', 'item'] }[key] || [];
    let del = null;
    if (coll) {
        del = make('button', 'btn-del quiet app-del', `Delete this ${noun}`); del.type = 'button'; card.append(del);
        del.onclick = async () => { const id = $(idField).value; let yes = false; const c = window.confirm; window.confirm = m => (yes = c.call(window, m)); try { await window.kill(coll, id); } finally { window.confirm = c; } if (yes) { api.shut(); toast('Deleted'); } };
    }
    card.hidden = true;
    const o = { open: () => !card.hidden, close: () => api.shut(), watch: card, ask: () => api.ok() };
    overlays.push(o); watchOverlay(o);
    add.onclick = api.add;
    close.onclick = () => { if (api.ok()) api.shut(); };
    if (editFn) { const base = window[editFn]; window[editFn] = async id => { clear(); await base(id); dirty = false; api.show(`Edit ${$(nameField).value}`); }; }
    if (saveFn) { const base = window[saveFn]; window[saveFn] = async () => { const had = $(nameField).value.trim(); await base(); if (had && !$(nameField).value) { api.shut(); toast(done); } }; }
    forms[key] = api;
}
backdrop.onclick = () => { if (panel && panel.ok()) panel.shut(); };
form('projects', 'pName', 'Add project', 'editProj', 'saveProject', 'pName', 'Project saved');
form('manpower', 'mName', 'Add staff', 'editMan', 'saveManpower', 'mName', 'Staff saved', () => { $('registerBtn').textContent = 'Save'; window.leaveFormSync(); });
form('equipment', 'eqName', 'Add equipment', 'editEq', 'saveEquipment', 'eqName', 'Equipment saved');
form('supervisors', 'sUser', 'Add supervisor login', null, null, 'sUser', '');

// ---------- search boxes ----------
function search(bodyId, placeholder, noun, skip = () => false) {
    const body = $(bodyId), table = body.closest('table');
    const box = make('div', 'app-find', `<input type="search" placeholder="${placeholder}" aria-label="${placeholder}"><span class="muted"></span>`);
    table.before(box);
    const input = box.querySelector('input'), count = box.querySelector('span');
    const run = () => {
        const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
        [...body.rows].forEach(r => { const t = r.textContent.toLowerCase(), hit = !skip(r) && words.every(w => t.includes(w)); if (r.hidden === hit) r.hidden = !hit; if (hit) n++; });
        count.textContent = `${n} ${noun}`;
    };
    input.oninput = run; LITE.addEventListener('change', run); new MutationObserver(run).observe(body, { childList: true }); run();
}
search('manTableBody', 'Search staff', 'staff');
// Phones list only projects that are still going.
search('projTableBody', 'Search projects', 'projects', r => lite() && (r.cells[2]?.textContent || '').trim().startsWith('Completed'));
search('attendTableBody', 'Search name, project or date', 'records');

// ---------- menu in groups ----------
{
    const side = $('sidebar'), item = id => side.querySelector(`.nav-item[onclick="showTab('${id}')"]`), out = $('logoutBtn'), sup = side.querySelector('a.nav-item');
    item('dash').lastChild.textContent = ' Home';
    [['Every day', ['dash', 'attendance', 'reports', 'manpower']], ['Work', ['projects', 'invoices', 'equipment', 'leads']], ['Setup', ['supervisors', 'logs']]].forEach(([t, ids]) => {
        side.insertBefore(make('div', 'app-group', t), out); ids.forEach(id => side.insertBefore(item(id), out));
    });
    side.insertBefore(sup, out);
}

// ---------- plain words on buttons, and whole rows that open what they show ----------
const words = () => document.querySelectorAll('button.btn-del').forEach(b => { if (b.textContent.trim() === 'X') { b.textContent = 'Delete'; b.classList.add('quiet'); } });
new MutationObserver(words).observe(document.querySelector('.page-body'), { childList: true, subtree: true }); words();
document.querySelector('.page-body').addEventListener('click', e => {
    if (e.target.closest('button, a, input, select, textarea, label, summary') || String(getSelection())) return;
    if (lite() && !e.target.closest('#projTableBody, #ovTableBody')) return; // phones only look
    const tr = e.target.closest('#dashProjBody tr, #projTableBody tr, #ovTableBody tr, #manTableBody tr, #eqTableBody tr, #iv-body tr, .ts-table tbody tr');
    const b = tr && (tr.querySelector('[onclick*="viewProject"]') || tr.querySelector('.btn-edit')); if (b) b.click();
});

// ---------- phone: day picker on one line, downloads under it, edit button inside a project ----------
{
    const date = $('tsDate'), box = date.parentElement.parentElement, [prev, next, pdf, xls] = box.querySelectorAll('button');
    box.classList.add('app-day'); box.previousElementSibling.classList.add('app-day-title');
    box.insertBefore(prev, date.parentElement); date.parentElement.after(next);
    prev.setAttribute('aria-label', 'Day before'); next.setAttribute('aria-label', 'Day after');
    pdf.innerHTML = '<i class="fas fa-file-pdf"></i> Time sheet PDF';
    const b = make('button', 'btn-edit', '<i class="fas fa-pen"></i> Edit project'); b.type = 'button';
    b.onclick = () => { const id = detail; window.showTab('projects'); window.editProj(id); };
    $('d-badges').after(b);
    $('ovFeed').closest('.card').classList.add('app-first');
}

// ---------- home: what needs doing today ----------
const iso = (d = new Date()) => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const go = {
    sheet() { window.showTab('attendance'); const t = $('tsDate'); t.value = iso(); t.dispatchEvent(new Event('change')); },
    reports() { window.showTab('reports'); },
    invoice() { window.showTab('invoices'); $('iv-new').click(); },
    staff() { window.showTab('manpower'); forms.manpower.add(); }
};
const quick = make('div', 'app-quick');
[['fa-calendar-day', "Today's time sheet", go.sheet], ['fa-clipboard-check', "Today's reports", go.reports], ['fa-file-invoice-dollar', 'New invoice', go.invoice], ['fa-user-plus', 'Add staff', go.staff]]
    .forEach(([ic, t, fn]) => { const b = make('button', '', `<i class="fas ${ic}"></i>${t}`); b.type = 'button'; b.onclick = fn; quick.appendChild(b); });
const todo = make('section', 'card app-todo', '<h3>Needs attention today</h3><ul></ul>');
$('tab-dash').prepend(quick, todo);
const onLeave = (m, d) => { const l = m.leave; return !!(l && l.start && l.start <= d && (!l.end || d <= l.end)); };
const nice = d => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' }); };
let todoTimer = 0;
function renderTodo() {
    const { projects, staff, attendance, reports } = window.adminData(), d = iso(), soon = iso(new Date(Date.now() + 7 * 864e5)), list = [];
    const marked = new Set(attendance.filter(a => a.date === d).map(a => a.name)), reported = new Set(reports.filter(r => r.date === d).map(r => r.projectId));
    const active = Object.entries(projects).map(([id, p]) => ({ ...p, id })).filter(p => p.status !== 'Completed');
    const missing = staff.filter(m => !marked.has(m.name) && !onLeave(m, d));
    if (missing.length) list.push(['fa-user-clock', `${missing.length} staff not marked`, missing.slice(0, 4).map(m => m.name).join(', ') + (missing.length > 4 ? ` and ${missing.length - 4} more` : ''), 'Open time sheet', go.sheet]);
    active.filter(p => !reported.has(p.id)).forEach(p => list.push(['fa-clipboard-list', 'No report today', p.name || p.id, 'View project', () => window.viewProject(p.id)]));
    active.filter(p => !p.site).forEach(p => list.push(['fa-location-dot', 'Project has no location', `${p.name || p.id}. Supervisors can't find it by location until this is set.`, 'Set location', () => { window.showTab('projects'); window.editProj(p.id); }]));
    staff.filter(m => onLeave(m, d) && m.leave.end && m.leave.end <= soon).forEach(m => list.push(['fa-plane-arrival', `Back from leave after ${nice(m.leave.end)}`, m.name, 'Open', () => { window.showTab('manpower'); window.editMan(m._id); }]));
    const ul = todo.querySelector('ul'); ul.textContent = '';
    if (!staff.length && !active.length) { ul.append(make('li', 'app-none', 'Loading…')); return; }
    if (!list.length) { ul.append(make('li', 'app-none', '<i class="fas fa-circle-check"></i> All staff are marked and every project has a report.')); return; }
    list.slice(0, 8).forEach(([ic, t, s, b, fn]) => {
        const li = make('li', '', `<i class="fas ${ic}"></i>`), tx = make('div'), bt = make('button', 'btn-edit'); bt.type = 'button';
        tx.append(Object.assign(make('strong'), { textContent: t }), Object.assign(make('span'), { textContent: s })); bt.textContent = b; bt.onclick = fn; li.append(tx, bt); ul.append(li);
    });
}
const soonTodo = () => { clearTimeout(todoTimer); todoTimer = setTimeout(renderTodo, 150); };
['manTableBody', 'projTableBody', 'ovFeed', 'attendTableBody'].forEach(id => new MutationObserver(soonTodo).observe($(id), { childList: true })); soonTodo();
// The number cards open the screen they come from.
[['stat-proj', 'projects'], ['stat-onsite', 'sheet'], ['stat-standby', 'sheet'], ['stat-eq', 'equipment'], ['stat-avg', 'reports'], ['stat-hours', 'reports']].forEach(([id, to]) => {
    const c = $(id).closest('.stat-card'); c.tabIndex = 0; c.setAttribute('role', 'button'); c.classList.add('tap');
    const open = () => (go[to] ? go[to]() : window.showTab(to)); c.onclick = open; c.onkeydown = e => { if (e.key === 'Enter') open(); };
});

// ---------- search everything (Ctrl + K) ----------
const finder = make('div', 'app-finder', '<div class="app-finder-card" role="dialog" aria-label="Search"><div class="app-finder-in"><i class="fas fa-magnifying-glass"></i><input type="search" placeholder="Search staff, projects, invoices or pages" aria-label="Search" autocomplete="off"><button type="button" class="app-x" aria-label="Close"><i class="fas fa-xmark"></i></button></div><div class="app-hits"></div></div>');
document.body.appendChild(finder);
const finderO = { open: () => finder.classList.contains('open'), close: () => finder.classList.remove('open'), watch: finder }; overlays.push(finderO); watchOverlay(finderO);
const fi = finder.querySelector('input'), hits = finder.querySelector('.app-hits'); let found = [], at = 0;
const pages = [['dash', 'Home'], ['attendance', 'Attendance and time sheets'], ['reports', 'Project reports'], ['manpower', 'Manpower Hub (staff)'], ['projects', 'Projects'], ['invoices', 'Invoices'], ['equipment', 'Equipment'], ['leads', 'Inquiries'], ['supervisors', 'Supervisor logins'], ['logs', 'Report logs']];
function find() {
    const w = fi.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = t => w.every(x => t.toLowerCase().includes(x)), { projects, staff } = window.adminData(); found = [];
    if (w.length) {
        staff.filter(m => hit(`${m.name} ${m.location || ''}`)).slice(0, 7).forEach(m => found.push(['fa-user', m.name, m.location || 'Staff', () => { window.showTab('manpower'); window.editMan(m._id); }]));
        Object.entries(projects).filter(([id, p]) => hit(`${p.name || id} ${p.client || ''}`)).slice(0, 7).forEach(([id, p]) => found.push(['fa-ship', p.name || id, p.client || 'Project', () => window.viewProject(id)]));
        [...$('iv-body').rows].filter(r => r.cells.length > 4 && hit(`${r.cells[0].innerText} ${r.cells[2].innerText}`)).slice(0, 5).forEach(r => { const id = r.querySelector('[data-id]').dataset.id; found.push(['fa-file-invoice-dollar', r.cells[0].querySelector('strong').textContent, r.cells[2].textContent, () => { window.showTab('invoices'); document.querySelector(`#iv-body [data-act="edit"][data-id="${CSS.escape(id)}"]`)?.click(); }]); });
    }
    pages.filter(([, t]) => hit(t)).forEach(([id, t]) => found.push(['fa-arrow-right', t, 'Go to page', () => window.showTab(id)]));
    at = 0; hits.textContent = '';
    if (!found.length) hits.append(make('p', 'app-none', 'Nothing found. Check the spelling or try fewer letters.'));
    found.forEach(([ic, t, s, fn], i) => { const b = make('button', i ? '' : 'on', `<i class="fas ${ic}"></i>`); b.type = 'button'; b.append(Object.assign(make('strong'), { textContent: t }), Object.assign(make('span'), { textContent: s })); b.onclick = () => pick(i); hits.append(b); });
}
const pick = i => { const f = found[i]; if (f) { finderO.was = false; finder.classList.remove('open'); if (history.state?.over) history.replaceState({ tab: current, detail }, ''); f[3](); } };
const openFinder = () => { if (lite() || !document.body.classList.contains('app-nav') || overlays.some(o => o.open())) return; fi.value = ''; find(); finder.classList.add('open'); fi.focus(); };
fi.oninput = find;
fi.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); pick(at); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const b = [...hits.querySelectorAll('button')]; if (!b.length) return; b[at].classList.remove('on'); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length; b[at].classList.add('on'); b[at].scrollIntoView({ block: 'nearest' }); }
};
finder.onclick = e => { if (e.target === finder || e.target.closest('.app-x')) finder.classList.remove('open'); };
const ask = make('button', 'app-ask', '<i class="fas fa-magnifying-glass"></i><span>Search staff, projects, invoices</span><kbd>Ctrl K</kbd>'); ask.type = 'button'; ask.setAttribute('aria-label', 'Search'); ask.onclick = openFinder;
document.querySelector('.page-title').append(ask);
document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
    if (e.key === 'Escape') { const o = overlays.filter(x => x.open()).pop(); if (o && o.watch !== $('iv-editor') && (!o.ask || o.ask())) o.close(); }
});

// ---------- files inside the home-screen app ----------
// An installed app has no download bar (and iPhones may not download at all), so offer the phone's share menu.
// It needs a fresh tap, because making the PDF can take longer than the first tap stays valid.
const baseSave = window.saveFile;
window.saveFile = (blob, name) => {
    const type = blob.type || (name.endsWith('.csv') ? 'text/csv' : 'application/pdf');
    const file = new File([blob], name, { type: type.split(';')[0] });
    if (!standalone || !navigator.canShare || !navigator.canShare({ files: [file] })) { baseSave(blob, name); return; }
    document.querySelector('.app-file')?.remove();
    const box = make('div', 'app-file'); box.setAttribute('role', 'status');
    const p = make('p'); p.append('Ready: ', Object.assign(make('strong'), { textContent: name }));
    const row = make('div'), go = make('button', 'btn-main', '<i class="fas fa-share-nodes"></i> Save or share'), x = make('button', 'btn-edit', 'Close');
    go.onclick = async () => { try { await navigator.share({ files: [file] }); box.remove(); } catch (e) { if (e.name !== 'AbortError') { baseSave(blob, name); box.remove(); } } };
    x.onclick = () => box.remove();
    row.append(go, x); box.append(p, row); document.body.appendChild(box);
};

// The block list on a phone shows the blocks, not the form above them.
{ let n = $('dBlockBody').closest('table').previousElementSibling; while (n && n.tagName !== 'SUMMARY') { n.classList.add('app-pc'); n = n.previousElementSibling; } }
['dAccessList', 'dManBody', 'dEqBody', 'dAttBody', 'ovTableBody'].forEach(id => $(id).closest('.card').classList.add('app-pc'));
reset?.closest('.card').classList.add('app-pc'); document.querySelector('.app-range').classList.add('app-pc');
const backBtn = document.querySelector('#tab-detail > .btn-edit');
const baseBack = backBtn.onclick; backBtn.onclick = e => (lite() ? window.showTab('projects') : baseBack.call(backBtn, e));
// On a phone there is no home screen: open on today's attendance.
const startLite = () => { baseShowTab('attendance'); mark('attendance'); history.replaceState({ tab: 'attendance', detail: null }, ''); };
if (lite()) startLite();
LITE.addEventListener('change', () => { document.body.classList.toggle('app-lite', lite()); if (lite() && !LITE_TABS.includes(current)) window.showTab('attendance'); else mark(current); });

// Phones can't download anything: the buttons are hidden (admin-app.css) and the functions do nothing.
['downloadTimesheetPDF', 'downloadTimesheetCSV', 'exportDailyPDF', 'exportProjectPDF', 'saveFile'].forEach(fn => { const base = window[fn]; window[fn] = (...a) => (lite() ? undefined : base(...a)); });

// Long-press shortcuts on the app icon open a section directly (admin.html#attendance).
const wanted = new URL(performance.getEntriesByType('navigation')[0]?.name || location.href).hash.slice(1);
if (TABS.includes(wanted) && wanted !== 'detail') window.showTab(wanted);

// Admin panel on a phone: bottom bar, "More" sheet, Back button support, tidier forms, search boxes,
// and file sharing inside the home-screen app. Everything here is additive: without this file the page
// still works with its original menu.
const $ = id => document.getElementById(id);
const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const baseShowTab = window.showTab;
const TABS = ['dash', 'projects', 'reports', 'detail', 'supervisors', 'manpower', 'equipment', 'attendance', 'logs', 'invoices', 'leads'];

// ---------- bottom bar, More sheet, refresh button ----------
const bar = make('nav', 'app-bar'); bar.setAttribute('aria-label', 'Main');
bar.innerHTML = [['dash', 'fa-house', 'Home'], ['attendance', 'fa-calendar-check', 'Attendance'], ['reports', 'fa-clipboard-list', 'Reports'], ['manpower', 'fa-users', 'Staff'], ['more', 'fa-ellipsis', 'More']]
    .map(([id, ic, t]) => `<button type="button" data-tab="${id}"><i class="fas ${ic}"></i>${t}</button>`).join('');
const sheet = make('div', 'app-sheet');
sheet.innerHTML = `<div class="app-sheet-card" role="dialog" aria-label="More"><div class="app-sheet-head"><strong>More</strong><button type="button" class="btn-edit" data-x>Close</button></div><div class="app-sheet-grid">`
    + [['projects', 'fa-ship', 'Projects'], ['invoices', 'fa-file-invoice-dollar', 'Invoices'], ['supervisors', 'fa-user-shield', 'Supervisors'], ['equipment', 'fa-tools', 'Equipment'], ['logs', 'fa-history', 'Report Logs'], ['leads', 'fa-inbox', 'Inquiries']]
        .map(([id, ic, t]) => `<button type="button" data-tab="${id}"><i class="fas ${ic}"></i>${t}</button>`).join('')
    + `<a href="/project-report/" target="_blank" rel="noopener"><i class="fas fa-external-link-alt"></i>Supervisor Page</a><button type="button" data-refresh><i class="fas fa-rotate-right"></i>Refresh app</button><button type="button" class="out" data-out><i class="fas fa-power-off"></i>Logout</button></div></div>`;
document.body.append(bar, sheet);
const refreshBtn = make('button', 'app-refresh', '<i class="fas fa-rotate-right"></i>');
refreshBtn.type = 'button'; refreshBtn.title = 'Refresh'; refreshBtn.setAttribute('aria-label', 'Refresh');
document.querySelector('.side-logo').appendChild(refreshBtn);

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
overlays.forEach(o => {
    o.was = false;
    new MutationObserver(() => {
        const now = o.open(); if (now === o.was) return; o.was = now;
        if (now) { if (o.watch === $('iv-editor')) invoiceDirty = false; history.pushState({ tab: current, detail, over: true }, ''); }
        else if (history.state && history.state.over) { skipPop = true; history.back(); } // closed with its own button
    }).observe(o.watch, { attributes: true, attributeFilter: ['class', 'hidden'] });
});
const closeOverlay = o => { o.was = false; o.close(); };

function mark(id) {
    current = id;
    const nav = id === 'detail' ? 'reports' : id;
    document.querySelectorAll('.sidebar .nav-item').forEach(n => n.classList.toggle('active', (n.getAttribute('onclick') || '').includes(`'${nav}'`)));
    const onBar = !!bar.querySelector(`[data-tab="${nav}"]`);
    bar.querySelectorAll('button').forEach(b => { const on = b.dataset.tab === (onBar ? nav : 'more'); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
window.showTab = (id, btn) => {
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

// ---------- dashboard shortcuts ----------
const quick = make('div', 'app-quick');
[['fa-calendar-day', "Today's time sheet", () => { window.showTab('attendance'); const t = $('tsDate'), d = new Date(), z = n => String(n).padStart(2, '0'); t.value = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; t.dispatchEvent(new Event('change')); }],
 ['fa-clipboard-check', "Today's reports", () => { window.showTab('reports'); $('ovFeed').closest('.card').scrollIntoView({ block: 'start' }); scrollBy(0, -70); }],
 ['fa-file-invoice-dollar', 'New invoice', () => { window.showTab('invoices'); $('iv-new').click(); }],
 ['fa-user-plus', 'Add staff', () => { window.showTab('manpower'); forms.manpower.show(); }]
].forEach(([ic, t, fn]) => { const b = make('button', '', `<i class="fas ${ic}"></i>${t}`); b.type = 'button'; b.onclick = fn; quick.appendChild(b); });
$('tab-dash').prepend(quick);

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
if (phone) {
    const range = document.querySelector('.ts-range'), d = make('details', 'app-fold app-range');
    range.before(d); d.append(make('summary', '', 'Download several days'), range);
}
const reset = document.querySelector('[onclick="resetAttendance()"]');
if (reset) { const c = reset.closest('.card'); c.removeAttribute('style'); fold(c, 'Danger zone', false); }

// ---------- add / edit forms: the list comes first, the form opens when needed ----------
const forms = {};
function form(key, anchorId, addText, editFn, saveFn, editIdField, nameField, after) {
    const card = $(anchorId).closest('.card'), h = card.querySelector('h3');
    const add = make('button', 'btn-main app-add', `<i class="fas fa-plus"></i> ${addText}`); add.type = 'button';
    const head = make('div', 'app-form-head'), close = make('button', 'btn-edit', 'Close'); close.type = 'button';
    card.before(add); h.before(head); head.append(h, close);
    const clear = () => {
        card.querySelectorAll('input:not([type=checkbox]), textarea').forEach(i => { i.value = ''; });
        card.querySelectorAll('select').forEach(s => { s.selectedIndex = 0; });
        card.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = c.id === 'mLeaveNA'; });
        if (after) after();
    };
    const api = {
        show(title) { card.hidden = false; add.hidden = true; h.textContent = title || addText; },
        hide() { card.hidden = true; add.hidden = false; }
    };
    api.hide();
    add.onclick = () => { clear(); api.show(); card.scrollIntoView({ block: 'nearest' }); };
    close.onclick = () => { clear(); api.hide(); };
    if (editFn) { const base = window[editFn]; window[editFn] = async id => { clear(); api.show('Edit'); await base(id); h.textContent = `Edit ${$(nameField).value}`; card.scrollIntoView({ block: 'start' }); scrollBy(0, -70); }; }
    if (saveFn) { const base = window[saveFn]; window[saveFn] = async () => { const had = $(nameField).value.trim(); await base(); if (had && !$(nameField).value) { clear(); api.hide(); } }; }
    forms[key] = api;
}
form('projects', 'pName', 'Add project', 'editProj', 'saveProject', 'editProjId', 'pName');
form('manpower', 'mName', 'Add staff', 'editMan', 'saveManpower', 'editManId', 'mName', () => { $('registerBtn').textContent = 'Register Staff'; window.leaveFormSync(); });
form('equipment', 'eqName', 'Add equipment', 'editEq', 'saveEquipment', 'editEqId', 'eqName');
form('supervisors', 'sUser', 'Add supervisor login', null, null, null, 'sUser');

// ---------- search boxes ----------
function search(bodyId, placeholder, noun) {
    const body = $(bodyId), table = body.closest('table');
    const box = make('div', 'app-find', `<input type="search" placeholder="${placeholder}" aria-label="${placeholder}"><span class="muted"></span>`);
    table.before(box);
    const input = box.querySelector('input'), count = box.querySelector('span');
    const run = () => {
        const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
        [...body.rows].forEach(r => { const t = r.textContent.toLowerCase(), hit = words.every(w => t.includes(w)); if (r.hidden === hit) r.hidden = !hit; if (hit) n++; });
        count.textContent = `${n} ${noun}`;
    };
    input.oninput = run; new MutationObserver(run).observe(body, { childList: true }); run();
}
search('manTableBody', 'Search staff', 'staff');
search('projTableBody', 'Search projects', 'projects');
search('attendTableBody', 'Search name, project or date', 'records');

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

// Long-press shortcuts on the app icon open a section directly (admin.html#attendance).
const wanted = new URL(performance.getEntriesByType('navigation')[0]?.name || location.href).hash.slice(1);
if (TABS.includes(wanted) && wanted !== 'detail') window.showTab(wanted);

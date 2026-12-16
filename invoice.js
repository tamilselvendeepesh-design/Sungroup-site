// Invoice creator for the Sun Group of companies (admin page → Invoices).
// Sun Group Engineering (SGE), Jaya Hitech Engineering (JHE) and Sky Land Marine (SLM) each print in their
// own house format. Invoices and company details (incl. bank details) are stored in the admin-only
// Firestore collections "invoices" and "invoice_companies" — bank details are never kept in this file.
import { getApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, query, where, getDocs } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const app = getApp(), db = getFirestore(app), auth = getAuth(app);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = s => esc(s).replace(/\n/g, '<br>');
const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const todayIso = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const dmy = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d}/${m}/${y}`; };

// ---------- company profiles (letterhead details are public; bank details come from the database) ----------
const DEFAULTS = {
    SGE: {
        name: 'Sun Group Engineering Pte Ltd', prefix: 'SGE', logo: 'logo.png', docType: 'TAX INVOICE',
        address: 'No 5, Soon Lee Street, #06-41,\nPioneer Point,\nSingapore 627607',
        tel: '+65-62508450', hp: '+65-91854358', fax: '+65 62508454',
        emails: 'info@sungroupengg.com\ntamilselvan@sungroupengg.com', web: 'www.sungroupengg.com', reg: '200606114H', gst: '',
        bankName: '', bankAccount: '', branchCode: '', swift: '', paynow: '', signatory: '', signatoryHp: '', lastNo: 0
    },
    JHE: {
        name: 'Jaya Hitech Engineering Pte Ltd', prefix: 'JHE', logo: 'logo-jhe.png', docType: 'TAX INVOICE',
        address: 'No 5, Soon Lee Street, #06-41,\nPioneer Point,\nSingapore 627607',
        tel: '+65 62508450', hp: '+65 91854358', fax: '+65 62508454',
        emails: 'info@sungroupengg.com\ntamilselvan@sungroupengg.com', web: 'www.jayahitechengg.com', reg: '200006347G', gst: '200006347G',
        bankName: '', bankAccount: '', branchCode: '', swift: '', paynow: '', signatory: 'P.Tamilselvan', signatoryHp: '9185 4358', lastNo: 0
    },
    SLM: {
        name: 'Sky Land Marine Pte Ltd', prefix: 'SLM', logo: 'logo-slm.png', docType: 'TAX INVOICE',
        address: 'No 5 Soon Lee Street\n# 06-41 Pioneer Point , Singapore 627607',
        tel: '6250 8450', hp: '', fax: '6250 8454',
        emails: '', web: '', reg: '201217399Z', gst: '',
        bankName: '', bankAccount: '', branchCode: '', swift: '', paynow: '', signatory: '', signatoryHp: '', lastNo: 0
    }
};
const KEYS = ['SGE', 'JHE', 'SLM'];
let companies = JSON.parse(JSON.stringify(DEFAULTS));
let invoices = [];        // [{_id, ...}]
let editing = null;       // invoice being edited (object), or null
const companyOf = k => companies[k] || DEFAULTS[k];

// ---------- amount in words: "Two Thousand Seventy-Nine Dollars and Seventy-Two Cents" ----------
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function under1000(n) {
    const h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(ONES[h] + ' Hundred');
    if (r) out.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : ''));
    return out.join(' ');
}
function intWords(n) {
    if (!n) return 'Zero';
    const parts = [], scales = [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];
    for (const [v, w] of scales) if (n >= v) { parts.push(under1000(Math.floor(n / v)) + ' ' + w); n %= v; }
    if (n) parts.push(under1000(n));
    return parts.join(' ');
}
function amountWords(total) {
    const cents = Math.round(total * 100), d = Math.floor(cents / 100), c = cents % 100;
    let s = intWords(d) + (d === 1 ? ' Dollar' : ' Dollars');
    if (c) s += ' and ' + intWords(c) + (c === 1 ? ' Cent' : ' Cents');
    return s;
}

// ---------- totals ----------
function totals(inv) {
    const sub = round2((inv.items || []).reduce((s, it) => s + round2((Number(it.qty) || 0) * (Number(it.price) || 0)), 0));
    const discount = round2(inv.discount);
    const gross = round2(sub - discount);
    const gst = round2(gross * (Number(inv.gstRate ?? 9) || 0) / 100);
    return { sub, discount, gross, gst, total: round2(gross + gst) };
}

// ---------- the printed invoice (A4: 794 x 1123 px at 96 dpi). Every style is inline so the admin page CSS can't leak in ----------
const FONT = "font-family: Arial, Helvetica, sans-serif; color:#000;";
const BLUE = { SGE: '#2b86d1', JHE: '#1f5fb8' };
const icon = (cls, color) => `<i class="${cls}" style="width:14px; text-align:center; color:${color}; font-size:11px;"></i>`;

function letterhead(k, co) {
    if (k === 'SLM') {
        return `<div style="display:flex; align-items:center; gap:18px; padding:26px 46px 4px 70px;">
            <img src="${co.logo}" style="width:92px; height:auto;" crossorigin="anonymous">
            <div style="flex:1; text-align:center; padding-right:60px;">
                <div style="font-family:Calibri, 'Segoe UI', Arial, sans-serif; font-size:23px; font-weight:700; color:#0f4d2c; letter-spacing:.3px;">${esc(co.name.toUpperCase())}</div>
                <div style="font-family:Calibri, 'Segoe UI', Arial, sans-serif; font-size:11.5px; line-height:1.45; margin-top:4px;">${nl(co.address)}<br>Tel : ${esc(co.tel)}${co.fax ? `, Fax: ${esc(co.fax)}` : ''}${co.reg ? `&nbsp; UEN: ${esc(co.reg)}` : ''}</div>
            </div>
        </div>`;
    }
    // Sun Group / Jaya Hitech: logo on the left, blue contact band on the right (kept clear of the title below).
    const b = BLUE[k];
    const small = 'font-size:9.5px; line-height:1.35; color:#fff;';
    return `<div style="display:flex; align-items:stretch; height:96px; margin-top:18px;">
        <div style="width:44%; display:flex; align-items:flex-end; padding:0 0 12px 30px;">
            ${k === 'SGE'
                ? `<img src="${co.logo}" style="height:50px; width:303px; display:block;" crossorigin="anonymous">`
                : `<img src="${co.logo}" style="height:60px; width:auto; max-width:310px; display:block;" crossorigin="anonymous">`}
        </div>
        <div style="flex:1; background:${b}; border-bottom-left-radius:26px; display:grid; grid-template-columns:1.05fr 1fr; gap:6px 14px; padding:12px 22px 10px 22px; align-content:center;">
            <div style="display:flex; gap:7px; ${small}">${icon('fas fa-location-dot', '#fff')}<span>${nl(co.address)}</span></div>
            <div style="display:flex; flex-direction:column; gap:3px; ${small}">
                <span>${icon('fas fa-phone', '#fff')} ${esc(co.tel)}${co.hp ? ` &nbsp;${icon('fas fa-mobile-screen', '#fff')} ${esc(co.hp)}` : ''}</span>
                ${co.fax ? `<span>${icon('fas fa-fax', '#fff')} ${esc(co.fax)}</span>` : ''}
            </div>
            <div style="display:flex; gap:7px; ${small}">${icon('fas fa-envelope', '#fff')}<span>${nl(co.emails)}</span></div>
            <div style="display:flex; gap:7px; ${small}">${icon('fas fa-globe', '#fff')}<span>${esc(co.web)}${co.reg ? `<br>Co.Reg.No : ${esc(co.reg)}` : ''}</span></div>
        </div>
    </div>`;
}
function footerBar(k, co) {
    if (k === 'SLM') return '';
    const b = BLUE[k];
    return `<div style="position:absolute; left:0; right:0; bottom:30px; display:flex; align-items:center; gap:18px;">
        <div style="flex:1; height:20px; background:${b};"></div>
        <div style="font-family:Calibri, 'Segoe UI', Arial, sans-serif; font-weight:800; font-size:15px; letter-spacing:.4px; color:#111;">${esc(co.name.toUpperCase())}</div>
        <div style="flex:1; height:20px; background:${b};"></div>
    </div>`;
}

function metaRows(k, inv, co) {
    const rows = [
        ['Date', dmy(inv.date)],
        ['Inv No', inv.number, true],
        [k === 'SGE' ? 'PO Number' : k === 'SLM' ? 'Purchase Order No' : 'PO No', inv.poNo, k !== 'SLM'],
        ['PR No', inv.prNo, true],
        ['Vessel Name', inv.vessel, true],
        ['Requestor', inv.requestor],
        ['Gst Reg.No', inv.showGst ? co.gst : ''],
        ['Payment', inv.payment]
    ].filter(r => r[1] || (k === 'SLM' && r[0] === 'Purchase Order No'));
    if (k === 'SGE') {
        return `<table style="border-collapse:collapse; font-size:11.5px;">${rows.map(([l, v]) => `<tr><td style="font-weight:700; padding:2px 8px 2px 0;">${esc(l)}</td><td style="padding:2px 0; ${l === 'Inv No' || l === 'PO Number' ? 'font-weight:700;' : ''}">: ${esc(v)}</td></tr>`).join('')}</table>`;
    }
    return `<table style="border-collapse:collapse; font-size:11.5px; margin-left:auto;">${rows.map(([l, v, bold]) => `<tr><td style="text-align:right; padding:2px 4px; ${k === 'JHE' && bold ? 'font-weight:700;' : ''}">${esc(l)}${k === 'SLM' && l === 'Purchase Order No' ? '' : ':'}</td><td style="padding:2px 0; ${bold ? 'font-weight:700;' : ''}">${esc(v || '')}</td></tr>`).join('')}</table>`;
}

function toBlock(inv) {
    const t = inv.to || {};
    const lines = [];
    if (t.address) lines.push(nl(t.address));
    const telFax = [t.tel ? `Tel : ${esc(t.tel)}` : '', t.fax ? `Fax : ${esc(t.fax)}` : ''].filter(Boolean).join(' , ');
    if (telFax) lines.push(telFax);
    if (t.hp) lines.push(`HP No: ${esc(t.hp)}`);
    if (t.attn) lines.push(`Attn : ${esc(t.attn)}`);
    return `<div style="font-family:'Times New Roman', Times, serif; font-size:15px; font-weight:700;">To : ${esc(t.name || '')}</div>
        <div style="font-size:11.5px; line-height:1.65; margin-top:3px;">${lines.join('<br>')}</div>`;
}

function itemsTable(k, inv) {
    const t = totals(inv), qtyLabel = inv.qtyLabel || 'Hours';
    const cell = 'border-left:1px solid #000; border-right:1px solid #000; padding:4px 6px; vertical-align:top; font-size:11.5px;';
    const head = 'border:1px solid #000; padding:3px 6px; font-weight:700; font-size:11.5px; text-align:center;';
    const sno = inv.numberRows ? '1' : '';
    const rows = [];
    if (inv.intro) rows.push(`<tr><td style="${cell} text-align:center;">${sno}</td><td style="${cell}">${nl(inv.intro)}</td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td></tr>`);
    (inv.items || []).forEach((it, i) => {
        const amt = round2((Number(it.qty) || 0) * (Number(it.price) || 0));
        const num = !inv.intro && inv.numberRows ? String(i + 1) : '';
        rows.push(`<tr><td style="${cell} text-align:center; padding-top:${inv.intro ? 18 : 4}px;">${num}</td>
            <td style="${cell} padding-top:${inv.intro ? 18 : 4}px; ${k === 'JHE' ? 'text-align:justify;' : ''}">${it.title ? `<div style="font-weight:700;">${esc(it.title)}</div>` : ''}${it.detail ? `<div>${nl(it.detail)}</div>` : ''}</td>
            <td style="${cell} text-align:center; padding-top:${inv.intro ? 18 : 4}px;">${esc(it.qty)}</td>
            <td style="${cell} text-align:center; padding-top:${inv.intro ? 18 : 4}px; white-space:nowrap;">$${money(it.price)}</td>
            <td style="${cell} padding-top:${inv.intro ? 18 : 4}px; white-space:nowrap;"><span style="float:left;">$</span><span style="float:right;">${money(amt)}</span></td></tr>`);
    });
    // Filler row keeps the table tall like the paper form; the reference line sits at its bottom.
    rows.push(`<tr><td style="${cell} height:${Math.max(30, (k === 'JHE' ? 190 : 225) - (inv.items || []).length * 46 - (inv.intro ? 40 : 0))}px;"></td><td style="${cell} vertical-align:bottom; padding-bottom:10px;">${inv.reference ? nl(inv.reference) : ''}</td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td></tr>`);
    if (t.discount) rows.push(`<tr><td style="${cell}"></td><td style="${cell} padding-bottom:10px;">Less Discount</td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"><span style="float:left;">$</span><span style="float:right;">${money(t.discount)}</span></td></tr>`);
    const sumRow = (label, val, strong) => `<tr><td style="border-left:1px solid #000; ${strong ? 'border-bottom:1px solid #000;' : ''}"></td>
        <td colspan="3" style="border:1px solid #000; border-left:${strong ? '0' : '1px solid #000'}; text-align:right; padding:2px 6px; font-size:${strong ? 12.5 : 11.5}px; ${strong ? 'font-weight:700;' : ''}">${label}</td>
        <td style="border:1px solid #000; padding:2px 6px; font-size:${strong ? 12.5 : 11.5}px; ${strong ? 'font-weight:700;' : ''} white-space:nowrap;"><span style="float:left;">$</span><span style="float:right;">${money(val)}</span></td></tr>`;
    return `<table style="width:100%; border-collapse:collapse; table-layout:fixed; ${k === 'SLM' ? 'border-top:2px solid #000;' : ''}">
        <colgroup><col style="width:6.5%"><col style="width:${k === 'JHE' ? 59 : 54.5}%"><col style="width:${k === 'JHE' ? 6 : 9.5}%"><col style="width:${k === 'JHE' ? 12 : 13.5}%"><col style="width:16%"></colgroup>
        <tr><td style="${head}">${k === 'JHE' ? 'S.No' : 'S No'}</td><td style="${head}">Description</td><td style="${head}">${esc(qtyLabel)}</td><td style="${head}">Unit Price</td><td style="${head}">Amount</td></tr>
        ${rows.join('')}
        ${sumRow('Gross Amount', t.gross)}
        ${sumRow(`Add : GST ${esc(inv.gstRate ?? 9)} %`, t.gst)}
        ${sumRow('Total Net Amount Payable', t.total, true)}
    </table>`;
}

function paymentBlock(k, inv, co) {
    const hl = 'background:#ffff38;';
    const line = (label, val, style = '') => val ? `<div style="${style}"><span style="display:inline-block; width:${k === 'JHE' ? 112 : 134}px;">${label}</span>: &nbsp;${esc(val)}</div>` : '';
    const missing = !co.bankName && !co.bankAccount ? `<div style="color:#b00; font-weight:700;">[Bank details not set — add them under Company details]</div>` : '';
    if (k === 'JHE') {
        return `<div style="display:flex; justify-content:space-between; align-items:flex-end; gap:20px; margin-top:16px; font-size:11.5px;">
            <div style="width:62%;">
                <div>Payment Should be:</div>
                <div style="${hl} font-weight:700; padding:1px 3px;">
                    <div>Telex transfer in favour of &nbsp;${esc(co.name)}</div>
                    ${line('Bank Name', co.bankName)}${line('Bank Account No', co.bankAccount)}${line('Branch Code', co.branchCode)}${line('SWIFT Code', co.swift)}${co.paynow ? `<div>Via PayNow : ${esc(co.paynow)}</div>` : ''}${missing}
                </div>
            </div>
            <div style="font-size:10px; line-height:1.6;">Note:<br>Interest at 1.5% per month<br>will be chargeable on all overdues accounts</div>
        </div>`;
    }
    const bold = 'font-weight:700; font-size:12.5px;';
    return `<div style="margin-top:12px; font-size:11.5px; line-height:1.45;">
        <div>Note : Cheque should be crossed and made payable to : <b style="font-size:12.5px;">${esc(co.name)}</b></div>
        <div style="font-weight:700;">Or</div>
        <div>Payment Should be:</div>
        <div>Telex transfer in favour of &nbsp;<b style="font-size:12.5px;">${esc(co.name)}</b></div>
        <div style="${bold}">
            ${line('Bank Name', co.bankName, k === 'SGE' ? hl + ' width:430px;' : '')}${line('Bank Account No', co.bankAccount)}${line('Branch Code', co.branchCode)}${line('SWIFT Code', co.swift)}
            ${co.paynow ? `<div style="${k === 'SGE' ? hl + ' width:430px;' : ''}">Via Paynow : ${esc(co.paynow)}</div>` : ''}${missing}
        </div>
        <div style="color:#d00; font-style:italic; font-weight:700; font-size:8.5px; margin-top:10px;">**Note**</div>
        <div style="font-size:8.5px; font-weight:700; margin-top:5px;">* 1.5% per month interest will be charged on overdue account.</div>
        <div style="font-size:8.5px; font-weight:700; margin-top:6px;">* Please include invoice number when making a payment.</div>
    </div>`;
}

function signBlock(k, co) {
    if (k === 'JHE') {
        return `<div style="margin-top:14px; font-size:11.5px; line-height:1.5;">Thanks &amp; Regards,<br>For ${esc(co.name)}
            <div style="height:46px;"></div>
            <div style="border-top:1px solid #000; width:130px;"></div>
            Authorized Signatory${co.signatory ? `<br>${esc(co.signatory)}` : ''}${co.signatoryHp ? `<br>HP : ${esc(co.signatoryHp)}.` : ''}</div>`;
    }
    return `<div style="margin-top:22px; font-size:12px;">
        <div style="font-weight:700; ${k === 'SLM' ? 'color:#1b56a6; text-transform:uppercase;' : ''}">${esc(co.name)}</div>
        <div style="height:56px;"></div>
        <div style="border-top:1px solid #000; width:175px;"></div>
        <div style="font-size:11.5px;">Authorized Signatory${co.signatory ? ` — ${esc(co.signatory)}` : ''}</div>
    </div>`;
}

export function invoiceHtml(inv) {
    const k = inv.company, co = companyOf(k), t = totals(inv);
    // Faint sail watermark behind the body (just the sail part of the logo), like the printed forms.
    const wm = { SGE: { h: 360, w: 2182, show: 520 }, JHE: { h: 380, w: 1870, show: 380 } }[k];
    const watermark = !wm ? '' : `<div style="position:absolute; left:50%; top:45%; transform:translate(-50%,-50%); width:${wm.show}px; height:${wm.h}px; overflow:hidden; opacity:.06; pointer-events:none;"><img src="${co.logo}" crossorigin="anonymous" style="height:${wm.h}px; width:${wm.w}px; max-width:none; display:block;"></div>`;
    return `<div class="inv-page" style="${FONT} position:relative; width:794px; height:1122px; overflow:hidden; background:#fff; box-sizing:border-box;">
        ${watermark}
        ${letterhead(k, co)}
        <div style="position:relative; padding:0 46px 0 52px;">
            <div style="text-align:center; font-size:${k === 'SLM' ? 22 : 24}px; font-weight:800; letter-spacing:.3px; margin:${k === 'SLM' ? 8 : 26}px 0 ${k === 'SLM' ? 16 : 22}px;">${esc(inv.docType || co.docType)}</div>
            <div style="display:flex; justify-content:space-between; gap:24px; align-items:flex-start;">
                <div style="flex:1; min-width:0;">${toBlock(inv)}</div>
                <div style="flex:0 0 auto; max-width:46%;">${metaRows(k, inv, co)}</div>
            </div>
            <div style="margin-top:12px;">${itemsTable(k, inv)}</div>
            <div style="margin-top:12px; font-size:11.5px; ${k === 'SLM' ? '' : 'font-weight:700;'}"><span style="${k === 'SLM' ? '' : 'font-weight:700;'}">SGD :</span> &nbsp;${esc(amountWords(t.total))}</div>
            ${paymentBlock(k, inv, co)}
            ${signBlock(k, co)}
        </div>
        ${footerBar(k, co)}
    </div>`;
}

// ---------- PDF ----------
async function downloadPdf(inv) {
    const wrap = document.createElement('div'); wrap.style.display = 'none';
    const el = document.createElement('div'); el.innerHTML = invoiceHtml(inv);
    wrap.appendChild(el); document.body.appendChild(wrap);
    try {
        const blob = await html2pdf().from(el.firstElementChild).set({
            margin: 0,
            image: { type: 'jpeg', quality: 0.96 },
            html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
            jsPDF: { unit: 'px', format: [794, 1123], orientation: 'portrait', hotfixes: ['px_scaling'] }
        }).outputPdf('blob');
        window.saveFile(blob, `${String(inv.number || 'Invoice').replace(/[\\/:*?"<>|]+/g, '-')}.pdf`);
    } finally { wrap.remove(); }
}

// ---------- numbering: PREFIX/NNN/YYYY, next after the highest saved (or the company's starting number) ----------
function nextNumber(k, iso) {
    const year = (iso || todayIso()).slice(0, 4), co = companyOf(k);
    const re = new RegExp(`^${co.prefix}/(\\d+)/${year}$`);
    const max = invoices.filter(i => i.company === k).reduce((m, i) => { const r = re.exec(i.number || ''); return r ? Math.max(m, Number(r[1])) : m; }, 0);
    const n = Math.max(max, year === String(new Date().getFullYear()) ? Number(co.lastNo) || 0 : 0) + 1;
    return `${co.prefix}/${String(n).padStart(3, '0')}/${year}`;
}
const docId = num => String(num).replace(/[\/\s]+/g, '-').replace(/[^A-Za-z0-9-]/g, '');

// ---------- editor ----------
const blankItem = () => ({ title: '', detail: '', qty: '', price: '' });
function newInvoice(k = 'SGE') {
    const co = companyOf(k);
    return { company: k, docType: co.docType, number: nextNumber(k, todayIso()), date: todayIso(), payment: k === 'JHE' ? '90 days' : k === 'SLM' ? '14 days' : '60 days',
        poNo: '', prNo: '', vessel: '', requestor: '', showGst: k === 'JHE',
        to: { name: '', address: '', tel: '', fax: '', hp: '', attn: '' },
        qtyLabel: k === 'JHE' ? 'Qty' : 'Hours', numberRows: k === 'SGE',
        intro: k === 'JHE' ? '' : 'Being Carryout Subcontract Work @ \nFrom  to ', items: [blankItem()],
        reference: k === 'JHE' ? 'Ref: Attached Work Completion Report and Proforma Invoice' : 'Ref : Attached Time Sheet Summary',
        discount: 0, gstRate: 9, status: 'Draft' };
}

function readForm() {
    const v = id => $(id).value;
    const inv = editing || {};
    Object.assign(inv, {
        company: v('iv-company'), docType: v('iv-doctype'), number: v('iv-number').trim(), date: v('iv-date'), payment: v('iv-payment').trim(),
        poNo: v('iv-po').trim(), prNo: v('iv-pr').trim(), vessel: v('iv-vessel').trim(), requestor: v('iv-requestor').trim(), showGst: $('iv-showgst').checked,
        to: { name: v('iv-to-name').trim(), address: v('iv-to-address').trim(), tel: v('iv-to-tel').trim(), fax: v('iv-to-fax').trim(), hp: v('iv-to-hp').trim(), attn: v('iv-to-attn').trim() },
        qtyLabel: v('iv-qtylabel'), numberRows: $('iv-numrows').checked, intro: v('iv-intro').replace(/\s+$/, ''), reference: v('iv-ref').trim(),
        discount: Number(v('iv-discount')) || 0, gstRate: v('iv-gst') === '' ? 9 : Number(v('iv-gst')),
        items: [...document.querySelectorAll('#iv-items .iv-item')].map(r => ({
            title: r.querySelector('[data-f=title]').value.trim(), detail: r.querySelector('[data-f=detail]').value.replace(/\s+$/, ''),
            qty: r.querySelector('[data-f=qty]').value.trim(), price: r.querySelector('[data-f=price]').value.trim()
        }))
    });
    return inv;
}
function fillForm(inv) {
    const s = (id, val) => { $(id).value = val ?? ''; };
    s('iv-company', inv.company); s('iv-doctype', inv.docType); s('iv-number', inv.number); s('iv-date', inv.date); s('iv-payment', inv.payment);
    s('iv-po', inv.poNo); s('iv-pr', inv.prNo); s('iv-vessel', inv.vessel); s('iv-requestor', inv.requestor); $('iv-showgst').checked = !!inv.showGst;
    const t = inv.to || {};
    s('iv-to-name', t.name); s('iv-to-address', t.address); s('iv-to-tel', t.tel); s('iv-to-fax', t.fax); s('iv-to-hp', t.hp); s('iv-to-attn', t.attn);
    s('iv-qtylabel', inv.qtyLabel || 'Hours'); $('iv-numrows').checked = !!inv.numberRows; s('iv-intro', inv.intro); s('iv-ref', inv.reference);
    s('iv-discount', inv.discount || ''); s('iv-gst', inv.gstRate ?? 9);
    renderItemRows(inv.items && inv.items.length ? inv.items : [blankItem()]);
}
function renderItemRows(items) {
    $('iv-items').innerHTML = items.map((it, i) => `<div class="iv-item">
        <div class="iv-item-head"><strong>Line ${i + 1}</strong><button type="button" class="btn-del" data-del="${i}" title="Remove line">X</button></div>
        <div class="grid-inputs" style="margin-bottom:8px;">
            <div style="grid-column:1/-1;"><label>Bold title <span class="muted" style="text-transform:none; font-weight:400;">(e.g. worker name or location)</span></label><input data-f="title" value="${esc(it.title)}" maxlength="200"></div>
            <div style="grid-column:1/-1;"><label>Details</label><textarea data-f="detail" rows="2" maxlength="3000">${esc(it.detail)}</textarea></div>
            <div><label class="iv-qty-label">${esc($('iv-qtylabel').value || 'Hours')}</label><input data-f="qty" value="${esc(it.qty)}" inputmode="decimal"></div>
            <div><label>Unit price ($)</label><input data-f="price" value="${esc(it.price)}" inputmode="decimal"></div>
            <div><label>Amount</label><div class="iv-amt">$${money((Number(it.qty) || 0) * (Number(it.price) || 0))}</div></div>
        </div></div>`).join('');
    $('iv-items').querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
        const inv = readForm(); inv.items.splice(Number(b.dataset.del), 1); if (!inv.items.length) inv.items.push(blankItem());
        renderItemRows(inv.items); preview();
    });
}
let previewTimer = null;
function preview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
        const inv = readForm();
        document.querySelectorAll('#iv-items .iv-item').forEach((r, i) => { const it = inv.items[i]; r.querySelector('.iv-amt').textContent = '$' + money((Number(it.qty) || 0) * (Number(it.price) || 0)); });
        document.querySelectorAll('.iv-qty-label').forEach(l => l.textContent = inv.qtyLabel);
        const t = totals(inv);
        $('iv-totals').innerHTML = `Gross <b>$${money(t.gross)}</b> · GST <b>$${money(t.gst)}</b> · Total <b>$${money(t.total)}</b>`;
        $('iv-preview').innerHTML = invoiceHtml(inv);
        fitPreview();
    }, 120);
}
function fitPreview() {
    const box = $('iv-preview-wrap'); if (!box) return;
    const scale = Math.min(1, (box.clientWidth - 2) / 794);
    $('iv-preview').style.transform = `scale(${scale})`;
    box.style.height = Math.ceil(1122 * scale) + 'px';
}
window.addEventListener('resize', fitPreview);

function openEditor(inv) {
    editing = inv;
    fillForm(inv);
    $('iv-editor').hidden = false; $('iv-list-card').hidden = true;
    $('iv-editor-title').textContent = inv._id ? `Edit ${inv.number}` : 'New invoice';
    $('iv-msg').textContent = '';
    renderClientList();
    preview();
    $('iv-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeEditor() { editing = null; $('iv-editor').hidden = true; $('iv-list-card').hidden = false; }

async function saveInvoice() {
    const inv = readForm();
    const msg = $('iv-msg');
    if (!inv.number) { msg.textContent = 'Enter the invoice number.'; return null; }
    if (!inv.to.name) { msg.textContent = 'Enter who the invoice is to.'; return null; }
    const id = docId(inv.number);
    if (invoices.some(i => i._id === id && i._id !== inv._id)) { msg.textContent = `Invoice ${inv.number} already exists. Change the number.`; return null; }
    const t = totals(inv);
    const data = { ...inv, total: t.total, gross: t.gross, gst: t.gst, updatedAt: new Date().toISOString(), updatedBy: auth.currentUser?.email || '' };
    delete data._id;
    if (!inv._id) { data.createdAt = data.updatedAt; data.createdBy = data.updatedBy; }
    if (inv._id && inv._id !== id) await deleteDoc(doc(db, 'invoices', inv._id)); // number changed: move it
    await setDoc(doc(db, 'invoices', id), data);
    inv._id = id; editing = inv;
    msg.textContent = `Saved ${inv.number}.`;
    $('iv-editor-title').textContent = `Edit ${inv.number}`;
    return inv;
}

// ---------- list ----------
function renderList() {
    const body = $('iv-body'); if (!body) return;
    const f = $('iv-filter').value, q = $('iv-search').value.trim().toLowerCase();
    const list = invoices.filter(i => (!f || i.company === f) && (!q || `${i.number} ${i.to?.name || ''}`.toLowerCase().includes(q)))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number)));
    body.innerHTML = list.length ? list.map(i => `<tr>
        <td><strong>${esc(i.number)}</strong><br><span class="muted">${esc(i.docType || '')}</span></td>
        <td>${esc(companyOf(i.company).name)}</td>
        <td>${esc(i.to?.name || '')}</td>
        <td>${esc(dmy(i.date))}</td>
        <td style="white-space:nowrap;">$${money(i.total)}</td>
        <td class="cell-actions"><button class="btn-edit" data-act="edit" data-id="${esc(i._id)}">Edit</button> <button class="btn-view" data-act="pdf" data-id="${esc(i._id)}">PDF</button> <button class="btn-edit" data-act="copy" data-id="${esc(i._id)}">Copy</button> <button class="btn-del" data-act="del" data-id="${esc(i._id)}">X</button></td>
    </tr>`).join('') : `<tr><td colspan="6" class="muted">${invoices.length ? 'No invoices match.' : 'No invoices yet. Click New Invoice.'}</td></tr>`;
    body.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
        const inv = invoices.find(i => i._id === b.dataset.id); if (!inv) return;
        const copy = JSON.parse(JSON.stringify(inv));
        if (b.dataset.act === 'edit') openEditor(copy);
        else if (b.dataset.act === 'pdf') { b.disabled = true; try { await downloadPdf(copy); } finally { b.disabled = false; } }
        else if (b.dataset.act === 'copy') { delete copy._id; copy.number = nextNumber(copy.company, todayIso()); copy.date = todayIso(); delete copy.createdAt; openEditor(copy); }
        else if (b.dataset.act === 'del' && confirm(`Delete invoice ${inv.number}? This cannot be undone.`)) await deleteDoc(doc(db, 'invoices', inv._id));
    });
}
function renderClientList() {
    const seen = new Map();
    invoices.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach(i => { const n = i.to?.name; if (n && !seen.has(n)) seen.set(n, i.to); });
    $('iv-clients').innerHTML = [...seen.keys()].map(n => `<option value="${esc(n)}">`).join('');
    window.__ivClients = seen;
}

// ---------- company details ----------
const CO_FIELDS = [['name', 'Company name'], ['prefix', 'Invoice prefix'], ['lastNo', 'Last invoice no. used this year'], ['address', 'Address (letterhead)', true], ['tel', 'Tel'], ['hp', 'HP / Mobile'], ['fax', 'Fax'], ['emails', 'Emails (one per line)', true], ['web', 'Website'], ['reg', 'Co. Reg. No / UEN'], ['gst', 'GST Reg. No'],
    ['bankName', 'Bank name'], ['bankAccount', 'Bank account no.'], ['branchCode', 'Branch code'], ['swift', 'SWIFT code'], ['paynow', 'PayNow (e.g. UEN 200606114H Suffix 002)'], ['signatory', 'Signatory name'], ['signatoryHp', 'Signatory HP']];
function renderCompanyForm() {
    const k = $('co-key').value, co = companyOf(k);
    $('co-fields').innerHTML = CO_FIELDS.map(([f, label, multi]) => `<div${multi ? ' style="grid-column:1/-1;"' : ''}><label>${esc(label)}</label>${multi
        ? `<textarea data-co="${f}" rows="3">${esc(co[f])}</textarea>` : `<input data-co="${f}" value="${esc(co[f])}" ${f === 'lastNo' ? 'type="number" min="0"' : ''} autocomplete="off">`}</div>`).join('');
}
async function saveCompany() {
    const k = $('co-key').value, data = {};
    document.querySelectorAll('#co-fields [data-co]').forEach(i => { data[i.dataset.co] = i.dataset.co === 'lastNo' ? Number(i.value) || 0 : i.value.trim(); });
    await setDoc(doc(db, 'invoice_companies', k), data, { merge: true });
    $('co-msg').textContent = `Saved ${data.name || k}.`;
}

// ---------- fill lines from attendance (hours per worker at a project between two dates) ----------
async function fillFromAttendance() {
    const pid = $('iv-att-proj').value, from = $('iv-att-from').value, to = $('iv-att-to').value, rate = $('iv-att-rate').value;
    const msg = $('iv-att-msg');
    if (!pid || !from || !to) { msg.textContent = 'Choose the project and both dates.'; return; }
    msg.textContent = 'Loading…';
    const snap = await getDocs(query(collection(db, 'attendance_logs'), where('projectId', '==', pid)));
    const hours = new Map();
    snap.forEach(d => { const l = d.data(); if (l.date >= from && l.date <= to && Number(l.hours) > 0) hours.set(l.name, (hours.get(l.name) || 0) + Number(l.hours)); });
    if (!hours.size) { msg.textContent = 'No hours found for that project and dates.'; return; }
    const inv = readForm();
    const lines = [...hours.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, h]) => ({ title: name, detail: '', qty: (Math.round(h * 100) / 100).toFixed(2), price: rate || '' }));
    inv.items = inv.items.filter(it => it.title || it.detail || it.qty || it.price).concat(lines);
    const fmt = iso => iso.split('-').reverse().join('.');
    const pname = $('iv-att-proj').selectedOptions[0].textContent;
    if (!inv.intro || /@ \s*\nFrom\s+to\s*$/.test(inv.intro)) inv.intro = `Being Carryout Subcontract Work @ ${pname}\nFrom ${fmt(from)} to ${fmt(to)}`;
    fillForm(inv); preview();
    msg.textContent = `Added ${lines.length} worker${lines.length > 1 ? 's' : ''} (${[...hours.values()].reduce((a, b) => a + b, 0).toFixed(1)} hrs).`;
}

// ---------- wire up ----------
function bind() {
    $('iv-new').onclick = () => openEditor(newInvoice($('iv-filter').value || 'SGE'));
    $('iv-cancel').onclick = closeEditor;
    $('iv-save').onclick = saveInvoice;
    $('iv-pdf').onclick = async () => { const b = $('iv-pdf'); b.disabled = true; try { await downloadPdf(readForm()); } finally { b.disabled = false; } };
    $('iv-save-pdf').onclick = async () => { const b = $('iv-save-pdf'); b.disabled = true; try { const inv = await saveInvoice(); if (inv) await downloadPdf(inv); } finally { b.disabled = false; } };
    $('iv-add-line').onclick = () => { const inv = readForm(); inv.items.push(blankItem()); renderItemRows(inv.items); preview(); };
    $('iv-filter').onchange = renderList; $('iv-search').oninput = renderList;
    $('iv-company').onchange = () => {
        // Switching company: new number and that company's defaults for an unsaved invoice.
        const k = $('iv-company').value, inv = readForm();
        if (!inv._id) {
            const d = newInvoice(k), defaults = KEYS.map(c => newInvoice(c));
            const untouched = f => !inv[f] || defaults.some(x => x[f] === inv[f]);
            Object.assign(inv, { number: d.number, docType: d.docType, payment: defaults.some(x => x.payment === inv.payment) ? d.payment : inv.payment || d.payment, qtyLabel: d.qtyLabel, numberRows: d.numberRows, showGst: d.showGst });
            if (untouched('reference')) inv.reference = d.reference;
            if (untouched('intro')) inv.intro = d.intro;
        }
        fillForm(inv); preview();
    };
    $('iv-date').onchange = () => { const inv = readForm(); if (!inv._id) { $('iv-number').value = nextNumber(inv.company, inv.date); } preview(); };
    $('iv-to-name').onchange = () => { const t = window.__ivClients && window.__ivClients.get($('iv-to-name').value); if (t && !$('iv-to-address').value) { ['address', 'tel', 'fax', 'hp', 'attn'].forEach(f => $('iv-to-' + f).value = t[f] || ''); preview(); } };
    $('iv-form').addEventListener('input', preview);
    $('iv-form').addEventListener('change', preview);
    $('co-key').onchange = renderCompanyForm; $('co-save').onclick = saveCompany;
    $('iv-att-fill').onclick = fillFromAttendance;
}

onAuthStateChanged(auth, async user => {
    if (!user || !$('tab-invoices')) return;
    try { if (!(await getDoc(doc(db, 'admins', String(user.email || '').toLowerCase()))).exists()) return; } catch (e) { return; }
    bind();
    onSnapshot(collection(db, 'invoice_companies'), snap => {
        // Saved details override the letterhead defaults; the company name and prefix can't be blanked by mistake.
        companies = JSON.parse(JSON.stringify(DEFAULTS));
        snap.forEach(d => {
            if (!companies[d.id]) return;
            const data = d.data();
            Object.keys(data).forEach(f => { if (!((f === 'name' || f === 'prefix' || f === 'logo') && !data[f])) companies[d.id][f] = data[f]; });
        });
        renderCompanyForm(); renderList(); if (editing) preview();
    });
    onSnapshot(collection(db, 'invoices'), snap => { invoices = snap.docs.map(d => ({ _id: d.id, ...d.data() })); renderList(); });
    onSnapshot(collection(db, 'projects'), snap => {
        const sel = $('iv-att-proj'), keep = sel.value;
        sel.innerHTML = '<option value="">Choose project…</option>' + snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.status !== 'Completed')
            .sort((a, b) => String(a.name).localeCompare(String(b.name))).map(p => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
        sel.value = keep;
    });
});

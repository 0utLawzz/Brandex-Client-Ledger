// --- Brandex minimal monochrome prints: toner-friendly, clean A4 layout ---
const STAGE_LABEL_P = { S1: 'Stage 1', S2: 'Stage 2', S3: 'Stage 3', S4: 'Stage 4' };
function stageLabelP(s) { return (typeof stageLabel === 'function' ? stageLabel(s) : (STAGE_LABEL_P[s] || s || '—')); }
function escPrint(v) {
  if (typeof clientDisplayText === 'function') return clientDisplayText(v);
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function ledgerDisplayDate(value) {
  if (!value) return '—';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (!match) return String(value);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const month = months[Number(match[2]) - 1];
  return month ? match[3] + '-' + month + '-' + match[1].slice(-2) : String(value);
}
function printDateLabel() {
  const parts = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part = type => parts.find(p => p.type === type)?.value || '';
  return ledgerDisplayDate(part('year') + '-' + part('month') + '-' + part('day'));
}
function ledgerClientCode(client) {
  const code = String(client?.client_code || '').trim();
  const series = String(client?.series?.code || (mem.series || []).find(s => s.id === client?.series_id)?.code || '').trim();
  if (!code) return '—';
  return series && /^\d+$/.test(code) ? series + '-' + code.padStart(3,'0') : code;
}
function ledgerCaseData(entry) {
  const linked = (typeof mem !== 'undefined' && mem.cases || []).find(c => c.id === entry?.case_id);
  return {...(linked || {}), ...(entry?.cases || {})};
}
function ledgerCaseNumber(entry) {
  const c = ledgerCaseData(entry);
  // A folder may contain the full case name. Extract only an actual leading
  // case reference, not a trademark number or an invented sequence.
  const candidate = [c.case_ref, c.folder_no].map(v => String(v || '').trim()).find(v => /^(?:[A-Z]{1,2}[- ]?)?\d{1,4}(?:[A-Z])?-[- ]?(?:[A-Z]?-?\d{1,4}[A-Z]?|[A-Z]\d{1,4})(?=\s|$)/i.test(v));
  if (!candidate) return '—';
  return candidate.match(/^(?:[A-Z]{1,2}[- ]?)?\d{1,4}(?:[A-Z])?-[- ]?(?:[A-Z]?-?\d{1,4}[A-Z]?|[A-Z]\d{1,4})(?=\s|$)/i)[0];
}
function ledgerRawRegistrationNumber(entry) {
  const c = ledgerCaseData(entry);
  const value = String(c.tm_no || '').trim();
  // No application-name/folder fallback: identifiers are displayed only if
  // the source field has an identifiable TM/CPR numeric/reference shape.
  return /^(?:TM[- ]*|CPR?[- ]*)?\d{4,7}(?:\s*[-/]\s*(?:\d{2,7}|C(?:OPR|ORP)?))?$/i.test(value) || /^\d{4}[-/]\d{1,7}$/i.test(value) ? value : '—';
}
function ledgerCategory(entry) {
  const c = ledgerCaseData(entry);
  const explicit = String(entry?.category || c.category || '').trim().toUpperCase();
  const known = {TM:'TM', TRADEMARK:'TM', CP:'CP', COPYRIGHT:'CP', COM:'COM', COMPANY:'COM', COMPANIES:'COM', NTN:'NTN', TAX:'NTN', OPP:'OPP', OPPOSITION:'OPP', OTHER:'OTHER'};
  if (known[explicit]) return known[explicit];
  const detail = String(entry?.details || '').toUpperCase();
  const identity = [c.application_name,c.tm_no,c.folder_no].filter(Boolean).join(' ').toUpperCase();
  const all = detail + ' ' + identity;
  // Clear service evidence first. Legal company suffix alone is not a tax/company service.
  if (/\b(?:OPPOSITION|OPPO|OPP\.?|TM[- ]?0?[56])\b/.test(detail)) return 'OPP';
  if (/\b(?:NTN|FBR|GST|TAX|WITHHOLDING|WITH HOLDING|ATL)\b/.test(detail)) return 'NTN';
  if (/\b(?:COPYRIGHT|CPR|CP|COPR)\b/.test(detail) || /\d+-C(?:OPR|ORP)\b/.test(identity)) return 'CP';
  if (/\b(?:SECP|INCORPORATION|ANNUAL RETURN|COMPANY REGISTRATION|FORM 29|FORM A[, ]|FORM 4|AUDITOR CONSENT)\b/.test(detail)) return 'COM';
  if (/\b(?:OPPOSITION|OPPO|OPP\.?)\b/.test(identity)) return 'OPP';
  if (/\b(?:NTN|FBR|GST|TAX|WITHHOLDING|WITH HOLDING)\b/.test(identity)) return 'NTN';
  if (/\b(?:COPYRIGHT|CPR|CP|COPR)\b/.test(identity)) return 'CP';
  if (/\b(?:SECP|INCORPORATION|COMPANY REGISTRATION)\b/.test(identity)) return 'COM';
  if (ledgerRawRegistrationNumber(entry) !== '—' && Number(c.class_no) >= 1 && Number(c.class_no) <= 45) return 'TM';
  if (/\b(?:TRADE\s?MARK|TM[- ]?\d{1,2}|DEMAND NOTE)\b/.test(all) || (Number(c.class_no)>=1 && Number(c.class_no)<=45 && /^S[1-4]$/.test(entry?.stage || ''))) return 'TM';
  return 'OTHER';
}
function ledgerRegistrationNumber(entry) {
  // Tax/SECP numeric IDs are not trademark or copyright identifiers.
  const category = ledgerCategory(entry);
  return ['TM','CP','OPP'].includes(category) ? ledgerRawRegistrationNumber(entry) : '—';
}
function ledgerDisplayStage(entry) {
  const category = ledgerCategory(entry);
  return (category === 'TM' || category === 'OPP') && /^S[1-4]$/.test(entry?.stage || '') ? stageLabelP(entry.stage) : '—';
}
function ledgerDisplayClass(entry) {
  const category = ledgerCategory(entry), n = Number(ledgerCaseData(entry).class_no);
  return (category === 'TM' || category === 'OPP') && n >= 1 && n <= 45 ? String(n) : '—';
}
function ledgerCaseGroupKey(e) {
  // Never merge unrelated matters just because the application name/TM is the same.
  return (e.case_id || ledgerCaseData(e).id || (ledgerCaseNumber(e) !== '—' ? ledgerCaseNumber(e) + '|' + ledgerRegistrationNumber(e) + '|' + ledgerDisplayClass(e) : 'General')) + '|' + ledgerCategory(e);
}
function ledgerCaseHeading(e) {
  const no = ledgerCaseNumber(e), cat = ledgerCategory(e), tm = ledgerRegistrationNumber(e);
  return (no === '—' ? 'Unassigned case' : 'Case ' + no) + ' · ' + cat + (tm === '—' ? '' : ' · TM/CPR ' + tm);
}
function ledgerPrintTableHead() {
  return '<table class="print-table ledger-category-print-table"><thead><tr><th>Date</th><th>Category</th><th>Type</th><th>Stage</th><th>Case #</th><th>TM / CPR No.</th><th>Class</th><th>Application</th><th>Details / Note</th><th class="amt">Due (PKR)</th><th class="amt">Received (PKR)</th></tr></thead><tbody>';
}
function ledgerPrintRow(e) {
  const c = ledgerCaseData(e);
  return '<tr><td class="print-date-cell">' + escPrint(ledgerDisplayDate(e.entry_date)) + '</td><td>' + escPrint(ledgerCategory(e)) + '</td><td>' + (e.entry_type === 'receiving' ? 'RECEIVED' : 'CHARGE') + '</td><td>' + escPrint(ledgerDisplayStage(e)) + '</td><td>' + escPrint(ledgerCaseNumber(e)) + '</td><td>' + escPrint(ledgerRegistrationNumber(e)) + '</td><td>' + escPrint(ledgerDisplayClass(e)) + '</td><td>' + escPrint(c.application_name || '—') + '</td><td>' + escPrint(e.details || '') + '</td><td class="amt">' + (e.amount_due ? fmt(e.amount_due) : '—') + '</td><td class="amt">' + (e.amount_received ? fmt(e.amount_received) : '—') + '</td></tr>';
}

function brandPrintHeader(title) {
  return '<header class="print-brand-header">' +
    '<div class="print-brand-ident">' +
      '<img src="assets/brandex-mark-04-source.png" alt="Brandex logo" class="print-brand-logo">' +
      '<div class="print-brand-copy">' +
        '<strong>BRANDEX LAW ASSOCIATE</strong>' +
        '<span>IP Law Firm · Rawalpindi, Pakistan</span>' +
        '<small>info@brandex.pk · +92 336 0015004 · brandex.pk</small>' +
      '</div>' +
    '</div>' +
    '<div class="print-job-meta">' +
      '<div class="print-job-title">' + escPrint(title || 'LEDGER DOCUMENT') + '</div>' +
      '<div class="print-job-date">Printed: ' + escPrint(printDateLabel()) + '</div>' +
    '</div>' +
  '</header>';
}
function brandPrintFooter() {
  return '<footer class="print-brand-footer">' +
    '<span>brandex.pk · info@brandex.pk · +92 336 0015004</span>' +
    '<span>© 2026 BRANDEX. All rights reserved.</span>' +
  '</footer>';
}
window.BRANDEX_PRINT_HEADER = brandPrintHeader;
window.BRANDEX_PRINT_FOOTER = brandPrintFooter;

function stagePill(stage) {
  const label = stageLabelP(stage) || 'General';
  return `<span class="print-pill">${escPrint(label)}</span>`;
}
function tmPill(tm) {
  if (!tm || tm === '—') return '<span class="print-pill muted">No TM</span>';
  return `<span class="print-pill tm">Trademark No. ${escPrint(tm)}</span>`;
}

function buildAckHTML(entry, copyLabel) {
  const client = entry.clients || (mem.clients || []).find(c => c.id === entry.client_id) || {};
  const tm = ledgerRegistrationNumber(entry);
  const app = ledgerCaseData(entry).application_name || '—';
    return `
  <div class="ack-sheet ack-page print-document">
    ${brandPrintHeader('PAYMENT ACKNOWLEDGMENT')}
    <div class="ack-copy-bar"><span class="ack-copy">${escPrint(copyLabel)}</span></div>

    <div class="print-group">
      <div class="print-group-title">CLIENT DETAILS</div>
      <div class="print-big">${escPrint(ledgerClientCode(client))}</div>
      <div class="print-big-sub">${escPrint(client.client_name || '—')}</div>
      <div class="print-meta">${escPrint(client.phone || '—')} · ${escPrint(client.email || '—')} · ${escPrint(client.city || '—')}${client.postal_address ? ' · ' + escPrint(client.postal_address) : ''}</div>
    </div>

    <div class="print-group">
      <div class="print-group-title">CASE DETAILS</div>
      <div class="ack-row"><span>Category</span><span>${escPrint(ledgerCategory(entry))}</span></div>
      <div class="ack-row"><span>Case #</span><strong>${escPrint(ledgerCaseNumber(entry))}</strong></div>
      <div class="ack-row"><span>TM / CPR No.</span><span><strong>${escPrint(tm)}</strong></span></div>
      <div class="ack-row"><span>Stage</span><span>${escPrint(ledgerDisplayStage(entry))}</span></div>
      <div class="ack-row"><span>Class</span><span>${escPrint(ledgerDisplayClass(entry))}</span></div>
      <div class="ack-row"><span>Application</span><span>${escPrint(app)}</span></div>
    </div>

    <div class="print-group" style="border-bottom:0;">
      <div class="print-group-title">PAYMENT SUMMARY</div>
      <div class="ack-row"><span>Receipt No</span><span><strong>${escPrint(entry.receipt_no || '—')}</strong></span></div>
      <div class="ack-row"><span>Entry Date</span><span>${escPrint(ledgerDisplayDate(entry.entry_date))}</span></div>
      <div class="ack-row"><span>Particulars</span><span>${escPrint(entry.details || '—')}</span></div>
      <div class="ack-row total"><span>Amount Received</span><span>PKR ${fmt(entry.amount_received)}</span></div>
    </div>

    <div class="print-signs">
      <div>_________________________<br>Received by (Brandex)</div>
      <div>_________________________<br>Client / Authorized Bearer</div>
    </div>
    ${brandPrintFooter()}
  </div>`;
}

function triggerSafePrint(area, jobTitle) {
  const prevTitle = document.title;
  const restoredTitle = 'Brandex Law Associate – Trademark Client Ledger';
  area.style.display = 'block';
  document.title = jobTitle || 'Ledger_A4';
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    area.style.display = 'none';
    area.innerHTML = '';
    document.title = prevTitle && !prevTitle.endsWith('_A4') ? prevTitle : restoredTitle;
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  // Reports are injected just before printing. Give the approved logo time to decode.
  const logo = area.querySelector('.print-brand-logo');
  const logoReady = logo && typeof logo.decode === 'function'
    ? Promise.race([logo.decode().catch(function () {}), new Promise(function (resolve) { setTimeout(resolve, 1800); })])
    : Promise.resolve();
  logoReady.then(function () { setTimeout(function () {
    try {
      window.print();
    } catch (err) {
      toast('PRINT DIALOG FAILED: ' + (err && err.message ? err.message : 'Unable to print'));
    } finally {
      setTimeout(cleanup, 1200);
    }
  }, 150); });
}

function printAck(entryId) {
  const entry = mem.entries.find(e => e.id === entryId);
  if (!entry) return toast('Entry not found');
  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = buildAckHTML(entry, 'OFFICE COPY') + buildAckHTML(entry, 'CLIENT COPY');
  triggerSafePrint(area, 'Ack_' + (entry.receipt_no || String(entryId).slice(0, 8)) + '_A4');
}

function describeDateRange(list) {
  const dates = (list || []).map(e => String(e.entry_date || '')).filter(Boolean).sort();
  if (!dates.length) return 'Undated / No dated entries';
  if (dates[0] === dates[dates.length - 1]) return ledgerDisplayDate(dates[0]);
  return ledgerDisplayDate(dates[0]) + ' to ' + ledgerDisplayDate(dates[dates.length - 1]);
}

function buildActiveLedgerScopeLabel() {
  const parts = [];
  const caseSel = document.getElementById('ledgerCaseFilter');
  if (caseSel && caseSel.value) {
    const label = caseSel.options[caseSel.selectedIndex]?.textContent || caseSel.value;
    parts.push('Case: ' + label);
  }
  const from = document.getElementById('ledgerDateFrom')?.value || '';
  const to = document.getElementById('ledgerDateTo')?.value || '';
  if (from || to) parts.push('Date: ' + (from ? ledgerDisplayDate(from) : 'Earliest') + ' to ' + (to ? ledgerDisplayDate(to) : 'Latest'));
  const type = document.getElementById('ledgerEntryType')?.value || '';
  if (type) parts.push('Type: ' + type.toUpperCase());
  const stage = document.getElementById('ledgerEntryStage')?.value || '';
  if (stage) parts.push('Stage: ' + stage.toUpperCase());
  const classNo = document.getElementById('ledgerEntryClass')?.value || '';
  if (classNo) parts.push('Class: ' + classNo);
  const q = (document.getElementById('ledgerEntrySearch')?.value || '').trim();
  if (q) parts.push('Search: ' + q);
  if (typeof currentViewMode !== 'undefined' && currentViewMode) parts.push('Latest 6 entries view');
  return parts.length ? 'Filtered view (' + parts.join(' · ') + ')' : 'Full active client ledger';
}

function printLedgerA4(overrideRows, opts) {
  if (!currentClientId) return toast('Open a client ledger first');
  const options = opts || {};
  const c = mem.clients.find(x => x.id === currentClientId) || {};
  const allClientActive = (mem.entries || []).filter(e => e.client_id === currentClientId && !e.voided_at);
  const sourceRows = Array.isArray(overrideRows) ? overrideRows :
    (Array.isArray(window._visibleLedgerRows) ? window._visibleLedgerRows : allClientActive);
  const rows = sourceRows.filter(e => e.client_id === currentClientId && !e.voided_at);
  if (!rows.length) return toast('No active rows in this selection to print');
  const scopeLabel = options.scopeLabel || buildActiveLedgerScopeLabel();
  const selected = !!options.selectedOnly || Array.isArray(overrideRows);
  const ids = new Set(rows.map(e => String(e.id)));
  const full = !selected && scopeLabel === 'Full active client ledger' &&
    ids.size === allClientActive.length && allClientActive.every(e => ids.has(String(e.id)));
  const due = rows.reduce((total,e) => total + Number(e.amount_due || 0),0);
  const received = rows.reduce((total,e) => total + Number(e.amount_received || 0),0);
  const opening = full ? Number(c.header_balance || 0) : 0;
  const title = full ? 'CLIENT LEDGER STATEMENT' : 'SELECTED LEDGER ENTRIES';
  // The subset HTML never contains the total account balance, opening balance,
  // full entry count, totals from unselected rows or a hidden account note.
  let body = '<div class="ack-sheet print-document ledger-statement-print">' + brandPrintHeader(title) +
    '<div class="print-meta print-selection-scope"><strong>' + escPrint(full ? 'Full ledger' : 'Selected entries') + '</strong> · ' + rows.length + ' ' + (rows.length === 1 ? 'entry' : 'entries') + ' · <strong>Date:</strong> ' + escPrint(describeDateRange(rows)) + '</div>' +
    '<div class="print-summary-grid"><div class="print-summary-client"><div class="print-group-title">CLIENT ACCOUNT</div><div class="print-big ledger-print-client-code">' + escPrint(ledgerClientCode(c)) + '</div><div class="print-big-sub">' + escPrint(c.client_name || '—') + '</div><div class="print-meta">' +
    [c.phone,c.email,c.city].filter(Boolean).map(escPrint).join(' · ') + '</div></div><div class="print-summary-totals">' +
    (full ? '<div class="print-total-row"><span>Opening Balance</span><strong>PKR ' + fmt(opening) + '</strong></div>' : '') +
    '<div class="print-total-row"><span>' + (full ? 'Total Due' : 'Selected Due') + '</span><strong>PKR ' + fmt(due) + '</strong></div>' +
    '<div class="print-total-row"><span>' + (full ? 'Total Received' : 'Selected Received') + '</span><strong>PKR ' + fmt(received) + '</strong></div>' +
    '<div class="print-total-row net"><span>' + (full ? 'Account Balance' : 'Selected Net') + '</span><strong>PKR ' + fmt(opening + due - received) + '</strong></div></div></div>';
  const groups = new Map();
  rows.forEach(e => {
    const key = ledgerCaseGroupKey(e);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(e);
  });
  for (const list of groups.values()) {
    list.sort((a,b) => String(a.entry_date || '').localeCompare(String(b.entry_date || '')) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id || '').localeCompare(String(b.id || '')));
    const subtotalDue = list.reduce((sum,e) => sum + Number(e.amount_due || 0),0);
    const subtotalRec = list.reduce((sum,e) => sum + Number(e.amount_received || 0),0);
    body += '<div class="print-group"><div class="print-case-bar"><strong>' + escPrint(ledgerCaseHeading(list[0])) + '</strong><span>' + list.length + ' ' + (list.length === 1 ? 'entry' : 'entries') + '</span></div>' + ledgerPrintTableHead() + list.map(ledgerPrintRow).join('') + '</tbody>' +
      (list.length>1 ? '<tfoot><tr class="print-subtotal-row"><td colspan="9" style="text-align:right">Subtotal</td><td class="amt">' + fmt(subtotalDue) + '</td><td class="amt">' + fmt(subtotalRec) + '</td></tr></tfoot>' : '') + '</table></div>';
  }
  body += brandPrintFooter() + '</div>';
  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = body;
  triggerSafePrint(area, ledgerClientCode(c) + (full ? '_Ledger_A4' : '_Selected_A4'));
}

runReport = function() {
  const safeVal = (id) => { const el = document.getElementById(id); return el ? (el.value || '') : ''; };
  const q = (safeVal('reportSearch') || '').toLowerCase();
  const stage = safeVal('reportStage');
  const classNo = safeVal('reportClass');
  const clientId = safeVal('reportClient');
  const group = safeVal('reportGroup') || 'client';
  const from = safeVal('reportFrom');
  const to = safeVal('reportTo');
  let list = [...(mem.entries || [])];
  if (typeof activeEntries === 'function') list = activeEntries(list);
  if (clientId) list = list.filter(e => e.client_id === clientId);
  if (stage) list = list.filter(e => e.stage === stage);
  if (classNo) list = list.filter(e => String(e.cases?.class_no || '') === classNo);
  if (from) list = list.filter(e => (e.entry_date || '') >= from);
  if (to) list = list.filter(e => (e.entry_date || '') <= to);
  if (q) list = list.filter(e => {
    const code = ledgerClientCode(e.clients || (mem.clients || []).find(c => c.id === e.client_id)).toLowerCase();
    const tm = ledgerRegistrationNumber(e).toLowerCase();
    const app = (e.cases?.application_name || '').toLowerCase();
    const det = (e.details || '').toLowerCase();
    return code.includes(q) || tm.includes(q) || ledgerCaseNumber(e).toLowerCase().includes(q) || ledgerCategory(e).toLowerCase().includes(q) || app.includes(q) || det.includes(q);
  });
  window._reportRows = list;
  if (typeof selectedRows !== 'undefined') selectedRows.clear();
  const wrap = document.getElementById('reportOutput') || document.getElementById('reportContent');
  if (!wrap) return toast('Report panel missing');

  const groups = Object.create(null);
  const groupLabels = Object.create(null);
  list.forEach(e => {
    let key = '—';
    if (group === 'client') key = ledgerClientCode(e.clients || (mem.clients || []).find(c => c.id === e.client_id)) + ' — ' + (e.clients?.client_name || '');
    else if (group === 'case') { key = 'case:' + (e.client_id || e.clients?.client_code || '—') + ':' + ledgerCaseGroupKey(e); groupLabels[key] = ledgerClientCode(e.clients || (mem.clients || []).find(c => c.id === e.client_id)) + ' · ' + ledgerCaseHeading(e); }
    else if (group === 'stage') key = ledgerDisplayStage(e) === '—' ? 'General / non-TM' : ledgerDisplayStage(e);
    else key = 'All';
    if (!groups[key]) groups[key] = [];
    groups[key].push(e);
  });
  let html = `<div class="report-overview"><span class="report-eyebrow">REPORT RESULTS</span><strong>${list.length.toLocaleString()} <small>ENTRIES</small></strong><span class="report-range">${from ? ledgerDisplayDate(from) : 'EARLIEST'} — ${to ? ledgerDisplayDate(to) : 'LATEST'}</span></div>`;
  const groupKeys = Object.keys(groups).sort();
  groupKeys.forEach((k, groupIndex) => {
    const groupDue = groups[k].reduce((sum, e) => sum + Number(e.amount_due || 0), 0);
    const groupReceived = groups[k].reduce((sum, e) => sum + Number(e.amount_received || 0), 0);
    html += `<section class="report-group">
      <header class="report-group-head"><div class="report-group-identity"><span class="report-group-mark" aria-hidden="true">${String(groupIndex + 1).padStart(2, '0')}</span><div><h2>${clientDisplayText(groupLabels[k] || k)}</h2><p>${groups[k].length} ${groups[k].length === 1 ? 'ENTRY' : 'ENTRIES'}</p></div></div><div class="report-group-totals"><span>CHARGED <strong>PKR ${fmt(groupDue)}</strong></span><span>RECEIVED <strong>PKR ${fmt(groupReceived)}</strong></span></div>
      <label class="report-select"><input type="checkbox" onchange="toggleGroupChecks(this)"> SELECT GROUP</label></header>
      <div class="report-table-wrap"><table class="lt report-screen-table"><thead><tr>
        <th></th><th>Date</th><th>Client</th><th>Category</th><th>Type</th><th>Stage</th><th>Case #</th><th>TM / CPR No.</th><th>Class</th><th>Application</th><th>Details</th><th>Due</th><th>Received</th>
      </tr></thead><tbody>`;
    groups[k].forEach(e => { html += reportRowHTML(e); });
    html += '</tbody></table></div></section>';
  });
  if (!Object.keys(groups).length) html = '<div class="report-empty-state"><span>—</span><h2>NO RECORDS MATCH THESE FILTERS</h2><p>Adjust the filters or choose another date range.</p></div>';
  wrap.innerHTML = html;
  toast(list.length + ' row(s)');
};

function reportRowHTML(e) {
  const code = ledgerClientCode(e.clients || (mem.clients || []).find(c => c.id === e.client_id));
  const tm = ledgerRegistrationNumber(e);
  const badge = ledgerDisplayStage(e) === '—' ? '—' : (typeof stageBadge === 'function' ? stageBadge(e.stage) : escPrint(ledgerDisplayStage(e)));
  const classNo = Number(ledgerDisplayClass(e));
  const classChip = classNo ? `<span class="entry-class-chip class-color-${(classNo - 1) % 6 + 1}">${classNo}</span>` : '—';
  const safeId = escPrint(e.id ?? '');
  const safeType = escPrint(e.entry_type || '');
  return `<tr class="${safeType}-row" data-id="${safeId}">
    <td><input type="checkbox" class="row-check" aria-label="Select ${clientDisplayText(code)} ${clientDisplayText(e.entry_date || '')} ${clientDisplayText(e.entry_type)}" value="${safeId}" onchange="toggleRow(this.value,this.checked)"></td>
    <td class="date-cell">${escPrint(ledgerDisplayDate(e.entry_date))}</td>
    <td><strong>${clientDisplayText(code)}</strong></td>
    <td>${escPrint(ledgerCategory(e))}</td>
    <td>${e.entry_type === 'receiving' ? 'RECEIVED' : 'CHARGE'}</td>
    <td>${badge}</td>
    <td><strong>${escPrint(ledgerCaseNumber(e))}</strong></td>
    <td><strong>${escPrint(tm)}</strong></td>
    <td>${classChip}</td>
    <td>${escPrint(ledgerCaseData(e).application_name || '—')}</td>
    <td>${clientDisplayText(e.details || '')}</td>
    <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
    <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
  </tr>`;
}

function resetReportFilters() {
  ['reportSearch', 'reportClient', 'reportStage', 'reportClass', 'reportFrom', 'reportTo'].forEach(id => {
    const field = document.getElementById(id);
    if (field) field.value = '';
  });
  const group = document.getElementById('reportGroup');
  if (group) group.value = 'client';
  if (typeof selectedRows !== 'undefined') selectedRows.clear();
  runReport();
}

function toggleGroupChecks(el) {
  const table = el.closest('.report-group')?.querySelector('table');
  if (!table) return;
  table.querySelectorAll('.row-check').forEach(cb => {
    cb.checked = el.checked;
    if (typeof toggleRow === 'function') toggleRow(cb.value, el.checked);
  });
}

// Checkbox values are strings, while the database may return numeric identifiers.
// Prefer the currently rendered report controls so group and individual checks agree.
function getReportSelectedIds() {
  const report = document.getElementById('reportOutput') || document.getElementById('reportContent') || document.getElementById('reportTable');
  const boxes = report ? Array.from(report.querySelectorAll('.row-check')) : [];
  if (boxes.length) return new Set(boxes.filter(cb => cb.checked && !cb.disabled && cb.value !== '').map(cb => String(cb.value)));
  return new Set(typeof selectedRows !== 'undefined' ? Array.from(selectedRows, String) : []);
}

function printSelectedA4() {
  const reportRows = Array.isArray(window._reportRows) ? window._reportRows : [];
  if (!reportRows.length) {
    return toast('Run a report first — nothing selected to export');
  }
  const checkedIds = getReportSelectedIds();
  const list = reportRows.filter(e => e.id != null && checkedIds.has(String(e.id)));
  if (!list.length) return toast('No rows selected for print/export');
  const scope = `Selected report rows (${list.length})`;
  printEntriesA4(list, 'Ledger_Selected_A4', scope);
}

function printReportA4() {
  const list = Array.isArray(window._reportRows) ? window._reportRows : [];
  if (!list.length) return toast('Run report first');
  printEntriesA4(list, 'Ledger_Report_A4', `Current report results (${list.length})`);
}

function printEntriesA4(list, title, scopeLabel) {
  const rows = (list || []).filter(e => !e.voided_at);
  if (!rows.length) return toast('No active rows selected to print');
  const sumDue = rows.reduce((n,e) => n+Number(e.amount_due || 0),0);
  const sumRec = rows.reduce((n,e) => n+Number(e.amount_received || 0),0);
  const clients = new Map();
  rows.forEach(e => {
    const key = e.client_id || ledgerClientCode(e.clients);
    if (!clients.has(key)) clients.set(key,[]);
    clients.get(key).push(e);
  });
  let body = '<div class="ack-sheet print-document ledger-statement-print">' + brandPrintHeader('LEDGER REPORT') +
    '<div class="print-meta print-selection-scope">' + escPrint(scopeLabel || 'Selected entries') + ' · ' + escPrint(describeDateRange(rows)) + '</div><div class="print-report-bar"><span>Selected Due: <strong>PKR ' + fmt(sumDue) + '</strong></span><span>Selected Received: <strong>PKR ' + fmt(sumRec) + '</strong></span><span>Selected Net: <strong>PKR ' + fmt(sumDue-sumRec) + '</strong></span></div>';
  for (const items of clients.values()) {
    const client = items[0].clients || (mem.clients || []).find(c=>c.id===items[0].client_id) || {};
    body += '<div class="print-group"><div class="print-client-heading"><div><div class="print-group-title">CLIENT</div><div class="print-big ledger-print-client-code">' + escPrint(ledgerClientCode(client)) + '</div><div class="print-big-sub">' + escPrint(client.client_name || '—') + '</div></div></div>';
    const groups = new Map();
    items.forEach(e => { const key=ledgerCaseGroupKey(e); if(!groups.has(key)) groups.set(key,[]); groups.get(key).push(e); });
    for (const group of groups.values()) {
      group.sort((a,b)=>String(a.entry_date||'').localeCompare(String(b.entry_date||'')) || String(a.id||'').localeCompare(String(b.id||'')));
      body += '<div class="print-case-bar"><strong>' + escPrint(ledgerCaseHeading(group[0])) + '</strong></div>' + ledgerPrintTableHead() + group.map(ledgerPrintRow).join('') + '</tbody></table>';
    }
    body += '</div>';
  }
  body += brandPrintFooter() + '</div>';
  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = body;
  triggerSafePrint(area, title || 'Ledger_A4');
}

console.log('Brandex minimal monochrome print system loaded.');

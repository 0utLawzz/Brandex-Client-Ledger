// --- Brandex minimal monochrome prints: toner-friendly, clean A4 layout ---
const STAGE_LABEL_P = { S1: 'Stage 1', S2: 'Stage 2', S3: 'Stage 3', S4: 'Stage 4' };
function stageLabelP(s) { return (typeof stageLabel === 'function' ? stageLabel(s) : (STAGE_LABEL_P[s] || s || '—')); }
function escPrint(v) {
  if (typeof clientDisplayText === 'function') return clientDisplayText(v);
  return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function printDateLabel() {
  return new Date().toISOString().slice(0, 10);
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
  const tm = entry.cases?.tm_no || '—';
  const app = entry.cases?.application_name || '—';
  const series = client.series?.code || '';
  return `
  <div class="ack-sheet ack-page print-document">
    ${brandPrintHeader('PAYMENT ACKNOWLEDGMENT')}
    <div class="ack-copy-bar"><span class="ack-copy">${escPrint(copyLabel)}</span></div>

    <div class="print-group">
      <div class="print-group-title">CLIENT DETAILS</div>
      <div class="print-big">${escPrint((series ? series + ' · ' : '') + (client.client_code || '—'))}</div>
      <div class="print-big-sub">${escPrint(client.client_name || '—')}</div>
      <div class="print-meta">${escPrint(client.phone || '—')} · ${escPrint(client.email || '—')} · ${escPrint(client.city || '—')}${client.postal_address ? ' · ' + escPrint(client.postal_address) : ''}</div>
    </div>

    <div class="print-group">
      <div class="print-group-title">CASE / TRADEMARK</div>
      <div class="ack-row"><span>Trademark Number</span><span><strong>${escPrint(tm)}</strong></span></div>
      <div class="ack-row"><span>Stage</span><span>${escPrint(stageLabelP(entry.stage) || 'General')}</span></div>
      <div class="ack-row"><span>Class / Folder</span><span>Class ${escPrint(entry.cases?.class_no || '—')} · Folder ${escPrint(entry.cases?.folder_no || '—')}</span></div>
      <div class="ack-row"><span>Application</span><span>${escPrint(app)}</span></div>
    </div>

    <div class="print-group" style="border-bottom:0;">
      <div class="print-group-title">PAYMENT SUMMARY</div>
      <div class="ack-row"><span>Receipt No</span><span><strong>${escPrint(entry.receipt_no || '—')}</strong></span></div>
      <div class="ack-row"><span>Entry Date</span><span>${escPrint(entry.entry_date || '—')}</span></div>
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
  if (dates[0] === dates[dates.length - 1]) return dates[0];
  return dates[0] + ' to ' + dates[dates.length - 1];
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
  if (from || to) parts.push('Date: ' + (from || 'Earliest') + ' to ' + (to || 'Latest'));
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
  const allClientActive = (typeof activeEntries === 'function')
    ? activeEntries((mem.entries || []).filter(e => e.client_id === currentClientId))
    : (mem.entries || []).filter(e => e.client_id === currentClientId && !e.voided_at);

  const sourceRows = Array.isArray(overrideRows)
    ? overrideRows
    : (Array.isArray(window._visibleLedgerRows) ? window._visibleLedgerRows : allClientActive);
  const rows = (typeof activeEntries === 'function')
    ? activeEntries(sourceRows)
    : sourceRows.filter(e => !e.voided_at);

  if (!rows.length) {
    return toast('No active rows in this selection to print');
  }

  const scopeLabel = options.scopeLabel || buildActiveLedgerScopeLabel();
  const isSubset = rows.length !== allClientActive.length;
  const dateRange = describeDateRange(rows);
  const series = c.series?.code || (mem.series || []).find(s => s.id === c.series_id)?.code || '';

  // Shown subset totals
  const shownDue = rows.reduce((s, e) => s + Number(e.amount_due || 0), 0);
  const shownRec = rows.reduce((s, e) => s + Number(e.amount_received || 0), 0);
  const shownNet = shownDue - shownRec;

  // Actual overall client account balance (ALL active entries + opening balance)
  const opening = Number(c.header_balance || 0);
  const acctDue = allClientActive.reduce((s, e) => s + Number(e.amount_due || 0), 0);
  const acctRec = allClientActive.reduce((s, e) => s + Number(e.amount_received || 0), 0);
  const acctBalance = opening + acctDue - acctRec;

  const byTm = {};
  rows.forEach(e => {
    const key = e.cases?.tm_no || e.cases?.application_name || e.cases?.folder_no || 'General / No TM';
    if (!byTm[key]) byTm[key] = [];
    byTm[key].push(e);
  });

  let body = `<div class="ack-sheet print-document">${brandPrintHeader('CLIENT LEDGER STATEMENT')}
    <div class="print-meta" style="margin:0 0 10px;padding:6px 8px;border:1px solid #D1D5DB;">
      <strong>Selection Scope:</strong> ${escPrint(scopeLabel)} · <strong>Rows shown:</strong> ${rows.length} of ${allClientActive.length} active · <strong>Date Range:</strong> ${escPrint(dateRange)}
    </div>
    <div class="print-summary-grid">
      <div class="print-summary-client">
        <div class="print-group-title">CLIENT ACCOUNT</div>
        <div class="print-big">${escPrint((series ? series + ' · ' : '') + (c.client_code || '—'))}</div>
        <div class="print-big-sub">${escPrint(c.client_name || '—')}</div>
        <div class="print-meta">Phone: ${escPrint(c.phone || '—')} · Email: ${escPrint(c.email || '—')} · City: ${escPrint(c.city || '—')}${c.postal_address ? '<br>Address: ' + escPrint(c.postal_address) : ''}</div>
      </div>
      <div class="print-summary-totals">
        <div class="print-total-row"><span>Opening Balance (Account)</span><strong>PKR ${fmt(opening)}</strong></div>
        <div class="print-total-row"><span>${isSubset ? 'Charged (Shown Subset)' : 'Total Charged'}</span><strong>PKR ${fmt(shownDue)}</strong></div>
        <div class="print-total-row"><span>${isSubset ? 'Received (Shown Subset)' : 'Total Received'}</span><strong>PKR ${fmt(shownRec)}</strong></div>
        ${isSubset ? `<div class="print-total-row"><span>Net Movement (Shown Subset)</span><strong>PKR ${fmt(shownNet)}</strong></div>` : ''}
        <div class="print-total-row net"><span>Overall Account Balance</span><strong>PKR ${fmt(acctBalance)}</strong></div>
      </div>
    </div>
    ${isSubset ? `<div class="print-meta" style="margin:-4px 0 8px;">Note: Overall Account Balance reflects opening balance plus ALL ${allClientActive.length} active entries (Charged PKR ${fmt(acctDue)}, Received PKR ${fmt(acctRec)}), not only the ${rows.length} selected rows below.</div>` : ''}`;

  Object.keys(byTm).sort().forEach(tmKey => {
    const list = byTm[tmKey].slice().sort((a, b) =>
      String(a.entry_date || '').localeCompare(String(b.entry_date || '')) ||
      String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
      String(a.id || '').localeCompare(String(b.id || ''))
    );
    const stageSet = [...new Set(list.map(e => stageLabelP(e.stage)).filter(Boolean))];
    const caseDue = list.reduce((s, e) => s + Number(e.amount_due || 0), 0);
    const caseRec = list.reduce((s, e) => s + Number(e.amount_received || 0), 0);
    body += `<div class="print-group">
      <div class="print-case-bar">
        <span><strong>${tmKey === 'General / No TM' ? 'General / Unassigned Entries' : 'Trademark No. ' + escPrint(tmKey)}</strong></span>
        <span>${stageSet.length ? 'Stages: ' + escPrint(stageSet.join(', ')) : 'General'} · ${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      <table class="print-table">
        <thead><tr>
          <th>Date</th><th>Type</th><th>Stage</th><th>TM / Folder</th><th>Class</th><th>Application</th><th>Details</th><th class="amt">Due (PKR)</th><th class="amt">Received (PKR)</th>
        </tr></thead><tbody>`;
    list.forEach(e => {
      body += `<tr>
        <td>${escPrint(e.entry_date || '')}</td>
        <td><span class="entry-kind ${escPrint(e.entry_type || '')}">${e.entry_type === 'receiving' ? 'RECEIVING' : 'CHARGE'}</span></td>
        <td>${escPrint(stageLabelP(e.stage))}</td>
        <td>${escPrint(e.cases?.tm_no || e.cases?.folder_no || '—')}</td>
        <td>${escPrint(e.cases?.class_no || '—')}</td>
        <td>${escPrint(e.cases?.application_name || '—')}</td>
        <td>${escPrint(e.details || '')}</td>
        <td class="amt">${e.amount_due ? fmt(e.amount_due) : '—'}</td>
        <td class="amt">${e.amount_received ? fmt(e.amount_received) : '—'}</td>
      </tr>`;
    });
    body += `</tbody><tfoot><tr class="print-subtotal-row">
        <td colspan="7" style="text-align:right;">Subtotal (${escPrint(tmKey)})</td>
        <td class="amt">${fmt(caseDue)}</td>
        <td class="amt">${fmt(caseRec)}</td>
      </tr></tfoot></table></div>`;
  });
  body += brandPrintFooter() + '</div>';

  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = body;
  triggerSafePrint(area, (c.client_code || 'Ledger') + '_Ledger_A4');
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
    const code = (e.clients?.client_code || '').toLowerCase();
    const tm = (e.cases?.tm_no || '').toLowerCase();
    const app = (e.cases?.application_name || '').toLowerCase();
    const det = (e.details || '').toLowerCase();
    return code.includes(q) || tm.includes(q) || app.includes(q) || det.includes(q);
  });
  window._reportRows = list;
  if (typeof selectedRows !== 'undefined') selectedRows.clear();
  const wrap = document.getElementById('reportOutput') || document.getElementById('reportContent');
  if (!wrap) return toast('Report panel missing');

  const groups = {};
  list.forEach(e => {
    let key = '—';
    if (group === 'client') key = (e.clients?.client_code || '—') + ' — ' + (e.clients?.client_name || '');
    else if (group === 'case') key = (e.cases?.tm_no || e.cases?.application_name || e.cases?.folder_no || 'No TM / case');
    else if (group === 'stage') key = stageLabelP(e.stage) || 'General';
    else key = 'All';
    if (!groups[key]) groups[key] = [];
    groups[key].push(e);
  });
  let html = `<div class="report-overview"><span class="report-eyebrow">REPORT RESULTS</span><strong>${list.length.toLocaleString()} <small>ENTRIES</small></strong><span class="report-range">${from || 'EARLIEST'} — ${to || 'LATEST'}</span></div>`;
  const groupKeys = Object.keys(groups).sort();
  groupKeys.forEach((k, groupIndex) => {
    const groupDue = groups[k].reduce((sum, e) => sum + Number(e.amount_due || 0), 0);
    const groupReceived = groups[k].reduce((sum, e) => sum + Number(e.amount_received || 0), 0);
    html += `<section class="report-group">
      <header class="report-group-head"><div class="report-group-identity"><span class="report-group-mark" aria-hidden="true">${String(groupIndex + 1).padStart(2, '0')}</span><div><h2>${clientDisplayText(k)}</h2><p>${groups[k].length} ${groups[k].length === 1 ? 'ENTRY' : 'ENTRIES'}</p></div></div><div class="report-group-totals"><span>CHARGED <strong>PKR ${fmt(groupDue)}</strong></span><span>RECEIVED <strong>PKR ${fmt(groupReceived)}</strong></span></div>
      <label class="report-select"><input type="checkbox" onchange="toggleGroupChecks(this)"> SELECT GROUP</label></header>
      <div class="report-table-wrap"><table class="lt report-screen-table"><thead><tr>
        <th></th><th>Date</th><th>Client</th><th>Type</th><th>Stage</th><th>Trademark Number</th><th>Class</th><th>Details</th><th>Due</th><th>Received</th>
      </tr></thead><tbody>`;
    groups[k].forEach(e => { html += reportRowHTML(e); });
    html += '</tbody></table></div></section>';
  });
  if (!Object.keys(groups).length) html = '<div class="report-empty-state"><span>—</span><h2>NO RECORDS MATCH THESE FILTERS</h2><p>Adjust the filters or choose another date range.</p></div>';
  wrap.innerHTML = html;
  toast(list.length + ' row(s)');
};

function reportRowHTML(e) {
  const code = e.clients?.client_code || '—';
  const tm = e.cases?.tm_no || e.cases?.application_name || '—';
  const badge = (typeof stageBadge === 'function') ? stageBadge(e.stage) : escPrint(e.stage || '—');
  const classNo = Number(e.cases?.class_no || 0);
  const classChip = classNo ? `<span class="entry-class-chip class-color-${(classNo - 1) % 6 + 1}">${classNo}</span>` : '—';
  const safeId = escPrint(e.id ?? '');
  const safeType = escPrint(e.entry_type || '');
  return `<tr class="${safeType}-row" data-id="${safeId}">
    <td><input type="checkbox" class="row-check" aria-label="Select ${clientDisplayText(code)} ${clientDisplayText(e.entry_date || '')} ${clientDisplayText(e.entry_type)}" value="${safeId}" onchange="toggleRow(this.value,this.checked)"></td>
    <td class="date-cell">${escPrint(e.entry_date || '')}</td>
    <td><strong>${clientDisplayText(code)}</strong></td>
    <td>${safeType}</td>
    <td>${badge}</td>
    <td><strong>${clientDisplayText(tm)}</strong></td>
    <td>${classChip}</td>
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
  const hasChecks = checkedIds.size > 0;
  const list = hasChecks ? reportRows.filter(e => e.id != null && checkedIds.has(String(e.id))) : reportRows;
  if (!list.length) return toast('No rows selected for print/export');
  const scope = hasChecks
    ? `Selected report rows (${list.length})`
    : `Current report results (${list.length})`;
  printEntriesA4(list, 'Ledger_Selected_A4', scope);
}

function printReportA4() {
  const list = Array.isArray(window._reportRows) ? window._reportRows : [];
  if (!list.length) return toast('Run report first');
  printEntriesA4(list, 'Ledger_Report_A4', `Current report results (${list.length})`);
}

function printEntriesA4(list, title, scopeLabel) {
  const safeList = (list || []).filter(e => !e.voided_at);
  if (!safeList.length) return toast('No active rows selected to print');
  const grandDue = safeList.reduce((s, e) => s + Number(e.amount_due || 0), 0);
  const grandRec = safeList.reduce((s, e) => s + Number(e.amount_received || 0), 0);
  const grandNet = grandDue - grandRec;
  const dateRange = describeDateRange(safeList);

  const byClient = {};
  safeList.forEach(e => {
    const ck = (e.clients?.client_code || '—') + ' — ' + (e.clients?.client_name || 'Unnamed');
    if (!byClient[ck]) byClient[ck] = {};
    const tk = e.cases?.tm_no || e.cases?.application_name || e.cases?.folder_no || 'General';
    if (!byClient[ck][tk]) byClient[ck][tk] = [];
    byClient[ck][tk].push(e);
  });

  let body = `<div class="ack-sheet print-document">${brandPrintHeader('LEDGER REPORT')}
    <div class="print-meta" style="margin:0 0 8px;padding:6px 8px;border:1px solid #D1D5DB;">
      <strong>Selection Scope:</strong> ${escPrint(scopeLabel || ('Selected rows (' + safeList.length + ')'))} · <strong>Date Range:</strong> ${escPrint(dateRange)} · <em>Subset totals reflect only the entries listed below.</em>
    </div>
    <div class="print-report-bar">
      <span>Entries: <strong>${safeList.length}</strong></span>
      <span>Charged (Shown): <strong>PKR ${fmt(grandDue)}</strong></span>
      <span>Received (Shown): <strong>PKR ${fmt(grandRec)}</strong></span>
      <span>Net Movement (Shown): <strong>PKR ${fmt(grandNet)}</strong></span>
    </div>`;

  Object.keys(byClient).sort().forEach(ck => {
    const clientEntries = Object.values(byClient[ck]).flat();
    const clientDue = clientEntries.reduce((s, e) => s + Number(e.amount_due || 0), 0);
    const clientRec = clientEntries.reduce((s, e) => s + Number(e.amount_received || 0), 0);
    body += `<div class="print-group">
      <div class="print-client-heading">
        <div><div class="print-group-title">CLIENT</div><div class="print-big-sub">${escPrint(ck)}</div></div>
        <div class="print-meta">Charged: <strong>PKR ${fmt(clientDue)}</strong> · Received: <strong>PKR ${fmt(clientRec)}</strong> · Net: <strong>PKR ${fmt(clientDue - clientRec)}</strong></div>
      </div>`;
    Object.keys(byClient[ck]).sort().forEach(tk => {
      const rows = byClient[ck][tk].slice().sort((a, b) => String(a.entry_date || '').localeCompare(String(b.entry_date || '')));
      const stages = [...new Set(rows.map(e => stageLabelP(e.stage)).filter(Boolean))];
      const tmDue = rows.reduce((s, e) => s + Number(e.amount_due || 0), 0);
      const tmRec = rows.reduce((s, e) => s + Number(e.amount_received || 0), 0);
      body += `<div class="print-case-bar">
          <span><strong>${tk === 'General' ? 'General / No TM' : 'Trademark No. ' + escPrint(tk)}</strong></span>
          <span>${stages.length ? escPrint(stages.join(', ')) : 'General'}</span>
        </div>
        <table class="print-table report-print-table"><thead><tr>
          <th>Date</th><th>Type</th><th>Stage</th><th>TM / Folder</th><th>Class</th><th>Application</th><th>Details</th><th class="amt">Due (PKR)</th><th class="amt">Received (PKR)</th>
        </tr></thead><tbody>`;
      rows.forEach(e => {
        body += `<tr>
          <td>${escPrint(e.entry_date || '')}</td>
          <td><span class="entry-kind ${escPrint(e.entry_type || '')}">${e.entry_type === 'receiving' ? 'RECEIVING' : 'CHARGE'}</span></td>
          <td>${escPrint(stageLabelP(e.stage))}</td>
          <td>${escPrint(e.cases?.tm_no || e.cases?.folder_no || '—')}</td>
          <td>${escPrint(e.cases?.class_no || '—')}</td>
          <td>${escPrint(e.cases?.application_name || '—')}</td>
          <td>${escPrint(e.details || '')}</td>
          <td class="amt">${e.amount_due ? fmt(e.amount_due) : '—'}</td>
          <td class="amt">${e.amount_received ? fmt(e.amount_received) : '—'}</td>
        </tr>`;
      });
      body += `</tbody><tfoot><tr class="print-subtotal-row">
        <td colspan="7" style="text-align:right;">Subtotal (${escPrint(tk)})</td>
        <td class="amt">${fmt(tmDue)}</td>
        <td class="amt">${fmt(tmRec)}</td>
      </tr></tfoot></table>`;
    });
    body += '</div>';
  });
  if (!safeList.length) body += '<div class="print-meta" style="text-align:center;padding:16px 0;">No active rows to print</div>';
  body += brandPrintFooter() + '</div>';

  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = body;
  triggerSafePrint(area, title || 'Ledger_A4');
}

console.log('Brandex minimal monochrome print system loaded.');

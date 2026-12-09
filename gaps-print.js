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
      '<img src="assets/brandex-logo-15.png" alt="Brandex logo" class="print-brand-logo">' +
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
  setTimeout(function () {
    try {
      window.print();
    } catch (err) {
      toast('PRINT DIALOG FAILED: ' + (err && err.message ? err.message : 'Unable to print'));
    } finally {
      setTimeout(cleanup, 1200);
    }
  }, 150);
}

function printAck(entryId) {
  const entry = mem.entries.find(e => e.id === entryId);
  if (!entry) return toast('Entry not found');
  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = buildAckHTML(entry, 'OFFICE COPY') + buildAckHTML(entry, 'CLIENT COPY');
  triggerSafePrint(area, 'Ack_' + (entry.receipt_no || String(entryId).slice(0, 8)) + '_A4');
}

function printLedgerA4() {
  if (!currentClientId) return toast('Open a client ledger first');
  const c = mem.clients.find(x => x.id === currentClientId) || {};
  let rows = window._ledgerRows || mem.entries.filter(e => e.client_id === currentClientId);
  const caseId = document.getElementById('ledgerCaseFilter')?.value;
  if (caseId) rows = rows.filter(e => e.cases?.id === caseId);
  rows = (typeof activeEntries === 'function') ? activeEntries(rows) : rows.filter(e => !e.voided_at);
  const series = c.series?.code || (mem.series || []).find(s => s.id === c.series_id)?.code || '';

  const totalDue = rows.reduce((s, e) => s + Number(e.amount_due || 0), 0);
  const totalRec = rows.reduce((s, e) => s + Number(e.amount_received || 0), 0);
  const opening = Number(c.header_balance || 0);
  const netBalance = opening + totalDue - totalRec;

  const byTm = {};
  rows.forEach(e => {
    const key = e.cases?.tm_no || e.cases?.application_name || e.cases?.folder_no || 'General / No TM';
    if (!byTm[key]) byTm[key] = [];
    byTm[key].push(e);
  });

  let body = `<div class="ack-sheet print-document">${brandPrintHeader('CLIENT LEDGER STATEMENT')}
    <div class="print-summary-grid">
      <div class="print-summary-client">
        <div class="print-group-title">CLIENT ACCOUNT</div>
        <div class="print-big">${escPrint((series ? series + ' · ' : '') + (c.client_code || '—'))}</div>
        <div class="print-big-sub">${escPrint(c.client_name || '—')}</div>
        <div class="print-meta">Phone: ${escPrint(c.phone || '—')} · Email: ${escPrint(c.email || '—')} · City: ${escPrint(c.city || '—')}${c.postal_address ? '<br>Address: ' + escPrint(c.postal_address) : ''}</div>
      </div>
      <div class="print-summary-totals">
        <div class="print-total-row"><span>Opening Balance</span><strong>PKR ${fmt(opening)}</strong></div>
        <div class="print-total-row"><span>Total Charged</span><strong>PKR ${fmt(totalDue)}</strong></div>
        <div class="print-total-row"><span>Total Received</span><strong>PKR ${fmt(totalRec)}</strong></div>
        <div class="print-total-row net"><span>Net Balance</span><strong>PKR ${fmt(netBalance)}</strong></div>
      </div>
    </div>`;

  Object.keys(byTm).sort().forEach(tmKey => {
    const list = byTm[tmKey].slice().sort((a, b) => String(a.entry_date || '').localeCompare(String(b.entry_date || '')));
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
  if (!rows.length) body += '<div class="print-meta" style="text-align:center;padding:16px 0;">No active entries</div>';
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
  const safeId = escPrint(e.id || '');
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

function printSelectedA4() {
  let list = window._reportRows || mem.entries;
  if (selectedRows.size) list = list.filter(e => selectedRows.has(e.id));
  if (!list.length) return toast('Select rows or run report first');
  printEntriesA4(list, 'Ledger_Selected_A4');
}

function printReportA4() {
  const list = window._reportRows || [];
  if (!list.length) return toast('Run report first');
  printEntriesA4(list, 'Ledger_Report_A4');
}

function printEntriesA4(list, title) {
  const safeList = (list || []).filter(e => !e.voided_at);
  const grandDue = safeList.reduce((s, e) => s + Number(e.amount_due || 0), 0);
  const grandRec = safeList.reduce((s, e) => s + Number(e.amount_received || 0), 0);
  const grandNet = grandDue - grandRec;

  const byClient = {};
  safeList.forEach(e => {
    const ck = (e.clients?.client_code || '—') + ' — ' + (e.clients?.client_name || 'Unnamed');
    if (!byClient[ck]) byClient[ck] = {};
    const tk = e.cases?.tm_no || e.cases?.application_name || e.cases?.folder_no || 'General';
    if (!byClient[ck][tk]) byClient[ck][tk] = [];
    byClient[ck][tk].push(e);
  });

  let body = `<div class="ack-sheet print-document">${brandPrintHeader('LEDGER REPORT')}
    <div class="print-report-bar">
      <span>Entries: <strong>${safeList.length}</strong></span>
      <span>Total Charged: <strong>PKR ${fmt(grandDue)}</strong></span>
      <span>Total Received: <strong>PKR ${fmt(grandRec)}</strong></span>
      <span>Net Balance: <strong>PKR ${fmt(grandNet)}</strong></span>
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

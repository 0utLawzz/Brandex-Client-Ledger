// Brandex brand-patch v6 — edit client, TM rules, forward stages, small logo print
(function () {
  var A = window.BRANDEX_ASSETS || {};
  var STAGE_ORDER = { S1: 1, S2: 2, S3: 3, S4: 4 };

  function applyChrome() {
    var link = document.querySelector('link[rel="icon"]');
    if (link) link.href = A.favicon || 'assets/brandex-mark-12-source.png';
    var brand = document.querySelector('.nb-brand');
    if (brand && !brand.querySelector('.nb-logo')) {
      var img = document.createElement('img');
      img.className = 'nb-logo'; img.alt = 'Brandex'; img.width = 40; img.height = 40;
      img.src = A.appIcon || 'assets/brandex-mark-12-source.png';
      brand.insertBefore(img, brand.firstChild);
    }
  }

  if (typeof loadDashboard === 'function') {
    var _ld = loadDashboard;
    loadDashboard = async function () {
      await _ld();
      var tbody = document.getElementById('recentTableBody') || document.querySelector('#recentTable tbody');
      if (!tbody || !window.mem) return;
      var rows = (mem.entries || []).slice(0, 10);
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty">No entries yet</td></tr>';
        return;
      }
      tbody.innerHTML = rows.map(function (e) {
        var code = clientDisplayText((e.clients && e.clients.client_code) || '—');
        var tm = clientDisplayText((e.cases && (e.cases.tm_no || e.cases.application_name)) || e.details || '—');
        var voidMark = e.voided_at ? ' · VOID' : '';
        var stageHtml = (typeof stageBadge === 'function') ? stageBadge(e.stage) : clientDisplayText(e.stage || '—');
        return '<tr class="' + clientDisplayText(e.entry_type) + '-row" style="' + (e.voided_at ? 'opacity:.45' : '') + '">' +
          '<td class="date-cell">' + clientDisplayText(e.entry_date || '') + '</td><td><strong>' + code + '</strong></td>' +
          '<td>' + clientDisplayText(e.entry_type) + voidMark + '</td><td>' + stageHtml + '</td><td><strong>' + tm + '</strong></td>' +
          '<td class="amt-due">' + (e.amount_due ? fmt(e.amount_due) : '') + '</td>' +
          '<td class="amt-rec">' + (e.amount_received ? fmt(e.amount_received) : '') + '</td></tr>';
      }).join('');
    };
  }

  window._editClientId = null;
  openClientModal = function (clientId) {
    window._editClientId = clientId || null;
    var title = document.querySelector('#modalClient .mt');
    if (title) title.textContent = clientId ? 'EDIT CLIENT' : 'NEW CLIENT';
    if (clientId) {
      var c = (mem.clients || []).find(function (x) { return x.id === clientId; });
      if (!c) return toast('Client not found');
      document.getElementById('cCode').value = c.client_code || '';
      document.getElementById('cName').value = c.client_name || '';
      document.getElementById('cCity').value = c.city || '';
      if (document.getElementById('cEmail')) document.getElementById('cEmail').value = c.email || '';
      if (document.getElementById('cPhone')) document.getElementById('cPhone').value = c.phone || '';
      if (document.getElementById('cPostalAddress')) document.getElementById('cPostalAddress').value = c.postal_address || '';
      document.getElementById('cHeader').value = c.header_balance || 0;
      if (c.series_id && document.getElementById('cSeries')) document.getElementById('cSeries').value = c.series_id;
      var rates = (mem.rates && mem.rates[c.id]) || {};
      ['S1','S2','S3','S4'].forEach(function (st) {
        var el = document.getElementById('r' + st);
        if (el) el.value = rates[st] != null ? rates[st] : 0;
      });
    } else {
      ['cCode','cName','cCity','cEmail','cPhone','cPostalAddress'].forEach(function (id) {
        var el = document.getElementById(id); if (el) el.value = '';
      });
      document.getElementById('cHeader').value = '0';
      ['rS1','rS2','rS3','rS4'].forEach(function (id) {
        var el = document.getElementById(id); if (el) el.value = '0';
      });
    }
    openModal('modalClient');
  };

  saveClient = async function () {
    var code = document.getElementById('cCode').value.trim();
    if (!code) return toast('Client code required');
    if (!sb) return toast('Supabase required');
    var emailVal = (document.getElementById('cEmail') && document.getElementById('cEmail').value.trim()) || '';
    if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      return toast('Enter a valid client email address');
    }
    var headerBal = Number(document.getElementById('cHeader').value);
    if (!Number.isFinite(headerBal)) return toast('Enter a valid opening balance');
    var payload = {
      series_id: document.getElementById('cSeries').value || null,
      client_code: code,
      client_name: document.getElementById('cName').value.trim(),
      city: document.getElementById('cCity').value.trim(),
      email: emailVal || null,
      phone: (document.getElementById('cPhone') && document.getElementById('cPhone').value.trim()) || null,
      postal_address: (document.getElementById('cPostalAddress') && document.getElementById('cPostalAddress').value.trim()) || null,
      header_balance: headerBal || 0
    };
    var rates = {
      S1: Math.max(0, Number(document.getElementById('rS1').value) || 0),
      S2: Math.max(0, Number(document.getElementById('rS2').value) || 0),
      S3: Math.max(0, Number(document.getElementById('rS3').value) || 0),
      S4: Math.max(0, Number(document.getElementById('rS4').value) || 0)
    };
    try {
      var data, error;
      if (window._editClientId) {
        var res = await sb.from('clients').update(payload).eq('id', window._editClientId).select().single();
        data = res.data; error = res.error;
        if (error && (String(error.message).includes('email') || String(error.message).includes('phone') || String(error.message).includes('postal_address'))) {
          if (String(error.message).includes('postal_address')) delete payload.postal_address;
          if (String(error.message).includes('email') || String(error.message).includes('phone')) { delete payload.email; delete payload.phone; }
          res = await sb.from('clients').update(payload).eq('id', window._editClientId).select().single();
          data = res.data; error = res.error;
        }
      } else {
        var res2 = await sb.from('clients').insert(payload).select().single();
        data = res2.data; error = res2.error;
        if (error && (String(error.message).includes('email') || String(error.message).includes('phone') || String(error.message).includes('postal_address'))) {
          if (String(error.message).includes('postal_address')) delete payload.postal_address;
          if (String(error.message).includes('email') || String(error.message).includes('phone')) { delete payload.email; delete payload.phone; }
          res2 = await sb.from('clients').insert(payload).select().single();
          data = res2.data; error = res2.error;
        }
      }
      if (error) return toast(error.message);
      var rateRows = Object.keys(rates).map(function (stage) {
        return { client_id: data.id, stage: stage, amount: rates[stage] };
      });
      var rateSave = await sb.from('client_stage_rates').upsert(rateRows, { onConflict: 'client_id,stage' });
      if (rateSave.error) return toast('CLIENT SAVED, BUT STAGE RATES FAILED: ' + rateSave.error.message);
      toast(!('postal_address' in payload) && document.getElementById('cPostalAddress').value.trim()
        ? 'CLIENT SAVED. POSTAL ADDRESS NEEDS THE DATABASE MIGRATION.'
        : (window._editClientId ? 'Client updated' : 'Client saved'));
      window._editClientId = null;
      closeModal('modalClient');
      await loadClients();
      if (typeof renderClients === 'function') renderClients();
      loadDashboard();
    } catch (err) {
      toast('Could not save client: ' + (err && err.message ? err.message : 'Network error'));
    }
  };

  if (typeof renderClients === 'function') {
    var _rc = renderClients;
    renderClients = function () {
      _rc();
      var grid = document.getElementById('clientsGrid');
      if (!grid) return;
      grid.querySelectorAll('.client-card').forEach(function (card) {
        var onclick = card.getAttribute('onclick') || '';
        var m = onclick.match(/openClientLedger\('([^']+)'\)/);
        if (!m) return;
        var id = m[1];
        var client = (mem.clients || []).find(function (item) { return item.id === id; });
        var footer = card.querySelector('.cc-footer') || card;
        var code = (card.querySelector('.cc-no') || card.querySelector('.cc-code') || {}).textContent || '';
        if (!card.querySelector('.cc-edit')) {
          var edit = document.createElement('button');
          edit.className = 'btn sm cc-edit';
          edit.dataset.compactIcon = '✎';
          edit.textContent = 'Edit';
          edit.setAttribute('aria-label', 'Edit client ' + code);
          edit.onclick = function (ev) { ev.stopPropagation(); openClientModal(id); };
          footer.appendChild(edit);
        }
        if (!client || !card.querySelector('.cc-delete,.cc-restore')) {
          var status = document.createElement('button');
          var isInactive = client && client.is_active === false;
          status.className = 'btn sm ' + (isInactive ? 'cc-restore' : 'cc-delete');
          status.textContent = isInactive ? 'Restore' : 'Delete';
          status.dataset.compactIcon = isInactive ? '↶' : '×';
          status.setAttribute('aria-label', (isInactive ? 'Restore client ' : 'Delete client ') + code);
          status.onclick = function (ev) { ev.stopPropagation(); setClientActive(id, isInactive); };
          footer.appendChild(status);
        }
      });
    };
  }

  window.setClientActive = async function (clientId, restore) {
    var client = (mem.clients || []).find(function (item) { return item.id === clientId; });
    if (!client) return toast('CLIENT NOT FOUND');
    if (!sb) return toast('SUPABASE REQUIRED');
    var message = restore
      ? 'RESTORE ' + (client.client_code || 'THIS CLIENT') + ' TO ACTIVE CLIENTS?'
      : 'DELETE ' + (client.client_code || 'THIS CLIENT') + ' FROM THE ACTIVE LIST? ITS CASES, CHARGES, RECEIPTS AND HISTORY WILL BE PRESERVED AND CAN BE RESTORED.';
    if (!window.confirm(message)) return;
    try {
      var result = await sb.from('clients').update({ is_active: !!restore }).eq('id', clientId);
      if (result.error) return toast(result.error.message.toUpperCase());
      await loadClients();
      renderClients();
      await loadDashboard();
      toast(restore ? 'CLIENT RESTORED' : 'CLIENT DELETED · HISTORY PRESERVED');
    } catch (err) {
      toast('CLIENT STATUS UPDATE FAILED: ' + (err && err.message ? err.message : 'NETWORK ERROR'));
    }
  };

  openClientLedger = async function (clientId) {
    currentClientId = clientId;
    currentViewMode = false;
    var c = (mem.clients || []).find(function (x) { return x.id === clientId; });
    if (!c) { toast('Client not found'); return; }
    var due = 0, rec = 0;
    var rows = (mem.entries || []).filter(function (e) { return e.client_id === clientId; });
    var active = typeof activeEntries === 'function' ? activeEntries(rows) : rows;
    active.forEach(function (e) {
      due += Number(e.amount_due || 0);
      rec += Number(e.amount_received || 0);
    });
    var bal = Number(c.header_balance || 0) + due - rec;
    var title = document.getElementById('ledgerTitle');
    var seriesRow = c.series || (mem.series || []).find(function (item) { return item.id === c.series_id; }) || {};
    var seriesCode = String(seriesRow.code || '').trim();
    var clientCode = String(c.client_code || '').trim();
    var upperCode = clientCode.toUpperCase();
    var upperSeries = seriesCode.toUpperCase();
    var codeAlreadyPrefixed = upperSeries && (upperCode.indexOf(upperSeries + '-') === 0 || upperCode.indexOf(upperSeries + ' ') === 0 || upperCode === upperSeries);
    var displayCode = codeAlreadyPrefixed ? clientCode : [seriesCode, clientCode].filter(Boolean).join(' · ');
    if (title) title.textContent = displayCode || 'CLIENT';
    var sub = document.getElementById('ledgerSub');
    if (sub) {
      sub.innerHTML = '<div class="ledger-profile"><div class="ledger-profile-copy"><h2 class="ledger-client-name">' + clientDisplayText(c.client_name || 'Unnamed client') + '</h2>' +
        '<dl class="ledger-contact"><div><dt>City</dt><dd>' + clientDisplayText(c.city || 'Not provided') + '</dd></div>' +
        '<div><dt>Phone</dt><dd>' + clientDisplayText(c.phone || 'Not provided') + '</dd></div>' +
        '<div><dt>Email</dt><dd>' + clientDisplayText(c.email || 'Not provided') + '</dd></div>' +
        '<div class="postal-address"><dt>Mailing / Postal Address</dt><dd>' + clientDisplayText(c.postal_address || 'Not provided') + '</dd></div></dl></div>' +
        '<div class="ledger-balance ' + (bal > 0 ? 'neg' : 'pos') + '"><span>' + (bal > 0 ? 'Outstanding balance' : bal < 0 ? 'Credit balance' : 'Settled balance') + '</span><div><small>PKR</small><strong>' + fmt(bal) + '</strong></div><p>Opening + charges − received</p></div></div>' +
        '<dl class="ledger-summary"><div><dt>Opening balance</dt><dd><small>PKR</small> ' + fmt(c.header_balance || 0) + '</dd></div>' +
        '<div><dt>Total charged</dt><dd><small>PKR</small> ' + fmt(due) + '</dd></div>' +
        '<div><dt>Total received</dt><dd><small>PKR</small> ' + fmt(rec) + '</dd></div><div><dt>Active entries</dt><dd>' + active.length + '</dd></div></dl>';
    }
    var so = document.getElementById('stageOutstanding');
    if (so) { so.style.display = 'none'; so.innerHTML = ''; }
    var sel = document.getElementById('ledgerCaseFilter');
    if (sel) {
      var cases = {};
      rows.forEach(function (e) {
        if (e.cases && e.cases.id) cases[e.cases.id] = e.cases.tm_no || e.cases.application_name || e.cases.folder_no || String(e.cases.id).slice(0, 8);
      });
      sel.innerHTML = '<option value="">All cases / TM</option>' + Object.keys(cases).map(function (k) {
        return '<option value="' + clientDisplayText(k) + '">' + clientDisplayText(cases[k]) + '</option>';
      }).join('');
    }
    window._ledgerRows = rows;
    if (typeof renderClientEntries === 'function') renderClientEntries(rows);
    showPage('ledger');
  };

  if (typeof renderClientEntries === 'function') {
    var _rce = renderClientEntries;
    renderClientEntries = function (rows) {
      _rce(rows);
      var tbody = document.querySelector('#clientLedgerTable tbody');
      if (!tbody) return;
      tbody.querySelectorAll('td.folder-no').forEach(function (td) {
        td.innerHTML = '<strong>' + td.textContent + '</strong>';
      });
      tbody.querySelectorAll('td.amt-due, td.amt-rec').forEach(function (td) {
        if (td.textContent.trim()) td.innerHTML = '<strong>' + td.textContent + '</strong>';
      });
    };
  }

  // The transactional RPCs validate exact case/client, stage and payment allocation.
  // Do not use the legacy global maybeSingle(TM) checks: duplicate legacy TMs exist.


  toggleCurrentView = function () {
    currentViewMode = !currentViewMode;
    toast(currentViewMode ? 'Current view: last 6 entries' : 'Full ledger');
    if (currentClientId) openClientLedger(currentClientId);
  };
  window.printCurrentView = function () {
    if (!currentClientId) return toast('Open a client ledger first');
    var rows = window._visibleLedgerRows || window._ledgerRows || (mem.entries || []).filter(function (e) { return e.client_id === currentClientId; });
    if (typeof activeEntries === 'function') rows = activeEntries(rows);
    rows = rows.slice().sort(function (a, b) {
      return String(b.entry_date || '').localeCompare(String(a.entry_date || '')) ||
        String(b.created_at || '').localeCompare(String(a.created_at || '')) ||
        String(b.id || '').localeCompare(String(a.id || ''));
    }).slice(0, 6);
    if (!rows.length) return toast('No active rows in current view to print');
    if (typeof printLedgerA4 === 'function') {
      printLedgerA4(rows, { scopeLabel: 'Current view (latest ' + rows.length + ' active entries)' });
    }
  };

  function wirePrintCurrent() {
    var btn = document.querySelector('button[onclick="toggleCurrentView()"]');
    if (btn && !document.getElementById('btnPrintCurrent')) {
      var p = document.createElement('button');
      p.id = 'btnPrintCurrent';
      p.className = 'btn ok';
      p.textContent = 'Print Current';
      p.onclick = function () { window.printCurrentView(); };
      btn.parentNode.insertBefore(p, btn.nextSibling);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { applyChrome(); wirePrintCurrent(); });
  else { applyChrome(); wirePrintCurrent(); }
  setTimeout(wirePrintCurrent, 600);

  // Print CSS — minimal monochrome, white backgrounds, toner-friendly
  (function () {
    var old = document.getElementById('bx-print-fix');
    if (old) old.remove();
    var s = document.createElement('style');
    s.id = 'bx-print-fix';
    var INK = '#111827';
    var MUTED = '#4B5563';
    var RULE = '#D1D5DB';
    s.textContent =
      '@media print{' +
      '.navbar,.tb,.lh-actions,.no-print,.ni,.nb-stats,.nb-nav,.main,.page,.mo,.toast,.workspace-footer{display:none!important;}' +
      'html,body{background:#fff!important;margin:0;color:' + INK + '!important;}' +
      '#printArea{display:block!important;visibility:visible!important;position:static!important;width:100%!important;background:#fff!important;color:' + INK + '!important;}' +
      '#printArea table{display:table!important;width:100%!important;border-collapse:collapse!important;}' +
      '#printArea thead{display:table-header-group!important;}' +
      '#printArea tbody{display:table-row-group!important;}' +
      '#printArea tfoot{display:table-footer-group!important;}' +
      '#printArea tr{display:table-row!important;}' +
      '#printArea th,#printArea td{display:table-cell!important;background:#fff!important;color:' + INK + '!important;}' +
      '#printArea img{display:inline-block!important;}' +
      '#printArea .ack-head,#printArea .print-head,#printArea .ack-row,#printArea .print-flex,#printArea .print-signs,#printArea .print-head-row,#printArea .print-brand-header,#printArea .print-brand-footer,#printArea .print-case-bar,#printArea .print-client-heading,#printArea .print-report-bar,#printArea .print-total-row{display:flex!important;}' +
      '#printArea .print-summary-grid{display:grid!important;}' +
      '.ack-page{page-break-after:always;}.ack-page:last-child{page-break-after:auto;}' +
      '}' +
      '#printArea{display:none;}' +
      '.ack-sheet{background:#fff!important;border:1px solid #9CA3AF!important;color:' + INK + '!important;box-shadow:none!important;padding:8mm!important;max-width:none!important;font-family:Arial,sans-serif!important;}' +
      '.print-brand-header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:8px;margin-bottom:12px;border-bottom:1.5px solid ' + INK + ';}' +
      '.print-brand-logo{width:34px;height:34px;border-radius:4px;border:1px solid ' + RULE + ';object-fit:contain;filter:grayscale(100%);flex-shrink:0;}' +
      '.print-group{margin:10px 0;padding:8px 0;border-bottom:1px solid ' + RULE + ';}' +
      '.print-group-title{font-family:Arial,sans-serif;font-size:8pt;letter-spacing:.8px;text-transform:uppercase;color:' + MUTED + ';margin-bottom:4px;font-weight:700;}' +
      '.print-big{font-family:Arial,sans-serif;font-size:15pt;font-weight:700;color:' + INK + ';line-height:1.15;}' +
      '.print-big-sub{font-size:11pt;font-weight:700;color:' + INK + ';margin-top:2px;}' +
      '.print-meta{font-family:Arial,sans-serif;font-size:8.5pt;color:' + MUTED + ';margin-top:4px;line-height:1.4;}' +
      '.print-pills{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;}' +
      '.print-pill{display:inline-block;padding:2px 6px;border:1px solid #9CA3AF;font-family:Arial,sans-serif;font-size:8pt;font-weight:700;background:#fff!important;color:' + INK + '!important;}' +
      '.print-pill.tm{background:#fff!important;border-color:' + INK + ';color:' + INK + '!important;}' +
      '.print-pill.muted{opacity:.7;}' +
      '.ack-copy-bar{text-align:right;margin-bottom:8px;}' +
      '.ack-copy{background:#fff!important;color:' + INK + '!important;border:1px solid ' + INK + ';padding:2px 8px;font-family:Arial,sans-serif;font-size:8pt;font-weight:700;}' +
      '.ack-row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #E5E7EB;font-size:9.5pt;color:' + INK + ';}' +
      '.ack-row.total{font-weight:700;font-size:11.5pt;border-bottom:none;margin-top:6px;border-top:1.5px solid ' + INK + ';padding-top:8px;color:' + INK + ';}' +
      '.print-signs{margin-top:24px;display:flex;justify-content:space-between;font-family:Arial,sans-serif;font-size:8.5pt;color:' + MUTED + ';}' +
      '.print-table{width:100%;border-collapse:collapse;font-size:8.5pt;color:' + INK + ';font-variant-numeric:tabular-nums;}' +
      '.print-table th{background:#fff!important;color:' + INK + '!important;padding:6px 5px;text-align:left;font-family:Arial,sans-serif;font-size:7.5pt;font-weight:700;text-transform:uppercase;border-top:1.5px solid ' + INK + ';border-bottom:1.5px solid ' + INK + ';border-left:0;border-right:0;}' +
      '.print-table td{padding:5px;border-bottom:1px solid #E5E7EB;border-left:0;border-right:0;vertical-align:top;color:' + INK + ';background:#fff!important;}' +
      '.print-table .amt{text-align:right;font-family:Arial,sans-serif;font-weight:700;white-space:nowrap;}' +
      '.cc-edit{font-size:10px!important;}';
    document.head.appendChild(s);
  })();

  function uppercaseEditableText(root) {
    var fields = root.querySelectorAll('input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], textarea');
    fields.forEach(function (field) {
      if (field.id === 'authEmail' || field.id === 'authPassword' || field.hasAttribute('data-preserve-case')) return;
      field.value = field.value.toUpperCase();
    });
  }

  document.addEventListener('input', function (event) {
    var field = event.target;
    if (field && (field.id === 'authEmail' || field.id === 'authPassword' || field.hasAttribute('data-preserve-case'))) return;
    if (field && field.matches && field.matches('input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], textarea')) {
      var start = field.selectionStart;
      var end = field.selectionEnd;
      field.value = field.value.toUpperCase();
      if (typeof start === 'number' && typeof end === 'number') field.setSelectionRange(start, end);
    }
  }, true);

  ['saveClient', 'saveCharge', 'saveReceiving', 'saveEditCase'].forEach(function (name) {
    var original = window[name];
    if (typeof original !== 'function') return;
    window[name] = async function () {
      uppercaseEditableText(document);
      return original.apply(this, arguments);
    };
  });

  function renderMonthlyChart() {
    var chart = document.getElementById('monthlyChart');
    if (!chart) return;

    var months = [];
    var now = new Date();
    for (var offset = 5; offset >= 0; offset -= 1) {
      var month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      var key = month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
      months.push({
        key: key,
        label: month.toLocaleDateString('en', { month: 'short' }).toUpperCase(),
        charges: 0,
        receivings: 0
      });
    }

    var totalsByMonth = {};
    months.forEach(function (month) { totalsByMonth[month.key] = month; });
    var rows = typeof activeEntries === 'function' ? activeEntries(mem.entries || []) : (mem.entries || []);
    rows.forEach(function (entry) {
      var monthKey = String(entry.entry_date || '').slice(0, 7);
      var month = totalsByMonth[monthKey];
      if (!month) return;
      if (entry.entry_type === 'charge') month.charges += Number(entry.amount_due || 0);
      if (entry.entry_type === 'receiving') month.receivings += Number(entry.amount_received || 0);
    });

    var max = Math.max.apply(null, months.map(function (month) {
      return Math.max(month.charges, month.receivings);
    }));
    var scale = max > 0 ? max : 1;
    var format = function (value) { return 'PKR ' + fmt(value); };
    chart.innerHTML = months.map(function (month) {
      var chargeHeight = month.charges ? Math.max(3, month.charges / scale * 100) : 0;
      var receivingHeight = month.receivings ? Math.max(3, month.receivings / scale * 100) : 0;
      var description = month.label + ': CHARGES ' + format(month.charges) + ', RECEIVINGS ' + format(month.receivings);
      return '<div class="chart-month" title="' + description + '">' +
        '<div class="chart-bars" aria-hidden="true">' +
        '<span class="chart-bar charge" style="height:' + chargeHeight + '%"></span>' +
        '<span class="chart-bar receiving" style="height:' + receivingHeight + '%"></span>' +
        '</div><span>' + month.label + '</span></div>';
    }).join('');
    chart.setAttribute('aria-label', 'MONTHLY CHARGES AND RECEIVINGS. ' +
      months.map(function (month) {
        return month.label + ': CHARGES ' + format(month.charges) + ', RECEIVINGS ' + format(month.receivings);
      }).join('. '));
  }

  if (typeof loadDashboard === 'function') {
    var loadDashboardWithChart = loadDashboard;
    var inflightDashboard = null;
    loadDashboard = async function () {
      if (inflightDashboard) return inflightDashboard;
      inflightDashboard = (async function () {
        await loadDashboardWithChart();
        var recentBody = document.getElementById('recentTableBody') || document.querySelector('#recentTable tbody');
        if (recentBody) {
          while (recentBody.rows.length > 10) recentBody.deleteRow(10);
        }
        var today = new Date().toISOString().slice(0, 10);
        var todayCount = (mem.entries || []).filter(function (entry) {
          return !entry.voided_at && entry.entry_date === today;
        }).length;
        var todayStat = document.getElementById('statToday');
        if (todayStat) todayStat.textContent = String(todayCount);
        renderMonthlyChart();
      })().finally(function () {
        inflightDashboard = null;
      });
      return inflightDashboard;
    };
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
    });
  }

  var stageCacheEntries = null;
  var stageRowsByCase = {};
  function caseStageTotals(caseId) {
    var stages = ['S1', 'S2', 'S3', 'S4'];
    if (stageCacheEntries !== mem.entries) {
      stageCacheEntries = mem.entries;
      stageRowsByCase = {};
      (mem.entries || []).forEach(function (entry) {
        if (!entry.case_id) return;
        if (!stageRowsByCase[entry.case_id]) {
          stageRowsByCase[entry.case_id] = { charges: [], receipts: [], caseRow: null };
        }
        var group = stageRowsByCase[entry.case_id];
        if (entry.entry_type === 'charge' && !entry.voided_at) group.charges.push(entry);
        if (entry.entry_type === 'receiving' && !entry.voided_at) group.receipts.push(entry);
        if (entry.cases) group.caseRow = entry.cases;
      });
    }
    var group = stageRowsByCase[caseId] || { charges: [], receipts: [], caseRow: null };
    var charges = group.charges;
    var receipts = group.receipts;
    var caseRow = group.caseRow;
    var statusByStage = {};
    var generalPool = receipts.reduce(function (sum, entry) {
      return sum + (!entry.stage && !entry.linked_entry_id ? Number(entry.amount_received || 0) : 0);
    }, 0);

    stages.forEach(function (stage) {
      var due = charges.reduce(function (sum, entry) {
        return sum + (entry.stage === stage ? Number(entry.amount_due || 0) : 0);
      }, 0);
      var hasCharge = charges.some(function (entry) { return entry.stage === stage; });
      var direct = receipts.reduce(function (sum, entry) {
        if (entry.linked_entry_id) {
          var linkedCharge = charges.find(function (charge) { return charge.id === entry.linked_entry_id; });
          return sum + (linkedCharge && linkedCharge.stage === stage ? Number(entry.amount_received || 0) : 0);
        }
        return sum + (entry.stage === stage ? Number(entry.amount_received || 0) : 0);
      }, 0);
      var generalApplied = Math.min(generalPool, Math.max(due - direct, 0));
      generalPool = Math.max(generalPool - generalApplied, 0);
      statusByStage[stage] = {
        due: due,
        received: direct + generalApplied,
        outstanding: Math.max(due - direct - generalApplied, 0),
        charged: hasCharge,
        paid: hasCharge && (due === 0 || direct + generalApplied >= due)
      };
    });

    var standaloneReceipts = caseRow ? [] : receipts;
    return { stages: statusByStage, standaloneReceipts: standaloneReceipts };
  }

  function renderCaseList() {
    var body = document.getElementById('clientCaseTableBody');
    if (!body || !currentClientId) return;
    var rowsById = {};
    (mem.entries || []).filter(function (entry) {
      return entry.client_id === currentClientId && entry.cases && entry.cases.id;
    }).forEach(function (entry) {
      rowsById[entry.cases.id] = entry.cases;
    });
    (mem.cases || []).filter(function (caseRow) {
      return caseRow.client_id === currentClientId;
    }).forEach(function (caseRow) { rowsById[caseRow.id] = caseRow; });

    var query = (document.getElementById('caseSearch').value || '').trim().toUpperCase();
    var selectedStage = document.getElementById('caseStageFilter').value;
    var selectedStatus = document.getElementById('caseStatusFilter').value;
    var cases = Object.keys(rowsById).map(function (id) {
      var caseRow = rowsById[id];
      var totals = caseStageTotals(id);
      var searchable = [caseRow.tm_no, caseRow.folder_no, caseRow.application_name].join(' ').toUpperCase();
      var activeStages = Object.keys(totals.stages).filter(function (stage) {
        return totals.stages[stage].charged;
      });
      var isCleared = activeStages.length > 0 && activeStages.every(function (stage) {
        return totals.stages[stage].paid;
      });
      var hasOutstanding = activeStages.some(function (stage) {
        return !totals.stages[stage].paid;
      });
      var completed = activeStages.indexOf('S4') !== -1 && isCleared;
      return { item: caseRow, id: id, totals: totals, stages: activeStages, cleared: isCleared, completed: completed, hasOutstanding: hasOutstanding, searchable: searchable };
    }).filter(function (row) {
      if (query && row.searchable.indexOf(query) === -1) return false;
      if (selectedStage && row.stages.indexOf(selectedStage) === -1) return false;
      if (selectedStatus === 'CLEARED' && !row.cleared) return false;
      if (selectedStatus === 'OUTSTANDING' && !row.hasOutstanding) return false;
      return true;
    }).sort(function (a, b) {
      return String(a.item.tm_no || a.item.folder_no || '').localeCompare(String(b.item.tm_no || b.item.folder_no || ''));
    });

    body.innerHTML = cases.map(function (row) {
      var outstanding = Object.keys(row.totals.stages).reduce(function (sum, stage) {
        return sum + row.totals.stages[stage].outstanding;
      }, 0);
      var clearedCount = ['S1','S2','S3','S4'].filter(function(stage){return row.totals.stages[stage].paid;}).length;
      var progress = '<div class="case-stage-progress" role="img" aria-label="' + clearedCount + ' of 4 fee stages cleared; remaining stages may be due or not charged">' + ['S1','S2','S3','S4'].map(function(stage){ var st=row.totals.stages[stage]; var status=st.paid?'cleared':st.charged?'outstanding':'not-charged'; return '<span aria-hidden="true" class="fee-progress-segment '+status+'" title="'+stage+' '+(st.paid?'CLEARED':st.charged?'DUE':'NOT CHARGED')+'"></span>'; }).join('') + '</div>';
      var badges = '<div class="case-stage-summary">' + clearedCount + '/4 fee stages cleared</div>' + progress + '<div class="case-stage-grid">' + ['S1','S2','S3','S4'].map(function (stage) {
        var status = row.totals.stages[stage];
        var state = status.paid ? 'CLEARED' : status.charged ? 'DUE' : 'NOT CHARGED';
        var cls = status.paid ? 'cleared' : status.charged ? 'outstanding' : 'not-charged';
        return '<button type="button" class="case-status ' + cls + ' case-stage-link" data-case-stage="' + stage + '" data-case-id="' + escapeHTML(row.id) + '" title="Charged PKR ' + fmt(status.due) + ' · Received PKR ' + fmt(status.received) + ' · Outstanding PKR ' + fmt(status.outstanding) + '">' +
          stage + ' ' + state + '<small>PKR ' + fmt(status.outstanding) + ' due</small></button>';
      }).join('') + '</div>';
      var classNo = row.item.class_no ? Number(row.item.class_no) : null;
      var classChip = classNo ? '<span class="entry-class-chip class-color-' + ((classNo - 1) % 6 + 1) + '">' + classNo + '</span>' : '—';
      var completedLabel = row.completed ? '<span class="case-complete-label">ALL CHARGED FEES CLEARED</span><br>' : '';
      return '<tr data-case-id="' + escapeHTML(row.id) + '" class="' + (row.completed ? 'case-completed-row' : '') + '">' +
        '<td>' + completedLabel + '<strong>' + escapeHTML(row.item.tm_no || 'NO TRADEMARK NUMBER') + '</strong></td>' +
        '<td>' + escapeHTML(row.item.folder_no || '—') + '</td>' +
        '<td>' + escapeHTML(row.item.application_name || '—') + '</td>' +
        '<td>' + badges + '</td>' +
        '<td>' + classChip + '</td>' +
        '<td class="amt-due">' + fmt(outstanding) + '</td>' +
        '<td><button class="btn sm" data-compact-icon="↗" type="button" data-open-case="' + escapeHTML(row.id) + '" aria-label="View this case ledger">VIEW LEDGER</button><span class="case-link-note">CASE ONLY</span></td>' +
        '</tr>';
    }).join('');
    if (!cases.length) body.innerHTML = '<tr><td colspan="7" class="empty">NO CASES MATCH THESE FILTERS</td></tr>';
  }

  function renderStageOutstanding(rows) {
    var panel = document.getElementById('stageOutstanding');
    if (!panel) return;
    var caseId = document.getElementById('ledgerCaseFilter').value;
    var scoped = (rows || []).filter(function (entry) {
      return !caseId || (entry.cases && entry.cases.id === caseId);
    });
    var caseIds = {};
    if (caseId && (mem.cases || []).some(function(c){return c.id===caseId && c.client_id===currentClientId;})) caseIds[caseId]=true;
    scoped.forEach(function (entry) {
      if (entry.cases && entry.cases.id) caseIds[entry.cases.id] = true;
    });
    panel.style.display = 'grid';
    panel.innerHTML = ['S1', 'S2', 'S3', 'S4'].map(function (stage) {
      var due = 0;
      var outstanding = 0, received = 0, charged = 0, cleared = 0;
      Object.keys(caseIds).forEach(function (id) {
        var stageStatus = caseStageTotals(id).stages[stage];
        due += stageStatus.due; received += stageStatus.received;
        outstanding += stageStatus.outstanding;
        if(stageStatus.charged) charged++;
        if(stageStatus.paid) cleared++;
      });
      var state = !charged ? 'NOT CHARGED' : cleared===charged ? 'CLEARED' : 'DUE';
      return '<div class="stage-due-card">' + stage + ' · ' + state + '<strong>PKR ' + fmt(outstanding) +
        '</strong><small>Charged PKR ' + fmt(due) + ' · Received PKR ' + fmt(received) + '</small></div>';
    }).join('');
  }
  window.renderStageOutstanding = renderStageOutstanding;

  if (typeof openClientLedger === 'function') {
    var openClientLedgerWithCases = openClientLedger;
    openClientLedger = async function (clientId) {
      if (typeof window.clearSelectedLedgerEntries === 'function') window.clearSelectedLedgerEntries();
      await openClientLedgerWithCases(clientId);
      renderCaseList();
      renderStageOutstanding(window._ledgerRows || []);
      if (typeof window.refreshOfficePanel === 'function') window.refreshOfficePanel(clientId);
    };
  }

  function filteredLedgerRows() {
    var caseId = document.getElementById('ledgerCaseFilter').value;
    var from = document.getElementById('ledgerDateFrom').value;
    var to = document.getElementById('ledgerDateTo').value;
    var query = String(document.getElementById('ledgerEntrySearch').value || '').trim().toUpperCase();
    var type = document.getElementById('ledgerEntryType').value;
    var stage = document.getElementById('ledgerEntryStage').value;
    var classNo = document.getElementById('ledgerEntryClass') && document.getElementById('ledgerEntryClass').value;
    var rows = window._ledgerRows || [];
    return rows.filter(function (entry) {
      if (caseId && (!entry.cases || entry.cases.id !== caseId)) return false;
      if (from && String(entry.entry_date || '') < from) return false;
      if (to && String(entry.entry_date || '') > to) return false;
      if (type && entry.entry_type !== type) return false;
      if (stage === 'general' && entry.stage) return false;
      if (stage && stage !== 'general' && entry.stage !== stage) return false;
      if (classNo && String(entry.cases && entry.cases.class_no || '') !== classNo) return false;
      if (query) {
        var client = (mem.clients || []).find(function (item) { return item.id === entry.client_id; }) || {};
        var searchable = [entry.entry_date, entry.entry_type, entry.stage, entry.details, entry.payment_method,
          entry.receipt_no, client.client_code, client.client_name, ledgerCategory(entry), ledgerCaseNumber(entry), ledgerRegistrationNumber(entry), ledgerDisplayDate(entry.entry_date),
          entry.cases && entry.cases.tm_no, entry.cases && entry.cases.folder_no,
          entry.cases && entry.cases.application_name].join(' ').toUpperCase();
        if (searchable.indexOf(query) === -1) return false;
      }
      return true;
    });
  }

  function refreshLedgerFilters() {
    renderClientEntries(filteredLedgerRows());
    renderStageOutstanding(window._ledgerRows || []);
    renderCaseList();
  }

  document.addEventListener('input', function (event) {
    if (event.target && event.target.id === 'caseSearch') renderCaseList();
  });
  ['caseStageFilter', 'caseStatusFilter', 'ledgerCaseFilter', 'ledgerDateFrom', 'ledgerDateTo'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('change', refreshLedgerFilters);
  });
  ['ledgerEntryType', 'ledgerEntryStage', 'ledgerEntryClass'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('change', refreshLedgerFilters);
  });
  var entrySearch = document.getElementById('ledgerEntrySearch');
  if (entrySearch) entrySearch.addEventListener('input', refreshLedgerFilters);
  var clearEntryFilters = document.getElementById('clearLedgerEntryFilters');
  if (clearEntryFilters) clearEntryFilters.addEventListener('click', function () {
    ['ledgerEntrySearch', 'ledgerEntryType', 'ledgerEntryStage', 'ledgerEntryClass', 'ledgerCaseFilter', 'ledgerDateFrom', 'ledgerDateTo'].forEach(function (id) {
      var field = document.getElementById(id);
      if (field) field.value = '';
    });
    refreshLedgerFilters();
  });

  var caseTable = document.getElementById('clientCaseTableBody');
  if (caseTable) caseTable.addEventListener('click', function (event) {
    var button = event.target.closest('[data-open-case]');
    var row = event.target.closest('tr[data-case-id]');
    var caseId = button ? button.getAttribute('data-open-case') : (row && row.getAttribute('data-case-id'));
    if (!caseId) return;
    var filter = document.getElementById('ledgerCaseFilter');
    filter.value = caseId;
    var stageButton=event.target.closest('[data-case-stage]');
    var stageFilter=document.getElementById('ledgerEntryStage');
    if(stageFilter) stageFilter.value=stageButton?stageButton.getAttribute('data-case-stage'):'';
    refreshLedgerFilters();
    document.getElementById('clientLedgerTable').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function entryActionMenu(entry) {
    if (entry.voided_at) return '<span class="case-status">VOIDED</span>';
    var tm = entry.cases && entry.cases.tm_no ? entry.cases.tm_no : '';
    var caseId = entry.cases && entry.cases.id ? entry.cases.id : '';
    return '<details class="entry-menu"><summary class="btn sm">ACTIONS ▾</summary><div class="entry-menu-items">' +
      '<button class="btn sm prim" type="button" data-action="charge" data-case="' + escapeHTML(caseId) + '" data-tm="' + escapeHTML(tm) + '">CHARGE</button>' +
      '<button class="btn sm ok" type="button" data-action="receive" data-case="' + escapeHTML(caseId) + '" data-tm="' + escapeHTML(tm) + '">RECEIVE</button>' +
      '<button class="btn sm" type="button" data-action="edit" data-entry="' + escapeHTML(entry.id) + '">EDIT</button>' +
      '<button class="btn sm del" type="button" data-action="void" data-entry="' + escapeHTML(entry.id) + '">VOID</button>' +
      '<button class="btn sm" type="button" data-action="print" data-entry="' + escapeHTML(entry.id) + '">PRINT</button>' +
      '</div></details>';
  }

  if (typeof renderClientEntries === 'function') {
    renderClientEntries = function (rows) {
      var tbody = document.querySelector('#clientLedgerTable tbody');
      if (!tbody) return;
      var list = (rows || []).slice().sort(function (a, b) {
        return String(b.entry_date || '').localeCompare(String(a.entry_date || '')) ||
          String(b.created_at || '').localeCompare(String(a.created_at || ''));
      });
      if (currentViewMode) list = list.slice(0, 6);
      tbody.innerHTML = list.map(function (entry) {
        var voided = !!entry.voided_at;
        var type = entry.entry_type === 'receiving' ? 'RECEIVING' : 'CHARGE';
        return '<tr class="' + escapeHTML(entry.entry_type) + '-row" style="' +
          (voided ? 'opacity:.45;text-decoration:line-through;' : '') + '">' +
          '<td class="date-cell">' + escapeHTML(entry.entry_date || '') + '</td>' +
          '<td><span class="entry-kind ' + escapeHTML(entry.entry_type) + '">' + (voided ? 'VOID · ' : '') + type + '</span></td>' +
          '<td>' + stageBadge(entry.stage) + '</td>' +
          '<td class="folder-no">' + escapeHTML(entry.cases && (entry.cases.tm_no || entry.cases.folder_no || entry.cases.application_name) || '—') + '</td>' +
          '<td>' + escapeHTML(entry.details || '') + '</td>' +
          '<td class="amt-due">' + (entry.amount_due ? fmt(entry.amount_due) : '') + '</td>' +
          '<td class="amt-rec">' + (entry.amount_received ? fmt(entry.amount_received) : '') + '</td>' +
          '<td class="no-print">' + entryActionMenu(entry) + '</td></tr>';
      }).join('');
      if (!list.length) tbody.innerHTML = '<tr><td colspan="8" class="empty">NO ENTRIES MATCH THESE FILTERS</td></tr>';
    };
  }

  var ledgerTable = document.getElementById('clientLedgerTable');
  if (ledgerTable) ledgerTable.addEventListener('click', function (event) {
    var button = event.target.closest('[data-action]');
    if (!button) return;
    event.preventDefault();
    var action = button.getAttribute('data-action');
    var entry = (mem.entries || []).find(function (row) { return row.id === button.getAttribute('data-entry'); });
    if (action === 'charge') {
      openChargeModal(currentClientId);
      document.getElementById('chTM').value = button.getAttribute('data-tm') || '';
      refreshStageOptions('ch', true);
      return;
    }
    if (action === 'receive') {
      openReceivingModal(currentClientId);
      document.getElementById('rcTM').value = button.getAttribute('data-tm') || '';
      refreshStageOptions('rc', true);
      return;
    }
    if (!entry) return toast('ENTRY NOT FOUND');
    if (action === 'void') return voidEntry(entry.id);
    if (action === 'print') return printEntry(entry);
    if (action === 'edit') openEntryEdit(entry);
  });

  function printEntry(entry) {
    if (entry.entry_type === 'receiving' && typeof printAck === 'function') return printAck(entry.id);
    var client = (mem.clients || []).find(function (row) { return row.id === entry.client_id; }) || {};
    var tm = ledgerRegistrationNumber(entry);
    var area = document.getElementById('printArea');
    if (!area) return toast('PRINT AREA MISSING');
    area.innerHTML = '<div class="ack-sheet print-document">' + window.BRANDEX_PRINT_HEADER('CHARGE RECEIPT') +
      '<div class="print-group"><div class="print-group-title">CLIENT DETAILS</div><div class="print-big">' + escapeHTML(ledgerClientCode(client)) + '</div><div class="print-big-sub">' + escapeHTML(client.client_name || '—') + '</div></div>' +
      '<div class="print-group"><div class="print-group-title">CASE DETAILS</div><div class="ack-row"><span>Category</span><strong>' + escapeHTML(ledgerCategory(entry)) + '</strong></div><div class="ack-row"><span>Case #</span><strong>' + escapeHTML(ledgerCaseNumber(entry)) + '</strong></div><div class="ack-row"><span>TM / CPR No.</span><strong>' + escapeHTML(tm) + '</strong></div><div class="ack-row"><span>Class</span><strong>' + escapeHTML(ledgerDisplayClass(entry)) + '</strong></div><div class="ack-row"><span>Application</span><strong>' + escapeHTML(ledgerCaseData(entry).application_name || '—') + '</strong></div><div class="ack-row"><span>Stage</span><strong>' + escapeHTML(ledgerDisplayStage(entry)) + '</strong></div><div class="ack-row"><span>Date</span><strong>' + escapeHTML(ledgerDisplayDate(entry.entry_date)) + '</strong></div></div>' +
      '<div class="print-group" style="border-bottom:0;"><div class="print-group-title">CHARGE SUMMARY</div><div class="ack-row"><span>Details</span><strong>' + escapeHTML(entry.details || '—') + '</strong></div><div class="ack-row total"><span>Amount Due</span><strong>PKR ' + fmt(entry.amount_due) + '</strong></div></div>' +
      '<div class="print-signs"><div>_________________________<br>Prepared by (Brandex)</div><div>_________________________<br>Client / Authorized Bearer</div></div>' +
      window.BRANDEX_PRINT_FOOTER() + '</div>';
    area.style.display = 'block';
    document.title = 'CHARGE_' + String(entry.id).slice(0, 8) + '_A4';
    var cleaned = false;
    function cleanupPrintEntry() {
      if (cleaned) return;
      cleaned = true;
      area.style.display = 'none';
      area.innerHTML = '';
      document.title = 'Brandex Law Associate – Trademark Client Ledger';
    }
    window.addEventListener('afterprint', cleanupPrintEntry, { once: true });
    setTimeout(function () {
      try { window.print(); } catch (err) { toast('Print dialog could not open'); }
      setTimeout(cleanupPrintEntry, 400);
    }, 150);
  }

  function openEntryEdit(entry) {
    var modal = document.getElementById('modalEntryEdit');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'modalEntryEdit';
      modal.className = 'mo';
      modal.innerHTML = '<form class="mbox" id="entryEditForm"><div class="mh"><div class="mt">EDIT LEDGER ENTRY</div><button class="mc-btn" type="button" data-close-entry-edit>×</button></div>' +
        '<div class="mb"><input id="editEntryId" type="hidden">' +
        '<p class="form-note" style="margin-bottom:10px;">Authorized role required. Before and after values are saved to the office-only activity history.</p>' +
        '<label class="flbl" for="editEntryDate">DATE</label><input class="fi" id="editEntryDate" type="date" required>' +
        '<label class="flbl" for="editEntryAmount">AMOUNT</label><input class="fi" id="editEntryAmount" type="number" min="0.01" step="0.01" required>' +
        '<label class="flbl" for="editEntryDetails">DETAILS</label><input class="fi" id="editEntryDetails" type="text">' +
        '<label class="flbl" for="editEntryReason">REASON FOR EDIT *</label><textarea class="fi" id="editEntryReason" data-preserve-case="1" rows="2" required minlength="3" placeholder="Explain why this confirmed entry is being edited"></textarea>' +
        '</div>' +
        '<div class="mf"><button class="btn" type="button" data-close-entry-edit>CANCEL</button><button class="btn prim" type="submit">SAVE ENTRY</button></div></form>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (event) {
        if (event.target === modal || event.target.closest('[data-close-entry-edit]')) modal.classList.remove('open');
      });
      modal.querySelector('#entryEditForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!sb) return toast('SUPABASE REQUIRED');
        var id = document.getElementById('editEntryId').value;
        var original = (mem.entries || []).find(function (row) { return row.id === id; });
        var amount = Number(document.getElementById('editEntryAmount').value);
        var reason = (document.getElementById('editEntryReason').value || '').trim();
        if (!original || !Number.isFinite(amount) || amount <= 0) return toast('Enter a valid positive amount');
        if (reason.length < 3) return toast('Enter a clear reason (at least 3 characters)');
        var submitBtn = modal.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        try {
          var result = await sb.rpc('ledger_update_entry_authorized', {
            p_entry_id: id,
            p_entry_date: document.getElementById('editEntryDate').value,
            p_amount: amount,
            p_details: document.getElementById('editEntryDetails').value.trim().toUpperCase(),
            p_reason: reason
          });
          if (result.error) {
            var msg = typeof window.formatLedgerRpcError === 'function' ? window.formatLedgerRpcError(result.error, result.error.message) : result.error.message;
            return toast(msg);
          }
          modal.classList.remove('open');
          await loadEntries();
          await loadDashboard();
          if (currentClientId) await openClientLedger(currentClientId);
          toast('Entry updated · recorded in office activity history');
        } catch (err) {
          toast('Entry update failed: ' + (err && err.message ? err.message : 'Network error'));
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
    document.getElementById('editEntryId').value = entry.id;
    document.getElementById('editEntryDate').value = entry.entry_date || '';
    document.getElementById('editEntryAmount').value = entry.entry_type === 'charge' ? entry.amount_due : entry.amount_received;
    document.getElementById('editEntryDetails').value = entry.details || '';
    var reasonEl = document.getElementById('editEntryReason');
    if (reasonEl) reasonEl.value = '';
    modal.classList.add('open');
  }

  var priorSaveCharge = window.saveCharge;
  var stageOptionRequest = 0;
  async function refreshStageOptions(prefix, allowLookup) {
    var stageSelect = document.getElementById(prefix + 'Stage');
    var tmField = document.getElementById(prefix + 'TM');
    if (!stageSelect || !tmField) return;
    var request = ++stageOptionRequest;
    var tm = normalizeTM(tmField.value);
    var caseId = selectedLedgerCase(prefix);
    if (!caseId && tm && allowLookup && sb) {
      var result = await lookupCaseByTM(tmField.value, document.getElementById(prefix+'Client')?.value,
        prefix==='ch' ? document.getElementById('chClass')?.value : null,
        prefix==='ch' ? document.getElementById('chFolder')?.value : null);
      if (result) caseId = result.id;
    }
    if (request !== stageOptionRequest) return;
    var status = caseId ? caseStageTotals(caseId).stages : null;
    var charged = status ? ['S1','S2','S3','S4'].filter(function (stage) { return status[stage].charged; }) : [];
    var highest = charged.length ? Number(charged[charged.length - 1].slice(1)) : 0;
    Array.prototype.forEach.call(stageSelect.options, function (option) {
      var order = STAGE_ORDER[option.value] || 0;
      if (!order) { option.disabled = false; return; }
      if (!caseId || !charged.length) { option.disabled = false; return; }
      if (prefix === 'rc') {
        option.disabled = !status[option.value].charged || status[option.value].outstanding <= 0;
        return;
      }
      if (order < highest) option.disabled = true;
      else if (order === highest) option.disabled = !!status[option.value].paid;
      else if (order === highest + 1) option.disabled = !status['S' + highest].paid;
      else option.disabled = true;
    });
    if (stageSelect.selectedOptions[0] && stageSelect.selectedOptions[0].disabled) {
      if (prefix === 'rc') stageSelect.value = '';
      else {
        var nextAvailable = Array.prototype.find.call(stageSelect.options, function (option) { return !option.disabled && STAGE_ORDER[option.value]; });
        if (nextAvailable) stageSelect.value = nextAvailable.value;
      }
    }
  }

  ['ch', 'rc'].forEach(function (prefix) {
    var tmField = document.getElementById(prefix + 'TM');
    if (tmField) {
      tmField.addEventListener('input', function () { refreshStageOptions(prefix, false); });
      tmField.addEventListener('blur', function () { refreshStageOptions(prefix, true); });
    }
  });
  var oldChargeClientChange = window.onChargeClientChange;
  if (typeof oldChargeClientChange === 'function') {
    window.onChargeClientChange = function () {
      oldChargeClientChange.apply(this, arguments);
      refreshStageOptions('ch', true);
    };
  }
  var oldOpenChargeModal = window.openChargeModal;
  if (typeof oldOpenChargeModal === 'function') {
    window.openChargeModal = function () {
      var result = oldOpenChargeModal.apply(this, arguments);
      refreshStageOptions('ch', true);
      return result;
    };
  }
  var oldOpenReceivingModal = window.openReceivingModal;
  if (typeof oldOpenReceivingModal === 'function') {
    window.openReceivingModal = function () {
      var result = oldOpenReceivingModal.apply(this, arguments);
      refreshStageOptions('rc', true);
      return result;
    };
  }

  if (typeof priorSaveCharge === 'function') {
    window.saveCharge = async function () {
      var stage = document.getElementById('chStage').value;
      var tm = normalizeTM(document.getElementById('chTM').value);
      var clientId = document.getElementById('chClient').value;
      var caseId = selectedLedgerCase('ch');
      if (!caseId && tm) {
        var lookup = await lookupCaseByTM(document.getElementById('chTM').value, clientId,
          document.getElementById('chClass')?.value, document.getElementById('chFolder')?.value);
        if (lookup) caseId = lookup.id;
      }
      if (caseId) {
        var stageState = caseStageTotals(caseId).stages;
        var charged = ['S1','S2','S3','S4'].filter(function (name) { return stageState[name].charged; });
        if (charged.length) {
          var highest = Number(charged[charged.length - 1].slice(1));
          var wanted = STAGE_ORDER[stage] || 0;
          if (wanted < highest) return toast('STAGES ONLY MOVE FORWARD. THIS CASE HAS ALREADY REACHED ' + charged[charged.length - 1] + '.');
          if (wanted > highest + 1) return toast('COMPLETE AND CLEAR THE NEXT STAGE BEFORE MOVING FORWARD.');
          if (wanted > highest && !stageState['S' + highest].paid) return toast('CLEAR ' + charged[charged.length - 1] + ' BEFORE CHARGING ' + stage + '.');
          if (wanted === highest && stageState[stage].paid) return toast(stage + ' IS ALREADY CLEARED. SELECT THE NEXT FORWARD STAGE.');
          if (wanted === highest && stageState[stage].charged && !confirm('AN ACTIVE CHARGE ALREADY EXISTS FOR ' + stage + '. ADD ANOTHER CHARGE TO THIS STAGE?')) return;
        }
      }
      return await priorSaveCharge.apply(this, arguments);
    };
  }

  // Load all rows without a long serial chain of network round trips.
  // Only publish a new in-memory snapshot once both tables fully reconcile.
  function ledgerRequestLimiter(limit) {
    var running = 0, queue = [];
    function next() {
      if (running >= limit || !queue.length) return;
      var job = queue.shift(); running++;
      Promise.resolve().then(job.work).then(job.resolve, job.reject).finally(function () {
        running--; next();
      });
    }
    return function (work) {
      return new Promise(function (resolve, reject) {
        queue.push({ work: work, resolve: resolve, reject: reject });
        next();
      });
    };
  }
  async function fetchLedgerPages(query, schedule, missingColumns) {
    var requested = 1000, fallback = false;
    async function getPage(offset, size, count) {
      return schedule(function () { return query(offset, offset + size - 1, count, fallback); });
    }
    var first = await getPage(0, requested, true);
    if (first.error && missingColumns.test(first.error.message || '')) {
      fallback = true;
      first = await getPage(0, requested, true);
    }
    if (first.error) throw first.error;
    var rows = first.data || [];
    var total = first.count;
    if (!Number.isSafeInteger(total) || total < rows.length)
      throw new Error('Ledger returned an invalid total count. Refresh and try again.');
    if (!total) return [];
    if (!rows.length) throw new Error('Ledger returned no rows for a non-empty count. Refresh and try again.');
    // PostgREST may cap a request below the desired size; use its observed size.
    var size = rows.length;
    var jobs = [];
    for (var offset = size; offset < total; offset += size) {
      jobs.push({ offset: offset, expected: Math.min(size, total - offset) });
    }
    var pages = await Promise.all(jobs.map(async function (job) {
      var result = await getPage(job.offset, size, false);
      if (result.error) throw result.error;
      if ((result.data || []).length !== job.expected)
        throw new Error('Ledger changed while loading. Refresh for a complete result.');
      return result.data || [];
    }));
    var all = rows.concat.apply(rows, pages);
    var ids = new Set(all.map(function (row) { return row.id; }));
    if (all.length !== total || ids.size !== total || ids.has(undefined) || ids.has(null))
      throw new Error('Ledger pages overlapped or were incomplete. Refresh for a complete result.');
    return all;
  }
  var originalLoadEntries = window.loadEntries;
  if (typeof originalLoadEntries === 'function') {
    var inflightEntries = null;
    window.loadEntries = async function () {
      if (!sb) return;
      if (inflightEntries) return inflightEntries;
      inflightEntries = (async function () {
        try {
          var schedule = ledgerRequestLimiter(4);
          var results = await Promise.all([
            fetchLedgerPages(function (from, to, withCount, fallback) {
              var fields = fallback
                ? '*, clients(client_code, client_name, email, phone, city, series(code,name,prefix)), cases(id, tm_no, folder_no, application_name)'
                : '*, clients(client_code, client_name, email, phone, city, postal_address, series(code,name,prefix)), cases(id, tm_no, folder_no, case_ref, application_name, class_no, drive_folder_id)';
              var q = withCount ? sb.from('ledger_entries').select(fields, {count:'exact'}) : sb.from('ledger_entries').select(fields);
              return q.order('entry_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to);
            },schedule,/postal_address|class_no|case_ref|drive_folder_id|evidence_path|column .* does not exist/i),
            fetchLedgerPages(function (from,to,withCount,fallback) {
              var fields = fallback ? 'id, client_id, tm_no, folder_no, application_name, status'
                : 'id, client_id, tm_no, folder_no, case_ref, application_name, status, class_no, drive_folder_id';
              var q = withCount ? sb.from('cases').select(fields,{count:'exact'}) : sb.from('cases').select(fields);
              return q.order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to);
            },schedule,/class_no|case_ref|drive_folder_id|column .* does not exist/i)
          ]);
          mem.entries = results[0];
          mem.cases = results[1];
          renderCaseList();
        } catch (err) {
          toast('COULD NOT LOAD COMPLETE LEDGER DATA: ' + (err && err.message ? err.message : 'NETWORK ERROR'));
          throw err;
        }
      })().finally(function () { inflightEntries = null; });
      return inflightEntries;
    };
  }

  async function signOutLedger() {
    if (!sb) return;
    try {
      var result = await sb.auth.signOut();
      if (result.error) {
        var message = document.getElementById('authMessage');
        if (message) message.textContent = result.error.message.toUpperCase();
        return;
      }
      document.getElementById('authGate').hidden = false;
      document.getElementById('signOutButton').style.display = 'none';
    } catch (err) {
      toast('SIGN OUT FAILED: ' + (err && err.message ? err.message : 'NETWORK ERROR'));
    }
  }
  window.signOutLedger = signOutLedger;
  document.getElementById('authForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    var message = document.getElementById('authMessage');
    if (!sb || !sb.auth) {
      message.textContent = 'SUPABASE AUTH IS NOT CONFIGURED.';
      return;
    }
    var submitBtn = event.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    message.textContent = 'SIGNING IN…';
    try {
      var result = await sb.auth.signInWithPassword({
        email: document.getElementById('authEmail').value.trim(),
        password: document.getElementById('authPassword').value
      });
      if (result.error) {
        message.textContent = result.error.message.toUpperCase();
        return;
      }
      message.textContent = '';
      document.getElementById('authGate').hidden = true;
      document.getElementById('signOutButton').style.display = '';
      await loadDashboard();
    } catch (err) {
      message.textContent = (err && err.message ? err.message : 'SIGN IN FAILED').toUpperCase();
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (sb && sb.auth) {
    sb.auth.onAuthStateChange(function (event, session) {
      if (event === 'SIGNED_IN' && session) {
        document.getElementById('authGate').hidden = true;
        document.getElementById('signOutButton').style.display = '';
        setTimeout(function () { loadDashboard(); }, 0);
      } else if (event === 'SIGNED_OUT') {
        document.getElementById('authGate').hidden = false;
        document.getElementById('signOutButton').style.display = 'none';
      }
    });
    sb.auth.getSession().then(function (result) {
      if (result.error) {
        document.getElementById('authMessage').textContent = result.error.message.toUpperCase();
        return;
      }
      if (result.data.session) {
        document.getElementById('authGate').hidden = true;
        document.getElementById('signOutButton').style.display = '';
        loadDashboard();
      }
    }).catch(function (err) {
      document.getElementById('authMessage').textContent = (err && err.message ? err.message : 'SESSION CHECK FAILED').toUpperCase();
    });
  } else {
    document.getElementById('authMessage').textContent = 'SUPABASE CONNECTION IS REQUIRED.';
  }

  console.log('Brandex brand-patch v6 loaded (small logo + banks)');
})();

// Client-first ledger controls: selection, compact balances, series creation, and interaction polish.
(function () {
  var selectedLedgerEntries = new Set();

  function escape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  window.toggleLedgerEntrySelection = function (id, checked) {
    if (id == null) return;
    var key = String(id);
    if (checked) selectedLedgerEntries.add(key); else selectedLedgerEntries.delete(key);
    var all = document.getElementById('selectAllLedgerEntries');
    if (all) all.checked = document.querySelectorAll('.ledger-entry-check:not(:disabled):not(:checked)').length === 0;
  };

  window.clearSelectedLedgerEntries = function () {
    selectedLedgerEntries.clear();
    var all = document.getElementById('selectAllLedgerEntries');
    if (all) all.checked = false;
  };
  window.getSelectedLedgerEntryIds = function () {
    return Array.from(selectedLedgerEntries);
  };

  window.printSelectedClientEntries = function () {
    if (!selectedLedgerEntries.size) return toast('Select one or more entries to print');
    var pool = window._visibleLedgerRows || window._ledgerRows || [];
    var selected = pool.filter(function (entry) { return entry.id != null && selectedLedgerEntries.has(String(entry.id)) && !entry.voided_at; });
    if (!selected.length) return toast('No active selected entries in this view');
    printLedgerA4(selected, { selectedOnly: true, scopeLabel: 'Selected rows (' + selected.length + ' active ' + (selected.length === 1 ? 'entry' : 'entries') + ')' });
  };

  window.voidSelectedEntries = async function () {
    var ids = Array.from(selectedLedgerEntries);
    if (!ids.length) return toast('Select one or more entries first');
    if (!sb) return toast('SUPABASE REQUIRED');
    if (typeof window.openAuthorizedReasonDialog !== 'function') return toast('Authorization dialog unavailable');
    window.openAuthorizedReasonDialog(
      'VOID ' + ids.length + ' SELECTED ENTR' + (ids.length === 1 ? 'Y' : 'IES'),
      'Void Selected',
      async function (reason) {
        var voidedCount = 0;
        for (var i = 0; i < ids.length; i += 1) {
          var res = await sb.rpc('ledger_void_entry_authorized', {
            p_entry_id: ids[i],
            p_reason: reason
          });
          if (res.error) {
            var msg = typeof window.formatLedgerRpcError === 'function' ? window.formatLedgerRpcError(res.error, res.error.message) : res.error.message;
            toast((voidedCount ? voidedCount + ' voided before error: ' : 'Void failed: ') + msg);
            if (voidedCount) {
              await loadEntries();
              await loadDashboard();
              if (currentClientId) await openClientLedger(currentClientId);
            }
            throw new Error(msg);
          }
          voidedCount += 1;
        }
        selectedLedgerEntries.clear();
        await loadEntries();
        await loadDashboard();
        if (currentClientId) await openClientLedger(currentClientId);
        toast(voidedCount + ' entr' + (voidedCount === 1 ? 'y' : 'ies') + ' voided · retained in office activity history');
        return true;
      }
    );
  };

  window.openSeriesModal = function () {
    var modal = document.getElementById('modalSeries');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'modalSeries';
      modal.className = 'mo';
      modal.innerHTML = '<form class="mbox" id="seriesForm"><div class="mh"><div class="mt">NEW SERIES</div><button class="mc-btn" type="button" data-close-series>×</button></div>' +
        '<div class="mb"><div class="fg"><div class="fgroup"><label class="flbl" for="seriesCode">SERIES CODE *</label><input class="fi" id="seriesCode" maxlength="12" required placeholder="A"></div>' +
        '<div class="fgroup"><label class="flbl" for="seriesName">SERIES NAME *</label><input class="fi" id="seriesName" required placeholder="A-SERIES"></div></div></div>' +
        '<div class="mf"><button class="btn" type="button" data-close-series>CANCEL</button><button class="btn prim" type="submit">CREATE SERIES</button></div></form>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (event) {
        if (event.target === modal || event.target.closest('[data-close-series]')) modal.classList.remove('open');
      });
      modal.querySelector('#seriesForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!sb) return toast('SUPABASE REQUIRED');
        var code = document.getElementById('seriesCode').value.trim().toUpperCase();
        var name = document.getElementById('seriesName').value.trim().toUpperCase();
        if (!code || !name) return toast('SERIES CODE AND NAME ARE REQUIRED');
        var submitBtn = modal.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        try {
          var highest = (mem.series || []).reduce(function (max, row) { return Math.max(max, Number(row.sort_order || 0)); }, 0);
          var insert = await sb.from('series').insert({ code: code, name: name, prefix: code + '-', sort_order: highest + 10 }).select().single();
          if (insert.error) return toast(insert.error.message.toUpperCase());
          await loadSeries();
          document.getElementById('cSeries').value = insert.data.id;
          modal.classList.remove('open');
          toast('SERIES CREATED');
        } catch (err) {
          toast('SERIES CREATE FAILED: ' + (err && err.message ? err.message : 'NETWORK ERROR'));
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
    document.getElementById('seriesCode').value = '';
    document.getElementById('seriesName').value = '';
    modal.classList.add('open');
  };

  window.renderClientEntries = function (rows) {
    var tbody = document.querySelector('#clientLedgerTable tbody');
    if (!tbody) return;
    var list = (rows || []).slice().sort(function (a, b) {
      return String(b.entry_date || '').localeCompare(String(a.entry_date || '')) ||
        String(b.created_at || '').localeCompare(String(a.created_at || '')) ||
        String(b.id || '').localeCompare(String(a.id || ''));
    });
    if (currentViewMode) list = list.slice(0, 6);
    window._visibleLedgerRows = list;
    tbody.innerHTML = list.map(function (entry) {
      var voided = !!entry.voided_at;
      var tm = ledgerRegistrationNumber(entry);
      var app = ledgerCaseData(entry).application_name || '—';
      var cls = Number(ledgerDisplayClass(entry));
      var checked = !voided && entry.id != null && selectedLedgerEntries.has(String(entry.id)) ? ' checked' : '';
      var actions = voided ? '<span class="case-status">VOIDED</span>' :
        '<button class="btn sm" data-action="edit" data-entry="' + escape(entry.id) + '">EDIT</button> ' +
        '<button class="btn sm del" data-action="void" data-entry="' + escape(entry.id) + '">VOID</button> ' +
        '<button class="btn sm" data-action="print" data-entry="' + escape(entry.id) + '">PRINT</button>';
      return '<tr class="' + escape(entry.entry_type) + '-row" data-entry-id="' + escape(entry.id) + '"' + (voided ? ' style="opacity:.45;text-decoration:line-through;"' : '') + '>' +
        '<td><input class="ledger-entry-check" type="checkbox" aria-label="Select ' + escape(entry.entry_date || '') + ' ' + escape(entry.entry_type) + ' entry" value="' + escape(entry.id) + '"' + (voided ? ' disabled' : checked) + ' onchange="toggleLedgerEntrySelection(this.value,this.checked)"></td>' +
        '<td class="date-cell">' + escape(ledgerDisplayDate(entry.entry_date)) + '</td>' +
        '<td class="entry-evidence-cell"><span class="evidence-empty">—</span></td>' +
        '<td class="entry-category-cell">' + escape(ledgerCategory(entry)) + '</td>' +
        '<td><span class="entry-kind ' + escape(entry.entry_type) + '">' + (voided ? 'VOID · ' : '') + (entry.entry_type === 'receiving' ? 'RECEIVED' : 'CHARGE') + '</span></td>' +
        '<td>' + (ledgerDisplayStage(entry) === '—' ? '—' : stageBadge(entry.stage)) + '</td><td class="folder-no"><strong>' + escape(ledgerCaseNumber(entry)) + '</strong></td>' +
        '<td class="tm-number-cell"><strong>' + escape(tm) + '</strong></td>' +
        '<td class="entry-class-cell">' + (cls ? '<span class="entry-class-chip class-color-' + ((cls - 1) % 6 + 1) + '">' + cls + '</span>' : '—') + '</td>' +
        '<td class="application-cell">' + escape(app) + '</td>' +
          '<td class="entry-details-cell">' + escape(entry.details || '') + '</td>' +
        '<td class="amt-due">' + (entry.amount_due ? fmt(entry.amount_due) : '') + '</td><td class="amt-rec">' + (entry.amount_received ? fmt(entry.amount_received) : '') + '</td>' +
        '<td class="no-print">' + actions + '</td></tr>';
    }).join('');
    if (!list.length) tbody.innerHTML = '<tr><td colspan="14" class="empty">NO ENTRIES MATCH THESE FILTERS</td></tr>';
    var all = document.getElementById('selectAllLedgerEntries');
    if (all) {
      var boxes = document.querySelectorAll('.ledger-entry-check:not(:disabled)');
      all.checked = boxes.length > 0 && Array.prototype.every.call(boxes, function (b) { return b.checked; });
    }
  };

  var selectAll = document.getElementById('selectAllLedgerEntries');
  if (selectAll) selectAll.addEventListener('change', function () {
    document.querySelectorAll('.ledger-entry-check:not(:disabled)').forEach(function (box) {
      box.checked = selectAll.checked;
      window.toggleLedgerEntrySelection(box.value, box.checked);
    });
  });

  document.addEventListener('input', function (event) {
    var field = event.target;
    if (field && (field.id === 'authEmail' || field.id === 'authPassword' || field.hasAttribute('data-preserve-case'))) return;
    // Checkbox/radio values are record identifiers, not editable display text.
    if (!field || !/^(INPUT|TEXTAREA)$/.test(field.tagName) || /^(password|date|number|checkbox|radio)$/i.test(field.type || '')) return;
    var start = field.selectionStart, end = field.selectionEnd;
    field.value = field.value.toUpperCase();
    if (typeof start === 'number' && typeof end === 'number') field.setSelectionRange(start, end);
  }, true);

})();

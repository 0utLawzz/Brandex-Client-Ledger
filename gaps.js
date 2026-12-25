// ===== BRANDEX LEDGER GAPS v2 CORE =====
const STAGE_LABEL = { S1: 'Stage 1', S2: 'Stage 2', S3: 'Stage 3', S4: 'Stage 4' };
function stageLabel(s) { return STAGE_LABEL[s] || s || '—'; }
function stageBadge(s) {
  if (!s) return '—';
  return `<span class="stage-b ${clientDisplayText(String(s).toLowerCase())}">${clientDisplayText(stageLabel(s))}</span>`;
}
const BRAND = {
  name: 'BRANDEX LAW ASSOCIATE',
  email: 'info@brandex.pk',
  tagline: 'TRADEMARK REGISTRY',
  banks: [
    {
      name: 'United Bank Limited (UBL)',
      title: 'Brandex Pk',
      account: '0209301813886',
      iban: 'PK85UNIL0109000301813886'
    },
    {
      name: 'Meezan Bank Limited',
      title: 'Brandex.pk',
      account: '9814-0104862477',
      iban: 'PK12MEZN0098140104862477'
    }
  ],
  online: [
    {
      name: 'EasyPaisa',
      title: 'EHTASHAM UD DIN SIDDIQUI',
      account: '0336-0015009',
      note: 'Scan to pay · Merchant Till 214114'
    },
    {
      name: 'JazzCash / Raast ID',
      title: 'EHTASHAM UD DIN SIDDIQUI',
      account: '0336-0015004'
    }
  ]
};
function isActiveEntry(e) { return !e.voided_at; }
function activeEntries(list) { return (list || []).filter(isActiveEntry); }
// Escape display text used by the client directory. Calculations stay unchanged.
function clientDisplayText(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function onPaymentMethodChange() {
  const m = document.getElementById('rcMethod')?.value;
  const wrap = document.getElementById('rcBankDateWrap');
  if (!wrap) return;
  const needsDate = m && m !== 'Cash';
  wrap.style.display = needsDate ? 'flex' : 'none';
  if (needsDate && document.getElementById('rcBankDate') && !document.getElementById('rcBankDate').value) {
    document.getElementById('rcBankDate').value = today();
  }
}

async function autofillFromTM(prefix) {
  const tmEl = document.getElementById(prefix === 'ch' ? 'chTM' : 'rcTM');
  if (!tmEl) return;
  const data = await lookupCaseByTM(tmEl.value, document.getElementById(prefix + "Client")?.value, prefix === "ch" ? document.getElementById("chClass")?.value : null, prefix === "ch" ? document.getElementById("chFolder")?.value : null);
  let info = document.getElementById(prefix + 'TMInfo');
  if (!info) {
    info = document.createElement('div');
    info.id = prefix + 'TMInfo';
    info.style.cssText = 'font-family:DM Mono,monospace;font-size:11px;margin-top:6px;padding:8px;border:2px solid var(--black);background:var(--bg-alt);grid-column:1/-1;';
    tmEl.closest('.fg')?.appendChild(info) || tmEl.parentElement.appendChild(info);
  }
  if (!data) {
    info.textContent = tmEl.value.trim() ? 'No unique case match. Verify client, class and folder, or link the charge.' : '';
    info.style.borderColor = 'var(--accent3)';
    return;
  }
  const client = data.clients ? ((data.clients.client_code || '') + ' · ' + (data.clients.client_name || '')) : '—';
  info.innerHTML = '<strong>MATCH</strong> · App: ' + clientDisplayText(data.application_name || '—') + ' · Client: ' + clientDisplayText(client) + (data.folder_no ? ' · Folder: ' + clientDisplayText(data.folder_no) : '');
  info.style.borderColor = 'var(--accent2)';
  if (prefix === 'ch') {
    if (data.application_name && document.getElementById('chAppName')) document.getElementById('chAppName').value = data.application_name;
    if (data.folder_no && document.getElementById('chFolder')) document.getElementById('chFolder').value = data.folder_no;
    if (data.class_no && !document.getElementById('chClass').value) document.getElementById('chClass').value = String(data.class_no);
  } else {
    if (data.client_id && document.getElementById('rcClient')) {
      if (typeof populateLinkedCharges === 'function') populateLinkedCharges(data.client_id);
    }
  }
}

loadEntries = async function() {
  if (sb) {
    try {
      const { data, error } = await sb.from('ledger_entries')
        .select('*, clients(client_code, client_name, email, phone, city), cases(id, tm_no, folder_no, application_name)')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) { console.warn(error); toast('Could not load entries: ' + error.message); }
      if (data) mem.entries = data;
    } catch (err) {
      toast('Could not load entries: ' + (err && err.message ? err.message : 'Network error'));
    }
  }
};

loadClients = async function() {
  if (sb) {
    try {
      const { data, error } = await sb.from('clients').select('*, series(code, name), client_stage_rates(*)').order('client_code');
      if (error) { console.warn(error); toast('Could not load clients: ' + error.message); }
      if (data) {
        mem.clients = data;
        mem.rates = {};
        data.forEach(c => {
          mem.rates[c.id] = {};
          (c.client_stage_rates || []).forEach(r => { mem.rates[c.id][r.stage] = r.amount; });
        });
      }
    } catch (err) {
      toast('Could not load clients: ' + (err && err.message ? err.message : 'Network error'));
    }
  }
  const rc = document.getElementById('reportClient');
  if (rc) {
    const v = rc.value;
    rc.innerHTML = '<option value="">All Clients</option>' +
      mem.clients.map(c => `<option value="${clientDisplayText(c.id)}">${clientDisplayText(c.client_code)} — ${clientDisplayText(c.client_name || '')}</option>`).join('');
    rc.value = v;
  }
};

loadDashboard = async function() {
  try {
    await Promise.all([loadSeries(), loadClients(), loadEntries()]);
  } catch (err) {
    toast('Dashboard refresh failed: ' + (err && err.message ? err.message : 'Network error'));
  }
  const clients = mem.clients.filter(c => c.is_active !== false).length;
  let due = 0, rec = 0;
  activeEntries(mem.entries).forEach(e => {
    due += Number(e.amount_due || 0);
    rec += Number(e.amount_received || 0);
  });
  const outstanding = due - rec;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('statClients', clients);
  set('statReceived', fmt(rec));
  set('statOutstanding', fmt(outstanding));
  set('statEntries', mem.entries.length);
  set('navClients', clients);
  set('navOutstanding', fmt(outstanding));

  const tbody = document.getElementById('recentTableBody') || document.querySelector('#recentTable tbody');
  if (!tbody) return;
  const rows = mem.entries.slice(0, 15);
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">No entries yet — add a client, then post a charge or receiving</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(e => {
    const code = clientDisplayText(e.clients?.client_code || '—');
    const tm = clientDisplayText(e.cases?.tm_no || e.cases?.application_name || e.details || '—');
    const voidMark = e.voided_at ? ' · VOID' : '';
    return `<tr class="${clientDisplayText(e.entry_type)}-row" style="${e.voided_at ? 'opacity:.45' : ''}">
      <td class="date-cell">${clientDisplayText(e.entry_date || '')}</td>
      <td>${code}</td>
      <td>${clientDisplayText(e.entry_type)}${voidMark}</td>
      <td>${stageBadge(e.stage)}</td>
      <td>${tm}</td>
      <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
      <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
    </tr>`;
  }).join('');
};

renderClients = function() {
  const q = (document.getElementById('clientSearch').value || '').toLowerCase();
  const seriesId = document.getElementById('seriesFilter').value;
  const showInactive = !!document.getElementById('showInactiveClients')?.checked;
  const grid = document.getElementById('clientsGrid');
  grid.innerHTML = '';
  let list = mem.clients.filter(c => showInactive || c.is_active !== false);
  if (seriesId) list = list.filter(c => c.series_id === seriesId);
  if (q) list = list.filter(c =>
    (c.client_code || '').toLowerCase().includes(q) ||
    (c.client_name || '').toLowerCase().includes(q) ||
    (c.city || '').toLowerCase().includes(q) ||
    (c.phone || '').toLowerCase().includes(q) ||
    (c.email || '').toLowerCase().includes(q)
  );
  if (!list.length) {
    grid.innerHTML = '<div class="empty">' + (mem.clients.length ? 'No clients match these filters. Try another search or series.' : 'No clients yet. Click + New Client to start.') + '</div>';
    return;
  }
  const bySeries = {};
  list.forEach(c => {
    const sc = c.series?.code || mem.series.find(s => s.id === c.series_id)?.code || '—';
    const sn = c.series?.name || sc;
    if (!bySeries[sc]) bySeries[sc] = { name: sn, items: [] };
    bySeries[sc].items.push(c);
  });
  const entriesByClient = new Map();
  activeEntries(mem.entries).forEach(e => { if (!entriesByClient.has(e.client_id)) entriesByClient.set(e.client_id, []); entriesByClient.get(e.client_id).push(e); });
  const casesByClient = new Map();
  (mem.cases || []).forEach(c => { if (!casesByClient.has(c.client_id)) casesByClient.set(c.client_id, []); casesByClient.get(c.client_id).push(c.id); });
  const chunks = [];
  Object.keys(bySeries).sort().forEach(sc => {
    const g = bySeries[sc];
    chunks.push(`<div class="series-heading"><div class="series-banner">${clientDisplayText(sc)}</div><div class="series-heading-copy"><strong>${clientDisplayText(g.name)}</strong><span>${g.items.length} ${g.items.length === 1 ? 'account' : 'accounts'} in this view</span></div><span class="series-heading-rule" aria-hidden="true"></span></div>`);
    g.items.forEach(c => {
      let due = 0, rec = 0;
      const clientEntries = entriesByClient.get(c.id) || [];
      clientEntries.forEach(e => {
        due += Number(e.amount_due || 0);
        rec += Number(e.amount_received || 0);
      });
      const bal = Number(c.header_balance || 0) + due - rec;
      const balCls = bal > 0 ? 'neg' : bal < 0 ? 'pos' : '';
      const caseCount = new Set([
        ...clientEntries.map(e => e.case_id).filter(Boolean),
        ...(casesByClient.get(c.id) || [])
      ]).size;
      const balanceLabel = bal > 0 ? 'Outstanding' : bal < 0 ? 'Credit balance' : 'Settled balance';
      chunks.push(`
        <article class="client-card${c.is_active === false ? ' is-inactive' : ''}" onclick="openClientLedger('${clientDisplayText(c.id)}')" aria-label="${clientDisplayText(c.client_code)} client account">
          <div class="cc-top"><span class="cc-no">${clientDisplayText(c.client_code)}</span><span class="cc-series">${clientDisplayText(sc)} series</span>${c.is_active === false ? '<span class="cc-inactive">INACTIVE</span>' : ''}</div>
          <h2 class="cc-name">${clientDisplayText(c.client_name || 'Unnamed client')}</h2>
          <div class="cc-context"><span>${caseCount} ${caseCount === 1 ? 'case' : 'cases'}</span><span>${clientEntries.length} active ${clientEntries.length === 1 ? 'entry' : 'entries'}</span></div>
          <dl class="cc-contact">
            <div class="cc-row"><dt>City</dt><dd>${clientDisplayText(c.city || 'Not provided')}</dd></div>
            <div class="cc-row"><dt>Phone</dt><dd>${clientDisplayText(c.phone || 'Not provided')}</dd></div>
            <div class="cc-row"><dt>Email</dt><dd>${clientDisplayText(c.email || 'Not provided')}</dd></div>
          </dl>
          <div class="cc-balance ${balCls}"><span class="cc-balance-label">${balanceLabel}</span><div><span class="currency">PKR</span><strong class="cc-bal">${fmt(bal)}</strong></div></div>
          <div class="cc-footer"><button class="btn cc-open br-primary" data-action-icon="↗" type="button" onclick="event.stopPropagation();openClientLedger('${clientDisplayText(c.id)}')" aria-label="Open ledger for ${clientDisplayText(c.client_code)}">Open ledger</button></div>
        </article>`);
    });
  });
  grid.innerHTML = chunks.join('');
};

openClientModal = function() {
  ['cCode','cName','cCity','cEmail','cPhone'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('cHeader').value = '0';
  ['rS1','rS2','rS3','rS4'].forEach(id => { document.getElementById(id).value = '0'; });
  openModal('modalClient');
};

saveClient = async function() {
  const code = document.getElementById('cCode').value.trim();
  if (!code) return toast('Client code required');
  const payload = {
    series_id: document.getElementById('cSeries').value || null,
    client_code: code,
    client_name: document.getElementById('cName').value.trim(),
    city: document.getElementById('cCity').value.trim(),
    email: (document.getElementById('cEmail') && document.getElementById('cEmail').value.trim()) || null,
    phone: (document.getElementById('cPhone') && document.getElementById('cPhone').value.trim()) || null,
    header_balance: Number(document.getElementById('cHeader').value) || 0
  };
  const rates = { S1: Number(document.getElementById('rS1').value)||0, S2: Number(document.getElementById('rS2').value)||0, S3: Number(document.getElementById('rS3').value)||0, S4: Number(document.getElementById('rS4').value)||0 };
  if (!sb) return toast('Supabase required');
  let { data, error } = await sb.from('clients').insert(payload).select().single();
  if (error && (String(error.message).includes('email') || String(error.message).includes('phone'))) {
    delete payload.email; delete payload.phone;
    const r2 = await sb.from('clients').insert(payload).select().single();
    data = r2.data; error = r2.error;
    if (!error) toast('Client saved (run migration 003 for email/phone)');
  }
  if (error) return toast(error.message);
  const rateRows = Object.entries(rates).map(([stage, amount]) => ({ client_id: data.id, stage, amount }));
  await sb.from('client_stage_rates').upsert(rateRows, { onConflict: 'client_id,stage' });
  toast('Client saved');
  closeModal('modalClient');
  await loadClients(); renderClients(); loadDashboard();
};

openClientLedger = async function(clientId) {
  currentClientId = clientId; currentViewMode = false;
  const c = mem.clients.find(x => x.id === clientId);
  if (!c) return;
  const title = document.getElementById('ledgerTitle');
  if (title) title.textContent = c.client_code + ' · Ledger';
  const sub = document.getElementById('ledgerSub');
  if (sub) sub.textContent = (c.client_name || '—');
  let due = 0, rec = 0;
  const rows = mem.entries.filter(e => e.client_id === clientId);
  activeEntries(rows).forEach(e => { due += Number(e.amount_due || 0); rec += Number(e.amount_received || 0); });
  const balEl = document.getElementById('lhBal');
  if (balEl) balEl.textContent = fmt(Number(c.header_balance || 0) + due - rec);
  if (typeof renderStageOutstanding === 'function') renderStageOutstanding(rows);
  if (typeof populateLedgerCaseFilter === 'function') populateLedgerCaseFilter(rows);
  window._ledgerRows = rows;
  if (typeof renderClientEntries === 'function') renderClientEntries(rows);
  showPage('ledger');
};

function populateLedgerCaseFilter(rows) {
  const bar = document.getElementById('caseFilterBar');
  const sel = document.getElementById('ledgerCaseFilter');
  if (!sel) return;
  const cases = {};
  rows.forEach(e => {
    if (e.cases?.id) cases[e.cases.id] = e.cases.tm_no || e.cases.application_name || e.cases.folder_no || e.cases.id.slice(0, 8);
  });
  const keys = Object.keys(cases);
  if (bar) bar.style.display = keys.length ? 'flex' : 'none';
  sel.innerHTML = '<option value="">All cases</option>' +
    keys.map(k => `<option value="${clientDisplayText(k)}">${clientDisplayText(cases[k])}</option>`).join('');
}
function filterLedgerByCase() {
  const id = document.getElementById('ledgerCaseFilter').value;
  let rows = window._ledgerRows || [];
  if (id) rows = rows.filter(e => e.cases?.id === id);
  if (typeof renderStageOutstanding === 'function') renderStageOutstanding(rows);
  if (typeof renderClientEntries === 'function') renderClientEntries(rows);
}
function renderStageOutstanding(rows) {
  const box = document.getElementById('stageOutstanding');
  if (!box) return;
  box.style.display = 'none';
  box.innerHTML = '';
}

renderClientEntries = function(rows) {
  const tbody = document.querySelector('#clientLedgerTable tbody');
  if (!tbody) return;
  let list = [...rows].sort((a, b) => (b.entry_date||'').localeCompare(a.entry_date||'') || (b.created_at||'').localeCompare(a.created_at||''));
  if (currentViewMode) list = list.slice(0, 6);
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty">No entries</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(e => {
    const tm = clientDisplayText(e.cases?.tm_no || e.cases?.folder_no || e.cases?.application_name || '—');
    const voided = !!e.voided_at;
    let actions = '';
    if (!voided && e.id) {
      if (e.entry_type === 'receiving') actions += `<button class="btn sm ok" onclick="event.stopPropagation();printAck('${clientDisplayText(e.id)}')">Print Ack</button> `;
      actions += `<button class="btn sm del" onclick="event.stopPropagation();voidEntry('${clientDisplayText(e.id)}')">Void</button>`;
    }
    return `<tr class="${clientDisplayText(e.entry_type)}-row" style="${voided?'opacity:.45;text-decoration:line-through;':''}">
      <td class="date-cell">${clientDisplayText(e.entry_date||'')}</td>
      <td>${voided ? clientDisplayText(e.entry_type)+' · VOID' : clientDisplayText(e.entry_type)}</td>
      <td>${stageBadge(e.stage)}</td>
      <td class="folder-no"><strong>${tm}</strong></td>
      <td>${clientDisplayText(e.details||'')}</td>
      <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
      <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
      <td class="date-cell no-print">${actions}</td>
    </tr>`;
  }).join('');
};

function newRequestId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return (prefix || 'tx') + '-' + crypto.randomUUID();
  }
  return (prefix || 'tx') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}
window.newBrandexRequestId = newRequestId;

function formatLedgerRpcError(error, fallback) {
  const msg = String((error && error.message) || fallback || 'Operation failed');
  if (/does not exist|Could not find the function/i.test(msg)) {
    return 'Database update (migration 008) is required before this action can complete safely. No record was changed.';
  }
  return msg;
}
window.formatLedgerRpcError = formatLedgerRpcError;

function openAuthorizedReasonDialog(titleText, confirmLabel, onConfirm) {
  let modal = document.getElementById('modalAuthReason');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modalAuthReason';
    modal.className = 'mo';
    modal.innerHTML = '<form class="mbox" id="authReasonForm" style="max-width:460px;">' +
      '<div class="mh"><div class="mt" id="authReasonTitle">CONFIRM ACTION</div><button class="mc-btn" type="button" data-close-reason>×</button></div>' +
      '<div class="mb"><p class="form-note" style="margin-bottom:10px;">Authorized role required. This action is permanently recorded in the office-only activity log.</p>' +
      '<label class="flbl" for="authReasonInput">Reason (required) *</label>' +
      '<textarea class="fi" id="authReasonInput" data-preserve-case="1" rows="3" required minlength="3" placeholder="Explain why this entry is being changed or voided"></textarea>' +
      '<p id="authReasonError" role="alert" style="color:var(--accent);font-size:12px;margin-top:6px;"></p></div>' +
      '<div class="mf"><button class="btn" type="button" data-close-reason>Cancel</button>' +
      '<button class="btn del" type="submit" id="authReasonSubmit">Confirm</button></div></form>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (event) {
      if (event.target === modal || event.target.closest('[data-close-reason]')) modal.classList.remove('open');
    });
  }
  const titleEl = document.getElementById('authReasonTitle');
  const submitEl = document.getElementById('authReasonSubmit');
  const inputEl = document.getElementById('authReasonInput');
  const errEl = document.getElementById('authReasonError');
  const formEl = document.getElementById('authReasonForm');
  titleEl.textContent = titleText || 'CONFIRM ACTION';
  submitEl.textContent = confirmLabel || 'Confirm';
  inputEl.value = '';
  errEl.textContent = '';
  formEl.onsubmit = async function (event) {
    event.preventDefault();
    const reason = inputEl.value.trim();
    if (reason.length < 3) {
      errEl.textContent = 'Enter a clear reason (at least 3 characters).';
      return;
    }
    submitEl.disabled = true;
    errEl.textContent = '';
    try {
      const ok = await onConfirm(reason);
      if (ok !== false) modal.classList.remove('open');
    } catch (err) {
      errEl.textContent = formatLedgerRpcError(err, 'Action failed');
    } finally {
      submitEl.disabled = false;
    }
  };
  modal.classList.add('open');
  setTimeout(() => inputEl.focus(), 50);
}
window.openAuthorizedReasonDialog = openAuthorizedReasonDialog;

async function voidEntry(id) {
  if (!sb) return toast('SUPABASE REQUIRED');
  const entry = (mem.entries || []).find(row => row.id === id);
  if (!entry || entry.voided_at) return toast('Active entry not found. Refresh the ledger.');
  openAuthorizedReasonDialog('VOID LEDGER ENTRY', 'Void Entry', async function (reason) {
    const result = await sb.rpc('ledger_void_entry_authorized', {
      p_entry_id: id,
      p_reason: reason
    });
    if (result.error) {
      const msg = formatLedgerRpcError(result.error, 'Void failed');
      toast(msg);
      throw new Error(msg);
    }
    await loadEntries();
    await loadDashboard();
    if (currentClientId) await openClientLedger(currentClientId);
    toast('Entry voided · retained in office activity history');
    return true;
  });
}

const _openChargeModalGaps = typeof openChargeModal === 'function' ? openChargeModal : function(){};
openChargeModal = function(preClientId) {
  window._chargeRequestId = newRequestId('chg');
  _openChargeModalGaps(preClientId);
  if (document.getElementById('chAppName')) document.getElementById('chAppName').value = '';
};

saveCharge = async function() {
  const clientId = document.getElementById('chClient').value;
  const tm = document.getElementById('chTM').value.trim();
  const stage = document.getElementById('chStage').value;
  const amount = Number(document.getElementById('chAmount').value);
  if (!clientId || !Number.isFinite(amount) || amount <= 0) return toast('Client and a positive amount are required');
  if (stage !== 'S1' && !tm) return toast('Trademark number required for ' + stageLabel(stage));
  const folder = document.getElementById('chFolder')?.value.trim() || null;
  const appName = document.getElementById('chAppName')?.value.trim() || null;
  const classRaw = document.getElementById('chClass')?.value || '';
  const classNo = classRaw ? Number(classRaw) : null;
  const entryDate = document.getElementById('chDate')?.value || today();
  const details = document.getElementById('chDetails')?.value.trim() || (stageLabel(stage) + ' fee');
  if (!window._chargeRequestId) window._chargeRequestId = newRequestId('chg');
  if (!sb) return toast('Supabase required');
  try {
    const { data, error } = await sb.rpc('ledger_post_charge', {
      p_client_id: clientId,
      p_tm_no: tm || null,
      p_folder_no: folder,
      p_application_name: appName,
      p_class_no: Number.isFinite(classNo) && classNo >= 1 && classNo <= 45 ? classNo : null,
      p_stage: stage,
      p_entry_date: entryDate,
      p_amount: amount,
      p_details: details,
      p_evidence_path: window._pendingEvidencePath || null,
      p_request_id: window._chargeRequestId
    });
    if (error) return toast(formatLedgerRpcError(error, 'Could not save charge'));
    window._chargeRequestId = null;
    toast(data && data.duplicate ? 'Charge already recorded (duplicate prevented)' : 'Charge posted');
    closeModal('modalCharge');
    await loadEntries(); loadDashboard();
    if (currentClientId === clientId) openClientLedger(clientId);
  } catch (err) {
    toast('Could not save charge: ' + (err && err.message ? err.message : 'Network error'));
  }
};

const _openReceivingModalGaps = typeof openReceivingModal === 'function' ? openReceivingModal : function(){};
openReceivingModal = function(preClientId) {
  window._receivingRequestId = newRequestId('rec');
  _openReceivingModalGaps(preClientId);
  const rcRef = document.getElementById('rcReceiptNo');
  if (rcRef) rcRef.value = '';
  const sel = document.getElementById('rcClient');
  if (sel) {
    populateLinkedCharges(preClientId || sel.value);
    sel.onchange = function() { populateLinkedCharges(sel.value); };
  }
  onPaymentMethodChange();
};

function populateLinkedCharges(clientId) {
  const sel = document.getElementById('rcLinkedCharge');
  if (!sel) return;
  const charges = activeEntries(mem.entries).filter(e => e.client_id === clientId && e.entry_type === 'charge');
  sel.innerHTML = '<option value="">— None —</option>' + charges.map(e => {
    const tm = e.cases?.tm_no || e.cases?.application_name || '';
    return '<option value="'+clientDisplayText(e.id)+'" data-stage="'+clientDisplayText(e.stage||'')+'">'+clientDisplayText(e.entry_date||'')+' · '+clientDisplayText(stageLabel(e.stage))+' · Due '+fmt(e.amount_due)+' '+clientDisplayText(tm)+'</option>';
  }).join('');
  sel.onchange = function() {
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.dataset.stage) document.getElementById('rcStage').value = opt.dataset.stage;
  };
}

saveReceiving = async function() {
  const clientId = document.getElementById('rcClient').value;
  const amount = Number(document.getElementById('rcAmount').value);
  if (!clientId || !Number.isFinite(amount) || amount <= 0) return toast('Client and a positive amount are required');
  const tm = document.getElementById('rcTM').value.trim();
  const stage = document.getElementById('rcStage').value || null;
  const method = document.getElementById('rcMethod').value;
  const bankDate = document.getElementById('rcBankDate')?.value || null;
  const customRef = document.getElementById('rcReceiptNo')?.value.trim() || '';
  const receiptNo = customRef || ('R-' + Date.now().toString().slice(-8));
  const linked = document.getElementById('rcLinkedCharge')?.value || null;
  const entryDate = document.getElementById('rcDate')?.value || today();
  if (!window._receivingRequestId) window._receivingRequestId = newRequestId('rec');
  if (!sb) return toast('Supabase required');
  try {
    let details = document.getElementById('rcNotes').value.trim() || 'Payment received';
    if (bankDate && method !== 'Cash') details += ' · Transfer date: ' + bankDate;
    // Transactional server RPC: strictly validates linked_entry_id & client/case ownership.
    // NEVER strips linked_entry_id or retries unallocated on error.
    const receivingEvidence = window._pendingReceivingEvidencePath || null;
    const receivingRpc = receivingEvidence ? 'ledger_post_receiving_with_evidence' : 'ledger_post_receiving';
    const { data, error } = await sb.rpc(receivingRpc, {
      p_client_id: clientId,
      p_tm_no: tm || null,
      p_stage: stage,
      p_entry_date: entryDate,
      p_amount: amount,
      p_payment_method: method,
      p_details: details,
      p_receipt_no: receiptNo,
      p_linked_entry_id: linked || null,
      p_request_id: window._receivingRequestId,
      ...(receivingEvidence ? {p_evidence_path:receivingEvidence} : {})
    });
    if (error) return toast(formatLedgerRpcError(error, 'Payment could not be saved'));
    window._receivingRequestId = null;
    toast(data && data.duplicate ? 'Payment already recorded (duplicate prevented)' : 'Payment saved · Print Ack from ledger when ready');
    closeModal('modalReceiving');
    await loadEntries(); loadDashboard();
    if (currentClientId === clientId) openClientLedger(clientId);
  } catch (err) {
    toast('Could not save payment: ' + (err && err.message ? err.message : 'Network error'));
  }
};

async function openEditCaseModal() {
  if (!currentClientId) return toast('Open a client ledger first');
  const rows = (mem.entries || []).filter(e => e.client_id === currentClientId && e.cases);
  const cases = {};
  rows.forEach(e => { if (e.cases?.id) cases[e.cases.id] = e.cases; });
  const sel = document.getElementById('ecCaseSelect');
  if (!sel) return toast('Edit case modal missing');
  const keys = Object.keys(cases);
  if (!keys.length) return toast('No cases for this client');
  sel.innerHTML = keys.map(id => {
    const c = cases[id];
    return `<option value="${clientDisplayText(id)}">${clientDisplayText(c.tm_no || c.application_name || c.folder_no || id.slice(0,8))}</option>`;
  }).join('');
  onEditCaseSelect();
  openModal('modalEditCase');
}
function onEditCaseSelect() {
  const id = document.getElementById('ecCaseSelect').value;
  document.getElementById('ecCaseId').value = id;
  const rows = (mem.entries || []).filter(e => e.cases?.id === id);
  const c = rows[0]?.cases || {};
  document.getElementById('ecTM').value = c.tm_no || '';
  document.getElementById('ecFolder').value = c.folder_no || '';
  document.getElementById('ecAppName').value = c.application_name || '';
  if (document.getElementById('ecClass')) document.getElementById('ecClass').value = c.class_no || '';
  if (document.getElementById('ecDriveFolderId')) document.getElementById('ecDriveFolderId').value = c.drive_folder_id || '';
  if (document.getElementById('ecDriveFolderName')) document.getElementById('ecDriveFolderName').textContent = c.drive_folder_id ? 'DRIVE FOLDER LINKED' : 'NO DRIVE FOLDER SELECTED';
}
async function saveEditCase() {
  const id = document.getElementById('ecCaseId').value;
  if (!id || !sb) return;
  try {
    const classValue = document.getElementById('ecClass').value;
    const driveFolderId = document.getElementById('ecDriveFolderId').value.trim();
    const payload = {
      tm_no: document.getElementById('ecTM').value.trim() || null,
      folder_no: document.getElementById('ecFolder').value.trim() || null,
      application_name: document.getElementById('ecAppName').value.trim() || null
    };
    const schema = await sb.from('cases').select('class_no, drive_folder_id').eq('id', id).maybeSingle();
    if (schema.error && /class_no|drive_folder_id|column .* does not exist/i.test(schema.error.message || '')) {
      if (classValue) return toast('CLASS CANNOT BE SAVED YET: DATABASE MIGRATION 007 IS REQUIRED. OTHER CASE FIELDS WERE NOT CHANGED.');
      if (driveFolderId) return toast('DRIVE FOLDER CANNOT BE SAVED YET: DATABASE MIGRATION 007 IS REQUIRED. OTHER CASE FIELDS WERE NOT CHANGED.');
    } else if (schema.error) {
      return toast('CASE COULD NOT BE CHECKED: ' + schema.error.message);
    } else {
      payload.class_no = classValue ? Number(classValue) : null;
      payload.drive_folder_id = driveFolderId || null;
    }
    const { error } = await sb.from('cases').update(payload).eq('id', id);
    if (error) return toast('CASE UPDATE FAILED: ' + error.message);
    toast('Case updated');
    closeModal('modalEditCase');
    await loadEntries();
    if (currentClientId) openClientLedger(currentClientId);
  } catch (err) {
    toast('Case update failed: ' + (err && err.message ? err.message : 'Network error'));
  }
}

console.log('Brandex gaps v5 core loaded (accounts + methods)');

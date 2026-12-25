// ============================================================
// CONFIG — loaded from runtime-config.js (server env secrets)
// or localStorage overrides (bx_supabase_url / bx_supabase_anon)
// ============================================================
function safeSupabaseUrl(candidate) {
  if (!candidate) return '';
  try {
    const parsed = new URL(String(candidate).trim());
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
      return parsed.origin;
    }
  } catch (_) { /* ignore invalid stored URL */ }
  return '';
}

const runtimeCfg = window.__BRANDEX_CONFIG__ || {};
const runtimeUrl = safeSupabaseUrl(runtimeCfg.supabaseUrl);
const runtimeAnon = runtimeCfg.supabaseAnon ? String(runtimeCfg.supabaseAnon).trim() : '';

const storedUrl = safeSupabaseUrl(localStorage.getItem('bx_supabase_url'));
const storedAnon = String(localStorage.getItem('bx_supabase_anon') || '').trim();

const SUPABASE_URL = runtimeUrl || storedUrl;
const SUPABASE_ANON = runtimeUrl ? runtimeAnon : (storedUrl ? storedAnon : '');

let sb = null;
if (SUPABASE_URL && SUPABASE_ANON && typeof supabase !== 'undefined' && typeof supabase.createClient === 'function') {
  sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
}

let mem = {
  series: [
    { id: 's1', code: 'A', name: 'A-Series', prefix: 'A-' },
    { id: 's2', code: 'X', name: 'X-Series', prefix: 'X-' }
  ],
  clients: [],
  rates: {},
  cases: [],
  entries: []
};

let currentClientId = null;
let currentViewMode = false;
let selectedRows = new Set();

let _toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = String(msg == null ? '' : msg);
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
function escHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmt(n) {
  if (n == null || isNaN(n)) return '0';
  return Number(n).toLocaleString('en-PK', { maximumFractionDigits: 0 });
}
function normalizeTM(tm) {
  if (!tm) return null;
  const d = String(tm).replace(/[^0-9]/g, '');
  return d || null;
}
async function lookupCaseByTM(tm, selectedClientId, selectedClass, selectedFolder) {
  const tmNorm = normalizeTM(tm);
  if (!tmNorm || !sb || !selectedClientId) return null;
  try {
    let q = sb.from('cases')
      .select('id, tm_no, application_name, folder_no, case_ref, class_no, client_id, clients(client_code, client_name)')
      .eq('tm_no_normalized', tmNorm).eq('client_id', selectedClientId);
    const { data, error } = await q;
    if (error) { console.warn('Case lookup failed:', error.message); return null; }
    let rows = data || [];
    if (selectedClass) rows = rows.filter(c => c.class_no == null || String(c.class_no) === String(selectedClass));
    if (selectedFolder) rows = rows.filter(c => !c.folder_no || String(c.folder_no).trim().toUpperCase() === selectedFolder.trim().toUpperCase());
    return rows.length === 1 ? rows[0] : null;
  } catch (err) {
    console.warn('Case lookup error:', err && err.message ? err.message : err);
    return null;
  }
}
function selectedLedgerCase(prefix) {
  const tm = normalizeTM(document.getElementById(prefix+'TM')?.value);
  const client = document.getElementById(prefix+'Client')?.value;
  if (!tm || !client) return null;
  const cls = prefix==='ch' ? document.getElementById('chClass')?.value : null;
  const folder = prefix==='ch' ? document.getElementById('chFolder')?.value.trim().toUpperCase() : null;
  const rows=new Map();
  (mem.cases || []).forEach(c=>{if(c.client_id===client && normalizeTM(c.tm_no)===tm) rows.set(c.id,c);});
  (mem.entries || []).forEach(e=>{if(e.client_id===client && e.cases && normalizeTM(e.cases.tm_no)===tm && !rows.has(e.cases.id)) rows.set(e.cases.id,e.cases);});
  const linked=prefix==='rc' && document.getElementById('rcLinkedCharge')?.value;
  if(linked) return (mem.entries||[]).find(e=>e.id===linked && e.client_id===client)?.case_id || null;
  const options=[...rows.values()].filter(c=>(!cls || c.class_no==null || String(c.class_no)===String(cls)) && (!folder || !c.folder_no || String(c.folder_no).trim().toUpperCase()===folder));
  return options.length===1?options[0].id:null;
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function openModal(id) { document.getElementById(id).classList.add('open'); }

function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.ni').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + name);
  if (page) page.classList.add('active');
  const nav = document.querySelector(`.ni[data-page="${name}"]`);
  if (nav) nav.classList.add('active');
  if (name === 'dashboard') loadDashboard();
  if (name === 'clients') renderClients();
}

document.querySelectorAll('.ni').forEach(ni => {
  ni.addEventListener('click', () => showPage(ni.dataset.page));
});

async function loadSeries() {
  if (sb) {
    try {
      const { data, error } = await sb.from('series').select('*').order('sort_order');
      if (error) return toast('Could not load series: ' + error.message);
      if (data) mem.series = data;
    } catch (err) {
      return toast('Could not load series: ' + (err && err.message ? err.message : 'Network error'));
    }
  }
  const sel = document.getElementById('seriesFilter');
  const cSeries = document.getElementById('cSeries');
  const opts = mem.series.map(s => `<option value="${escHtml(s.id)}">${escHtml(s.code)} — ${escHtml(s.name)}</option>`).join('');
  if (sel) sel.innerHTML = '<option value="">All Series</option>' + opts;
  if (cSeries) cSeries.innerHTML = opts;
}

async function loadClients() {
  if (sb) {
    try {
      const { data, error } = await sb.from('clients').select('*, series(code,name,prefix), client_stage_rates(*)').order('client_code');
      if (error) return toast('Could not load clients: ' + error.message);
      if (data) {
        mem.clients = data;
        mem.rates = {};
        data.forEach(c => {
          mem.rates[c.id] = {};
          (c.client_stage_rates || []).forEach(r => { mem.rates[c.id][r.stage] = r.amount; });
        });
      }
    } catch (err) {
      return toast('Could not load clients: ' + (err && err.message ? err.message : 'Network error'));
    }
  }
}

async function loadEntries() {
  if (sb) {
    try {
      const { data, error } = await sb.from('ledger_entries')
        .select('*, clients(client_code, client_name), cases(tm_no, folder_no, application_name)')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) return toast('Could not load ledger entries: ' + error.message);
      if (data) mem.entries = data;
    } catch (err) {
      return toast('Could not load ledger entries: ' + (err && err.message ? err.message : 'Network error'));
    }
  }
}

async function loadDashboard() {
  try {
    await Promise.all([loadSeries(), loadClients(), loadEntries()]);
  } catch (err) {
    toast('Dashboard refresh failed: ' + (err && err.message ? err.message : 'Network error'));
  }
  const clients = mem.clients.length;
  let due = 0, rec = 0;
  mem.entries.forEach(e => {
    due += Number(e.amount_due || 0);
    rec += Number(e.amount_received || 0);
  });
  const outstanding = due - rec;
  document.getElementById('statClients').textContent = clients;
  document.getElementById('statReceived').textContent = fmt(rec);
  document.getElementById('statOutstanding').textContent = fmt(outstanding);
  document.getElementById('statEntries').textContent = mem.entries.length;
  document.getElementById('navClients').textContent = clients;
  document.getElementById('navOutstanding').textContent = fmt(outstanding);

  const tbody = document.querySelector('#recentTable tbody');
  if (!tbody) return;
  if (!mem.entries.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">No entries yet — add a client, then post a charge or receiving</td></tr>';
    return;
  }
  tbody.innerHTML = mem.entries.slice(0, 10).map(e => {
    const code = escHtml(e.clients?.client_code || '—');
    const tm = escHtml(e.cases?.tm_no || e.cases?.application_name || e.details || '—');
    const stageClass = e.stage ? escHtml(e.stage.toLowerCase()) : '';
    const stageHtml = e.stage ? `<span class="stage-b ${stageClass}">${escHtml(e.stage)}</span>` : '—';
    return `<tr class="${escHtml(e.entry_type)}-row">
      <td class="date-cell">${escHtml(e.entry_date || '')}</td>
      <td>${code}</td>
      <td>${escHtml(e.entry_type)}</td>
      <td>${stageHtml}</td>
      <td>${tm}</td>
      <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
      <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
    </tr>`;
  }).join('');
}

function renderClients() {
  const q = (document.getElementById('clientSearch').value || '').toLowerCase();
  const seriesId = document.getElementById('seriesFilter').value;
  const grid = document.getElementById('clientsGrid');
  let list = mem.clients;
  if (seriesId) list = list.filter(c => c.series_id === seriesId);
  if (q) list = list.filter(c =>
    (c.client_code || '').toLowerCase().includes(q) ||
    (c.client_name || '').toLowerCase().includes(q) ||
    (c.city || '').toLowerCase().includes(q)
  );
  if (!list.length) {
    grid.innerHTML = '<div class="empty">No clients yet. Click + New Client to start.</div>';
    return;
  }
  grid.innerHTML = list.map(c => {
    const seriesCode = c.series?.code || mem.series.find(s => s.id === c.series_id)?.code || '—';
    let due = 0, rec = 0;
    mem.entries.filter(e => e.client_id === c.id).forEach(e => {
      due += Number(e.amount_due || 0);
      rec += Number(e.amount_received || 0);
    });
    const bal = Number(c.header_balance || 0) + due - rec;
    const balCls = bal > 0 ? 'neg' : bal < 0 ? 'pos' : '';
    return `
      <div class="client-card" onclick="openClientLedger('${escHtml(c.id)}')">
        <div class="cc-top">
          <div class="cc-no">${escHtml(c.client_code)}</div>
          <div class="cc-series">${escHtml(seriesCode)}</div>
        </div>
        <div class="cc-name">${escHtml(c.client_name || '—')}</div>
        <div class="cc-divider"></div>
        <div class="cc-row"><span>City</span><span>${escHtml(c.city || '—')}</span></div>
        <div class="cc-row"><span>Balance</span><span class="cc-bal ${balCls}">${fmt(bal)}</span></div>
      </div>`;
  }).join('');
}

async function openClientLedger(clientId) {
  currentClientId = clientId;
  currentViewMode = false;
  const c = mem.clients.find(x => x.id === clientId);
  if (!c) return;
  document.getElementById('ledgerTitle').textContent = c.client_code + ' · Ledger';
  document.getElementById('lhCode').textContent = c.client_code;
  document.getElementById('lhName').textContent = c.client_name || '—';
  let due = 0, rec = 0;
  const rows = mem.entries.filter(e => e.client_id === clientId);
  rows.forEach(e => { due += Number(e.amount_due || 0); rec += Number(e.amount_received || 0); });
  const bal = Number(c.header_balance || 0) + due - rec;
  document.getElementById('lhBal').textContent = fmt(bal);
  renderClientEntries(rows);
  showPage('ledger');
}

function renderClientEntries(rows) {
  const tbody = document.querySelector('#clientLedgerTable tbody');
  tbody.innerHTML = '';
  let list = [...rows].sort((a, b) => (b.entry_date || '').localeCompare(a.entry_date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  if (currentViewMode) list = list.slice(0, 6);
  list.forEach(e => {
    const tm = e.cases?.tm_no || e.cases?.folder_no || e.cases?.application_name || '—';
    tbody.innerHTML += `<tr class="${e.entry_type}-row">
      <td class="date-cell">${e.entry_date || ''}</td>
      <td>${e.entry_type}</td>
      <td>${e.stage ? `<span class="stage-b ${e.stage.toLowerCase()}">${e.stage}</span>` : '—'}</td>
      <td class="folder-no">${tm}</td>
      <td>${e.details || ''}</td>
      <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
      <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
      <td class="date-cell">${e.receipt_no || ''}</td>
    </tr>`;
  });
  if (!list.length) tbody.innerHTML = '<tr><td colspan="8" class="empty">No entries</td></tr>';
}

function toggleCurrentView() {
  currentViewMode = !currentViewMode;
  toast(currentViewMode ? 'Current view: last entry + 5 previous' : 'Full ledger');
  openClientLedger(currentClientId);
}

function openClientModal() {
  document.getElementById('cCode').value = '';
  document.getElementById('cName').value = '';
  document.getElementById('cCity').value = '';
  document.getElementById('cHeader').value = '0';
  document.getElementById('cBank').value = '';
  document.getElementById('cIban').value = '';
  document.getElementById('rS1').value = '0';
  document.getElementById('rS2').value = '0';
  document.getElementById('rS3').value = '0';
  document.getElementById('rS4').value = '0';
  openModal('modalClient');
}

async function saveClient() {
  const code = document.getElementById('cCode').value.trim();
  if (!code) return toast('Client code required');
  const payload = {
    series_id: document.getElementById('cSeries').value || null,
    client_code: code,
    client_name: document.getElementById('cName').value.trim(),
    city: document.getElementById('cCity').value.trim(),
    postal_address: (document.getElementById('cPostalAddress')?.value || '').trim() || null,
    header_balance: Number(document.getElementById('cHeader').value) || 0,
    bank_name: document.getElementById('cBank').value.trim(),
    bank_iban: document.getElementById('cIban').value.trim()
  };
  const rates = {
    S1: Number(document.getElementById('rS1').value) || 0,
    S2: Number(document.getElementById('rS2').value) || 0,
    S3: Number(document.getElementById('rS3').value) || 0,
    S4: Number(document.getElementById('rS4').value) || 0
  };
  if (sb) {
    let { data, error } = await sb.from('clients').insert(payload).select().single();
    if (error && String(error.message).includes('postal_address')) {
      delete payload.postal_address;
      ({ data, error } = await sb.from('clients').insert(payload).select().single());
      if (!error) toast('Client saved. Mailing address will save after the database migration is applied.');
    }
    if (error) return toast(error.message);
    const rateRows = Object.entries(rates).map(([stage, amount]) => ({ client_id: data.id, stage, amount }));
    await sb.from('client_stage_rates').upsert(rateRows, { onConflict: 'client_id,stage' });
    toast('Client saved');
  } else {
    const id = 'c' + Date.now();
    mem.clients.push({ id, ...payload, series: mem.series.find(s => s.id === payload.series_id) });
    mem.rates[id] = rates;
    toast('Client saved (local)');
  }
  closeModal('modalClient');
  await loadClients();
  renderClients();
  loadDashboard();
}

function openChargeModal(preClientId) {
  const sel = document.getElementById('chClient');
  const activeClients = mem.clients.filter(c => c.is_active !== false);
  if (preClientId && !activeClients.some(c => c.id === preClientId)) return toast('THIS CLIENT IS INACTIVE. RESTORE IT BEFORE POSTING A CHARGE.');
  if (!activeClients.length) return toast('CREATE OR RESTORE AN ACTIVE CLIENT FIRST.');
  sel.innerHTML = activeClients.map(c => `<option value="${escHtml(c.id)}">${escHtml(c.client_code)} — ${escHtml(c.client_name || '')}</option>`).join('');
  if (preClientId) sel.value = preClientId;
  document.getElementById('chTM').value = '';
  document.getElementById('chFolder').value = '';
  document.getElementById('chStage').value = 'S1';
  document.getElementById('chAmount').value = '';
  document.getElementById('chDetails').value = '';
  document.getElementById('chDate').value = today();
  onChargeClientChange();
  openModal('modalCharge');
  bindTMLookup('chTM', 'chTMInfo');
}
function onChargeClientChange() { applyStageRate(); }
function applyStageRate() {
  const clientId = document.getElementById('chClient').value;
  const stage = document.getElementById('chStage').value;
  const rate = (mem.rates[clientId] || {})[stage];
  if (rate != null) document.getElementById('chAmount').value = rate;
}

async function saveCharge() {
  const clientId = document.getElementById('chClient').value;
  const tm = document.getElementById('chTM').value.trim();
  const stage = document.getElementById('chStage').value;
  const amount = Number(document.getElementById('chAmount').value);
  if (!clientId || !amount) return toast('Client and amount required');
  // TM required for S2–S4; Stage 1 (filing) may not have TM yet
  if (stage !== 'S1' && !tm) return toast('TRADEMARK NUMBER REQUIRED FOR ' + stage + ' (ALLOTTED FROM ACKNOWLEDGMENT ONWARD)');

  const tmNorm = normalizeTM(tm);
  let caseId = null;

  if (sb) {
    if (tmNorm) {
      let { data: existing } = await sb.from('cases').select('id, application_name, tm_no').eq('tm_no_normalized', tmNorm).eq('client_id', clientId).maybeSingle();
      if (existing) caseId = existing.id;
      else {
        const casePayload = {
          client_id: clientId, tm_no: tm, folder_no: document.getElementById('chFolder').value.trim() || null
        };
        const classNo = document.getElementById('chClass')?.value;
        if (classNo) casePayload.class_no = Number(classNo);
        const { data: created, error } = await sb.from('cases').insert(casePayload).select().single();
        if (error) return toast(error.message);
        caseId = created.id;
      }
    } else {
      // Stage 1 pre-TM: placeholder case (folder only)
      const folder = document.getElementById('chFolder').value.trim() || null;
      const casePayload = { client_id: clientId, tm_no: null, folder_no: folder };
      const classNo = document.getElementById('chClass')?.value;
      if (classNo) casePayload.class_no = Number(classNo);
      const { data: created, error } = await sb.from('cases').insert(casePayload).select().single();
      if (error) return toast(error.message);
      caseId = created.id;
    }
    const chargeRow = {
      client_id: clientId,
      case_id: caseId,
      entry_date: document.getElementById('chDate').value || today(),
      entry_type: 'charge',
      stage,
      details: document.getElementById('chDetails').value.trim() || `Stage ${stage} fee`,
      amount_due: amount
    };
    if (window._pendingEvidencePath) chargeRow.evidence_path = window._pendingEvidencePath;
    const { error: e2 } = await sb.from('ledger_entries').insert(chargeRow);
    if (e2) return toast(e2.message);
    toast('Charge posted');
  } else {
    toast('Connect Supabase to save charges');
  }
  closeModal('modalCharge');
  await loadEntries();
  loadDashboard();
  if (currentClientId === clientId) openClientLedger(clientId);
}

function bindTMLookup(inputId, infoId) {
  const el = document.getElementById(inputId);
  if (!el || el.dataset.bound) return;
  el.dataset.bound = '1';
  el.addEventListener('blur', async () => {
    const data = await lookupCaseByTM(el.value);
    let info = document.getElementById(infoId);
    if (!info) {
      info = document.createElement('div');
      info.id = infoId;
      info.style.cssText = 'font-family:DM Mono,monospace;font-size:11px;margin-top:6px;padding:8px;border:2px solid var(--black);background:var(--bg-alt);';
      el.parentElement.appendChild(info);
    }
    if (data) {
      const name = escHtml(data.application_name || '—');
      const client = data.clients ? escHtml((data.clients.client_code || '') + ' · ' + (data.clients.client_name || '')) : '—';
      info.innerHTML = '<strong>MATCH</strong> · App: ' + name + ' · Client: ' + client + (data.folder_no ? ' · Folder: ' + escHtml(data.folder_no) : '');
      info.style.borderColor = 'var(--accent2)';
    } else if (el.value.trim()) {
      info.textContent = 'No existing case for this Trademark Number — will create on save';
      info.style.borderColor = 'var(--accent3)';
    } else {
      info.textContent = '';
    }
  });
}

function openReceivingModal(preClientId) {
  const sel = document.getElementById('rcClient');
  const activeClients = mem.clients.filter(c => c.is_active !== false);
  if (preClientId && !activeClients.some(c => c.id === preClientId)) return toast('THIS CLIENT IS INACTIVE. RESTORE IT BEFORE POSTING A RECEIVING.');
  if (!activeClients.length) return toast('CREATE OR RESTORE AN ACTIVE CLIENT FIRST.');
  sel.innerHTML = activeClients.map(c => `<option value="${escHtml(c.id)}">${escHtml(c.client_code)} — ${escHtml(c.client_name || '')}</option>`).join('');
  if (preClientId) sel.value = preClientId;
  document.getElementById('rcTM').value = '';
  document.getElementById('rcStage').value = '';
  document.getElementById('rcAmount').value = '';
  document.getElementById('rcMethod').value = 'Cash';
  document.getElementById('rcDate').value = today();
  document.getElementById('rcNotes').value = '';
  openModal('modalReceiving');
  bindTMLookup('rcTM', 'rcTMInfo');
}

async function saveReceiving() {
  const clientId = document.getElementById('rcClient').value;
  const amount = Number(document.getElementById('rcAmount').value);
  if (!clientId || !amount) return toast('Client and amount required');

  const tm = document.getElementById('rcTM').value.trim();
  const stage = document.getElementById('rcStage').value || null;
  const receiptNo = 'R-' + Date.now().toString().slice(-8);
  let caseId = null;

  if (sb) {
    if (tm) {
      const tmNorm = normalizeTM(tm);
      let { data: existing } = await sb.from('cases').select('id').eq('tm_no_normalized', tmNorm).eq('client_id', clientId).maybeSingle();
      if (existing) caseId = existing.id;
      else {
        const { data: created } = await sb.from('cases').insert({ client_id: clientId, tm_no: tm }).select().single();
        if (created) caseId = created.id;
      }
    }
    const row = {
      client_id: clientId,
      case_id: caseId,
      entry_date: document.getElementById('rcDate').value || today(),
      entry_type: 'receiving',
      stage,
      details: document.getElementById('rcNotes').value.trim() || 'Payment received',
      amount_received: amount,
      payment_method: document.getElementById('rcMethod').value,
      receipt_no: receiptNo
    };
    const { data, error } = await sb.from('ledger_entries').insert(row).select().single();
    if (error) return toast(error.message);
    toast('Receiving saved');
    printReceipt({ ...row, clients: mem.clients.find(c => c.id === clientId), id: data.id });
  } else {
    toast('Connect Supabase to save');
  }
  closeModal('modalReceiving');
  await loadEntries();
  loadDashboard();
  if (currentClientId === clientId) openClientLedger(clientId);
}

function printReceipt(entry) {
  const client = entry.clients || mem.clients.find(c => c.id === entry.client_id) || {};
  const area = document.getElementById('printArea');
  if (!area) return toast('Print area missing');
  area.innerHTML = `<div class="ack-sheet print-document">${window.BRANDEX_PRINT_HEADER('PAYMENT ACKNOWLEDGMENT')}
    <div class="print-group"><div class="print-group-title">Client</div><div class="print-big">${clientDisplayText(client.client_code || '—')}</div><div class="print-big-sub">${clientDisplayText(client.client_name || '—')}</div></div>
    <div class="print-group"><div class="print-group-title">Payment details</div>
      <div class="ack-row"><span>Receipt No</span><strong>${clientDisplayText(entry.receipt_no || '—')}</strong></div>
      <div class="ack-row"><span>Date</span><strong>${clientDisplayText(entry.entry_date || '—')}</strong></div>
      <div class="ack-row"><span>Stage</span><strong>${clientDisplayText(entry.stage || 'General')}</strong></div>
      <div class="ack-row"><span>Details</span><strong>${clientDisplayText(entry.details || '—')}</strong></div>
      <div class="ack-row total"><span>Amount received</span><strong>PKR ${fmt(entry.amount_received)}</strong></div>
    </div><div class="print-signs"><div>_________________<br>Received by</div><div>_________________<br>Client / Bearer</div></div>${window.BRANDEX_PRINT_FOOTER()}
  </div>`;
  const prevTitle = document.title;
  area.style.display = 'block';
  document.title = 'Receipt_' + (entry.receipt_no || String(entry.id).slice(0, 8)) + '_A4';
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    area.style.display = 'none';
    area.innerHTML = '';
    document.title = prevTitle && !prevTitle.endsWith('_A4') ? prevTitle : 'Brandex Law Associate – Trademark Client Ledger';
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(() => {
    try {
      window.print();
    } catch (err) {
      toast('Print dialog failed: ' + (err && err.message ? err.message : 'Unable to print'));
    } finally {
      setTimeout(cleanup, 1200);
    }
  }, 150);
}
function printLedger() {
  if (currentClientId && typeof printLedgerA4 === 'function') return printLedgerA4();
  const rows = Array.isArray(window._reportRows) ? window._reportRows : [];
  if (rows.length && typeof printEntriesA4 === 'function') return printEntriesA4(rows, 'Ledger_A4', `Current report results (${rows.length})`);
  return toast('Open a client ledger or run a report first');
}

function runReport() {
  const q = (document.getElementById('reportSearch').value || '').toLowerCase();
  const stage = document.getElementById('reportStage').value;
  let list = [...mem.entries];
  if (stage) list = list.filter(e => e.stage === stage);
  if (q) list = list.filter(e => {
    const code = (e.clients?.client_code || '').toLowerCase();
    const tm = (e.cases?.tm_no || '').toLowerCase();
    const det = (e.details || '').toLowerCase();
    return code.includes(q) || tm.includes(q) || det.includes(q);
  });
  window._reportRows = list;
  const tbody = document.querySelector('#reportTable tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  selectedRows.clear();
  const rowsHtml = list.map(e => {
    const code = escHtml(e.clients?.client_code || '—');
    const tm = escHtml(e.cases?.tm_no || '—');
    const id = escHtml(e.id || '');
    const type = escHtml(e.entry_type || '');
    return `<tr class="${type}-row" data-id="${id}">
      <td><input type="checkbox" class="row-check" value="${id}" onchange="toggleRow(this.value,this.checked)"></td>
      <td class="date-cell">${escHtml(e.entry_date || '')}</td>
      <td>${code}</td>
      <td>${type}</td>
      <td>${escHtml(e.stage || '—')}</td>
      <td>${tm}</td>
      <td>${escHtml(e.details || '')}</td>
      <td class="amt-due">${e.amount_due ? fmt(e.amount_due) : ''}</td>
      <td class="amt-rec">${e.amount_received ? fmt(e.amount_received) : ''}</td>
    </tr>`;
  }).join('');
  tbody.innerHTML = rowsHtml || '<tr><td colspan="9" class="empty">No rows</td></tr>';
}
function toggleRow(id, checked) { if (checked) selectedRows.add(id); else selectedRows.delete(id); }
function toggleSelectAll(el) {
  document.querySelectorAll('.row-check').forEach(cb => { cb.checked = el.checked; toggleRow(cb.value, el.checked); });
}
function exportCSV(selectedOnly) {
  const onLedger = document.getElementById('page-ledger')?.classList.contains('active') && currentClientId;
  const baseRows = onLedger
    ? (Array.isArray(window._visibleLedgerRows) ? window._visibleLedgerRows : [])
    : (Array.isArray(window._reportRows) ? window._reportRows : []);
  let list = baseRows.filter(e => !e.voided_at);
  if (selectedOnly) {
    const ledgerChecked = onLedger && typeof window.getSelectedLedgerEntryIds === 'function'
      ? new Set(window.getSelectedLedgerEntryIds())
      : (typeof getReportSelectedIds === 'function' ? getReportSelectedIds() : selectedRows);
    if (!ledgerChecked || !ledgerChecked.size) return toast('Select one or more rows to export');
    const checkedIds = new Set(Array.from(ledgerChecked, String));
    list = list.filter(e => e.id != null && checkedIds.has(String(e.id)));
  }
  if (!list.length) return toast('No active rows selected to export');
  // Strict client-safe allowlist (zero internal notes, proposals, or activity logs).
  const header = ['Date','Client Prefix','Client Code','Client Name','Type','Stage','Trademark Number','Folder Number','Class','Application Name','Details','Amount Due','Amount Received','Receipt No'].map(value => value.toUpperCase());
  const rows = list.map(e => [e.entry_date||'', e.clients?.series?.code||'', e.clients?.client_code||'', e.clients?.client_name||'', e.entry_type, e.stage||'', e.cases?.tm_no||'', e.cases?.folder_no||'', e.cases?.class_no||'', e.cases?.application_name||'', e.details||'', e.amount_due||'', e.amount_received||'', e.receipt_no||'']);
  const csvCell = value => {
    let str = String(value == null ? '' : value);
    if (/^[=+@\t\r]/.test(str) || /^-[^0-9.]/.test(str)) {
      str = "'" + str;
    }
    return '"' + str.replace(/"/g, '""') + '"';
  };
  const csv = [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `brandex-ledger-${today()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`CSV downloaded (${list.length} rows)`);
}
function exportImage() {
  toast('Use Print → Save as PDF for now');
  if (currentClientId && typeof printLedgerA4 === 'function') return printLedgerA4();
  const rows = Array.isArray(window._reportRows) ? window._reportRows : [];
  if (rows.length && typeof printEntriesA4 === 'function') return printEntriesA4(rows, 'Ledger_Export_A4', `Current report results (${rows.length})`);
  return toast('Open a client ledger or run a report first');
}

window.addEventListener('error', event => {
  console.error('Unhandled error:', event.error || event.message);
  toast('An unexpected error occurred. Please refresh if the issue persists.');
});
window.addEventListener('unhandledrejection', event => {
  console.error('Unhandled rejection:', event.reason);
  const msg = event.reason && event.reason.message ? event.reason.message : 'Request failed';
  toast('Operation failed: ' + msg);
});
window.addEventListener('offline', () => toast('You are offline. Changes cannot be saved until reconnected.'));
window.addEventListener('online', () => toast('Connection restored'));

(async function init() {
  try {
    if (!SUPABASE_URL || !SUPABASE_ANON || !sb) {
      console.warn('Supabase client not initialized');
      toast('Local mode — connection unavailable');
      return;
    }
    // When staff auth gate is active, brand-patch.js loads dashboard once session is verified.
    if (!document.getElementById('authGate')) {
      await loadDashboard();
    }
  } catch (err) {
    toast('Startup error: ' + (err && err.message ? err.message : 'Unable to initialize'));
  }
})();

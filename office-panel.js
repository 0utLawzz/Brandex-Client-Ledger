// Office-only private panel: Internal Notes/Reminders, Next-Stage Proposals, and Activity History.
// Never included in client-facing statements, PDF/image prints, CSV exports, or external endpoints.
(function () {
  'use strict';

  var activeTab = 'notes';
  var proposalRequestIds = {};
  var cachedNotes = [];
  var cachedProposals = [];
  var cachedActivity = [];
  var activityLimit=60;
  var activityHasMore=false;
  var currentPanelClientId = null;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function caseOptionsHtml(clientId) {
    var rows = (mem.cases || []).filter(function (c) { return c.client_id === clientId; });
    var opts = '<option value="">Client-level (all cases)</option>';
    rows.forEach(function (c) {
      var label = c.tm_no || c.folder_no || c.application_name || String(c.id).slice(0, 8);
      opts += '<option value="' + esc(c.id) + '">' + esc(label) + '</option>';
    });
    return opts;
  }

  function caseLabel(caseId) {
    if (!caseId) return 'Client-level';
    var c = (mem.cases || []).find(function (x) { return x.id === caseId; });
    return c ? (c.tm_no || c.folder_no || c.application_name || 'Case') : 'Case';
  }

  function formatTs(iso) {
    if (!iso) return '—';
    return String(iso).replace('T', ' ').slice(0, 16);
  }

  function friendlyErr(err) {
    var msg = String((err && err.message) || err || 'Request failed');
    if (/does not exist|Could not find the table|relation .* does not exist|schema cache/i.test(msg)) {
      return 'Office notes, proposals, and activity history require applying database migration 008 first.';
    }
    return msg;
  }

  function getProposalRequestId(proposalId) {
    if (!proposalRequestIds[proposalId]) {
      proposalRequestIds[proposalId] = typeof window.newBrandexRequestId === 'function'
        ? window.newBrandexRequestId('prop')
        : ('prop-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10));
    }
    return proposalRequestIds[proposalId];
  }

  function ensurePanelMount() {
    var host = document.getElementById('officePanelRoot');
    if (!host) return null;
    if (host.dataset.ready === '1') return host;
    host.dataset.ready = '1';
    host.innerHTML =
      '<section class="office-panel no-print" aria-label="Private office notes, proposals and activity history">' +
        '<div class="office-panel-head">' +
          '<div><span class="meta-label">Internal Workspace</span><h2 class="detail-title" style="margin:2px 0 0;font-size:15px;">Notes &amp; Proposals</h2></div>' +
          '<span class="office-only-tag">Office Only · Excluded from Statements</span>' +
        '</div>' +
        '<div class="office-tabs" role="tablist">' +
          '<button type="button" class="office-tab active" data-office-tab="notes" role="tab" aria-selected="true">Notes</button>' +
          '<button type="button" class="office-tab" data-office-tab="proposals" role="tab" aria-selected="false">Proposals</button>' +
          '<button type="button" class="office-tab" data-office-tab="activity" role="tab" aria-selected="false">Activity Log</button>' +
        '</div>' +
        '<div class="office-tab-body" id="officePanelBody"><div class="office-empty">Open a client account to view office notes and proposals.</div></div>' +
      '</section>';
    host.addEventListener('click', onPanelClick);
    host.addEventListener('submit', onPanelSubmit);
    return host;
  }

  function syncTabs() {
    document.querySelectorAll('.office-tab').forEach(function (btn) {
      var isAct = btn.getAttribute('data-office-tab') === activeTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
  }

  async function refreshOfficePanel(clientId) {
    ensurePanelMount();
    var nextClient=clientId || currentClientId;
    if(nextClient!==currentPanelClientId) activityLimit=60;
    currentPanelClientId = nextClient;
    var body = document.getElementById('officePanelBody');
    if (!body) return;
    if (!currentPanelClientId) {
      body.innerHTML = '<div class="office-empty">Open a client account to view office notes and proposals.</div>';
      return;
    }
    if (!sb) {
      body.innerHTML = '<div class="office-notice">Connect Supabase to load office notes, proposals, and activity history.</div>';
      return;
    }
    syncTabs();
    body.innerHTML = '<div class="office-empty">Loading…</div>';
    try {
      if (activeTab === 'notes') {
        var nRes = await sb.from('ledger_internal_notes')
          .select('*')
          .eq('client_id', currentPanelClientId)
          .order('created_at', { ascending: false })
          .limit(50);
        if (nRes.error) {
          body.innerHTML = '<div class="office-notice">' + esc(friendlyErr(nRes.error)) + '</div>';
          return;
        }
        cachedNotes = nRes.data || [];
        renderNotes(body);
      } else if (activeTab === 'proposals') {
        var pRes = await sb.from('ledger_proposals_with_status')
          .select('*')
          .eq('client_id', currentPanelClientId)
          .order('created_at', { ascending: false })
          .limit(50);
        if (pRes.error) {
          body.innerHTML = '<div class="office-notice">' + esc(friendlyErr(pRes.error)) + '</div>';
          return;
        }
        cachedProposals = pRes.data || [];
        renderProposals(body);
      } else {
        var aRes = await sb.from('ledger_activity_log')
          .select('*',{count:'exact'})
          .eq('client_id',currentPanelClientId)
          .order('created_at',{ascending:false}).order('id',{ascending:false})
          .range(0,activityLimit-1);
        if (aRes.error) {
          body.innerHTML = '<div class="office-notice">' + esc(friendlyErr(aRes.error)) + '</div>';
          return;
        }
        cachedActivity=aRes.data || [];
        activityHasMore=Number(aRes.count)>cachedActivity.length;
        renderActivity(body);
      }
    } catch (err) {
      body.innerHTML = '<div class="office-notice">' + esc(friendlyErr(err)) + '</div>';
    }
  }

  function renderNotes(body) {
    var html =
      '<form class="office-form" id="officeNoteForm">' +
        '<div class="office-form-row">' +
          '<select class="fsel" id="officeNoteType" aria-label="Note type">' +
            '<option value="note">Internal Note</option>' +
            '<option value="reminder">Reminder</option>' +
          '</select>' +
          '<input class="fi" id="officeNoteDue" type="date" aria-label="Reminder due date">' +
        '</div>' +
        '<select class="fsel" id="officeNoteCase" aria-label="Attach to case">' + caseOptionsHtml(currentPanelClientId) + '</select>' +
        '<textarea class="fi" id="officeNoteBody" data-preserve-case="1" rows="2" required placeholder="Private office note or reminder (never shown on client statements)"></textarea>' +
        '<button class="btn sm prim" type="submit">Save Private Note</button>' +
      '</form>' +
      '<div class="office-list">';
    if (!cachedNotes.length) {
      html += '<div class="office-empty">No private notes or reminders for this client yet.</div>';
    } else {
      cachedNotes.forEach(function (n) {
        var isDone = n.status === 'done';
        html +=
          '<article class="office-item' + (isDone ? ' done' : '') + '">' +
            '<div class="office-item-meta">' +
              '<span><span class="office-badge">' + esc(n.note_type) + '</span> · ' + esc(caseLabel(n.case_id)) + (n.due_date ? ' · Due ' + esc(n.due_date) : '') + '</span>' +
              '<span>' + esc(formatTs(n.created_at)) + '</span>' +
            '</div>' +
            '<div class="office-item-body">' + esc(n.body) + '</div>' +
            '<div class="office-item-actions">' +
              '<button type="button" class="btn sm" data-note-toggle="' + esc(n.id) + '" data-next-status="' + (isDone ? 'open' : 'done') + '">' + (isDone ? 'Reopen' : 'Mark Done') + '</button>' +
              '<button type="button" class="btn sm del" data-note-delete="' + esc(n.id) + '">Remove</button>' +
            '</div>' +
          '</article>';
      });
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function renderProposals(body) {
    var html =
      '<form class="office-form" id="officeProposalForm">' +
        '<div class="office-form-row">' +
          '<select class="fsel" id="officePropStage" aria-label="Proposal stage">' +
            '<option value="">General</option>' +
            '<option value="S1">Stage 1</option>' +
            '<option value="S2">Stage 2</option>' +
            '<option value="S3">Stage 3</option>' +
            '<option value="S4">Stage 4</option>' +
          '</select>' +
          '<input class="fi" id="officePropAmount" type="number" min="0.01" step="0.01" required placeholder="Amount (PKR)">' +
        '</div>' +
        '<select class="fsel" id="officePropCase" aria-label="Link to case">' + caseOptionsHtml(currentPanelClientId) + '</select>' +
        '<input class="fi" id="officePropTitle" data-preserve-case="1" type="text" required placeholder="Proposal title (e.g. Stage 2 acceptance fee)">' +
        '<textarea class="fi" id="officePropNotes" data-preserve-case="1" rows="2" placeholder="Optional internal drafting notes (manual send only)"></textarea>' +
        '<button class="btn sm prim" type="submit">Draft Proposal (No Balance Change)</button>' +
      '</form>' +
      '<div class="office-list">';
    if (!cachedProposals.length) {
      html += '<div class="office-empty">No next-stage proposals drafted yet.</div>';
    } else {
      cachedProposals.forEach(function (p) {
        var state = p.payment_state || p.status || 'pending';
        var label = String(state).replace('_', ' ');
        var canConvert = !p.charge_entry_id && p.status === 'pending';
        var canDecide = p.status === 'pending';
        html +=
          '<article class="office-item">' +
            '<div class="office-item-meta">' +
              '<span><span class="office-badge ' + esc(state) + '">' + esc(label) + '</span> · ' + esc(p.stage || 'General') + ' · ' + esc(caseLabel(p.case_id)) + '</span>' +
              '<strong>PKR ' + esc(fmt(p.proposed_amount)) + '</strong>' +
            '</div>' +
            '<div class="office-item-body"><strong>' + esc(p.title) + '</strong>' + (p.notes ? '\n' + esc(p.notes) : '') + '</div>' +
            (p.paid_amount > 0 ? '<div class="office-diff">Linked receipts paid: PKR ' + esc(fmt(p.paid_amount)) + ' / ' + esc(fmt(p.charged_amount || p.proposed_amount)) + '</div>' : '') +
            '<div class="office-item-actions">' +
              '<button type="button" class="btn sm" data-prop-print="' + esc(p.id) + '">Print Draft</button>' +
              (canConvert ? '<button type="button" class="btn sm ok" data-prop-convert="' + esc(p.id) + '">Accept → Charge</button>' : '') +
              (canDecide ? '<button type="button" class="btn sm del" data-prop-status="' + esc(p.id) + '" data-status="declined">Decline</button>' : '') +
              (canDecide ? '<button type="button" class="btn sm" data-prop-status="' + esc(p.id) + '" data-status="cancelled">Cancel</button>' : '') +
            '</div>' +
          '</article>';
      });
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function summarizeEntryJson(obj) {
    if (!obj || typeof obj !== 'object') return '—';
    var parts = [];
    if (obj.entry_date) parts.push(obj.entry_date);
    if (obj.stage) parts.push(obj.stage);
    if (obj.amount_due != null && Number(obj.amount_due) !== 0) parts.push('Due ' + fmt(obj.amount_due));
    if (obj.amount_received != null && Number(obj.amount_received) !== 0) parts.push('Rec ' + fmt(obj.amount_received));
    if (obj.voided_at) parts.push('VOIDED');
    if (obj.details) parts.push(String(obj.details));
    if (obj.client_code) parts.push(obj.client_code);
    if (obj.client_name) parts.push(obj.client_name);
    if (obj.is_active != null) parts.push(obj.is_active?'Active':'Inactive');
    if (obj.tm_no) parts.push('TM '+obj.tm_no);
    if (obj.folder_no) parts.push('Folder '+obj.folder_no);
    if (obj.application_name) parts.push(obj.application_name);
    if (obj.class_no != null) parts.push('Class '+obj.class_no);
    if (obj.status) parts.push(obj.status);
    if (obj.title) parts.push(obj.title);
    if (obj.proposed_amount != null) parts.push('Proposed '+fmt(obj.proposed_amount));
    if (obj.note_type) parts.push(obj.note_type);
    if (obj.body) parts.push(String(obj.body));
    if (obj.evidence_path) parts.push('Supporting proof attached');
    if (obj.amount != null) parts.push('Rate '+fmt(obj.amount));
    if (obj.changed_fields && Array.isArray(obj.changed_fields)) parts.push('Changed: '+obj.changed_fields.join(', '));
    return parts.join(' · ') || '—';
  }

  function renderActivity(body) {
    var html = '<div class="office-notice">Append-only audit trail: entries, client details, cases, notes, proposals and fee rates. Excluded from all client statements and CSV exports.</div><div class="office-list">';
    if (!cachedActivity.length) {
      html += '<div class="office-empty">No activity history recorded yet.</div>';
    } else {
      cachedActivity.forEach(function (a) {
        html +=
          '<article class="office-item">' +
            '<div class="office-item-meta">' +
              '<span><span class="office-badge">' + esc((a.entity_type || 'ledger_entry').replace(/_/g,' ')+' · '+a.action) + '</span> · ' + esc(a.actor_email || 'staff') + '</span>' +
              '<span>' + esc(formatTs(a.created_at)) + '</span>' +
            '</div>' +
            '<div class="office-item-body">' + esc(a.reason || 'Recorded change') + '</div>' +
            '<div class="office-diff">Record: ' + esc(String(a.entry_id || '').slice(0, 8)) +
              (a.before_data ? '\nBefore: ' + esc(summarizeEntryJson(a.before_data)) : '') +
              (a.after_data ? '\nAfter: ' + esc(summarizeEntryJson(a.after_data)) : '') +
            '</div>' +
          '</article>';
      });
    }
    html += '</div>';
    if(activityHasMore) html+='<button class="btn sm" type="button" data-activity-more>LOAD MORE HISTORY</button>';
    body.innerHTML = html;
  }

  function printProposalDraft(proposal) {
    var area = document.getElementById('printArea');
    if (!area || typeof window.BRANDEX_PRINT_HEADER !== 'function' || typeof window.BRANDEX_PRINT_FOOTER !== 'function') {
      return toast('Print template unavailable');
    }
    var client = (mem.clients || []).find(function (c) { return c.id === proposal.client_id; }) || {};
    var html =
      '<div class="ack-sheet print-document">' +
        window.BRANDEX_PRINT_HEADER('INTERNAL PROPOSAL DRAFT') +
        '<div class="ack-copy-bar"><span class="ack-copy">NOT AN INVOICE · MANUAL SEND ONLY</span></div>' +
        '<div class="print-group"><div class="print-group-title">CLIENT</div>' +
          '<div class="print-big">' + esc(client.client_code || '—') + '</div>' +
          '<div class="print-big-sub">' + esc(client.client_name || '—') + '</div></div>' +
        '<div class="print-group"><div class="print-group-title">PROPOSED NEXT-STAGE SERVICE</div>' +
          '<div class="ack-row"><span>Title</span><strong>' + esc(proposal.title) + '</strong></div>' +
          '<div class="ack-row"><span>Stage</span><strong>' + esc(proposal.stage || 'General') + '</strong></div>' +
          '<div class="ack-row"><span>Case / Trademark</span><strong>' + esc(caseLabel(proposal.case_id)) + '</strong></div>' +
          '<div class="ack-row"><span>Status</span><strong>' + esc(String(proposal.payment_state || proposal.status || 'pending').replace('_', ' ').toUpperCase()) + '</strong></div>' +
          '<div class="ack-row total"><span>Proposed Fee</span><strong>PKR ' + esc(fmt(proposal.proposed_amount)) + '</strong></div>' +
        '</div>' +
        '<p class="print-meta">Draft proposal only. Does not affect account balance until formally accepted and posted as a charge. Never sent automatically.</p>' +
        window.BRANDEX_PRINT_FOOTER() +
      '</div>';
    area.innerHTML = html;
    if (typeof triggerSafePrint === 'function') {
      triggerSafePrint(area, 'Proposal_Draft_' + String(proposal.id).slice(0, 8));
    } else {
      area.style.display = 'block';
      window.print();
      setTimeout(function () { area.style.display = 'none'; area.innerHTML = ''; }, 1000);
    }
  }

  async function onPanelSubmit(event) {
    if (event.target.id === 'officeNoteForm') {
      event.preventDefault();
      var bodyText = document.getElementById('officeNoteBody').value.trim();
      if (!bodyText) return toast('Enter a note or reminder');
      var payload = {
        client_id: currentPanelClientId,
        case_id: document.getElementById('officeNoteCase').value || null,
        note_type: document.getElementById('officeNoteType').value || 'note',
        due_date: document.getElementById('officeNoteDue').value || null,
        body: bodyText
      };
      var btn = event.target.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        var res = await sb.from('ledger_internal_notes').insert(payload);
        if (res.error) return toast(friendlyErr(res.error));
        toast('Private note saved');
        await refreshOfficePanel(currentPanelClientId);
        invalidateDashboardReminders();
      } finally {
        if (btn) btn.disabled = false;
      }
    } else if (event.target.id === 'officeProposalForm') {
      event.preventDefault();
      var title = document.getElementById('officePropTitle').value.trim();
      var amount = Number(document.getElementById('officePropAmount').value);
      if (!title || !Number.isFinite(amount) || amount <= 0) return toast('Title and positive amount are required');
      var propPayload = {
        client_id: currentPanelClientId,
        case_id: document.getElementById('officePropCase').value || null,
        stage: document.getElementById('officePropStage').value || null,
        title: title,
        proposed_amount: amount,
        notes: document.getElementById('officePropNotes').value.trim() || null,
        status: 'pending'
      };
      var pBtn = event.target.querySelector('button[type="submit"]');
      if (pBtn) pBtn.disabled = true;
      try {
        var pRes = await sb.from('ledger_proposals').insert(propPayload);
        if (pRes.error) return toast(friendlyErr(pRes.error));
        toast('Proposal drafted · ledger balance unchanged');
        await refreshOfficePanel(currentPanelClientId);
      } finally {
        if (pBtn) pBtn.disabled = false;
      }
    }
  }

  async function onPanelClick(event) {
    var more=event.target.closest('[data-activity-more]');
    if(more){more.disabled=true;activityLimit+=60;await refreshOfficePanel(currentPanelClientId);return;}
    var tabBtn = event.target.closest('[data-office-tab]');
    if (tabBtn) {
      activeTab = tabBtn.getAttribute('data-office-tab');
      refreshOfficePanel(currentPanelClientId);
      return;
    }

    var toggleBtn = event.target.closest('[data-note-toggle]');
    if (toggleBtn) {
      toggleBtn.disabled = true;
      var noteRes = await sb.from('ledger_internal_notes')
        .update({ status: toggleBtn.getAttribute('data-next-status') })
        .eq('id', toggleBtn.getAttribute('data-note-toggle'));
      if (noteRes.error) toast(friendlyErr(noteRes.error));
      await refreshOfficePanel(currentPanelClientId);
      if (!noteRes.error) invalidateDashboardReminders();
      return;
    }

    var delBtn = event.target.closest('[data-note-delete]');
    if (delBtn) {
      if (!window.confirm('Remove this private note?')) return;
      delBtn.disabled = true;
      var dRes = await sb.from('ledger_internal_notes')
        .delete()
        .eq('id', delBtn.getAttribute('data-note-delete'));
      if (dRes.error) toast(friendlyErr(dRes.error));
      await refreshOfficePanel(currentPanelClientId);
      if (!dRes.error) invalidateDashboardReminders();
      return;
    }

    var printBtn = event.target.closest('[data-prop-print]');
    if (printBtn) {
      var p = cachedProposals.find(function (x) { return x.id === printBtn.getAttribute('data-prop-print'); });
      if (p) printProposalDraft(p);
      return;
    }

    var convertBtn = event.target.closest('[data-prop-convert]');
    if (convertBtn) {
      if (convertBtn.disabled) return;
      var pid = convertBtn.getAttribute('data-prop-convert');
      var prop = cachedProposals.find(function (x) { return x.id === pid; });
      if (!prop) return;
      if (!window.confirm('Accept "' + prop.title + '" and post an actual PKR ' + fmt(prop.proposed_amount) + ' charge to this ledger?')) return;
      convertBtn.disabled = true;
      try {
        var cRes = await sb.rpc('ledger_convert_proposal_to_charge', {
          p_proposal_id: pid,
          p_request_id: getProposalRequestId(pid),
          p_entry_date: today(),
          p_details: prop.title
        });
        if (cRes.error) {
          toast(friendlyErr(cRes.error));
          return;
        }
        delete proposalRequestIds[pid];
        toast(cRes.data && cRes.data.duplicate ? 'Proposal charge already posted (duplicate prevented)' : 'Proposal accepted & charge posted');
        await loadEntries();
        await loadDashboard();
        if (currentClientId) await openClientLedger(currentClientId);
      } finally {
        convertBtn.disabled = false;
      }
      return;
    }

    var statusBtn = event.target.closest('[data-prop-status]');
    if (statusBtn) {
      var spid = statusBtn.getAttribute('data-prop-status');
      var nextStatus = statusBtn.getAttribute('data-status');
      statusBtn.disabled = true;
      try {
        var sRes = await sb.rpc('ledger_set_proposal_status', {
          p_proposal_id: spid,
          p_status: nextStatus,
          p_reason: 'Marked ' + nextStatus + ' from office workspace'
        });
        if (sRes.error) return toast(friendlyErr(sRes.error));
        toast('Proposal marked ' + nextStatus + ' · existing receipts unchanged');
        await refreshOfficePanel(currentPanelClientId);
      } finally {
        statusBtn.disabled = false;
      }
    }
  }

  // Dashboard reminders use the existing private office table; never part of prints.
  var remindersGeneration = 0;
  var reminderInflight = null;
  function pakistanDate() {
    var parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    var value = {}; parts.forEach(function(p){value[p.type]=p.value;});
    return value.year + '-' + value.month + '-' + value.day;
  }
  function clearDashboardReminders() {
    remindersGeneration++; reminderInflight = null;
    var section = document.getElementById('dashboardReminders');
    var body = document.getElementById('dashboardReminderBody');
    if(section) section.hidden=true;
    if(body) body.textContent='';
  }
  function invalidateDashboardReminders() {
    remindersGeneration++; reminderInflight=null;
    void refreshDashboardReminders();
  }
  function refreshDashboardReminders() {
    var section = document.getElementById('dashboardReminders');
    var body = document.getElementById('dashboardReminderBody');
    var gate = document.getElementById('authGate');
    if (!section || !body || !sb || !gate || !gate.hidden) { clearDashboardReminders(); return Promise.resolve(); }
    if (reminderInflight) return reminderInflight;
    var gen = ++remindersGeneration;
    section.hidden = false;
    body.textContent = 'Checking private reminders…';
    var date = pakistanDate();
    var query = function () {return sb.from('ledger_internal_notes').select('id,client_id,case_id,body,due_date',{count:'exact'}).eq('note_type','reminder').eq('status','open');};
    reminderInflight = Promise.all([
      query().lt('due_date',date).order('due_date',{ascending:true}).order('id',{ascending:true}).limit(20),
      query().eq('due_date',date).order('id',{ascending:true}).limit(20),
      sb.from('ledger_internal_notes').select('id',{count:'exact',head:true}).eq('note_type','reminder').eq('status','open').is('due_date',null)
    ]).then(function(results){
      if(gen!==remindersGeneration || !gate.hidden) return;
      if(results.some(function(r){return r.error || r.count==null;})) throw new Error('Could not load reminder counts. Please refresh.');
      var overdue=results[0], due=results[1], undated=results[2];
      var html='<div class="reminder-summary"><span class="reminder-overdue">'+overdue.count+' OVERDUE</span><span class="reminder-today">'+due.count+' DUE TODAY</span><span>'+undated.count+' WITHOUT DATE</span></div>';
      var clients=new Map((mem.clients||[]).map(function(c){return [c.id,c];}));
      var records=(overdue.data||[]).concat(due.data||[]);
      if(!records.length) html+='<p class="office-empty">NO DATED REMINDERS DUE.</p>';
      else {
        html+='<div class="reminder-list">';
        records.forEach(function(n){
          var c=clients.get(n.client_id), isLate=n.due_date<date;
          html+='<article class="reminder-row"><div class="reminder-account">'+esc(c? (c.client_code+' · '+(c.client_name||'')):'Client account')+'<div class="reminder-date '+(isLate?'overdue':'')+'">'+esc(n.due_date)+' · '+esc(caseLabel(n.case_id))+'</div></div><div class="reminder-description">'+esc(n.body)+'</div><button type="button" class="btn sm" data-reminder-client="'+esc(n.client_id)+'" aria-label="Open reminder client">VIEW ↗</button></article>';
        });
        html+='</div>';
        if(overdue.count+due.count>records.length) html+='<p class="office-empty">SHOWING FIRST 20 IN EACH DUE GROUP. COUNTS INCLUDE ALL DUE REMINDERS.</p>';
      }
      body.innerHTML=html;
    }).catch(function(){if(gen===remindersGeneration && gate.hidden)body.textContent='Could not load private reminders. Refresh to try again.';}).finally(function(){if(gen===remindersGeneration)reminderInflight=null;});
    return reminderInflight;
  }
  var refreshRemindersButton=document.getElementById('refreshDashboardReminders');
  if(refreshRemindersButton)refreshRemindersButton.addEventListener('click',refreshDashboardReminders);
  var reminderSection=document.getElementById('dashboardReminders');
  if(reminderSection)reminderSection.addEventListener('click',async function(event){
    var btn=event.target.closest('[data-reminder-client]'); if(!btn)return;
    var gate=document.getElementById('authGate'); if(!gate||!gate.hidden)return;
    var clientId=btn.dataset.reminderClient;
    if(!(mem.clients||[]).some(function(c){return c.id===clientId;})) {toast('Client not in the loaded directory. Refresh and try again.');return;}
    activeTab='notes'; await openClientLedger(clientId); await refreshOfficePanel(clientId);
  });
  if(sb && sb.auth) sb.auth.onAuthStateChange(function(event){if(event==='SIGNED_OUT')clearDashboardReminders();});
  if(typeof loadDashboard==='function'){
    var dashboardBeforeReminders=loadDashboard;
    loadDashboard=async function(){var result=await dashboardBeforeReminders.apply(this,arguments);void refreshDashboardReminders();return result;};
  }

  window.refreshOfficePanel = refreshOfficePanel;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensurePanelMount);
  else ensurePanelMount();
})();

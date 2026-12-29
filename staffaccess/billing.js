// Billings: quotations and invoices for the chosen client. Loaded after the Staff access script and uses its helpers.
var BILL_STATUS = {draft:'Draft, not visible to client', published:'Sent, waiting for client approval', changes_requested:'Client asked for changes', approved:'Approved, awaiting payment', paid:'Paid'};

async function loadBilling(c){
  var box = $('billing');
  if(box.dataset.client === c.id && box.querySelector('form')) return; // keep a quote being typed
  box.dataset.client = c.id; box.textContent = 'Loading...';
  var res = await Promise.all([
    sb.from('projects').select('id,code').eq('client_id', c.id).order('number', {ascending:false}),
    sb.from('billing').select('*').eq('client_id', c.id),
    sb.rpc('can_mark_paid')]);
  if(current.id !== c.id) return;
  if(res[0].error || res[1].error){ box.textContent = 'Could not load billing. Open this page again.'; return; }
  box.textContent = '';
  if(!res[0].data.length) el('p', 'No customer code yet. There is no cell number on this profile.', box);
  res[0].data.forEach(function(p){
    var q = res[1].data.find(function(x){ return x.project_id === p.id; });
    var row = el('div', '', box); row.className = 'doc';
    var info = el('div', p.code, row); info.className = 'code';
    el('small', q ? BILL_STATUS[q.status] + ', ' + Bill.money(q.total_cents) : 'No quotation yet', info);
    if(q && q.status === 'changes_requested') el('small', 'Client: ' + q.client_comment, info);
    var acts = el('div', '', row);
    function btn(label, fn, alt){ var b = el('button', label, acts); b.type = 'button'; if(alt) b.className = 'alt'; b.onclick = fn; return b; }
    if(!q) btn('Create quote', function(){ quoteForm(c, p, null, row); });
    else {
      if(q.status !== 'approved' && q.status !== 'paid') btn('Edit quote', function(){ quoteForm(c, p, q, row); });
      btn('Quote PDF', function(){ Bill.download(q, 'quote'); }, true);
      btn('Invoice PDF', function(){ Bill.download(q, 'invoice'); }, true);
      if(q.status === 'approved'){
        if(res[2].data === true) btn('Paid', async function(){
          if(!confirm('Mark INV-' + q.code + ' (' + Bill.money(q.total_cents) + ') as paid in full? This cannot be undone.')) return;
          this.disabled = true;
          var r = await sb.rpc('mark_paid', {p_id:q.id});
          if(r.error) say(r.error.message); else say('Marked as paid.');
          redrawBilling(c);
        });
        else el('small', 'Only a named billing approver can mark this paid.', acts);
      }
    }
  });
}
function redrawBilling(c){ $('billing').textContent = ''; if(current.id === c.id) loadBilling(c); }

function quoteForm(c, p, q, after){
  var old = $('billing').querySelector('form'); if(old) old.remove();
  var f = document.createElement('form'); f.className = 'quote'; after.after(f);
  el('h3', (q ? 'Edit' : 'New') + ' quotation for ' + p.code, f);
  var lines = el('div', '', f);
  var total = el('p', '', f); total.className = 'qtotal';
  function read(){
    return Array.prototype.map.call(lines.children, function(r){
      var i = r.querySelectorAll('input');
      return {description:i[0].value.trim(), qty:Number(i[1].value), price_cents:Math.round(Number(i[2].value) * 100)};
    });
  }
  function sum(){ total.textContent = 'Total: ' + Bill.money(read().reduce(function(a, i){ return a + Math.round(i.qty * i.price_cents); }, 0)); }
  function line(v){
    var r = el('div', '', lines); r.className = 'qline';
    [['Service description', 'text', v ? v.description : ''], ['Qty', 'number', v ? v.qty : 1], ['Unit price (R)', 'number', v ? (v.price_cents / 100).toFixed(2) : '']].forEach(function(s){
      var i = el('input', '', r); i.type = s[1]; i.value = s[2]; i.required = true; i.placeholder = s[0]; i.setAttribute('aria-label', s[0]);
      if(s[1] === 'number'){ i.step = '0.01'; i.min = s[0] === 'Qty' ? '0.01' : '0'; } else i.maxLength = 200;
      i.oninput = sum;
    });
    var x = el('button', '\u00d7', r); x.type = 'button'; x.className = 'alt'; x.setAttribute('aria-label', 'Remove line');
    x.onclick = function(){ if(lines.children.length > 1){ r.remove(); sum(); } };
  }
  (q ? q.items : [null]).forEach(line); sum();
  var add = el('button', 'Add line', f); add.type = 'button'; add.className = 'alt'; add.onclick = function(){ line(); sum(); };
  var vl = el('label', 'Valid until', f), valid = el('input', '', vl); valid.type = 'date';
  valid.value = q && q.valid_until ? q.valid_until : new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-CA', {timeZone:ZONE});
  var nl = el('label', 'Note on the quotation (optional)', f), note = el('textarea', '', nl); note.rows = 3; note.maxLength = 1000; note.value = q ? q.note : '';
  var acts = el('div', '', f); acts.className = 'actions';
  var cancel = el('button', 'Cancel', acts); cancel.type = 'button'; cancel.className = 'alt'; cancel.onclick = function(){ f.remove(); };
  var draft = el('button', 'Save draft', acts); draft.className = 'alt'; draft.value = 'draft';
  var pub = el('button', 'Publish to client', acts); pub.value = 'publish';
  f.onsubmit = async function(e){
    e.preventDefault();
    var publish = e.submitter === pub;
    if(publish && c.status !== 'active') return say('Approve this client first so they can see the quote.');
    if(publish && !confirm('Send this quotation to ' + (c.organisation || c.full_name) + '?')) return;
    draft.disabled = pub.disabled = true;
    var r = await sb.rpc('save_quote', {p_project:p.id, p_items:read(), p_note:note.value.trim(), p_valid:valid.value || null, p_publish:publish});
    draft.disabled = pub.disabled = false;
    if(r.error) return say(r.error.message);
    say(publish ? 'Quotation published to the client portal.' : 'Draft saved. The client cannot see it.');
    redrawBilling(c);
  };
}
$('newJob').onclick = async function(){
  var c = current, year = new Date().getFullYear();
  if(!confirm('Create the next Customer Code for ' + (c.organisation || c.full_name) + '? The code cannot be changed or removed.')) return;
  this.disabled = true;
  var r = await sb.rpc('create_project', {p_client:c.id, p_year:year});
  this.disabled = false;
  if(r.error) return say(r.error.message);
  (codes[c.id] = codes[c.id] || []).push(r.data); showCodes(); drawClients(); redrawBilling(c);
};

// Financial Documents History: progress of each job, and review / release of finished statements.
var REVIEW_STATUS = {review:'Waiting for review', released:'Released to client', rejected:'Rejected for revision', superseded:'Replaced by a newer version'};

async function loadHistory(c){
  var box = $('history');
  box.textContent = 'Loading...';
  var res = await Promise.all([
    sb.rpc('job_stages', {p_client:c.id}),
    sb.from('deliverables').select('*').eq('client_id', c.id).order('version', {ascending:false}),
    sb.rpc('can_release')]);
  if(current.id !== c.id) return;
  if(res[0].error || res[1].error){ box.textContent = 'Could not load the history. Open this page again.'; return; }
  box.textContent = '';
  if(!res[0].data.length) el('p', 'No work recorded yet.', box);
  res[0].data.forEach(function(job){
    var wrap = el('div', '', box); wrap.className = 'job';
    el('div', job.code, wrap).className = 'code';
    el('div', job.stage > 0 ? 'Stage: ' + Bill.STAGES[job.stage - 1] : 'Not quoted yet', wrap);
    res[1].data.filter(function(d){ return d.project_id === job.project_id; }).forEach(function(d){
      var row = el('div', '', wrap); row.className = 'doc';
      var info = el('div', 'Financial statements, version ' + d.version, row);
      el('small', REVIEW_STATUS[d.status] + ', submitted ' + Bill.date(d.submitted_at), info);
      if(d.comment) el('small', (d.status === 'rejected' ? 'To revise: ' : 'Note: ') + d.comment, info);
      var acts = el('div', '', row);
      function btn(label, fn, alt){ var b = el('button', label, acts); b.type = 'button'; if(alt) b.className = 'alt'; b.onclick = fn; return b; }
      btn('View', async function(){
        var r = await sb.storage.from('statements').createSignedUrl(d.storage_path, 60, {download:d.code + ' Financial Statements v' + d.version + '.pdf'});
        if(r.error) say(r.error.message); else location.href = r.data.signedUrl;
      }, true);
      if(d.status !== 'review' || res[2].data !== true) return;
      async function decide(release, comment){
        var r = await sb.rpc('decide_statement', {p_id:d.id, p_release:release, p_comment:comment});
        if(r.error) say(r.error.message); else say(release ? 'Released to the client portal.' : 'Sent back for revision.');
        if(current.id === c.id) loadHistory(c);
      }
      btn('Release to client', function(){ if(confirm('Release version ' + d.version + ' of ' + d.code + ' to the client? They will be able to download it.')) decide(true, ''); });
      btn('Reject for revision', function(){ var t = prompt('What must be revised?'); if(t && t.trim()) decide(false, t.trim()); }, true);
    });
  });
}

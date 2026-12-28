// Job progress, quotations, invoices and released documents on the client dashboard.
// The database only returns this client's published and released records.
(function(){
  var sb = window.mcrSb, card = document.getElementById('billingCard'), list = document.getElementById('billList');
  if(!sb || !card) return;
  function el(tag, text, parent, cls){ var e = document.createElement(tag); if(text) e.textContent = text; if(cls) e.className = cls; parent.appendChild(e); return e; }
  function say(text){ var m = document.getElementById('billMsg'); m.textContent = text; m.hidden = !text; }
  var progress = document.createElement('div'); progress.className = 'portal-card'; progress.id = 'progressCard';
  progress.style.marginBottom = '1.25rem'; progress.hidden = true; card.parentNode.insertBefore(progress, card);

  async function loadProgress(user){
    var res = await Promise.all([
      sb.rpc('job_stages', {p_client:user.id}),
      sb.from('deliverables').select('*').eq('client_id', user.id).eq('status', 'released').order('version', {ascending:false})]);
    progress.textContent = '';
    var jobs = (res[0].data || []).filter(function(j){ return j.stage > 0; });
    progress.hidden = !jobs.length;
    if(!jobs.length) return;
    el('h2', 'Your job progress', progress);
    jobs.forEach(function(j){
      var wrap = el('div', '', progress); wrap.style.marginBottom = '1rem';
      el('div', j.code, wrap, 'doc-name');
      wrap.appendChild(Bill.tracker(j.stage));
      // the latest released version of each job
      var d = (res[1].data || []).find(function(x){ return x.project_id === j.project_id; });
      if(!d) return;
      var b = el('button', 'Download financial statements', wrap, 'pbtn pbtn-primary'); b.type = 'button';
      b.style.width = 'auto';
      b.onclick = async function(){
        var r = await sb.storage.from('statements').createSignedUrl(d.storage_path, 60, {download:d.code + ' Financial Statements.pdf'});
        if(r.error) say('Could not download the file. Please refresh the page.'); else location.href = r.data.signedUrl;
      };
    });
  }
  async function load(){
    var user = (await sb.auth.getUser()).data.user; if(!user) return;
    loadProgress(user);
    var r = await sb.from('billing').select('*').eq('client_id', user.id).order('created_at', {ascending:false});
    list.textContent = '';
    if(r.error) return say('Could not load your quotations. Please refresh the page.');
    if(!r.data.length) el('li', 'Nothing yet.', list, 'empty');
    r.data.forEach(function(q){
      var open = q.status === 'approved' || q.status === 'paid';
      var expired = q.status === 'published' && q.valid_until && q.valid_until < new Date().toLocaleDateString('en-CA', {timeZone:'Africa/Johannesburg'});
      if(open) item(q, 'invoice', q.status === 'paid' ? 'Paid' : 'Awaiting payment');
      item(q, 'quote', open ? 'Approved' : q.status === 'changes_requested' ? 'Changes requested' : expired ? 'Expired' : 'Waiting for your approval', q.status === 'published' && !expired);
    });
  }
  function item(q, kind, state, canApprove){
    var li = el('li', '', list, 'doc-item'), main = el('div', '', li, 'doc-main');
    el('div', (kind === 'invoice' ? 'Invoice ' : 'Quotation ') + Bill.number(q, kind), main, 'doc-name');
    el('div', Bill.money(q.total_cents) + ' \u00b7 ' + state, main, 'doc-meta');
    var acts = el('div', '', li, 'bill-acts');
    function btn(label, cls, fn){ var b = el('button', label, acts, 'pbtn ' + cls); b.type = 'button'; b.onclick = fn; }
    btn('Download', 'pbtn-ghost', function(){ Bill.download(q, kind); });
    if(!canApprove) return;
    btn('Approve quote', 'pbtn-primary', async function(){
      if(!confirm('Approve ' + Bill.number(q, 'quote') + ' for ' + Bill.money(q.total_cents) + '?')) return;
      var r = await sb.rpc('approve_quote', {p_id:q.id, p_version:q.version});
      say(r.error ? r.error.message : 'Quote approved. Your invoice is now available below.'); load();
    });
    btn('Request changes', 'pbtn-ghost', async function(){
      var t = prompt('What would you like us to change?'); if(!t || !t.trim()) return;
      var r = await sb.rpc('request_quote_changes', {p_id:q.id, p_version:q.version, p_comment:t});
      say(r.error ? r.error.message : 'Sent. We will update the quotation.'); load();
    });
  }
  load();
})();

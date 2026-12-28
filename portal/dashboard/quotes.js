// Quotations and Invoices on the client dashboard. The database only returns this client's published records.
(function(){
  var sb = window.mcrSb, card = document.getElementById('billingCard'), list = document.getElementById('billList');
  if(!sb || !card) return;
  function el(tag, text, parent, cls){ var e = document.createElement(tag); if(text) e.textContent = text; if(cls) e.className = cls; parent.appendChild(e); return e; }
  function say(text){ var m = document.getElementById('billMsg'); m.textContent = text; m.hidden = !text; }
  async function load(){
    var user = (await sb.auth.getUser()).data.user; if(!user) return;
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

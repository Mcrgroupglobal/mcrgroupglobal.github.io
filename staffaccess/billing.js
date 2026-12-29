// Quotation and invoice PDFs, shared by Staff access and the client portal.
var MCR = {
  name: 'MCR Group Global (PTY) LTD', reg: 'Reg. No. 2026/155987/07',
  address: '9209 Unomyayi Circle, Pimville, Johannesburg, 1809', phone: '066 132 1471', email: 'info@mcrgroupglobal.co.za', web: 'www.mcrgroupglobal.co.za',
  bank: [    // shown on unpaid invoices, one line per item
    'Account holder: MCR Group Global (PTY) LTD',
    'Bank: Capitec Bank',
    'Account number: 2475017488',
    'Branch code: 450105'
  ]
};
var Bill = {
  money: function(cents){ return 'R ' + (cents / 100).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2}).replace(/,/g, ' '); },
  date: function(d){ return d ? new Date(d).toLocaleDateString('en-ZA', {timeZone:'Africa/Johannesburg', day:'numeric', month:'long', year:'numeric'}) : ''; },
  number: function(q, kind){ return (kind === 'invoice' ? 'INV-' : 'QUO-') + q.code; },
  logo: function(){
    return new Promise(function(done){
      var i = new Image(); i.onload = function(){ done(i); }; i.onerror = function(){ done(null); }; i.src = '/logo.png';
    });
  },
  // the client's saved details; anything missing or not readable is simply left off
  client: async function(id){
    var db = typeof sb !== 'undefined' ? sb : window.mcrSb, out = {};
    if(!db || !id) return out;
    try{
      var r = await Promise.all([db.from('profiles').select('*').eq('id', id).maybeSingle(), db.from('client_info').select('*').eq('client_id', id).maybeSingle()]);
      var a = r[0].data || {}, c = r[1].data || {};
      out = {contact:a.full_name, email:a.email, phone:a.phone, address:c.business_address || c.registered_office, reg:c.registration_number, vat:c.vat_number};
    }catch(e){}
    return out;
  },
  pdf: async function(q, kind){
    var img = await Bill.logo(), cl = await Bill.client(q.client_id), doc = new jspdf.jsPDF({unit:'pt', format:'a4'}), W = 595, M = 48, invoice = kind === 'invoice';
    var approved = q.status === 'approved' || q.status === 'paid';
    function text(t, x, y, size, bold, opt){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.text(t, x, y, opt || {}); }
    if(img) doc.addImage(img, 'PNG', M - 8, 30, 86, 86);
    var y = 52;
    [MCR.name, MCR.reg, MCR.address, MCR.phone, MCR.email, MCR.web].forEach(function(l, n){ text(l, W - M, y, n ? 9 : 11, !n, {align:'right'}); y += 13; });
    doc.setLineWidth(1.5); doc.line(M, 128, W - M, 128);
    text(invoice ? 'INVOICE' : 'QUOTATION', M, 162, 22, true);
    if(invoice && q.status === 'paid') text('PAID ' + Bill.date(q.paid_at), W - M, 162, 13, true, {align:'right'});
    else if(invoice && !approved) text('PRELIMINARY', W - M, 162, 13, true, {align:'right'});
    var rows = [['Number', Bill.number(q, kind)], ['Customer Code', q.code],
      ['Date', Bill.date(invoice ? q.approved_at || q.updated_at : q.published_at || q.updated_at)]];
    if(!invoice && q.valid_until) rows.push(['Valid until', Bill.date(q.valid_until + 'T12:00:00+02:00')]);
    if(invoice){ rows.push(['Quotation ref.', Bill.number(q, 'quote')]); rows.push(['Payment due', q.status === 'paid' ? 'Paid' : 'Before work starts']); }
    y = 188; rows.forEach(function(r){ text(r[0], 320, y, 10); text(r[1], W - M, y, 10, true, {align:'right'}); y += 16; });
    text(invoice ? 'Bill to' : 'Quotation for', M, 188, 10);
    var by = 205;
    function billLine(t, size, bold){ if(!t) return; doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
      doc.splitTextToSize(String(t), 240).forEach(function(l){ doc.text(l, M, by); by += size + 3; }); }
    billLine(q.bill_to, 12, true);
    if(cl.reg) billLine('Reg. No. ' + cl.reg, 9);
    if(cl.vat) billLine('VAT No. ' + cl.vat, 9);
    billLine(cl.address, 9);
    if(cl.contact && cl.contact !== q.bill_to) billLine('Attention: ' + cl.contact, 9);
    billLine(cl.phone, 9); billLine(cl.email, 9);
    doc.autoTable({startY:Math.max(y, by, 232) + 10, margin:{left:M, right:M, bottom:70}, theme:'plain',
      head:[['Description', 'Qty', 'Unit price', 'Amount']],
      body:q.items.map(function(i){ return [i.description, String(i.qty), Bill.money(i.price_cents), Bill.money(Math.round(i.qty * i.price_cents))]; }),
      styles:{font:'helvetica', fontSize:10, cellPadding:7, textColor:20, lineColor:220, lineWidth:{bottom:.6}},
      headStyles:{fillColor:[11,12,14], textColor:255, fontStyle:'bold'},
      columnStyles:{1:{halign:'right', cellWidth:45}, 2:{halign:'right', cellWidth:100}, 3:{halign:'right', cellWidth:100}},
      didParseCell:function(d){ if(d.section === 'head' && d.column.index) d.cell.styles.halign = 'right'; }});
    y = doc.lastAutoTable.finalY + 28;
    function room(h){ if(y + h > 770){ doc.addPage(); y = 60; } }
    function para(t, bold){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(10);
      doc.splitTextToSize(t, W - 2 * M).forEach(function(l){ room(15); doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(10); doc.text(l, M, y); y += 15; }); }
    function sumRow(label, cents, big){ room(24); text(label, 320, y, big ? 13 : 10, big); text(Bill.money(cents), W - M - 7, y, big ? 13 : 10, big, {align:'right'}); y += big ? 22 : 16; }
    sumRow('Subtotal', q.total_cents);
    sumRow('VAT (not VAT registered)', 0);
    sumRow(invoice && q.status !== 'paid' ? 'Total due' : 'Total', q.total_cents, true);
    if(invoice && q.status === 'paid'){ sumRow('Amount paid', q.total_cents); sumRow('Balance due', 0, true); }
    y += 16;
    if(q.note){ para('Notes', true); para(q.note); y += 8; }
    if(invoice && q.status !== 'paid'){
      para('Payment details', true);
      MCR.bank.forEach(function(l){ para(l); });
      para('Payment reference: ' + Bill.number(q, kind)); y += 8;
    }
    para('Terms and conditions', true);
    ['Payment in full is required before work starts.',
     invoice ? 'Please use the invoice number as your payment reference.' : 'This quotation is valid until the date shown above.',
     'Only the services listed are included. Any additional work is quoted separately.',
     'Work depends on you giving us complete and accurate information and documents on time.',
     'Queries: ' + MCR.email + ' or ' + MCR.phone + '.'].forEach(function(t, n){ para((n + 1) + '. ' + t); });
    if(!invoice){
      y += 8; room(110); para('Acceptance', true);
      para('Approve this quotation in the client portal, or sign below and return it to us.'); y += 24;
      ['Name', 'Signature', 'Date'].forEach(function(l, n){ var x = M + n * 170; doc.setLineWidth(.6); doc.line(x, y, x + 150, y); text(l, x, y + 13, 9); });
    }
    var n = doc.getNumberOfPages();
    for(var p = 1; p <= n; p++){ doc.setPage(p); doc.setLineWidth(.6); doc.line(M, 800, W - M, 800); text(MCR.name + '  |  ' + MCR.reg, M, 815, 8); text('Page ' + p + ' of ' + n, W / 2 + 60, 815, 8, false, {align:'center'}); text(q.code, W - M, 815, 8, true, {align:'right'}); }
    return doc;
  },
  download: async function(q, kind){ (await Bill.pdf(q, kind)).save(Bill.number(q, kind) + '.pdf'); }
};

// Job progress steps, shown to staff and clients. stage: 0 not quoted yet, 1 to 6 as below.
Bill.STAGES = ['Quoted', 'Approved', 'Paid', 'In progress', 'Under review', 'Ready'];
Bill.MESSAGES = [
  'You\u2019ve been quoted!',
  'You\u2019ve accepted our quote!',
  'We have received your payment.',
  'Work in progress. We are working our magic.',
  'Final stages. We are reviewing the work.',
  'Work complete. Download your document.'
];
Bill.tracker = function(stage){
  if(!document.getElementById('trackCss')){
    var css = document.createElement('style'); css.id = 'trackCss';
    css.textContent = '.track{display:flex;list-style:none;padding:0;margin:10px 0 4px}' +
      '.track li{flex:1;position:relative;min-width:0;text-align:center}' +
      '.track li+li:before{content:"";position:absolute;top:15px;right:50%;width:100%;height:2px;background:#e3e6ea}' +
      '.track li.done+li:before{background:#0b0c0e}' +
      '.track button{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;position:relative;z-index:1;font-size:12px;line-height:1.3;color:#6b737d}' +
      '.track span{display:block;width:32px;height:32px;line-height:32px;margin:0 auto 6px;border-radius:50%;background:#e3e6ea;transition:transform .15s}' +
      '.track button:hover span{transform:scale(1.12)}.track button:focus-visible span{outline:3px solid #3b82f6;outline-offset:2px}' +
      '.track .done button,.track .now button{color:#0b0c0e}.track .done span,.track .now span{background:#0b0c0e;color:#fff}' +
      '.track .now button{font-weight:700}.track .now span{animation:trackPulse 1.8s infinite}' +
      '.track button[aria-pressed=true] span{box-shadow:0 0 0 3px #fff,0 0 0 5px #0b0c0e}' +
      '.trackMsg{margin:12px 0 4px;padding:12px 16px;border-radius:12px;background:#f2f4f6;color:#0b0c0e;text-align:center;font-size:15px;font-weight:600}' +
      '@keyframes trackPulse{50%{opacity:.6}}' +
      '@media(max-width:600px){.track button{font-size:10px}.trackMsg{font-size:14px}}' +
      '@media(prefers-reduced-motion:reduce){.track .now span{animation:none}.track span{transition:none}}';
    document.head.appendChild(css);
  }
  var box = document.createElement('div'), ol = document.createElement('ol'), msg = document.createElement('p'), buttons = [];
  ol.className = 'track'; msg.className = 'trackMsg'; msg.setAttribute('aria-live', 'polite');
  function show(i){
    // i is -1 when nothing has been quoted yet
    msg.textContent = i < 0 ? 'We are preparing your quote.' : (i + 1 > stage ? 'Coming up: ' : '') + Bill.MESSAGES[i];
    buttons.forEach(function(b, n){ b.setAttribute('aria-pressed', String(n === i)); });
  }
  Bill.STAGES.forEach(function(name, i){
    var li = document.createElement('li'), b = document.createElement('button'), dot = document.createElement('span');
    // the last step is the finish, so it shows as done
    var done = i + 1 < stage || stage === 6;
    if(done) li.className = 'done';
    else if(i + 1 === stage){ li.className = 'now'; b.setAttribute('aria-current', 'step'); }
    dot.textContent = done ? '\u2713' : i + 1;
    b.type = 'button'; b.onclick = function(){ show(i); };
    b.appendChild(dot); b.appendChild(document.createTextNode(name));
    li.appendChild(b); ol.appendChild(li); buttons.push(b);
  });
  box.appendChild(ol); box.appendChild(msg);
  show(stage - 1);
  return box;
};

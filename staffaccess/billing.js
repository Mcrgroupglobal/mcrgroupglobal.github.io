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
    var img = await Bill.logo(), cl = await Bill.client(q.client_id), doc = new jspdf.jsPDF({unit:'pt', format:'a4'});
    var W = 595, M = 42, R = W - M, invoice = kind === 'invoice', paid = invoice && q.status === 'paid';
    var approved = q.status === 'approved' || q.status === 'paid';
    var BLACK = [11,12,14], WHITE = [255,255,255], INK = [20,22,28], GREY = [185,188,194], PALE = [242,243,245];
    var right = {align:'right'}, center = {align:'center'};
    function font(size, bold, color){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor.apply(doc, color || INK); }
    function text(t, x, y, size, bold, color, opt){ font(size, bold, color); doc.text(t, x, y, opt || {}); }
    function fill(x, y, w, h, color){ doc.setFillColor.apply(doc, color); doc.rect(x, y, w, h, 'F'); }
    function frame(x, y, w, h){ doc.setDrawColor(150); doc.setLineWidth(.6); doc.rect(x, y, w, h, 'S'); }
    function bar(t, x, y, w, color, ink){ fill(x, y, w, 15, color); text(t, x + 4, y + 10.5, 9, true, ink); }
    function fields(rows, y){ rows.forEach(function(r){ text(r[0], R - 112, y + 10, 8.5, false, INK, right); frame(R - 104, y, 104, 14); if(r[1]) text(r[1], R - 52, y + 10, 8.5, false, INK, center); y += 14; }); }

    // company on the left, title and reference boxes on the right
    var x = M;
    if(img){ var s = Math.min(64 / img.width, 64 / img.height); doc.addImage(img, 'PNG', M, 34, img.width * s, img.height * s); x = M + 74; }
    text(MCR.name, x, 46, 12, true);
    ['9209 Unomyayi Circle, Pimville', 'Johannesburg, 1809', 'Phone: ' + MCR.phone, 'Email: ' + MCR.email, 'Website: ' + MCR.web, MCR.reg]
      .forEach(function(l, n){ text(l, x, 59 + n * 11, 8.5); });
    text(invoice ? 'INVOICE' : 'QUOTATION', R, 52, 26, true, BLACK, right);
    var date = Bill.date(invoice ? q.approved_at || q.updated_at : q.published_at || q.updated_at);
    fields([['DATE', date], [invoice ? 'INVOICE #' : 'QUOTE #', Bill.number(q, kind)], ['CUSTOMER CODE', q.code]], 62);

    // bill to, with the contact person beside it
    bar(invoice ? 'BILL TO:' : 'QUOTATION FOR:', M, 138, 190, BLACK, WHITE);
    bar('ATTENTION:', 310, 138, 190, BLACK, WHITE);
    function column(x, lines){ var y = 165; lines.forEach(function(l){ if(!l) return; font(9);
      doc.splitTextToSize(String(l), 200).forEach(function(p){ doc.text(p, x, y); y += 11.5; }); }); return y; }
    var end = Math.max(
      column(M + 3, [q.bill_to, cl.reg && 'Reg. No. ' + cl.reg, cl.vat && 'VAT No. ' + cl.vat, cl.address]),
      column(313, [cl.contact || q.bill_to, cl.phone, cl.email]));

    // reference strip
    var strip = invoice
      ? [['QUOTATION REF.', Bill.number(q, 'quote')], ['PAYMENT DUE', paid ? 'Paid' : 'Before work starts'],
         ['STATUS', paid ? 'PAID ' + Bill.date(q.paid_at) : approved ? 'Awaiting payment' : 'PRELIMINARY'], ['TERMS', 'Payment upfront']]
      : [['QUOTE DATE', date], ['VALID UNTIL', q.valid_until ? Bill.date(q.valid_until + 'T12:00:00+02:00') : ''], ['TERMS', 'Payment before work starts']];
    var sy = Math.max(end, 208) + 6, cw = (R - M) / strip.length;
    fill(M, sy, R - M, 15, BLACK);
    strip.forEach(function(c, n){ var mid = M + cw * n + cw / 2; text(c[0], mid, sy + 10.5, 8.5, true, WHITE, center); frame(M + cw * n, sy + 15, cw, 16); text(c[1], mid, sy + 26, 8.5, false, INK, center); });

    // items in a ruled grid, padded with empty rows
    var body = q.items.map(function(i, n){ return [String(n + 1), i.description, String(i.qty), Bill.money(i.price_cents), Bill.money(Math.round(i.qty * i.price_cents))]; });
    while(body.length < (invoice && !paid ? 8 : 12)) body.push(['', '', '', '', '']);
    doc.autoTable({startY:sy + 43, margin:{left:M, right:M, bottom:60}, theme:'grid',
      head:[['ITEM #', 'DESCRIPTION', 'QTY', 'UNIT PRICE', 'TOTAL']], body:body,
      styles:{font:'helvetica', fontSize:9, cellPadding:3.5, textColor:INK, lineColor:150, lineWidth:.5},
      headStyles:{fillColor:BLACK, textColor:255, fontStyle:'bold', halign:'center'},
      columnStyles:{0:{cellWidth:50}, 2:{halign:'right', cellWidth:40}, 3:{halign:'right', cellWidth:85}, 4:{halign:'right', cellWidth:85, fillColor:PALE}}});
    var y = doc.lastAutoTable.finalY + 8;
    function room(h){ if(y + h > 788){ doc.addPage(); y = 50; } }

    // comments box on the left, totals on the right
    var lines = [];
    ['Payment in full is required before work starts.',
     invoice ? 'Please use the invoice number as your payment reference.' : 'This quotation is valid until the date shown above.',
     'Only the services listed are included. Any additional work is quoted separately.',
     'Work depends on you giving us complete and accurate information and documents on time.']
      .concat(q.note ? [String(q.note)] : []).forEach(function(t, n){ font(8.5);
        doc.splitTextToSize((n + 1) + '. ' + t, 285).forEach(function(l){ lines.push(l); }); });
    var boxH = Math.max(72, 26 + lines.length * 11), longBox = boxH > 250;
    room(longBox ? 90 : boxH);
    var top = y;
    var sums = [['SUBTOTAL', Bill.money(q.total_cents)], ['VAT (not registered)', Bill.money(0)]];
    if(invoice) sums.push(['AMOUNT PAID', Bill.money(paid ? q.total_cents : 0)]);
    var ty = top;
    sums.forEach(function(r){ text(r[0], R - 112, ty + 10, 8.5, false, INK, right); fill(R - 104, ty, 104, 14, PALE); frame(R - 104, ty, 104, 14); text(r[1], R - 4, ty + 10, 8.5, false, INK, right); ty += 14; });
    fill(R - 104, ty + 2, 104, 18, BLACK);
    text(paid ? 'BALANCE DUE' : 'TOTAL', R - 112, ty + 14, 9.5, true, INK, right);
    text(Bill.money(paid ? 0 : q.total_cents), R - 4, ty + 15, 11, true, WHITE, right);
    if(longBox){ y = ty + 30; }
    bar('Comments or special instructions', M, longBox ? y : top, 300, GREY, INK);
    var cy = (longBox ? y : top) + 26;
    lines.forEach(function(l){ if(longBox && cy > 780){ doc.addPage(); cy = 50; } text(l, M + 4, cy, 8.5); cy += 11; });
    if(!longBox) frame(M, top, 300, boxH);
    y = longBox ? cy + 16 : Math.max(top + boxH, ty + 20) + 18;

    room(40);
    text('If you have any questions about this ' + (invoice ? 'invoice' : 'quotation') + ', please contact ' + MCR.phone + ' or ' + MCR.email + '.', W / 2, y, 8.5, false, INK, center);
    text('Thank You For Your Business!', W / 2, y + 15, 10.5, true, INK, center);
    y += 32;

    if(invoice && !paid){
      // tear-off payment slip
      room(125);
      text('Please detach the portion below and return it with your proof of payment.', M, y, 8.5);
      for(var d = M; d < R; d += 6){ doc.setDrawColor(90); doc.line(d, y + 5, d + 3, y + 5); }
      text('REMITTANCE', W / 2, y + 20, 9.5, true, INK, center);
      text(MCR.name, M, y + 35, 9.5, true);
      MCR.bank.concat('Payment reference: ' + Bill.number(q, kind)).forEach(function(l, n){ text(l, M, y + 47 + n * 11, 8.5); });
      fields([['DATE', ''], ['INVOICE #', Bill.number(q, kind)], ['CUSTOMER CODE', q.code]], y + 28);
      text('AMOUNT ENCLOSED', R - 112, y + 90, 9.5, false, INK, right); frame(R - 104, y + 78, 104, 17);
    } else if(!invoice){
      room(70);
      text('Acceptance', M, y, 9.5, true);
      text('Approve this quotation in the client portal, or sign below and return it to us.', M, y + 13, 8.5);
      ['Name', 'Signature', 'Date'].forEach(function(l, n){ var x = M + n * 180; doc.setDrawColor(60); doc.line(x, y + 45, x + 150, y + 45); text(l, x, y + 56, 8.5); });
    }
    var n = doc.getNumberOfPages();
    for(var p = 1; p <= n; p++){ doc.setPage(p); text(MCR.name + '  |  ' + MCR.reg, M, 820, 7.5); text('Page ' + p + ' of ' + n, R, 820, 7.5, false, INK, right); }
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

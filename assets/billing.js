// Quotation and invoice PDFs, shared by Staff access and the client portal.
var MCR = {
  name: 'MCR Group Global (PTY) LTD', reg: 'Reg. No. 2026/155987/07',
  address: '9209 Unomyayi Circle, Pimville, Johannesburg, 1809', phone: '066 132 1471', email: 'info@mcrgroupglobal.co.za',
  bank: []   // add banking details here later, one line per item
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
  pdf: async function(q, kind){
    var img = await Bill.logo(), doc = new jspdf.jsPDF({unit:'pt', format:'a4'}), W = 595, M = 48, invoice = kind === 'invoice';
    var approved = q.status === 'approved' || q.status === 'paid';
    function text(t, x, y, size, bold, opt){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.text(t, x, y, opt || {}); }
    if(img) doc.addImage(img, 'PNG', M - 8, 30, 86, 86);
    var y = 52;
    [MCR.name, MCR.reg, MCR.address, MCR.phone, MCR.email].forEach(function(l, n){ text(l, W - M, y, n ? 9 : 11, !n, {align:'right'}); y += 13; });
    doc.setLineWidth(1.5); doc.line(M, 128, W - M, 128);
    text(invoice ? 'INVOICE' : 'QUOTATION', M, 162, 22, true);
    if(invoice && q.status === 'paid') text('PAID ' + Bill.date(q.paid_at), W - M, 162, 13, true, {align:'right'});
    else if(invoice && !approved) text('PRELIMINARY', W - M, 162, 13, true, {align:'right'});
    var rows = [['Number', Bill.number(q, kind)], ['Customer Code', q.code],
      ['Date', Bill.date(invoice ? q.approved_at || q.updated_at : q.published_at || q.updated_at)]];
    if(!invoice && q.valid_until) rows.push(['Valid until', Bill.date(q.valid_until + 'T12:00:00+02:00')]);
    y = 188; rows.forEach(function(r){ text(r[0], 320, y, 10); text(r[1], W - M, y, 10, true, {align:'right'}); y += 16; });
    text(invoice ? 'Bill to' : 'Quotation for', M, 188, 10);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(doc.splitTextToSize(q.bill_to || '', 240), M, 205);
    doc.autoTable({startY:Math.max(y, 232) + 10, margin:{left:M, right:M, bottom:70}, theme:'plain',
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
    room(40); text(q.status === 'paid' && invoice ? 'Total paid' : invoice ? 'Total due' : 'Total', 320, y, 13, true); text(Bill.money(q.total_cents), W - M - 7, y, 13, true, {align:'right'}); y += 34;
    para('No VAT is charged.'); y += 8;
    if(q.note){ para('Notes', true); para(q.note); y += 8; }
    if(invoice){
      para('Payment', true); para('Payment in full is required before work starts. Use ' + Bill.number(q, kind) + ' as your payment reference.');
      (MCR.bank.length ? MCR.bank : ['Banking details: please ask us before paying.']).forEach(function(l){ para(l); });
    } else para('To accept this quotation, sign in to the client portal and click Approve quote. Your invoice will then be available. Payment in full is required before work starts.');
    var n = doc.getNumberOfPages();
    for(var p = 1; p <= n; p++){ doc.setPage(p); doc.setLineWidth(.6); doc.line(M, 800, W - M, 800); text('Page ' + p + ' of ' + n, W / 2, 815, 8, false, {align:'center'}); text(q.code, W - M, 815, 8, true, {align:'right'}); }
    return doc;
  },
  download: async function(q, kind){ (await Bill.pdf(q, kind)).save(Bill.number(q, kind) + '.pdf'); }
};

// Job progress steps, shown to staff and clients. stage: 0 not quoted yet, 1 to 6 as below.
Bill.STAGES = ['Quoted', 'Approved', 'Paid', 'In progress', 'Under review', 'Ready'];
Bill.tracker = function(stage){
  if(!document.getElementById('trackCss')){
    var css = document.createElement('style'); css.id = 'trackCss';
    css.textContent = '.track{display:flex;list-style:none;padding:0;margin:10px 0 4px;counter-reset:s}' +
      '.track li{flex:1;text-align:center;font-size:12px;line-height:1.3;color:#8a929c;position:relative;counter-increment:s;min-width:0}' +
      '.track li:before{content:counter(s);display:block;width:24px;height:24px;line-height:24px;margin:0 auto 4px;border-radius:50%;background:#e3e6ea;position:relative;z-index:1}' +
      '.track li+li:after{content:"";position:absolute;top:11px;right:50%;width:100%;height:2px;background:#e3e6ea}' +
      '.track li.done{color:#0b0c0e}.track li.done:before,.track li.now:before{background:#0b0c0e;color:#fff}.track li.done:after,.track li.now:after{background:#0b0c0e}' +
      '.track li.done:before{content:"\\2713"}.track li.now{color:#0b0c0e;font-weight:700}' +
      '@media(max-width:600px){.track li{font-size:10px}}';
    document.head.appendChild(css);
  }
  var ol = document.createElement('ol'); ol.className = 'track';
  Bill.STAGES.forEach(function(name, i){
    var li = document.createElement('li'); li.textContent = name;
    // "Ready" is the finish, so it shows as done
    if(i + 1 < stage || stage === 6) li.className = 'done';
    else if(i + 1 === stage){ li.className = 'now'; li.setAttribute('aria-current', 'step'); }
    ol.appendChild(li);
  });
  return ol;
};

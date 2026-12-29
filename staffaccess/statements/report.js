// Financial Documentation Project: loads the client behind a project code and builds the final PDF
// from the statements already on screen, so the PDF always matches what staff checked.
const sb=supabase.createClient('https://bikeejrywybarlwljjvv.supabase.co','sb_publishable_V_boxojWqDKSid4cKo6nWA_M1Zd3Exl', {auth:{storageKey:'mcr-staff-auth'}});
const CODE=new URLSearchParams(location.search).get('project')||'';
const PREP=['prepName','prepTitle','prepNumber','prepAddress'];
let info=null,project=null;
// our own letterhead and company details, printed on the cover of every set of statements
const FIRM={name:'MCR Group Global (PTY) LTD',reg:'2026/155987/07',address:'9209 Unomyayi Circle, Pimville, Johannesburg, 1809'};
const logo=new Image();logo.src='/logo.png';

function stop(text){$('gate').textContent=text+' ';const a=document.createElement('a');a.href='/staffaccess/';a.textContent='Back to Staff access';$('gate').appendChild(a)}
async function open_(){
 if(!CODE)return stop('Open this tool from a project in the client\u2019s Financial Documentation Workspace.');
 const user=(await sb.auth.getUser()).data.user;
 if(!user)return stop('Please sign in on Staff access first.');
 // the database only returns projects to active staff
 const p=await sb.from('projects').select('*').eq('code',CODE).maybeSingle();
 if(p.error||!p.data)return stop('Project '+CODE+' could not be opened with this account.');
 const i=await sb.from('client_info').select('*').eq('client_id',p.data.client_id).maybeSingle();
 if(i.error)return stop('The client information could not be loaded. Refresh the page.');
 const a=await sb.rpc('job_access',{p_project:p.data.id});
 if(a.error||a.data!==true)return stop('Payment for '+CODE+' has not been marked as paid yet.');
 project=p.data;info=i.data||{};
 await sb.rpc('start_job',{p_project:project.id});
 // account choices are remembered separately for each client
 storeKey='tb1:'+project.client_id;loadStore();
 store.fye=info.year_end_month||2;$('fye').value=fyEnd();
 $('code').textContent=CODE;
 $('biz').value=info.entity_name||'';$('regNo').value=info.registration_number||'';
 if(!i.data)$('noInfo').hidden=false;
 try{const s=JSON.parse(localStorage.getItem('prep')||'{}');PREP.forEach(k=>{if(s[k])$(k).value=s[k]})}catch(e){}
 const d=new Date();$('pubDate').value=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
 $('gate').hidden=true;document.querySelector('main').hidden=false;
}

const day=s=>s?new Date(s+'T00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}):'';
// screen figures "-1,234.50" print as "(1 234.50)", nil as a dash
const toNum=s=>+String(s).replace(/,/g,'');
function money(n,whole){const v=whole?Math.round(Math.abs(n)):Math.round(Math.abs(n)*100)/100;if(!v)return '\u2013';
 const t=v.toLocaleString('en-US',{minimumFractionDigits:whole?0:2,maximumFractionDigits:whole?0:2}).replace(/,/g,' ');return n<0?'('+t+')':t}
// read a statement table from the screen
const grid=id=>[...$(id).rows].map(r=>({bold:r.classList.contains('t')||!!r.querySelector('th'),total:r.classList.contains('t'),
 cells:[...r.cells].map(c=>({text:(c.firstChild?c.firstChild.textContent:'').trim(),num:c.classList.contains('n')&&c.tagName==='TD'}))}));

function build(){
 const L=ledger(),dates=L.map(e=>e.date).sort(),years=[...new Set(L.map(e=>fy(e.date)))].sort().reverse();
 const name=$('biz').value.trim(),reg=$('regNo').value.trim(),end=day(yearEnd(years[0])),period='for the year ended '+end;
 const type={};accounts().forEach(a=>type[a[0]]=a[1]);
 const used=n=>L.some(e=>e.a===n);
 const bal=(a,y,upto)=>L.reduce((s,e)=>s+(e.a===a&&(upto?fy(e.date)<=y:fy(e.date)===y)?e.c:0),0)/100;
 const per=fn=>years.map(fn),sum=(list,fn)=>per(y=>list.reduce((s,a)=>s+fn(a,y),0));
 const of=t=>Object.keys(type).filter(a=>type[a]===t&&used(a));
 const incomeOf=(a,y)=>-bal(a,y),costOf=(a,y)=>bal(a,y);
 const other=of('Income').filter(a=>['Interest received','Insurance proceeds','Grants received'].includes(a));
 const revenue=of('Income').filter(a=>!other.includes(a)),cos=of('Cost of sales'),finance=of('Expense').filter(a=>a==='Interest paid'),opex=of('Expense').filter(a=>!finance.includes(a));
 const rev=sum(revenue,incomeOf),cost=sum(cos,costOf),oth=sum(other,incomeOf),exp=sum(opex,costOf),fin=sum(finance,costOf);
 const gross=rev.map((v,i)=>v-cost[i]),profit=gross.map((v,i)=>v+oth[i]-exp[i]-fin[i]);

 const {jsPDF}=jspdf,doc=new jsPDF({unit:'pt',format:'a4'});
 // the same typeface as the screen, read from the page styles
 const fonts=[...document.querySelector('style').textContent.matchAll(/font-weight:(\d+);src:url\(data:font\/ttf;base64,([^)]+)\)/g)];
 for(const [,w,data] of fonts){doc.addFileToVFS('m'+w+'.ttf',data);doc.addFont('m'+w+'.ttf','mono',w==='700'?'bold':'normal')}
 const M=42;let y=0;
 const W=()=>doc.internal.pageSize.getWidth(),H=()=>doc.internal.pageSize.getHeight();
 const font=(size,bold)=>{doc.setFont('mono',bold?'bold':'normal');doc.setFontSize(size)};
 const room=h=>{if(y+h>H()-60){doc.addPage('a4','portrait');y=60}};
 const para=(text,o={})=>{const size=o.size||8.5;font(size,o.bold);const lines=doc.splitTextToSize(text,W()-2*M);
  for(const l of lines){room(size*1.5);font(size,o.bold);doc.text(l,o.center?W()/2:M,y,o.center?{align:'center'}:{});y+=size*1.5}y+=o.gap??6};
 const page=(title,sub,orient='portrait')=>{doc.addPage('a4',orient);y=54;if(sub){para(name.toUpperCase(),{bold:true,gap:0})}para(title,{size:11,bold:true});if(sub)para(sub,{gap:4})};
 const table=(head,body,o={})=>{doc.autoTable({startY:y,head:head?[head]:undefined,body:body.map(r=>r.cells),theme:'plain',margin:{left:M,right:M,bottom:56},
   styles:{font:'mono',fontSize:o.size||8,cellPadding:o.pad??2.5,textColor:20,overflow:'linebreak'},headStyles:{fontStyle:'bold',lineWidth:{bottom:.8},lineColor:20},
   columnStyles:o.cols,
   didParseCell:d=>{if(d.section==='body'){const r=body[d.row.index];if(r.bold)d.cell.styles.fontStyle='bold';if(r.total&&d.column.index>0)d.cell.styles.lineWidth={top:.6}}
    if(d.column.index>0&&o.right!==false&&!(o.note&&d.column.index===1))d.cell.styles.halign='right';if(o.note&&d.column.index===1)d.cell.styles.halign='center'}});
  y=doc.lastAutoTable.finalY+14};
 const row=(label,vals,o={})=>({cells:[label,...(o.note!==undefined?[o.note]:[]),...vals.map(v=>v===''?'':money(v))],bold:o.bold,total:o.total});
 const yearCols=years.map(x=>x+'\nR');
 const heading=label=>({cells:[label],bold:true});

 // cover: letterhead first
 doc.addImage(logo,'PNG',W()/2-65,30,130,130,'logo','FAST');doc.setLineWidth(.8);doc.line(M,164,W()-M,164);
 y=220;para(name.toUpperCase(),{size:16,bold:true,center:true});
 if(reg)para('(Registration number '+reg+')',{size:9,center:true});y+=30;
 para('ANNUAL FINANCIAL STATEMENTS',{size:10,bold:true,center:true,gap:0});para(period,{size:10,center:true});y+=90;
 const top=y-18;para('These financial statements have not been audited or independently reviewed.',{bold:true,center:true,size:8});y+=10;
 para(FIRM.name,{bold:true,center:true,size:9,gap:2});para('Registration number '+FIRM.reg,{center:true,gap:2});para(FIRM.address,{center:true,gap:10});
 para('Prepared by: '+$('prepName').value.trim(),{center:true,gap:2});para('Professional designation: '+$('prepTitle').value.trim(),{center:true,gap:2});
 para('Date published: '+day($('pubDate').value),{center:true,gap:2});
 y+=4;para('Customer Code: '+CODE,{center:true,bold:true,size:9,gap:0});doc.setLineWidth(.8);doc.rect(M+20,top,W()-2*M-40,y-top+2);

 // contents and general information
 const sections=['General information','Directors\u2019 responsibilities and approval','Directors\u2019 report','Compiler\u2019s report','Statement of financial position','Statement of comprehensive income','Statement of changes in equity','Statement of cash flows','Accounting policies','Notes to the financial statements','Supplementary: detailed income statement','Supplementary: monthly income and expenses'];
 const at={};const mark=i=>at[i]=doc.getNumberOfPages();
 page('CONTENTS');const contentsPage=doc.getNumberOfPages(),contentsY=y;y+=sections.length*13+34;
 mark(0);para('GENERAL INFORMATION',{size:11,bold:true});
 const month=['January','February','March','April','May','June','July','August','September','October','November','December'][fyEnd()-1];
 const gi=[['Country of incorporation',info.country],['Nature of business',info.nature_of_business],['Directors',info.directors],['Registered office',info.registered_office],['Business address',info.business_address],['Bankers',info.bankers],['Income tax number',info.income_tax_number],['VAT number',info.vat_number],['Financial year end',new Date(years[0],fyEnd(),0).getDate()+' '+month],['Reporting framework',info.reporting_framework],['Currency',info.currency],['Customer Code',CODE]].filter(r=>r[1]);
 table(null,gi.map(r=>({cells:r})),{right:false,cols:{0:{cellWidth:160}}});

 const framework=info.reporting_framework||'IFRS for SMEs',directors=(info.directors||'').split(/\n|;/).map(s=>s.trim()).filter(Boolean);
 page('DIRECTORS\u2019 RESPONSIBILITIES AND APPROVAL');mark(1);
 para('The directors are responsible for keeping adequate accounting records and for the content and integrity of these annual financial statements. They must see that the statements fairly present the company\u2019s financial position at year end, and its results and cash flows for the year, in line with '+framework+' and the Companies Act 71 of 2008.');
 para('The directors are also responsible for a system of internal control that protects the company\u2019s assets and limits the risk of error or fraud.');
 para('The directors have considered the company\u2019s cash flow forecast and expect it to have the resources to continue operating for at least twelve months. The statements are therefore prepared on the going concern basis.');
 para('The annual financial statements were approved by the board on ______________ and are signed on its behalf by:');
 y+=40;font(8.5);doc.text('_________________________',M,y);doc.text('_________________________',W()/2,y);y+=14;doc.text(directors[0]||'Director',M,y);doc.text(directors[1]||'Director',W()/2,y);

 page('DIRECTORS\u2019 REPORT');mark(2);para('The directors present their report for the year ended '+end+'.');
 const items=[['Nature of business',(info.nature_of_business?info.nature_of_business+'. ':'')+'The nature of the business did not change during the year.'],
  ['Results','Revenue was R '+money(rev[0])+' and the '+(profit[0]<0?'loss':'profit')+' for the year was R '+money(Math.abs(profit[0]))+'. Full details are in the statements that follow.'],
  ['Share capital',used(CAP)&&bal(CAP,years[0])?'Movements in capital during the year are shown in the statement of changes in equity.':'No shares were issued during the year.'],
  ['Dividends',used(DRAW)&&bal(DRAW,years[0])?'Drawings or dividends of R '+money(bal(DRAW,years[0]))+' are shown in the statement of changes in equity.':'No dividends were declared or paid.'],
  ['Directors',directors.join(', ')||'______________________'],
  ['Events after year end','The directors are not aware of any material event after year end that affects these statements.'],
  ['Going concern','The statements are prepared on the going concern basis.']];
 items.forEach(([t,x],i)=>{para((i+1)+'. '+t,{bold:true,gap:0});para(x)});

 page('COMPILER\u2019S REPORT');mark(3);para('To the directors of '+name);
 para('We have compiled the annual financial statements of the company for the year ended '+end+' from information that the directors provided. They comprise the statement of financial position, the statements of comprehensive income, changes in equity and cash flows, the accounting policies and the notes.');
 para('We did this engagement in accordance with International Standard on Related Services 4410 (Revised), Compilation Engagements. We used our accounting expertise to help the directors prepare and present the statements, and complied with the relevant ethical requirements.');
 para('The statements, and the accuracy and completeness of the information used to compile them, remain the directors\u2019 responsibility. A compilation is not an assurance engagement. We have not verified the information and express no audit opinion or review conclusion.');
 para('The supplementary schedules do not form part of the annual financial statements.');y+=30;
 [['Signature','______________________'],['Name',$('prepName').value.trim()],['Professional designation',$('prepTitle').value.trim()],['Practice number',$('prepNumber').value.trim()||'________________'],['Address',$('prepAddress').value.trim()||'________________________'],['Date',day($('pubDate').value)]].forEach(([k,v])=>para(k+': '+v,{gap:3}));

 // notes are numbered first so the statements can refer to them
 const notes=[];const note=(title,rows)=>{notes.push({title,rows});return String(notes.length)};
 const lines=(list,fn)=>list.map(a=>row(a,per(y=>fn(a,y))));
 const nRev=revenue.length?note('Revenue',[...lines(revenue,incomeOf),row('Total',rev,{bold:true,total:true})]):'';
 const staff=opex.filter(a=>/salar|wage|paye|allowance/i.test(a)),picked=[...staff.length?[row('Employee costs',sum(staff,costOf))]:[],...lines(opex.filter(a=>a==='Rental premises'||a==='Depreciation'),costOf)];
 const nExp=picked.length?note('Operating expenses include',picked):'';
 const upto=(a,y)=>bal(a,y,true);
 const ppe=of('Non-current asset');
 const nPpe=ppe.length?note('Property, plant and equipment',[...lines(ppe,upto),row('Carrying amount at year end',sum(ppe,upto),{bold:true,total:true})]):'';
 const cash=CASH.filter(used);
 const nCash=cash.length?note('Cash and cash equivalents',[...lines(cash,upto),row('Total',sum(cash,upto),{bold:true,total:true})]):'';

 // financial position, exactly as on screen
 page('STATEMENT OF FINANCIAL POSITION','as at '+end);mark(4);
 const refs={'Bank':nCash};ppe.forEach(a=>refs[a]=nPpe);
 // leave out headings that have nothing under them
 const used_=g=>g.filter((r,i)=>{const empty=(h,t)=>h&&t&&h.cells.length===1&&t.total&&t.cells.slice(1).every(c=>!toNum(c.text));return !empty(r,g[i+1])&&!empty(g[i-1],r)});
 table(['','Note',...yearCols],used_(grid('fp').slice(1)).map(r=>({bold:r.bold,total:r.total,cells:r.cells.length>1?[r.cells[0].text,refs[r.cells[0].text]||'',...r.cells.slice(1).map(c=>money(toNum(c.text)))]:[r.cells[0].text]})),{note:true,cols:{1:{cellWidth:34}}});

 page('STATEMENT OF COMPREHENSIVE INCOME',period);mark(5);
 const has=v=>v.some(x=>x);
 table(['','Note',...yearCols],[row('Revenue',rev,{note:nRev}),...has(cost)?[row('Cost of sales',cost.map(x=>-x),{note:''}),row('Gross profit',gross,{note:'',bold:true,total:true})]:[],
  ...has(oth)?[row('Other income',oth,{note:''})]:[],row('Operating expenses',exp.map(x=>-x),{note:nExp}),...has(fin)?[row('Finance costs',fin.map(x=>-x),{note:''})]:[],
  row('Total comprehensive income for the year',profit,{note:'',bold:true,total:true})],{note:true,cols:{1:{cellWidth:34}}});

 const screen=id=>grid(id).map(r=>({bold:r.bold,total:r.total,cells:r.cells.map(c=>c.num?money(toNum(c.text)):c.text)}));
 page('STATEMENT OF CHANGES IN EQUITY',period);mark(6);const ce=screen('ce');
 table(ce[0].cells.map((c,i)=>i?c+'\nR':c),ce.slice(1),{size:7.5});
 page('STATEMENT OF CASH FLOWS',period);mark(7);table(['',...yearCols],used_(grid('cf').slice(1)).map(r=>({bold:r.bold,total:r.total,cells:r.cells.map(c=>c.num?money(toNum(c.text)):c.text)})));

 page('ACCOUNTING POLICIES');mark(8);
 const policies=[['Basis of preparation','The statements are prepared in accordance with '+framework+' and the Companies Act 71 of 2008, on the historical cost basis and the going concern basis, in '+(info.currency||'South African Rand')+'.'],
  ['Revenue','Revenue from goods is recognised when the goods pass to the customer, and from services and contributions as they are rendered or received.'],
  ...ppe.length?[['Property, plant and equipment','Measured at cost less accumulated depreciation and impairment, and depreciated on a straight-line basis over the useful life.']]:[],
  ...used('Inventory')?[['Inventories','Measured at the lower of cost and selling price less costs to complete and sell.']]:[],
  ['Financial instruments','Loans, cash and payables are measured at amortised cost.']];
 policies.forEach(([t,x],i)=>{para((i+1)+'. '+t,{bold:true,gap:0});para(x)});

 page('NOTES TO THE FINANCIAL STATEMENTS');mark(9);
 notes.forEach((n,i)=>{room(60);para((i+1)+'. '+n.title,{bold:true,gap:2});table(['',...yearCols],n.rows)});

 page('DETAILED INCOME STATEMENT (supplementary)',period);mark(10);table(['',...yearCols],screen('pl').slice(1));

 // one landscape page for each financial year, in whole Rand
 let first=true;const plm=grid('plm');
 for(let i=0;i<plm.length;){
  let j=i+1;while(j<plm.length&&!/^Year ended/.test(plm[j].cells[0].text))j++;
  const [head,...body]=plm.slice(i,j);i=j;
  page('MONTHLY INCOME AND EXPENSES (supplementary)','for the '+head.cells[0].text.replace('Year','year')+', in whole Rand','landscape');if(first){mark(11);first=false}
  table(head.cells.map((c,k)=>k?c.text:'R'),body.map(r=>({bold:r.bold,total:r.total,cells:r.cells.map(c=>c.num?money(toNum(c.text),true):c.text)})),{size:6,pad:1.5,cols:{0:{cellWidth:100}}});
 }

 // contents page numbers, then the footer on every page: Customer Code bottom right
 doc.setPage(contentsPage);y=contentsY;font(8,true);doc.text('Section',M,y);doc.text('Page',W()-M,y,{align:'right'});doc.line(M,y+4,W()-M,y+4);
 font(8);sections.forEach((s,i)=>{y+=13;doc.text(s,M,y+3);doc.text(String(at[i]),W()-M,y+3,{align:'right'})});
 const total=doc.getNumberOfPages();
 for(let p=1;p<=total;p++){doc.setPage(p);font(7);doc.setLineWidth(.6);doc.line(M,H()-38,W()-M,H()-38);
  doc.text('Confidential',M,H()-26);doc.text('Page '+p+' of '+total,W()/2,H()-26,{align:'center'});font(7,true);doc.text(CODE,W()-M,H()-26,{align:'right'})}
 return doc}

// a correction to the name or registration number is saved on the client's record
for(const [id,field] of [['biz','entity_name'],['regNo','registration_number']])$(id).addEventListener('change',async()=>{
 const value=$(id).value.trim();if(field==='entity_name'&&!value)return;
 const user=(await sb.auth.getUser()).data.user;
 const r=await sb.from('client_info').upsert({client_id:project.client_id,[field]:value,updated_by:user.id,updated_at:new Date().toISOString()});
 if(r.error)return alert('Not saved to the client: '+r.error.message);
 info[field]=value});
// true when the statements are complete enough to become a PDF
function ready(){
 const need=[['biz','the entity name'],['regNo','the registration number'],['prepName','who prepared the statements'],['prepTitle','the professional designation'],['pubDate','the date published']].find(x=>!$(x[0]).value.trim());
 if(need){$(need[0]).focus();alert('Enter '+need[1]+' first.');return false}
 if(!logo.complete||!logo.naturalWidth){logo.src='/logo.png';alert('The logo has not loaded yet. Wait a moment and try again.');return false}
 if(!txs.length){alert('Upload the bank statements first.');return false}
 if(txs.some(t=>t.acc===SUS)){alert('Some transactions are still in Suspense (yellow rows). Pick an account for each one first.');return false}
 if($('tb').textContent.includes('DOES NOT')||$('fp').textContent.includes('DOES NOT')||$('cf').textContent.includes('DOES NOT')){alert('The statements do not balance yet. Check the accounts and journal entries.');return false}
 const doubts=[];
 if($('msg').querySelector('.bad'))doubts.push('The upload reported problems with a statement (see the red lines under Upload).');
 if(txs.some(isFlipped))doubts.push('Some debits or credits were switched, so Bank differs from the statements.');
 if($('pl').querySelector('th small'))doubts.push('The statements do not cover the whole financial year.');
 if(info.vat_number)doubts.push('This client is VAT registered. The tool does not separate VAT from income and expenses.');
 if(doubts.length&&!confirm(doubts.join('\n\n')+'\n\nContinue anyway?'))return false;
 try{localStorage.setItem('prep',JSON.stringify(Object.fromEntries(PREP.map(k=>[k,$(k).value.trim()]))))}catch(e){}
 return true}
$('final').onclick=()=>{if(ready())build().save(CODE+' Annual Financial Statements.pdf')};
const send=document.createElement('button');send.id='submit';send.textContent='Submit for review';$('final').after(send);
send.onclick=async()=>{
 if(!ready()||!confirm('Submit these financial statements for review? The client only sees them after they are released.'))return;
 send.disabled=true;send.textContent='Submitting...';
 const path=project.client_id+'/'+crypto.randomUUID()+'.pdf';
 let r=await sb.storage.from('statements').upload(path,build().output('blob'),{contentType:'application/pdf'});
 if(!r.error)r=await sb.rpc('submit_statement',{p_project:project.id,p_path:path});
 send.disabled=false;send.textContent='Submit for review';
 alert(r.error?'Not submitted: '+r.error.message:'Submitted. It is now under Financial Documents History, waiting for review.')};
addEventListener('beforeunload',e=>{if(txs.length)e.preventDefault()});
open_();

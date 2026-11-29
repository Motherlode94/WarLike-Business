import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
const line=(description,quantity,unitCents)=>({description,quantity,unitCents});
const valid=d=>assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
function base(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid',phone:'05 00 00 00 00'});return d}
function invoice(d,client,cents,date,due,extra={}){const q=M.createQuote(d,{client,lines:[line(extra.label||'Prestation',1,cents)],...extra},date);q.status='accepté';return M.convert(d,q.id,date,due)}

test('tasks: optional due date and client, done toggling, ordered by urgency',()=>{
 const d=base();assert.deepEqual(d.tasks,[]);
 const a=M.addTask(d,{text:' Rappeler Studio Nova ',dueDate:'2026-11-20',client:'c2'}),b=M.addTask(d,{text:'Envoyer le devis',dueDate:'2026-11-10'}),c=M.addTask(d,{text:'Ranger les archives'}),e=M.addTask(d,{text:'Appeler la banque',dueDate:'2026-11-15'});
 assert.deepEqual(a,{id:a.id,text:'Rappeler Studio Nova',done:false,dueDate:'2026-11-20',client:'c2'});assert.deepEqual(Object.keys(c),['id','text','done']);
 assert.deepEqual(M.pendingTasks(d,'2026-11-15').map(x=>[x.task.text,x.state]),[['Envoyer le devis','retard'],['Appeler la banque','aujourd’hui'],['Rappeler Studio Nova','à venir'],['Ranger les archives','sans date']]);
 M.toggleTask(d,b.id,'2026-11-15');assert.equal(b.done,true);assert.equal(b.doneDate,'2026-11-15');assert.equal(M.pendingTasks(d,'2026-11-15').length,3);valid(d);
 M.toggleTask(d,b.id,'2026-11-16');assert.equal(b.done,false);assert.equal(b.doneDate,undefined);
 assert.throws(()=>M.addTask(d,{text:''}));assert.throws(()=>M.addTask(d,{text:'x',dueDate:'demain'}),/Date/);assert.throws(()=>M.addTask(d,{text:'x',client:'zz'}),/introuvable/);assert.equal(d.tasks.length,4);
 M.toggleTask(d,e.id,'2026-11-15');M.toggleTask(d,c.id,'2026-11-15');assert.equal(M.clearDoneTasks(d),2);assert.deepEqual(d.tasks.map(t=>t.text),['Rappeler Studio Nova','Envoyer le devis']);
 M.removeTask(d,a.id);assert.throws(()=>M.removeTask(d,a.id),/introuvable/);assert.throws(()=>M.toggleTask(d,'nope','2026-11-15'),/introuvable/);valid(d);
 assert.deepEqual(M.normalize({version:2,counter:1,clients:[],quotes:[],invoices:[]}).tasks,[],'older saves have no tasks');
 const orphan=JSON.parse(JSON.stringify(d));orphan.tasks.push({id:'t99',text:'x',done:false,client:'ghost'});assert.throws(()=>M.normalize(orphan),/introuvable/);
 const dup=JSON.parse(JSON.stringify(d));dup.tasks.push({...dup.tasks[0]});assert.throws(()=>M.normalize(dup),/double/);
});

test('quote message: reference, amount, lines, validity and signature',()=>{
 const d=base();M.setCompany(d,{name:'WarLike Corps'});
 const q=M.createQuote(d,{client:'c2',lines:[line('Conseil',2,5000),line('Formation',1,20000)],discountCents:1000,validUntil:'2026-12-10'},'2026-11-10');
 const text=M.quoteMessage(d,q.id);
 assert.match(text,new RegExp('^Objet : Devis '+q.ref+'\\n'));assert.match(text,/du 10\/11\/2026, d’un montant de 290,00 € HT \(remise de 10,00 € incluse\)\./);
 assert.match(text,/\n- Conseil × 2\n- Formation\n/);assert.match(text,/valable jusqu’au 10\/12\/2026/);assert.ok(text.endsWith('Cordialement,\nWarLike Corps'));
 const plain=M.createQuote(d,{client:'c1',lines:Array.from({length:14},(_,i)=>line('Ligne '+(i+1),1,100))},'2026-11-10');
 const long=M.quoteMessage(d,plain.id);assert.doesNotMatch(long,/valable|remise/);assert.match(long,/- … \(2 autres lignes\)/);assert.equal(long.split('\n').filter(l=>l.startsWith('- Ligne')).length,12);
 assert.throws(()=>M.quoteMessage(d,'nope'),/introuvable/);
});

test('client statement: invoices and payments in date order with a running balance',()=>{
 const d=base(),a=invoice(d,'c2',10000,'2026-10-01','2026-10-20'),b=invoice(d,'c2',5000,'2026-10-15','2026-11-01');invoice(d,'c1',99900,'2026-10-02','2026-10-20');
 M.payment(d,a.id,4000,'2026-10-10');M.payment(d,b.id,5000,'2026-10-15');M.payment(d,a.id,1000,'2026-11-02');
 const s=M.statement(d,'c2','2026-11-15');
 assert.deepEqual(s.lines.map(l=>[l.date,l.kind,l.ref,l.debitCents,l.creditCents,l.balanceCents]),[
  ['2026-10-01','Facture',a.ref,10000,0,10000],['2026-10-10','Règlement',a.ref,0,4000,6000],['2026-10-15','Facture',b.ref,5000,0,11000],['2026-10-15','Règlement',b.ref,0,5000,6000],['2026-11-02','Règlement',a.ref,0,1000,5000]]);
 assert.equal(s.billedCents,15000);assert.equal(s.paidCents,10000);assert.equal(s.balanceCents,5000);assert.equal(s.balanceCents,M.clientSummary(d,'c2','2026-11-15').balanceCents);
 assert.equal(s.client.name,'Studio Nova');assert.deepEqual(M.statement(M.initial(),'c1','2026-11-15').lines,[]);assert.throws(()=>M.statement(d,'zz','2026-11-15'),/introuvable/);
});

test('yearly summary: invoiced by invoice date, received by payment date, twelve months',()=>{
 const d=base(),a=invoice(d,'c1',10000,'2026-01-31','2026-02-28'),b=invoice(d,'c2',20000,'2026-12-01','2027-01-15'),old=invoice(d,'c1',7000,'2025-12-20','2026-01-20');
 M.payment(d,a.id,10000,'2026-02-02');M.payment(d,b.id,5000,'2026-12-31');M.payment(d,b.id,15000,'2027-01-05');M.payment(d,old.id,7000,'2026-01-03');
 const y=M.yearSummary(d,2026);
 assert.equal(y.months.length,12);assert.deepEqual(y.months[0],{month:'2026-01',invoices:1,invoicedCents:10000,receivedCents:7000});assert.deepEqual(y.months[1],{month:'2026-02',invoices:0,invoicedCents:0,receivedCents:10000});assert.deepEqual(y.months[11],{month:'2026-12',invoices:1,invoicedCents:20000,receivedCents:5000});
 assert.equal(y.invoices,2);assert.equal(y.invoicedCents,30000);assert.equal(y.receivedCents,22000);
 assert.equal(M.yearSummary(d,2027).receivedCents,15000);assert.equal(M.yearSummary(d,2030).invoicedCents,0);
 assert.deepEqual(M.yearsAvailable(d,'2026-06-01'),[2027,2026,2025]);assert.deepEqual(M.yearsAvailable(M.initial(),'2031-01-01'),[2031]);
 const csv=M.yearCsv(d,2026).slice(1).split('\r\n');assert.equal(csv.length,14);assert.equal(csv[1],'"2026-01";"1";"100.00";"70.00"');assert.equal(csv[13],'"Total 2026";"2";"300.00";"220.00"');
 assert.throws(()=>M.yearSummary(d,'2026'));
});

test('list totals and global search',()=>{
 const d=base(),a=invoice(d,'c2',10000,'2026-10-01','2026-10-20',{label:'Audit sécurité',note:'Réf. chantier Bordeaux'}),b=invoice(d,'c1',5000,'2026-10-05','2026-10-25');M.payment(d,a.id,4000,'2026-10-10');
 M.createQuote(d,{client:'c2',lines:[line('Formation',1,30000)]},'2026-11-01');M.createSubscription(d,{client:'c2',plan:'single',software:[{id:'engine',name:'WarLike Engine'}],startDate:'2026-11-05',unitCents:700});
 assert.deepEqual(M.listTotals(d.invoices),{count:2,totalCents:15000,paidCents:4000,balanceCents:11000});assert.deepEqual(M.listTotals(d.quotes),{count:3,totalCents:45000,paidCents:0,balanceCents:0});assert.deepEqual(M.listTotals([]),{count:0,totalCents:0,paidCents:0,balanceCents:0});
 let r=M.search(d,'nova');assert.deepEqual([r.clients.length,r.quotes.length,r.invoices.length,r.subscriptions.length,r.total],[1,2,1,1,5]);
 r=M.search(d,'BORDEAUX');assert.deepEqual(r.invoices.map(i=>i.ref),[a.ref]);assert.equal(r.total,2,'the note is on the quote and its invoice');
 assert.equal(M.search(d,'engine').subscriptions.length,1);assert.equal(M.search(d,'05 00').clients.length,1);assert.equal(M.search(d,b.ref).invoices.length,1);
 for(const q of ['',' ','a',null,undefined])assert.equal(M.search(d,q).total,0);assert.equal(M.search(d,'introuvable-xyz').total,0);
 for(let i=0;i<8;i++)M.createQuote(d,{client:'c2',lines:[line('Série',1,100)]},'2026-11-0'+(i+1));r=M.search(d,'série');assert.equal(r.quotes.length,5);assert.equal(r.total,8);assert.equal(r.quotes[0].date,'2026-11-08','most recent first');
});

test('interface wiring for the batch',()=>{
 const app=readFileSync('app.js','utf8'),html=readFileSync('index.html','utf8');
 for(const needle of ['M.addTask','M.toggleTask','M.pendingTasks','M.quoteMessage','M.statement','M.yearSummary','M.yearCsv','M.listTotals','M.search','warlike-business-last-export-v1'])assert.ok(app.includes(needle),needle);
 assert.match(html,/data-view="tasks"/);assert.match(html,/data-view="year"/);assert.match(html,/id="period"/);
 assert.doesNotMatch(app,/removeItem\(M\.KEY\)|localStorage\.clear/);
});

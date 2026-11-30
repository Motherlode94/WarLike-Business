import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
const line=(description,quantity,unitCents)=>({description,quantity,unitCents});
const valid=d=>assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
function base(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'});return d}
function invoice(d,client,cents,date,due){const q=M.createQuote(d,{client,lines:[line('Prestation',1,cents)]},date);q.status='accepté';return M.convert(d,q.id,date,due)}

test('payment method: optional, validated, kept by normalize, old payments unchanged',()=>{
 const d=base(),inv=invoice(d,'c2',10000,'2026-03-01','2026-03-31');
 M.payment(d,inv.id,2500,'2026-03-05');M.payment(d,inv.id,2500,'2026-03-06','virement');M.payment(d,inv.id,1000,'2026-03-07','');
 assert.deepEqual(inv.payments,[{cents:2500,date:'2026-03-05'},{cents:2500,date:'2026-03-06',method:'virement'},{cents:1000,date:'2026-03-07'}]);
 assert.throws(()=>M.payment(d,inv.id,100,'2026-03-08','bitcoin'),/Mode de règlement inconnu/);assert.equal(inv.payments.length,3);
 M.settle(d,inv.id,'2026-03-09','chèque');assert.equal(M.balance(inv),0);assert.equal(inv.payments.at(-1).method,'chèque');valid(d);
 const bad=JSON.parse(JSON.stringify(d));bad.invoices[0].payments[1].method='troc';assert.throws(()=>M.normalize(bad),/Mode de règlement inconnu/);
});

test('receipts by method: per year, unspecified grouped, largest first',()=>{
 const d=base(),a=invoice(d,'c2',10000,'2026-03-01','2026-03-31'),b=invoice(d,'c2',5000,'2025-12-01','2025-12-31');
 M.payment(d,a.id,6000,'2026-03-05','virement');M.payment(d,a.id,1000,'2026-04-01');M.payment(d,a.id,3000,'2026-04-02','carte');M.payment(d,b.id,5000,'2025-12-20','espèces');
 assert.deepEqual(M.receiptsByMethod(d,2026),[{method:'virement',cents:6000},{method:'carte',cents:3000},{method:'non précisé',cents:1000}]);
 assert.deepEqual(M.receiptsByMethod(d,2025),[{method:'espèces',cents:5000}]);assert.deepEqual(M.receiptsByMethod(d,2024),[]);
});

test('due date: can be postponed while unpaid, never before the invoice date',()=>{
 const d=base(),inv=invoice(d,'c2',10000,'2026-03-01','2026-03-31');
 M.setDueDate(d,inv.id,'2026-04-30');assert.equal(inv.dueDate,'2026-04-30');valid(d);
 assert.throws(()=>M.setDueDate(d,inv.id,'2026-02-28'),/précéder/);assert.throws(()=>M.setDueDate(d,inv.id,'pas-une-date'));assert.equal(inv.dueDate,'2026-04-30');
 assert.equal(M.overdue(d,'2026-04-10').length,0);assert.equal(M.overdue(d,'2026-05-01').length,1);
 M.settle(d,inv.id,'2026-04-12');assert.throws(()=>M.setDueDate(d,inv.id,'2026-06-01'),/soldée/);assert.throws(()=>M.setDueDate(d,'x','2026-06-01'),/introuvable/);
});

test('client tag: optional, limited, listed without duplicates',()=>{
 const d=base();assert.deepEqual(M.clientTags(d),[]);
 M.updateClient(d,'c2',{name:'Studio Nova',email:'nova@example.invalid',tag:' studio '});assert.equal(d.clients.find(c=>c.id==='c2').tag,'studio');
 d.clients.push({id:'c3',name:'École',email:'ecole@example.invalid',tag:'école'},{id:'c4',name:'Autre',email:'autre@example.invalid',tag:'studio'});valid(d);
 assert.deepEqual(M.clientTags(d),['école','studio']);
 M.updateClient(d,'c2',{name:'Studio Nova',email:'nova@example.invalid',tag:''});assert.equal('tag' in d.clients.find(c=>c.id==='c2'),false);
 assert.throws(()=>M.updateClient(d,'c2',{name:'Studio Nova',email:'nova@example.invalid',tag:'x'.repeat(41)}));
 const q=M.createQuote(d,{client:'c3',lines:[line('Cours',1,1000)]},'2026-03-01');valid(d);assert.equal(q.customer.name,'École');
});

test('forecast: invoice balances and subscription renewals per week, overdue apart',()=>{
 const d=base(),today='2026-03-02';
 const a=invoice(d,'c2',10000,'2026-02-20','2026-03-04');M.payment(d,a.id,4000,'2026-02-25');
 invoice(d,'c2',5000,'2026-02-20','2026-03-10');invoice(d,'c2',7000,'2026-01-01','2026-02-01');invoice(d,'c2',9000,'2026-02-20','2026-05-01');
 const paid=invoice(d,'c2',3000,'2026-02-20','2026-03-05');M.settle(d,paid.id,'2026-02-21');
 M.createSubscription(d,{client:'c2',plan:'suite',software:[],startDate:'2026-03-15',unitCents:2500});
 const f=M.forecast(d,today,4);
 assert.deepEqual(f.weeks.map(w=>[w.from,w.to]),[['2026-03-02','2026-03-08'],['2026-03-09','2026-03-15'],['2026-03-16','2026-03-22'],['2026-03-23','2026-03-29']]);
 assert.deepEqual(f.weeks.map(w=>w.invoicesCents),[6000,5000,0,0]);assert.deepEqual(f.weeks.map(w=>w.subscriptionsCents),[0,2500,0,0]);
 assert.equal(f.overdueCents,7000);assert.equal(f.totalCents,13500);
 const eight=M.forecast(d,today,8);assert.equal(eight.weeks.length,8);assert.equal(eight.weeks.reduce((n,w)=>n+w.subscriptionsCents,0),5000);
 assert.throws(()=>M.forecast(d,today,0));
});

test('forecast: a cancelled subscription stops at its end date',()=>{
 const d=base();const s=M.createSubscription(d,{client:'c2',plan:'suite',software:[],startDate:'2026-03-05',unitCents:2500});
 assert.equal(M.forecast(d,'2026-03-02',8).weeks.reduce((n,w)=>n+w.subscriptionsCents,0),5000);
 M.cancelSubscription(d,s.id,'2026-03-20');assert.equal(M.forecast(d,'2026-03-02',8).weeks.reduce((n,w)=>n+w.subscriptionsCents,0),2500);
});

test('inactive clients: invoiced before, nothing for 90 days, no active subscription',()=>{
 const d=base();d.clients.push({id:'c3',name:'Atelier',email:'atelier@example.invalid'},{id:'c4',name:'Zèbre',email:'zebre@example.invalid'},{id:'c5',name:'Jamais',email:'jamais@example.invalid'});
 invoice(d,'c2',1000,'2026-01-10','2026-02-10');invoice(d,'c3',1000,'2026-01-01','2026-02-01');invoice(d,'c3',1000,'2026-05-20','2026-06-20');invoice(d,'c4',1000,'2025-11-01','2025-12-01');
 let r=M.inactiveClients(d,'2026-06-01');assert.deepEqual(r.map(x=>[x.client.id,x.lastDate,x.days,x.invoices]),[['c4','2025-11-01',212,1],['c2','2026-01-10',142,1]]);
 M.createSubscription(d,{client:'c4',plan:'suite',software:[],startDate:'2026-06-01',unitCents:2500});
 assert.deepEqual(M.inactiveClients(d,'2026-06-01').map(x=>x.client.id),['c2']);assert.deepEqual(M.inactiveClients(d,'2026-06-01',200),[]);
});

test('paginate: slices, clamps out-of-range pages',()=>{
 const list=Array.from({length:60},(_,n)=>n);
 let p=M.paginate(list,1);assert.deepEqual([p.items.length,p.items[0],p.page,p.pages,p.total],[25,0,1,3,60]);
 p=M.paginate(list,3);assert.deepEqual([p.items.length,p.items[0]],[10,50]);
 assert.equal(M.paginate(list,99).page,3);assert.equal(M.paginate(list,0).page,1);assert.equal(M.paginate(list,NaN).page,1);
 assert.deepEqual(M.paginate([],1),{items:[],page:1,pages:1,total:0,size:25});assert.equal(M.paginate(list,2,10).items[0],10);
});

test('older saves without method or tag load unchanged',()=>{
 const d=base(),inv=invoice(d,'c2',10000,'2026-03-01','2026-03-31');M.payment(d,inv.id,2500,'2026-03-05');
 const copy=JSON.parse(JSON.stringify(d));assert.deepEqual(M.normalize(copy),JSON.parse(JSON.stringify(d)));
 assert.equal(JSON.stringify(M.normalize(copy)).includes('method'),false);assert.equal(JSON.stringify(M.normalize(copy)).includes('"tag"'),false);
});

test('interface wires the batch',()=>{
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 for(const s of ['name="method"',"'postpone'",'id="tag-filter"',"'quote-for-client'",'forecastPanel()','inactivePanel()','M.paginate(','M.receiptsByMethod('])assert.ok(app.includes(s),s);
});

import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
const line=(description,quantity,unitCents)=>({description,quantity,unitCents});
const valid=d=>assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
function base(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'});return d}
test('discount: fixed amount below the subtotal, carried to the invoice, payments follow the discounted total',()=>{
 const d=base(),q=M.createQuote(d,{client:'c1',lines:[line('Conseil',2,5000)],discountCents:1500,note:' Merci de votre confiance. ',validUntil:'2026-12-15'},'2026-11-15');
 assert.equal(M.subtotal(q),10000);assert.equal(M.total(q),8500);assert.equal(q.note,'Merci de votre confiance.');assert.equal(q.dueDate,'2026-12-15');assert.equal(q.status,'brouillon');valid(d);
 for(const bad of [10000,12000,-5,1.5])assert.throws(()=>M.createQuote(d,{client:'c1',lines:[line('Conseil',2,5000)],discountCents:bad},'2026-11-15'));
 assert.equal(d.quotes.length,1,'a refused quote is not stored');
 assert.throws(()=>M.createQuote(d,{client:'c1',lines:[line('A',1,100)],validUntil:'2026-11-01'},'2026-11-15'),/validité précède/);
 assert.throws(()=>M.createQuote(d,{client:'c1',lines:[line('A',1,100)],note:'x'.repeat(501)},'2026-11-15'),/Note/);
 assert.throws(()=>M.createQuote(d,{client:'zz',lines:[line('A',1,100)]},'2026-11-15'),/client/);
 q.status='accepté';const inv=M.convert(d,q.id,'2026-11-16','2026-12-01');
 assert.equal(inv.discountCents,1500);assert.equal(inv.note,'Merci de votre confiance.');assert.equal(M.total(inv),8500);
 assert.throws(()=>M.payment(d,inv.id,8501,'2026-11-17'),/dépasse/);M.payment(d,inv.id,8500,'2026-11-17');assert.equal(M.invoiceState(inv,'2026-12-31'),'payée');valid(d);
 assert.match(M.csv(d),/"85\.00";"85\.00";"0\.00";"payée"/);
});
test('documents without discount or note are stored exactly as before',()=>{
 const d=base(),q=M.createQuote(d,{client:'c1',lines:[line('Conseil',1,5000)]},'2026-11-15');
 assert.deepEqual(Object.keys(q),['id','ref','client','customer','date','dueDate','lines','status']);assert.equal(q.dueDate,'2026-11-15');
 M.createQuote(d,{client:'c1',lines:[line('Conseil',1,5000)],discountCents:0,note:'  '},'2026-11-15');assert.equal(d.quotes[1].discountCents,undefined);assert.equal(d.quotes[1].note,undefined);
 const legacy={version:2,counter:9,clients:[{id:'c1',name:'A',email:'a@example.invalid'}],quotes:[{id:'d3',ref:'DEV-d3',client:'c1',date:'2026-10-01',dueDate:'2026-10-01',lines:[line('X',1,100)],status:'accepté',invoiceId:'f4'}],invoices:[{id:'f4',ref:'FAC-f4',client:'c1',date:'2026-10-02',dueDate:'2026-10-01',lines:[line('X',1,100)],quoteRef:'DEV-d3',payments:[]}]};
 assert.equal(M.total(M.normalize(legacy).invoices[0]),100,'an old save still loads, even with an unusual due date');
 const bad=JSON.parse(JSON.stringify(d));bad.quotes[0].discountCents=5000;assert.throws(()=>M.normalize(bad),/remise/);
});
test('editing a draft keeps or changes discount, note and validity; a refused edit changes nothing',()=>{
 const d=base(),q=M.createQuote(d,{client:'c1',lines:[line('Conseil',2,5000)],discountCents:1000,note:'Première note',validUntil:'2026-12-15'},'2026-11-15');
 M.updateQuote(d,q.id,{client:'c2',lines:[line('Conseil',3,5000)]});assert.equal(q.discountCents,1000);assert.equal(q.note,'Première note');assert.equal(q.dueDate,'2026-12-15');assert.equal(M.total(q),14000);
 M.updateQuote(d,q.id,{client:'c2',lines:[line('Conseil',3,5000)],discountCents:0,note:'',validUntil:'2026-11-30'});assert.equal(q.discountCents,undefined);assert.equal(q.note,undefined);assert.equal(q.dueDate,'2026-11-30');valid(d);
 const before=JSON.stringify(q);
 assert.throws(()=>M.updateQuote(d,q.id,{client:'c2',lines:[line('Conseil',1,5000)],discountCents:5000}),/remise/);
 assert.throws(()=>M.updateQuote(d,q.id,{client:'c2',lines:[line('Conseil',1,5000)],validUntil:'2026-11-01'}),/validité/);
 assert.equal(JSON.stringify(q),before);
 q.discountCents=2000;q.note='Note';const copy=M.duplicateQuote(d,q.id,'2027-01-10');
 assert.equal(copy.discountCents,2000);assert.equal(copy.note,'Note');assert.equal(copy.dueDate,'2027-01-25','same validity length (15 days) from the new date');valid(d);
});
test('a quote expires after its validity date unless invoiced or refused',()=>{
 const d=base(),q=M.createQuote(d,{client:'c1',lines:[line('A',1,100)],validUntil:'2026-12-15'},'2026-11-15'),plain=M.createQuote(d,{client:'c1',lines:[line('A',1,100)]},'2026-11-15');
 assert.equal(M.quoteExpired(q,'2026-12-15'),false);assert.equal(M.quoteExpired(q,'2026-12-16'),true);
 assert.equal(M.quoteExpired(plain,'2030-01-01'),false,'a quote without validity never expires');
 q.status='refusé';assert.equal(M.quoteExpired(q,'2026-12-16'),false);q.status='accepté';M.convert(d,q.id,'2026-12-20','2027-01-05');assert.equal(M.quoteExpired(q,'2027-02-01'),false);
});
test('settling pays exactly the remaining balance once',()=>{
 const d=base(),q=M.createQuote(d,{client:'c1',lines:[line('A',1,10000)]},'2026-11-15');q.status='accepté';const inv=M.convert(d,q.id,'2026-11-16','2026-12-01');
 M.payment(d,inv.id,2500,'2026-11-17');M.settle(d,inv.id,'2026-11-20');
 assert.deepEqual(inv.payments,[{cents:2500,date:'2026-11-17'},{cents:7500,date:'2026-11-20'}]);assert.equal(M.balance(inv),0);
 assert.throws(()=>M.settle(d,inv.id,'2026-11-21'),/déjà soldée/);assert.throws(()=>M.settle(d,'nope','2026-11-21'),/introuvable/);assert.throws(()=>M.settle(d,inv.id,'demain'));valid(d);
});
test('client summary and top clients',()=>{
 const d=base();
 const a=M.createQuote(d,{client:'c1',lines:[line('A',1,10000)]},'2026-10-01');a.status='accepté';const ia=M.convert(d,a.id,'2026-10-02','2026-10-20');M.payment(d,ia.id,4000,'2026-10-10');
 const b=M.createQuote(d,{client:'c2',lines:[line('B',1,30000)],discountCents:5000},'2026-11-01');b.status='accepté';const ib=M.convert(d,b.id,'2026-11-02','2026-12-20');M.settle(d,ib.id,'2026-11-05');
 M.createQuote(d,{client:'c1',lines:[line('C',1,500)]},'2026-11-10');M.createSubscription(d,{client:'c1',plan:'suiteYear',startDate:'2026-11-05',unitCents:28500});
 const s=M.clientSummary(d,'c1','2026-11-15');
 assert.equal(s.billedCents,10000);assert.equal(s.paidCents,4000);assert.equal(s.balanceCents,6000);assert.equal(s.overdueCount,1);assert.equal(s.openQuotes,1);assert.equal(s.monthlyCents,2375);assert.equal(s.quotes.length,2);assert.equal(s.invoices.length,1);assert.equal(s.subscriptions.length,1);
 assert.throws(()=>M.clientSummary(d,'zz','2026-11-15'),/introuvable/);
 assert.deepEqual(M.topClients(d).map(r=>[r.name,r.invoices,r.billedCents,r.paidCents,r.balanceCents]),[['Studio Nova',1,25000,25000,0],['WarLike Group',1,10000,4000,6000]]);
 assert.equal(M.topClients(d,1).length,1);assert.deepEqual(M.topClients(M.initial()),[]);
 d.clients.push({id:'c3',name:'Sans facture',email:'s@example.invalid'});assert.equal(M.topClients(d).length,2,'clients without invoices are not listed');
});
test('interface wiring for the batch',()=>{
 const app=readFileSync('app.js','utf8');
 for(const needle of ['M.createQuote','M.quoteExpired','M.settle','M.clientSummary','M.topClients','name="discount"','name="valid"','name="note"','client-card','à facturer'])assert.ok(app.includes(needle),needle);
});

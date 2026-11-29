import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
const line=(description,quantity,unitCents)=>({description,quantity,unitCents});
function base(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid',address:'2 quai Sud'});const id=M.nextId(d,'d');d.quotes.push({id,ref:'DEV-'+id,client:'c1',customer:{...d.clients[0]},date:'2026-11-01',dueDate:'2026-11-01',lines:[line('Conseil',2,5000)],status:'brouillon'});return {d,id}}
const valid=d=>assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
test('a draft quote can be edited; sent, accepted or invoiced quotes cannot',()=>{
 const {d,id}=base();
 const q=M.updateQuote(d,id,{client:'c2',lines:[line('Conseil',3,5000),line('Formation',1,20000)]});
 assert.equal(M.total(q),35000);assert.equal(q.customer.name,'Studio Nova');assert.equal(q.customer.address,'2 quai Sud');assert.equal(q.ref,'DEV-'+id,'the reference does not change');valid(d);
 assert.throws(()=>M.updateQuote(d,id,{client:'zz',lines:[line('A',1,100)]}),/client/);assert.throws(()=>M.updateQuote(d,id,{client:'c1',lines:[]}),/1 à 40/);assert.throws(()=>M.updateQuote(d,id,{client:'c1',lines:[line('A',0,100)]}));
 assert.equal(M.total(d.quotes[0]),35000,'a refused edit changes nothing');
 d.quotes[0].status='envoyé';assert.throws(()=>M.updateQuote(d,id,{client:'c1',lines:[line('A',1,100)]}),/brouillon/);
 d.quotes[0].status='accepté';M.convert(d,id,'2026-11-02','2026-11-20');
 assert.throws(()=>M.updateQuote(d,id,{client:'c1',lines:[line('A',1,100)]}),/déjà facturé/);assert.throws(()=>M.removeQuote(d,id),/déjà facturé/);
 assert.throws(()=>M.updateQuote(d,'nope',{client:'c1',lines:[line('A',1,100)]}),/introuvable/);
});
test('a quote not yet invoiced can be deleted; duplication makes a fresh draft',()=>{
 const {d,id}=base();d.quotes[0].status='refusé';
 const copy=M.duplicateQuote(d,id,'2026-11-10');
 assert.equal(copy.status,'brouillon');assert.equal(copy.date,'2026-11-10');assert.notEqual(copy.id,id);assert.notEqual(copy.ref,d.quotes[0].ref);assert.deepEqual(copy.lines,d.quotes[0].lines);assert.notEqual(copy.lines[0],d.quotes[0].lines[0]);
 assert.equal(copy.invoiceId,undefined);valid(d);
 M.removeQuote(d,id);assert.deepEqual(d.quotes.map(q=>q.id),[copy.id]);valid(d);
 assert.throws(()=>M.removeQuote(d,id),/introuvable/);assert.throws(()=>M.duplicateQuote(d,'nope','2026-11-10'),/introuvable/);assert.throws(()=>M.duplicateQuote(d,copy.id,'10/11/2026'),/Date/);
 // Duplicating an invoiced quote is allowed and never copies the invoice link.
 d.quotes[0].status='accepté';M.convert(d,copy.id,'2026-11-11','2026-11-30');const again=M.duplicateQuote(d,copy.id,'2026-11-12');assert.equal(again.invoiceId,undefined);valid(d);
});
test('a payment entered by mistake can be removed and the balance comes back',()=>{
 const {d,id}=base();d.quotes[0].status='accepté';const inv=M.convert(d,id,'2026-11-02','2026-11-20');
 M.payment(d,inv.id,4000,'2026-11-05');M.payment(d,inv.id,6000,'2026-11-06');assert.equal(M.invoiceState(inv,'2026-11-10'),'payée');
 assert.deepEqual(M.removePayment(d,inv.id,1),{cents:6000,date:'2026-11-06'});assert.equal(M.balance(inv),6000);assert.equal(M.invoiceState(inv,'2026-11-10'),'partielle');valid(d);
 for(const index of [-1,1,1.5,'0'])assert.throws(()=>M.removePayment(d,inv.id,index),/Règlement introuvable/);
 assert.throws(()=>M.removePayment(d,'nope',0),/Facture introuvable/);assert.equal(inv.payments.length,1);
});
test('receipts per month: last six months including the current one, across a year change',()=>{
 const {d,id}=base();d.quotes[0].status='accepté';const inv=M.convert(d,id,'2026-08-02','2026-08-20');
 M.payment(d,inv.id,1000,'2026-08-31');M.payment(d,inv.id,2000,'2026-11-01');M.payment(d,inv.id,500,'2026-11-30');M.payment(d,inv.id,700,'2027-01-15');M.payment(d,inv.id,300,'2026-07-31');
 assert.deepEqual(M.monthlyReceipts(d,'2027-01-20'),[{month:'2026-08',cents:1000},{month:'2026-09',cents:0},{month:'2026-10',cents:0},{month:'2026-11',cents:2500},{month:'2026-12',cents:0},{month:'2027-01',cents:700}]);
 assert.deepEqual(M.monthlyReceipts(d,'2026-11-30',1),[{month:'2026-11',cents:2500}]);assert.equal(M.monthlyReceipts(d,'2026-03-31',3)[0].month,'2026-01');
 assert.throws(()=>M.monthlyReceipts(d,'2026-11-30',0));
});
test('subscriptions export: one row each, cells that look like formulas are neutralised',()=>{
 const d=M.initial();d.clients[0].name='=SOMME(A1)';M.createSubscription(d,{client:'c1',plan:'suiteYear',startDate:'2026-11-05',unitCents:28500});
 d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'});const s=M.createSubscription(d,{client:'c2',plan:'single',software:[{id:'engine',name:'WarLike Engine'},{id:'pdf',name:'WarLike PDF'}],startDate:'2026-11-10',unitCents:1000});M.cancelSubscription(d,s.id,'2026-12-01');
 const csv=M.subscriptionsCsv(d),rows=csv.slice(1).split('\r\n');
 assert.equal(csv[0],'﻿');assert.equal(rows.length,3);assert.match(rows[0],/^"Client";"Formule"/);
 assert.equal(rows[1],'"\'=SOMME(A1)";"Suite complète · annuelle";"";"285.00";"an";"23.75";"2026-11-05";"2026-11-05";"0";"actif";""');
 assert.equal(rows[2],'"Studio Nova";"Logiciel à l’unité";"WarLike Engine, WarLike PDF";"20.00";"mois";"20.00";"2026-11-10";"2026-11-10";"0";"résilié";"2026-12-01"');
 assert.equal(M.subscriptionsCsv(M.initial()).slice(1).split('\r\n').length,1);
});
test('interface wiring for corrections and exports',()=>{
 const app=readFileSync('app.js','utf8');
 for(const needle of ['M.updateQuote','M.removeQuote','M.duplicateQuote','M.removePayment','M.monthlyReceipts','M.subscriptionsCsv'])assert.ok(app.includes(needle),needle);
});

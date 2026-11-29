import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
const line=(description,quantity,unitCents)=>({description,quantity,unitCents});
const valid=d=>assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
function base(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'},{id:'c3',name:'Atelier Élan',email:'elan@example.invalid'});return d}
function invoice(d,client,cents,date,due){const q=M.createQuote(d,{client,lines:[line('Prestation',1,cents)]},date);q.status='accepté';return M.convert(d,q.id,date,due)}

test('service catalogue: reusable names and prices, no duplicates, kept by save and restore',()=>{
 const d=base();assert.deepEqual(d.services,[]);
 const s=M.addService(d,{name:' Conseil (heure) ',unitCents:8000});assert.deepEqual(s,{id:s.id,name:'Conseil (heure)',unitCents:8000});
 M.addService(d,{name:'Formation (jour)',unitCents:60000});
 assert.throws(()=>M.addService(d,{name:'conseil (HEURE)',unitCents:9000}),/existe déjà/);
 assert.throws(()=>M.addService(d,{name:'',unitCents:100}));assert.throws(()=>M.addService(d,{name:'Gratuit',unitCents:0}));
 assert.equal(d.services.length,2);valid(d);
 assert.notEqual(M.nextId(d,'p'),s.id);
 M.removeService(d,s.id);assert.deepEqual(d.services.map(x=>x.name),['Formation (jour)']);assert.throws(()=>M.removeService(d,s.id),/introuvable/);
 assert.deepEqual(M.normalize({version:2,counter:1,clients:[],quotes:[],invoices:[]}).services,[],'older saves have no catalogue');
 const dup=JSON.parse(JSON.stringify(d));dup.services.push({...dup.services[0]});assert.throws(()=>M.normalize(dup),/double/);
 const bad=JSON.parse(JSON.stringify(d));bad.services='x';assert.throws(()=>M.normalize(bad),/invalide/);
 // A quote made from a catalogue entry is an ordinary quote: removing the entry later changes nothing.
 const q=M.createQuote(d,{client:'c1',lines:[line(d.services[0].name,2,d.services[0].unitCents)]},'2026-11-10');M.removeService(d,d.services[0].id);assert.equal(M.total(q),120000);valid(d);
});

test('sorting: recent, oldest, amount, client and reference, without changing the stored order',()=>{
 const d=base();
 const a=invoice(d,'c2',30000,'2026-10-05','2026-10-20'),b=invoice(d,'c1',10000,'2026-11-01','2026-11-15'),c=invoice(d,'c3',20000,'2026-09-12','2026-09-30');
 const refs=key=>M.sortDocs(d.invoices,key).map(i=>i.ref);
 assert.deepEqual(refs('recent'),[b.ref,a.ref,c.ref]);assert.deepEqual(refs('ancien'),[c.ref,a.ref,b.ref]);
 assert.deepEqual(refs('montant-desc'),[a.ref,c.ref,b.ref]);assert.deepEqual(refs('montant-asc'),[b.ref,c.ref,a.ref]);
 assert.deepEqual(M.sortDocs(d.invoices,'client').map(i=>i.customer.name),['Atelier Élan','Studio Nova','WarLike Group'],'accents sort like their base letter');
 assert.deepEqual(refs('reference'),[a.ref,b.ref,c.ref]);assert.deepEqual(d.invoices.map(i=>i.ref),[a.ref,b.ref,c.ref],'the data itself is not reordered');
 assert.deepEqual(M.sortDocs(d.clients,'client').map(x=>x.name),['Atelier Élan','Studio Nova','WarLike Group']);
 assert.throws(()=>M.sortDocs(d.invoices,'hasard'),/Tri inconnu/);assert.deepEqual(M.sortDocs([],'recent'),[]);
 // Numeric references sort naturally: f9 before f10.
 assert.deepEqual(M.sortDocs([{ref:'FAC-f10',date:'2026-01-01'},{ref:'FAC-f9',date:'2026-01-01'}],'reference').map(x=>x.ref),['FAC-f9','FAC-f10']);
});

test('monthly goal: progress of the current month, capped at 100 %',()=>{
 const d=base(),inv=invoice(d,'c1',100000,'2026-10-20','2026-11-30');
 assert.deepEqual(M.monthProgress(d,'2026-11-15'),{month:'2026-11',receivedCents:0,goalCents:0,percent:0,remainingCents:0});
 assert.equal(M.setGoal(d,50000),50000);M.payment(d,inv.id,10000,'2026-10-31');M.payment(d,inv.id,20000,'2026-11-03');M.payment(d,inv.id,5000,'2026-11-30');
 assert.deepEqual(M.monthProgress(d,'2026-11-15'),{month:'2026-11',receivedCents:25000,goalCents:50000,percent:50,remainingCents:25000});valid(d);
 M.payment(d,inv.id,60000,'2026-11-20');assert.equal(M.monthProgress(d,'2026-11-30').percent,100);assert.equal(M.monthProgress(d,'2026-11-30').remainingCents,0);
 assert.equal(M.monthProgress(d,'2026-12-01').receivedCents,0);
 assert.throws(()=>M.setGoal(d,-1));assert.throws(()=>M.setGoal(d,10.5));assert.equal(d.goalCents,50000);
 assert.equal(M.setGoal(d,0),0);assert.equal(d.goalCents,undefined);valid(d);
});

test('invoices due soon: unpaid, due within seven days, soonest first',()=>{
 const d=base(),a=invoice(d,'c1',10000,'2026-11-01','2026-11-20'),b=invoice(d,'c2',20000,'2026-11-01','2026-11-16'),late=invoice(d,'c3',5000,'2026-10-01','2026-11-10'),far=invoice(d,'c3',5000,'2026-11-01','2026-12-20'),paid=invoice(d,'c1',7000,'2026-11-01','2026-11-17');
 M.settle(d,paid.id,'2026-11-05');M.payment(d,b.id,5000,'2026-11-05');
 const soon=M.dueSoon(d,'2026-11-15');
 assert.deepEqual(soon.map(e=>[e.invoice.ref,e.days,e.balanceCents]),[[b.ref,1,15000],[a.ref,5,10000]]);
 assert.equal(M.dueSoon(d,'2026-11-20').length,1,'due today counts');assert.equal(M.dueSoon(d,'2026-11-15',40).length,3);
 assert.ok(!soon.some(e=>e.invoice.ref===late.ref),'overdue invoices are listed elsewhere');assert.ok(far);
});

test('indicators: conversion of decided quotes and average days to full payment',()=>{
 const d=base();assert.deepEqual(M.quoteStats(d),{quotes:0,invoiced:0,refused:0,open:0,conversionPercent:null,paidInvoices:0,averagePaymentDays:null});
 const a=invoice(d,'c1',10000,'2026-11-01','2026-11-20'),b=invoice(d,'c2',10000,'2026-11-01','2026-11-20');invoice(d,'c3',10000,'2026-11-01','2026-11-20');
 const refused=M.createQuote(d,{client:'c1',lines:[line('X',1,100)]},'2026-11-02');refused.status='refusé';M.createQuote(d,{client:'c1',lines:[line('Y',1,100)]},'2026-11-03');
 M.settle(d,a.id,'2026-11-11');M.payment(d,b.id,4000,'2026-11-05');M.settle(d,b.id,'2026-11-21');
 assert.deepEqual(M.quoteStats(d),{quotes:5,invoiced:3,refused:1,open:1,conversionPercent:75,paidInvoices:2,averagePaymentDays:15});
 // Subscription billing does not count as a won quote.
 const s=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:2500});M.billSubscription(d,s.id,'2026-11-05');
 assert.equal(M.quoteStats(d).quotes,5);assert.equal(M.quoteStats(d).conversionPercent,75);
});

test('client import from a pasted list: accepted separators, duplicates and bad lines reported',()=>{
 const d=base();
 const r=M.importClients(d,'Nom;Email\nMaison Bleue;bleue@example.invalid\n"Dupont, Jean", jean@example.invalid\nLes Halles\thalles@example.invalid\n\nSans Email\nnova bis ; NOVA@example.invalid\nmaison@example.invalid ; Email en premier\n');
 assert.deepEqual(r.added.map(c=>[c.name,c.email]),[['Maison Bleue','bleue@example.invalid'],['Dupont, Jean','jean@example.invalid'],['Les Halles','halles@example.invalid'],['Email en premier','maison@example.invalid']]);
 assert.deepEqual(r.skipped,[{line:5,reason:'nom ou email manquant'},{line:6,reason:'email déjà présent'}]);
 assert.equal(d.clients.length,7);assert.equal(new Set(d.clients.map(c=>c.id)).size,7);valid(d);
 assert.deepEqual(M.importClients(d,'Maison Bleue;bleue@example.invalid').skipped,[{line:1,reason:'email déjà présent'}]);
 assert.deepEqual(M.importClients(d,'  \n \n'),{added:[],skipped:[]});
 assert.throws(()=>M.importClients(d,Array.from({length:501},(_,i)=>'N'+i+';n'+i+'@example.invalid').join('\n')),/500 lignes/);assert.throws(()=>M.importClients(d,42),/illisible/);
 assert.equal(M.importClients(d,'x'.repeat(130)+';long@example.invalid').skipped[0].line,1,'a name that is too long is skipped, not truncated');
});

test('CSV exports of quotes and clients neutralise formula-like cells',()=>{
 const d=base();d.clients[0].name='=HYPERLINK("x")';d.clients[1].address='2 quai Sud\n33000 Bordeaux';d.clients[1].phone='+33 5 00 00 00 00';
 const q=M.createQuote(d,{client:'c2',lines:[line('Conseil',2,5000)],discountCents:1000,validUntil:'2026-12-10'},'2026-11-10');q.status='accepté';const inv=M.convert(d,q.id,'2026-11-11','2026-11-30');M.payment(d,inv.id,4000,'2026-11-12');
 M.createQuote(d,{client:'c1',lines:[line('Audit',1,30000)]},'2026-11-12');
 const quotes=M.quotesCsv(d).slice(1).split('\r\n');
 assert.equal(quotes[1],'"'+q.ref+'";"Studio Nova";"2026-11-10";"2026-12-10";"100.00";"10.00";"90.00";"facturé";"'+inv.ref+'"');
 assert.match(quotes[2],/;"'=HYPERLINK\(""x""\)";"2026-11-12";"";"300\.00";"0\.00";"300\.00";"brouillon";""$/);
 const clients=M.clientsCsv(d).slice(1).split('\r\n');
 assert.equal(clients[0],'"Nom";"Email";"Téléphone";"Adresse";"Factures";"Facturé HT EUR";"Encaissé HT EUR";"Reste dû HT EUR"');
 assert.match(clients[1],/^"'=HYPERLINK\(""x""\)";/);assert.equal(clients[2],'"Studio Nova";"nova@example.invalid";"\'+33 5 00 00 00 00";"2 quai Sud, 33000 Bordeaux";"1";"90.00";"40.00";"50.00"');
 assert.equal(M.quotesCsv(d)[0],'﻿');
});

test('interface wiring for the batch',()=>{
 const app=readFileSync('app.js','utf8'),html=readFileSync('index.html','utf8');
 for(const needle of ['M.addService','M.removeService','M.sortDocs','M.setGoal','M.monthProgress','M.dueSoon','M.quoteStats','M.importClients','M.quotesCsv','M.clientsCsv'])assert.ok(app.includes(needle),needle);
 assert.match(html,/data-view="services"/);assert.match(html,/id="sort"/);
});

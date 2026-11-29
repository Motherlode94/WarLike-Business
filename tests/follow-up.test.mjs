import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const M=createRequire(import.meta.url)('../model.js');
function withInvoice(){const d=M.initial();d.quotes.push({id:'d2',ref:'DEV-d2',client:'c1',customer:{...d.clients[0]},date:'2026-10-01',dueDate:'2026-10-01',lines:[{description:'Service',quantity:2,unitCents:5000}],status:'accepté'});d.counter=2;M.convert(d,'d2','2026-10-02','2026-10-20');return d}
test('client details: optional address and phone, edits keep document snapshots',()=>{
 const d=withInvoice();
 assert.deepEqual(Object.keys(d.clients[0]),['id','name','email'],'a client without the new fields is stored as before');
 const next=M.updateClient(d,'c1',{name:' WarLike Group SAS ',email:'compta@example.invalid',address:'1 rue de la Paix\n75002 Paris',phone:' 01 02 03 04 05 '});
 assert.deepEqual(next,{id:'c1',name:'WarLike Group SAS',email:'compta@example.invalid',address:'1 rue de la Paix\n75002 Paris',phone:'01 02 03 04 05'});
 assert.equal(d.invoices[0].customer.name,'WarLike Group','issued documents keep the original details');
 assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
 M.updateClient(d,'c1',{name:'WarLike Group',email:'compta@example.invalid',address:'',phone:''});assert.deepEqual(Object.keys(d.clients[0]),['id','name','email']);
 d.clients.push({id:'c9',name:'Autre',email:'autre@example.invalid'});
 assert.throws(()=>M.updateClient(d,'c9',{name:'Autre',email:'COMPTA@example.invalid'}),/déjà associé/);
 assert.throws(()=>M.updateClient(d,'zz',{name:'X',email:'x@example.invalid'}),/introuvable/);
 assert.throws(()=>M.updateClient(d,'c9',{name:'',email:'x@example.invalid'}));assert.throws(()=>M.updateClient(d,'c9',{name:'X',email:'pas-un-email'}),/Email/);
 assert.throws(()=>M.updateClient(d,'c9',{name:'X',email:'x@example.invalid',address:'a'.repeat(301)}),/Adresse/);
 assert.equal(d.clients.find(c=>c.id==='c9').name,'Autre','a refused edit changes nothing');
});
test('company profile: every field optional, bounded, kept by save and restore',()=>{
 const d=M.initial();assert.deepEqual(d.company,{});
 assert.deepEqual(M.normalize({version:2,counter:1,clients:[],quotes:[],invoices:[]}).company,{},'older saves have no company');
 M.setCompany(d,{name:' WarLike Corps ',address:'10 avenue du Jeu\n75011 Paris',email:'contact@example.invalid',phone:'',siret:'000 000 000 00000',vatNote:'Mention de TVA à compléter',paymentTerms:'Paiement à 15 jours.',inconnu:'ignoré'});
 assert.deepEqual(d.company,{name:'WarLike Corps',address:'10 avenue du Jeu\n75011 Paris',email:'contact@example.invalid',siret:'000 000 000 00000',vatNote:'Mention de TVA à compléter',paymentTerms:'Paiement à 15 jours.'});
 assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))).company,d.company);
 assert.throws(()=>M.setCompany(d,{email:'nope'}),/Email/);assert.throws(()=>M.setCompany(d,{name:'x'.repeat(121)}),/trop long/);assert.throws(()=>M.setCompany(d,[]),/invalide/);
 assert.throws(()=>M.normalize({...JSON.parse(JSON.stringify(d)),company:'x'}),/invalide/);
 M.setCompany(d,{});assert.deepEqual(d.company,{});
});
test('overdue invoices are listed oldest first with days late, and a reminder text is prepared',()=>{
 const d=withInvoice();
 assert.deepEqual(M.overdue(d,'2026-10-20'),[],'not late on the due date itself');
 const [entry]=M.overdue(d,'2026-11-04');assert.equal(entry.invoice.ref,'FAC-f3');assert.equal(entry.days,15);assert.equal(entry.balanceCents,10000);
 M.payment(d,'f3',2500,'2026-10-25');M.setCompany(d,{name:'WarLike Corps',paymentTerms:'Paiement par virement.'});
 const text=M.reminderText(d,'f3','2026-11-04');
 assert.match(text,/^Objet : Relance · facture FAC-f3\n/);assert.match(text,/du 02\/10\/2026, arrivée à échéance le 20\/10\/2026/);assert.match(text,/solde de 75,00 € HT \(déjà reçu : 25,00 €\)/);
 assert.match(text,/Paiement par virement\./);assert.ok(text.endsWith('Cordialement,\nWarLike Corps'));
 M.payment(d,'f3',7500,'2026-11-05');assert.deepEqual(M.overdue(d,'2026-12-01'),[]);assert.throws(()=>M.reminderText(d,'f3','2026-12-01'),/pas en retard/);
 assert.throws(()=>M.overdue(d,'demain'),/Date/);
});
test('upcoming renewals: next 30 days only, soonest first, not the ones already due',()=>{
 const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'});
 const a=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-20',unitCents:2500}),b=M.createSubscription(d,{client:'c2',plan:'suiteYear',startDate:'2026-11-10',unitCents:28500});
 assert.deepEqual(M.upcomingRenewals(d,'2026-11-05').map(e=>[e.subscription.id,e.date]),[[b.id,'2026-11-10'],[a.id,'2026-11-20']]);
 assert.deepEqual(M.upcomingRenewals(d,'2026-11-15').map(e=>e.subscription.id),[a.id],'a period already due is billed, not announced');
 M.billSubscription(d,a.id,'2026-11-20');M.billSubscription(d,b.id,'2026-11-20');
 assert.deepEqual(M.upcomingRenewals(d,'2026-11-25').map(e=>e.date),['2026-12-20'],'the yearly renewal is a year away');
 assert.deepEqual(M.upcomingRenewals(d,'2027-10-20',30).map(e=>e.date),['2027-11-10'],'the monthly period still unbilled is due, so only the yearly renewal is announced');
 M.cancelSubscription(d,a.id,'2026-12-01');assert.deepEqual(M.upcomingRenewals(d,'2026-11-25'),[]);
});
test('interface wiring: company view, client editing, reminders and follow-up lists',()=>{
 const html=readFileSync('index.html','utf8'),app=readFileSync('app.js','utf8');
 assert.match(html,/data-view="company"/);
 for(const needle of ['edit-client','M.updateClient','M.setCompany','M.reminderText','M.overdue','M.upcomingRenewals','print-issuer'])assert.ok(app.includes(needle),needle);
 assert.doesNotMatch(app,/mailto:|fetch\(/,'nothing is sent anywhere');
});

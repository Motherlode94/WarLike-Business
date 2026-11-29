import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),M=require('../model.js'),O=require('../offers.js');
const soft=(...ids)=>ids.map(id=>({id,name:O.CONFIG.software.find(s=>s.id===id).name}));
function fresh(){const d=M.initial();d.clients.push({id:'c2',name:'Studio Nova',email:'nova@example.invalid'});return d}
test('month arithmetic keeps the billing day and clamps short months',()=>{
 assert.equal(M.addMonths('2026-11-05',1),'2026-12-05');assert.equal(M.addMonths('2026-11-05',2),'2027-01-05');
 assert.equal(M.addMonths('2027-01-31',1),'2027-02-28');assert.equal(M.addMonths('2028-01-31',1),'2028-02-29');assert.equal(M.addMonths('2027-01-31',2),'2027-03-31','no drift after a short month');
 assert.equal(M.addMonths('2026-12-15',0),'2026-12-15');assert.equal(M.addDays('2026-12-31',1),'2027-01-01');assert.equal(M.addDays('2027-03-01',-1),'2027-02-28');
 assert.throws(()=>M.addMonths('2026-02-30',1));assert.throws(()=>M.addMonths('2026-11-05',-1));
});
test('monthly amount: 25 € for the suite, 7 € for one software, 5 € each in a bundle, prices frozen at subscription time',()=>{
 const d=fresh();
 const suite=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:O.CONFIG.suiteCents});
 const two=M.createSubscription(d,{client:'c2',plan:'single',software:soft('engine','studio'),startDate:'2026-11-20',unitCents:O.unitCents(2)});
 assert.equal(M.subscriptionCents(suite),2500);assert.equal(M.subscriptionCents(two),1000);assert.equal(M.mrr(d),3500);
 const alone=M.createSubscription(fresh(),{client:'c1',plan:'single',software:soft('pdf'),startDate:'2026-11-20',unitCents:O.unitCents(1)});assert.equal(M.subscriptionCents(alone),700);
 // A subscription created at the former 10 € price keeps it.
 const old=M.createSubscription(fresh(),{client:'c1',plan:'single',software:soft('pdf','engine'),startDate:'2026-11-01',unitCents:1000});assert.equal(M.subscriptionCents(old),2000);
 assert.deepEqual(suite.software,[]);assert.equal(suite.status,'actif');assert.equal(suite.billedCount,0);
 assert.notEqual(suite.id,two.id);M.normalize(JSON.parse(JSON.stringify(d)));
});
test('invalid or conflicting subscriptions are refused',()=>{
 const d=fresh();
 assert.throws(()=>M.createSubscription(d,{client:'zz',plan:'suite',startDate:'2026-11-05',unitCents:2500}),/introuvable/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'gold',startDate:'2026-11-05',unitCents:2500}),/Formule/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'single',software:[],startDate:'2026-11-05',unitCents:1000}),/1 à 50/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'single',software:soft('engine','engine'),startDate:'2026-11-05',unitCents:1000}),/différents/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'suite',startDate:'05/11/2026',unitCents:2500}),/Date/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:0}));
 assert.equal(d.subscriptions.length,0,'nothing is stored after a refusal');
 M.createSubscription(d,{client:'c1',plan:'single',software:soft('engine'),startDate:'2026-11-05',unitCents:1000});
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'single',software:soft('pdf','engine'),startDate:'2026-11-06',unitCents:1000}),/déjà abonné à WarLike Engine/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-06',unitCents:2500}),/incompatible/);
 M.createSubscription(d,{client:'c1',plan:'single',software:soft('pdf'),startDate:'2026-11-06',unitCents:1000});
 M.createSubscription(d,{client:'c2',plan:'suite',startDate:'2026-11-06',unitCents:2500});
 assert.throws(()=>M.createSubscription(d,{client:'c2',plan:'single',software:soft('pdf'),startDate:'2026-11-07',unitCents:1000}),/incompatible/);
});
test('due periods: one per month from the start date, none in advance',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:2500});
 assert.deepEqual(M.duePeriods(s,'2026-11-04'),[]);assert.deepEqual(M.duePeriods(s,'2026-11-05'),[0]);assert.deepEqual(M.duePeriods(s,'2026-12-04'),[0]);
 assert.deepEqual(M.duePeriods(s,'2026-12-05'),[0,1]);assert.deepEqual(M.duePeriods(s,'2027-02-10'),[0,1,2,3]);
 assert.equal(M.nextRenewal(s),'2026-11-05');
 assert.equal(M.duePeriods(s,'2040-01-01').length,36,'catch-up is capped per call');
});
test('billing a due period creates an accepted quote and its invoice, exactly once',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c2',plan:'single',software:soft('engine','pdf'),startDate:'2026-11-05',unitCents:1000});
 assert.throws(()=>M.billSubscription(d,s.id,'2026-11-01'),/Aucune échéance/);
 const [inv]=M.billSubscription(d,s.id,'2026-11-07');
 assert.equal(d.quotes.length,1);assert.equal(d.invoices.length,1);assert.equal(d.quotes[0].status,'accepté');assert.equal(d.quotes[0].invoiceId,inv.id);
 assert.equal(inv.subscriptionId,s.id);assert.equal(d.quotes[0].subscriptionId,s.id);assert.equal(inv.customer.name,'Studio Nova');
 assert.equal(M.total(inv),2000);assert.equal(inv.date,'2026-11-07');assert.equal(inv.dueDate,'2026-11-22');
 assert.deepEqual(inv.lines.map(l=>l.description),['Abonnement WarLike Engine · du 05/11/2026 au 04/12/2026','Abonnement WarLike PDF · du 05/11/2026 au 04/12/2026']);
 assert.equal(s.billedCount,1);assert.equal(M.nextRenewal(s),'2026-12-05');
 assert.throws(()=>M.billSubscription(d,s.id,'2026-11-30'),/Aucune échéance/,'the same month is never billed twice');
 const later=M.billSubscription(d,s.id,'2027-01-06');assert.equal(later.length,2);assert.equal(d.invoices.length,3);
 assert.match(later[1].lines[0].description,/du 05\/01\/2027 au 04\/02\/2027/);
 assert.equal(new Set(d.invoices.map(i=>i.ref)).size,3);
 // The whole state still passes validation and survives a save / restore round trip.
 const copy=M.normalize(JSON.parse(JSON.stringify(d)));assert.deepEqual(copy,JSON.parse(JSON.stringify(d)));
 // Payments work on subscription invoices like on any other invoice.
 M.payment(d,inv.id,2000,'2026-11-10');assert.equal(M.invoiceState(inv,'2026-12-31'),'payée');
 const suite=M.createSubscription(fresh(),{client:'c1',plan:'suite',startDate:'2027-01-31',unitCents:2500});
 const d2=fresh();d2.subscriptions.push(suite);const [first,second]=M.billSubscription(d2,suite.id,'2027-02-28');
 assert.equal(first.lines[0].description,'Abonnement WarLike · Suite complète · du 31/01/2027 au 27/02/2027');assert.match(second.lines[0].description,/du 28\/02\/2027 au 30\/03\/2027/);
});
test('cancelling stops future billing but keeps periods started before the end date',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:2500});
 assert.throws(()=>M.cancelSubscription(d,s.id,'2026-11-01'),/précède/);
 M.cancelSubscription(d,s.id,'2026-12-20');assert.equal(s.status,'résilié');assert.equal(M.mrr(d),0);
 assert.deepEqual(M.duePeriods(s,'2027-06-01'),[0,1],'November and December only');
 assert.equal(M.billSubscription(d,s.id,'2027-06-01').length,2);assert.equal(M.nextRenewal(s),null);
 assert.throws(()=>M.billSubscription(d,s.id,'2027-06-01'),/Aucune échéance/);assert.throws(()=>M.cancelSubscription(d,s.id,'2027-01-01'),/déjà résilié/);
 // A cancelled suite frees the client for a new subscription.
 M.createSubscription(d,{client:'c1',plan:'single',software:soft('engine'),startDate:'2027-06-01',unitCents:1000});
 M.normalize(JSON.parse(JSON.stringify(d)));
});
test('a subscription can be removed only before any billing',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:2500}),t=M.createSubscription(d,{client:'c2',plan:'suite',startDate:'2026-11-05',unitCents:2500});
 M.billSubscription(d,s.id,'2026-11-05');assert.throws(()=>M.removeSubscription(d,s.id),/déjà facturé/);
 M.removeSubscription(d,t.id);assert.deepEqual(d.subscriptions.map(x=>x.id),[s.id]);assert.throws(()=>M.removeSubscription(d,'nope'),/introuvable/);
});
test('saves made before subscriptions still load; corrupted subscription data is rejected',()=>{
 const legacy={version:2,counter:3,clients:[{id:'c1',name:'A',email:'a@example.invalid'}],quotes:[],invoices:[]};
 assert.deepEqual(M.normalize(legacy).subscriptions,[]);
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-11-05',unitCents:2500});M.billSubscription(d,s.id,'2026-11-05');
 const bad=mutate=>{const copy=JSON.parse(JSON.stringify(d));mutate(copy);return ()=>M.normalize(copy)};
 assert.throws(bad(c=>{c.subscriptions[0].client='ghost'}),/introuvable/);
 assert.throws(bad(c=>{c.subscriptions[0].status='pause'}),/État/);
 assert.throws(bad(c=>{c.subscriptions[0].endDate='2026-12-01'}),/date de fin/);
 assert.throws(bad(c=>{c.subscriptions[0].billedCount=-1}));
 assert.throws(bad(c=>{c.subscriptions=[]}),/abonnement introuvable/,'documents keep a valid link');
 assert.throws(bad(c=>{c.subscriptions.push({...c.subscriptions[0]})}),/double/);
 assert.throws(bad(c=>{c.subscriptions[0].id=c.clients[0].id}),/double/);
 assert.throws(bad(c=>{c.subscriptions='x'}),/invalide/);
 assert.throws(bad(c=>{c.clients=c.clients.filter(x=>x.id!=='c1')}),/introuvable/,'a subscribed client cannot disappear');
});
test('yearly suite (here at the former 285 € price): billed once a year, a twelfth counts as monthly recurring revenue',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suiteYear',startDate:'2026-11-05',unitCents:28500});
 assert.equal(M.subscriptionCents(s),28500);assert.equal(M.periodMonths(s),12);assert.equal(M.monthlyCents(s),2375);assert.equal(M.mrr(d),2375);assert.deepEqual(s.software,[]);
 assert.deepEqual(M.duePeriods(s,'2027-11-04'),[0],'one period for the whole first year');assert.deepEqual(M.duePeriods(s,'2027-11-05'),[0,1]);
 const [inv]=M.billSubscription(d,s.id,'2026-11-05');assert.equal(M.total(inv),28500);
 assert.equal(inv.lines[0].description,'Abonnement WarLike · Suite complète · annuelle · du 05/11/2026 au 04/11/2027');
 assert.equal(M.nextRenewal(s),'2027-11-05');assert.throws(()=>M.billSubscription(d,s.id,'2027-06-01'),/Aucune échéance/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'suite',startDate:'2026-12-01',unitCents:2500}),/incompatible/);
 assert.throws(()=>M.createSubscription(d,{client:'c1',plan:'single',software:soft('pdf'),startDate:'2026-12-01',unitCents:1000}),/incompatible/);
 M.createSubscription(d,{client:'c2',plan:'single',software:soft('pdf','engine'),startDate:'2026-12-01',unitCents:1000});assert.equal(M.mrr(d),4375);
 const leap=M.createSubscription(fresh(),{client:'c1',plan:'suiteYear',startDate:'2028-02-29',unitCents:28500});assert.equal(M.periodDate(leap,1),'2029-02-28');assert.equal(M.periodDate(leap,4),'2032-02-29');
 assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(d)));
});
test('yearly suite at the current price: 250 € a year, 20,83 € of monthly recurring revenue',()=>{
 const d=fresh(),s=M.createSubscription(d,{client:'c1',plan:'suiteYear',startDate:'2026-11-05',unitCents:O.CONFIG.suiteYearCents});
 assert.equal(M.subscriptionCents(s),25000);assert.equal(M.monthlyCents(s),2083);assert.equal(M.total(M.billSubscription(d,s.id,'2026-11-05')[0]),25000);
});

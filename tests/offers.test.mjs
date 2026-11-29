import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const O=createRequire(import.meta.url)('../offers.js');
test('published prices: 25 € per month for the suite, 7 € for one software, 5 € each in a bundle from two',()=>{
 assert.equal(O.CONFIG.suiteCents,2500);assert.equal(O.CONFIG.singleCents,700);assert.equal(O.CONFIG.bundleCents,500);assert.equal(O.CONFIG.bundleMin,2);
 assert.equal(O.unitCents(1),700);assert.equal(O.unitCents(2),500);assert.equal(O.unitCents(9),500);assert.deepEqual([0,1,2,3,5,6].map(n=>O.singlesTotal(n)),[0,700,1000,1500,2500,3000]);assert.throws(()=>O.unitCents(0));
 assert.throws(()=>O.validate({...O.CONFIG,bundleCents:800}),/lot/);assert.throws(()=>O.validate({...O.CONFIG,bundleMin:1}),/lot/);assert.equal(O.CONFIG.period,'mois');
 assert.equal(O.euros(2500),'25 €');assert.equal(O.euros(1000),'10 €');assert.equal(O.euros(1250),'12,50 €');assert.equal(O.euros(123456705),'1 234 567,05 €');
 assert.throws(()=>O.euros(-1));assert.throws(()=>O.euros(1.5));
});
test('yearly suite: 250 € per year, two months free compared with twelve monthly payments',()=>{
 assert.equal(O.CONFIG.suiteYearCents,25000);assert.equal(O.euros(25000),'250\u00a0€');
 assert.deepEqual(O.yearly(),{cents:25000,savingCents:5000,monthlyCents:2083});assert.equal(O.yearly().savingCents/O.CONFIG.suiteCents,2);
 assert.equal(O.yearly({...O.CONFIG,suiteYearCents:40000}).savingCents,0,'never a negative saving');
 assert.throws(()=>O.validate({...O.CONFIG,suiteYearCents:0}));
 const open={...O.CONFIG,salesOpen:true,checkoutUrls:{suiteYear:'https://pay.example/an'}};assert.equal(O.checkoutUrl('suiteYear',open),'https://pay.example/an');assert.equal(O.checkoutUrl('suiteYear'),'');
});
test('comparison: unit price for one, bundle from two to four, the suite only from five',()=>{
 const ids=O.CONFIG.software.map(s=>s.id);assert.equal(O.CONFIG.bundleMax,4);
 assert.deepEqual(O.quote([]),{count:0,selected:[],singlesCents:0,unitCents:0,suiteCents:2500,best:null,lotAvailable:true,savingCents:0});
 assert.deepEqual(O.quote([ids[0]]),{count:1,selected:[ids[0]],singlesCents:700,unitCents:700,suiteCents:2500,best:'single',lotAvailable:true,savingCents:1800});
 const two=O.quote(ids.slice(0,2));assert.equal(two.singlesCents,1000);assert.equal(two.unitCents,500);assert.equal(two.best,'single');assert.equal(two.savingCents,1500);
 const four=O.quote(ids.slice(0,4));assert.equal(four.singlesCents,2000);assert.equal(four.best,'single');assert.equal(four.savingCents,500);assert.equal(four.lotAvailable,true);
 const five=O.quote(ids.slice(0,5));assert.equal(five.lotAvailable,false);assert.equal(five.best,'suite');assert.equal(five.savingCents,0);
 const all=O.quote(ids);assert.equal(all.best,'suite');assert.equal(all.lotAvailable,false);
 assert.equal(O.breakEven(),5);
 // Duplicates and unknown ids are ignored.
 assert.equal(O.quote([ids[0],ids[0],'inconnu','<script>']).count,1);
 assert.throws(()=>O.quote('engine'));
 assert.equal(O.breakEven({...O.CONFIG,suiteCents:1400}),3,'a cheaper suite wins earlier');assert.equal(O.breakEven({...O.CONFIG,suiteCents:600}),1);
 assert.throws(()=>O.validate({...O.CONFIG,bundleMax:1}),/lot/);
});
test('software list is valid and configuration errors are rejected',()=>{
 const ids=O.CONFIG.software.map(s=>s.id);assert.equal(new Set(ids).size,ids.length);assert.ok(ids.includes('business')&&ids.includes('engine'));
 assert.throws(()=>O.validate({...O.CONFIG,suiteCents:0}));assert.throws(()=>O.validate({...O.CONFIG,singleCents:10.5}));
 assert.throws(()=>O.validate({...O.CONFIG,software:[]}));
 assert.throws(()=>O.validate({...O.CONFIG,software:[{id:'a',name:'A'},{id:'a',name:'B'}]}),/double/);
 assert.throws(()=>O.validate({...O.CONFIG,software:[{id:'Bad Id',name:'A'}]}));
});
test('no checkout while sales are closed; only https checkout addresses are ever used',()=>{
 assert.equal(O.CONFIG.salesOpen,false);assert.equal(O.checkoutUrl('suite'),'');assert.equal(O.checkoutUrl('single'),'');
 const open={...O.CONFIG,salesOpen:true,checkoutUrls:{suite:'https://pay.example/suite',single:'javascript:alert(1)'}};
 assert.equal(O.checkoutUrl('suite',open),'https://pay.example/suite');assert.equal(O.checkoutUrl('single',open),'');assert.equal(O.checkoutUrl('autre',open),'');
 assert.equal(O.checkoutUrl('suite',{...open,salesOpen:false}),'');
});
test('pricing page is static, linked from the app, and takes no payment',()=>{
 const page=readFileSync('tarifs.html','utf8'),script=readFileSync('tarifs.js','utf8'),index=readFileSync('index.html','utf8');
 assert.match(page,/<html lang="fr">/);assert.match(page,/<meta name="viewport"/);assert.match(page,/src="\.\/offers\.js"/);assert.match(page,/src="\.\/tarifs\.js"/);
 assert.match(page,/25 € par mois/);assert.match(page,/250 € par an/);assert.match(page,/7 € par mois pour un logiciel/);assert.match(page,/5 € par mois et par logiciel/);assert.match(page,/id="bundle-price"/);assert.match(page,/id="suite-year-action"/);
 assert.doesNotMatch(page+script,/https?:\/\/(?!www\.w3\.org)/,'no remote dependency or hard-coded payment address');
 assert.doesNotMatch(script,/innerHTML|localStorage|fetch\(/);
 assert.match(index,/href="\.\/tarifs\.html"/);
});

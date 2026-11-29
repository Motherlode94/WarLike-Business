import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const O=createRequire(import.meta.url)('../offers.js');
test('published prices: 25 € per month for the suite, 10 € per month per software',()=>{
 assert.equal(O.CONFIG.suiteCents,2500);assert.equal(O.CONFIG.singleCents,1000);assert.equal(O.CONFIG.period,'mois');
 assert.equal(O.euros(2500),'25 €');assert.equal(O.euros(1000),'10 €');assert.equal(O.euros(1250),'12,50 €');assert.equal(O.euros(123456705),'1 234 567,05 €');
 assert.throws(()=>O.euros(-1));assert.throws(()=>O.euros(1.5));
});
test('yearly suite: 285 € per year, 15 € saved over twelve monthly payments',()=>{
 assert.equal(O.CONFIG.suiteYearCents,28500);assert.equal(O.euros(28500),'285\u00a0€');
 assert.deepEqual(O.yearly(),{cents:28500,savingCents:1500,monthlyCents:2375});assert.equal(O.euros(O.yearly().monthlyCents),'23,75\u00a0€');
 assert.equal(O.yearly({...O.CONFIG,suiteYearCents:40000}).savingCents,0,'never a negative saving');
 assert.throws(()=>O.validate({...O.CONFIG,suiteYearCents:0}));
 const open={...O.CONFIG,salesOpen:true,checkoutUrls:{suiteYear:'https://pay.example/an'}};assert.equal(O.checkoutUrl('suiteYear',open),'https://pay.example/an');assert.equal(O.checkoutUrl('suiteYear'),'');
});
test('comparison picks the cheaper plan and the suite wins from three software',()=>{
 const ids=O.CONFIG.software.map(s=>s.id);
 assert.deepEqual(O.quote([]),{count:0,selected:[],singlesCents:0,suiteCents:2500,best:null,savingCents:0});
 assert.deepEqual(O.quote([ids[0]]),{count:1,selected:[ids[0]],singlesCents:1000,suiteCents:2500,best:'single',savingCents:1500});
 assert.equal(O.quote(ids.slice(0,2)).best,'single');assert.equal(O.quote(ids.slice(0,2)).savingCents,500);
 const three=O.quote(ids.slice(0,3));assert.equal(three.best,'suite');assert.equal(three.savingCents,500);
 assert.equal(O.breakEven(),3);
 assert.equal(O.quote(ids).savingCents,ids.length*1000-2500);
 // Duplicates and unknown ids are ignored.
 assert.equal(O.quote([ids[0],ids[0],'inconnu','<script>']).count,1);
 assert.throws(()=>O.quote('engine'));
 // A tie goes to the per-software plan label but reports no saving.
 const tie=O.quote(ids.slice(0,2),{...O.CONFIG,suiteCents:2000});assert.equal(tie.best,'single');assert.equal(tie.savingCents,0);
 assert.equal(O.breakEven({...O.CONFIG,suiteCents:2000}),3);assert.equal(O.breakEven({...O.CONFIG,suiteCents:2900}),3);assert.equal(O.breakEven({...O.CONFIG,suiteCents:3000}),4);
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
 assert.match(page,/25 € par mois/);assert.match(page,/285 € par an/);assert.match(page,/10 € par mois/);assert.match(page,/id="suite-year-action"/);
 assert.doesNotMatch(page+script,/https?:\/\/(?!www\.w3\.org)/,'no remote dependency or hard-coded payment address');
 assert.doesNotMatch(script,/innerHTML|localStorage|fetch\(/);
 assert.match(index,/href="\.\/tarifs\.html"/);
});

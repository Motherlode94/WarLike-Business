import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),V=require('../vault.js'),M=require('../model.js');
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
// Itérations réduites au minimum accepté pour garder les tests rapides ; la valeur par défaut reste 600 000.
const FAST=100000,PW='correct horse battery';

test('an encrypted backup round-trips and hides its content',async()=>{
 const d=M.initial();d.clients.push({id:'c9',name:'Maison Bleue',email:'contact@maisonbleue.example',address:'1 rue Haute'});
 const json=JSON.stringify(M.normalize(d)),env=await V.encrypt(json,PW,FAST),stored=JSON.stringify(env);
 assert.ok(V.isEncrypted(env));assert.equal(env.cipher,'AES-256-GCM');assert.equal(env.iterations,FAST);
 assert.ok(!stored.includes('Maison Bleue')&&!stored.includes('maisonbleue'),'no readable customer data in the file');
 const back=await V.decrypt(JSON.parse(stored),PW);assert.equal(back,json);assert.deepEqual(M.normalize(JSON.parse(back)),M.normalize(d));
});
test('default key derivation cost is 600 000 iterations and each export uses a fresh salt and IV',async()=>{
 assert.equal(V.ITERATIONS,600000);
 const a=await V.encrypt('{"x":1}',PW,FAST),b=await V.encrypt('{"x":1}',PW,FAST);
 assert.notEqual(a.salt,b.salt);assert.notEqual(a.iv,b.iv);assert.notEqual(a.data,b.data);
});
test('a wrong password or any modified field is refused with the same message',async()=>{
 const env=await V.encrypt('{"secret":"données"}',PW,FAST),refused=/Mot de passe incorrect ou sauvegarde modifiée/;
 await assert.rejects(V.decrypt(env,PW+'x'),refused);
 const flip=s=>(s[0]==='A'?'B':'A')+s.slice(1);
 await assert.rejects(V.decrypt({...env,data:flip(env.data)},PW),refused);
 await assert.rejects(V.decrypt({...env,iv:flip(env.iv)},PW),refused);
 await assert.rejects(V.decrypt({...env,salt:flip(env.salt)},PW),refused);
 await assert.rejects(V.decrypt({...env,iterations:FAST+1},PW),refused,'public parameters are authenticated');
});
test('weak passwords and forged envelopes are rejected before any heavy work',async()=>{
 await assert.rejects(V.encrypt('{}','court'),/au moins 10/);await assert.rejects(V.encrypt('{}',''),/au moins 10/);await assert.rejects(V.encrypt('',PW),/Rien à chiffrer/);
 const env=await V.encrypt('{}',PW,FAST);
 await assert.rejects(V.decrypt({...env,iterations:2**40},PW),/paramètres/,'a forged iteration count cannot freeze the browser');
 await assert.rejects(V.decrypt({...env,iterations:1},PW),/paramètres/);
 await assert.rejects(V.decrypt({...env,version:2},PW),/non prise en charge/);
 await assert.rejects(V.decrypt({...env,cipher:'none'},PW),/non prise en charge/);
 await assert.rejects(V.decrypt({...env,salt:'****'},PW),/illisible/);
 await assert.rejects(V.decrypt({...env,iv:'AAAA'},PW),/longueurs/);
 await assert.rejects(V.decrypt({...env,data:'A'.repeat(8000004)},PW),/volumineuse/);
 await assert.rejects(V.decrypt({clients:[]},PW),/n’est pas une sauvegarde chiffrée/);
 await assert.rejects(V.decrypt(env,''),/Saisis le mot de passe/);
 assert.equal(V.isEncrypted(null),false);assert.equal(V.isEncrypted([]),false);assert.equal(V.isEncrypted(M.initial()),false);
});
test('a decrypted backup still goes through the model validation',async()=>{
 const bad=M.initial();bad.clients[0].name='<img src=x onerror=alert(1)>'.repeat(10);
 const text=await V.decrypt(await V.encrypt(JSON.stringify(bad),PW,FAST),PW);
 assert.throws(()=>M.normalize(JSON.parse(text)),/trop long/);
});

const CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
test('both pages and the Pages headers carry the same strict content policy',()=>{
 for(const f of ['index.html','tarifs.html']){const h=read(f);assert.ok(h.includes('<meta http-equiv="Content-Security-Policy" content="'+CSP+'">'),f);assert.ok(h.includes('<meta name="referrer" content="no-referrer">'),f)}
 const headers=read('_headers');
 assert.ok(headers.includes("Content-Security-Policy: "+CSP+"; frame-ancestors 'none'"));
 for(const h of ['X-Content-Type-Options: nosniff','X-Frame-Options: DENY','Referrer-Policy: no-referrer','Strict-Transport-Security: max-age=31536000','Cross-Origin-Opener-Policy: same-origin','Permissions-Policy: '])assert.ok(headers.includes(h),h);
 assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(CSP));
});
test('nothing in the pages or scripts needs an inline exception or a remote origin',()=>{
 for(const f of ['index.html','tarifs.html']){const h=read(f);
  assert.ok(!/<style[\s>]/i.test(h),f+' inline style block');assert.ok(!/\sstyle\s*=/i.test(h),f+' style attribute');assert.ok(!/\son[a-z]+\s*=/i.test(h),f+' inline handler');
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(h),f+' inline script');
  for(const m of h.matchAll(/(?:src|href)="([^"]+)"/g))assert.ok(m[1].startsWith('./')||m[1].startsWith('#'),f+' loads '+m[1]);}
 for(const f of ['app.js','tarifs.js','model.js','offers.js','vault.js']){const s=read(f);
  assert.ok(!/style\s*=\s*\\?["']/.test(s),f+' builds a style attribute');assert.ok(!/\son[a-z]+\s*=\s*\\?["']/.test(s),f+' builds an inline handler');
  assert.ok(!/\beval\s*\(|new Function\b|document\.write|insertAdjacentHTML|outerHTML/.test(s),f+' uses a dynamic code or markup sink');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(s),f+' talks to the network');}
 assert.ok(read('index.html').indexOf('./vault.js')<read('index.html').indexOf('./app.js'),'vault.js loads before app.js');
});
test('the workflow pins its actions to full commits and only reads the repository',()=>{
 const y=read('.github/workflows/smoke.yml');
 for(const m of y.matchAll(/uses:\s*(\S+)/g))assert.match(m[1],/@[0-9a-f]{40}$/,m[1]);
 assert.match(y,/permissions:\s*\n\s*contents: read/);assert.match(y,/persist-credentials: false/);
});

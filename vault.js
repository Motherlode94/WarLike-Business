// WarLike Business · Sauvegardes chiffrées. Chiffrement local (WebCrypto, navigateur et Node) :
// clé dérivée du mot de passe par PBKDF2-SHA256, contenu chiffré et authentifié par AES-256-GCM.
// Rien n'est envoyé : le mot de passe ne quitte pas cette page et n'est enregistré nulle part.
// Un mot de passe oublié ne se récupère pas.
(function(root){
'use strict';
const FORMAT='warlike-business-encrypted',VERSION=1,ITERATIONS=600000,MIN_ITERATIONS=100000,MAX_ITERATIONS=5000000,MIN_PASSWORD=10,MAX_PASSWORD=256,MAX_CIPHER_CHARS=8000000;
const fail=message=>{throw Error(message)};
const subtle=()=>root.crypto?.subtle||fail('Chiffrement indisponible dans ce navigateur (connexion https requise).');
function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(s)}
function fromBase64(value,label){if(typeof value!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(value)||value.length%4)fail('Sauvegarde chiffrée illisible ('+label+').');const s=atob(value),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out}
function checkPassword(password){if(typeof password!=='string'||password.length<MIN_PASSWORD)fail('Choisis un mot de passe d’au moins '+MIN_PASSWORD+' caractères.');if(password.length>MAX_PASSWORD)fail('Mot de passe trop long.');return password}
// Les paramètres publics sont authentifiés avec le contenu : les modifier rend le déchiffrement impossible.
const aad=(iterations,salt)=>new TextEncoder().encode(FORMAT+'|'+VERSION+'|PBKDF2-SHA256|'+iterations+'|'+salt);
async function deriveKey(password,salt,iterations){const material=await subtle().importKey('raw',new TextEncoder().encode(password.normalize('NFKC')),'PBKDF2',false,['deriveKey']);return subtle().deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
function isEncrypted(value){return !!value&&typeof value==='object'&&!Array.isArray(value)&&value.format===FORMAT}
// Renvoie l'enveloppe JSON (objet) d'un texte chiffré avec le mot de passe.
async function encrypt(plainText,password,iterations=ITERATIONS){
 checkPassword(password);if(typeof plainText!=='string'||!plainText)fail('Rien à chiffrer.');
 if(!Number.isSafeInteger(iterations)||iterations<MIN_ITERATIONS||iterations>MAX_ITERATIONS)fail('Paramètre de chiffrement invalide.');
 const salt=root.crypto.getRandomValues(new Uint8Array(16)),iv=root.crypto.getRandomValues(new Uint8Array(12)),salt64=toBase64(salt);
 const key=await deriveKey(password,salt,iterations);
 const data=new Uint8Array(await subtle().encrypt({name:'AES-GCM',iv,additionalData:aad(iterations,salt64)},key,new TextEncoder().encode(plainText)));
 return {format:FORMAT,version:VERSION,kdf:'PBKDF2-SHA256',iterations,cipher:'AES-256-GCM',salt:salt64,iv:toBase64(iv),data:toBase64(data)};
}
// Renvoie le texte d'origine. Mot de passe faux ou fichier modifié : même message, sans détail.
async function decrypt(envelope,password){
 if(!isEncrypted(envelope))fail('Ce fichier n’est pas une sauvegarde chiffrée WarLike Business.');
 if(envelope.version!==VERSION||envelope.kdf!=='PBKDF2-SHA256'||envelope.cipher!=='AES-256-GCM')fail('Version de sauvegarde chiffrée non prise en charge.');
 // Borne le coût de dérivation : un fichier forgé ne peut pas bloquer le navigateur.
 if(!Number.isSafeInteger(envelope.iterations)||envelope.iterations<MIN_ITERATIONS||envelope.iterations>MAX_ITERATIONS)fail('Sauvegarde chiffrée illisible (paramètres).');
 if(typeof envelope.data!=='string'||envelope.data.length>MAX_CIPHER_CHARS)fail('Sauvegarde chiffrée trop volumineuse.');
 if(typeof password!=='string'||!password||password.length>MAX_PASSWORD)fail('Saisis le mot de passe de la sauvegarde.');
 const salt=fromBase64(envelope.salt,'sel'),iv=fromBase64(envelope.iv,'vecteur'),data=fromBase64(envelope.data,'contenu');
 if(salt.length!==16||iv.length!==12||data.length<17)fail('Sauvegarde chiffrée illisible (longueurs).');
 const key=await deriveKey(password,salt,envelope.iterations);
 let plain;try{plain=await subtle().decrypt({name:'AES-GCM',iv,additionalData:aad(envelope.iterations,envelope.salt)},key,data)}catch{fail('Mot de passe incorrect ou sauvegarde modifiée.')}
 return new TextDecoder('utf-8',{fatal:true}).decode(plain);
}
const api={FORMAT,VERSION,ITERATIONS,MIN_PASSWORD,isEncrypted,encrypt,decrypt};root.BusinessVault=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

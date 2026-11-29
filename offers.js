// WarLike · Offres et tarifs. Données et calculs purs (navigateur et Node), sans paiement :
// la page tarifs.html les affiche, rien n'est encaissé ni bloqué par ce fichier.
// Pour changer un prix ou la liste des logiciels, modifier uniquement CONFIG ci-dessous.
(function(root){
'use strict';
const CONFIG=Object.freeze({
 currency:'EUR',
 period:'mois',
 // Montants en centimes entiers, par mois.
 suiteCents:2500,
 // Suite complète payée à l'année, en centimes par an (en plus de la formule mensuelle).
 suiteYearCents:25000,
 // Logiciel à l'unité : prix d'un logiciel seul, puis prix par logiciel en lot (à partir de bundleMin logiciels pris ensemble).
 singleCents:700,
 bundleCents:500,
 bundleMin:2,
 // Au-delà de bundleMax logiciels, seule la suite complète est proposée.
 bundleMax:4,
 // Mention affichée sous les prix (TTC / HT, TVA…). À compléter avant l'ouverture des ventes.
 taxNote:'',
 // false : boutons « Bientôt disponible ». true + checkoutUrls : boutons actifs vers le paiement.
 salesOpen:false,
 checkoutUrls:Object.freeze({suite:'',suiteYear:'',single:''}),
 // Logiciels proposés à l'unité et inclus dans la suite. `id` stable, `name` affiché.
 software:Object.freeze([
  ['engine','WarLike Engine'],['studio','WarLike Studio'],['monteur','WarLike Monteur'],['modeliser','WarLike Modeliser'],
  ['rig-studio','WarLike Rig Studio'],['pdf','WarLike PDF'],['ebook','WarLike Ebook'],['business','WarLike Business'],
  ['mail','WarLike Mail'],['chat','WarLike Chat'],['browser','WarLike Browser'],['radio','WarLike Radio'],
  ['records','WarLike Records'],['music-industry-center','WarLike Music Industry Center'],['library','WarLike Library'],['academy','WarLike Academy']
 ].map(([id,name])=>Object.freeze({id,name})))
});
const fail=message=>{throw Error(message)};
function validate(config){
 if(!config||typeof config!=='object')fail('Configuration des offres invalide.');
 if(!Number.isSafeInteger(config.bundleMin)||config.bundleMin<2||config.bundleMin>50||!Number.isSafeInteger(config.bundleMax)||config.bundleMax<config.bundleMin||config.bundleMax>50)fail('Taille de lot invalide.');
 for(const key of ['suiteCents','suiteYearCents','singleCents','bundleCents'])if(!Number.isSafeInteger(config[key])||config[key]<1||config[key]>10000000)fail('Prix invalide : '+key+'.');
 if(config.bundleCents>config.singleCents)fail('Le prix en lot ne peut pas dépasser le prix à l’unité.');
 if(!Array.isArray(config.software)||!config.software.length||config.software.length>200)fail('Liste de logiciels invalide.');
 const ids=new Set();
 for(const item of config.software){
  if(!item||typeof item.id!=='string'||!/^[a-z0-9][a-z0-9-]{0,48}$/.test(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>80)fail('Logiciel invalide.');
  if(ids.has(item.id))fail('Logiciel en double : '+item.id+'.');ids.add(item.id);
 }
 return config;
}
// « 25 € », « 12,50 € » : centimes entiers, virgule décimale, pas d'arrondi flottant.
function euros(cents){
 if(!Number.isSafeInteger(cents)||cents<0)fail('Montant invalide.');
 const whole=Math.floor(cents/100),rest=cents%100,grouped=String(whole).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
 return grouped+(rest?','+String(rest).padStart(2,'0'):'')+' €';
}
// Prix par logiciel selon le nombre pris ensemble : prix à l'unité, ou prix en lot à partir de bundleMin.
function unitCents(count,config=CONFIG){if(!Number.isSafeInteger(count)||count<1)fail('Nombre de logiciels invalide.');return count>=config.bundleMin?config.bundleCents:config.singleCents}
function singlesTotal(count,config=CONFIG){return count<1?0:count*unitCents(count,config)}
// Comparaison pour une sélection de logiciels : prix à l'unité, prix de la suite, formule la moins chère.
function quote(selectedIds,config=CONFIG){
 validate(config);
 if(!Array.isArray(selectedIds))fail('Sélection invalide.');
 const known=new Set(config.software.map(s=>s.id)),selected=[...new Set(selectedIds)].filter(id=>known.has(id));
 const singlesCents=singlesTotal(selected.length,config),suiteCents=config.suiteCents;
 // Au-delà de bundleMax, le lot n'est plus vendu : la suite est la seule formule.
 const lotAvailable=selected.length<=config.bundleMax,best=selected.length===0?null:lotAvailable&&singlesCents<=suiteCents?'single':'suite';
 return {count:selected.length,selected,singlesCents,unitCents:selected.length?unitCents(selected.length,config):0,suiteCents,best,lotAvailable,
  savingCents:best==='suite'?Math.max(0,singlesCents-suiteCents):best==='single'?suiteCents-singlesCents:0};
}
// Nombre de logiciels à partir duquel la suite coûte moins cher que l'achat à l'unité.
// Nombre de logiciels à partir duquel la suite est la bonne formule : plus chère à l'unité, ou lot non vendu.
function breakEven(config=CONFIG){validate(config);for(let n=1;n<=config.bundleMax;n++)if(singlesTotal(n,config)>config.suiteCents)return n;return config.bundleMax+1}
// Formule annuelle de la suite : économie sur 12 mensualités et équivalent mensuel (arrondi au centime).
function yearly(config=CONFIG){validate(config);return {cents:config.suiteYearCents,savingCents:Math.max(0,config.suiteCents*12-config.suiteYearCents),monthlyCents:Math.round(config.suiteYearCents/12)}}
// Adresse de paiement d'une formule ; '' tant que les ventes ne sont pas ouvertes ou que l'adresse n'est pas en https.
function checkoutUrl(plan,config=CONFIG){
 if(config.salesOpen!==true||!['suite','suiteYear','single'].includes(plan))return '';
 const url=String(config.checkoutUrls?.[plan]||'');
 return /^https:\/\/[^\s"'<>]+$/.test(url)?url:'';
}
validate(CONFIG);
const api={CONFIG,validate,euros,unitCents,singlesTotal,quote,breakEven,yearly,checkoutUrl};root.WarLikeOffers=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

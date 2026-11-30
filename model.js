(function(root){
'use strict';
const KEY='warlike-business-demo-v1',MAX=10000000000;
const fail=message=>{throw Error(message)};
function text(v,max=220){if(typeof v!=='string'||!v.trim()||v.length>max)fail('Texte manquant ou trop long.');return v.trim()}
function cents(v){const s=String(v).trim().replace(',','.');if(!/^\d{1,8}(\.\d{1,2})?$/.test(s))fail('Saisis un montant positif avec deux décimales maximum.');const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(n<1||n>MAX)fail('Montant hors limites.');return n}
function integer(n,min=0,max=MAX){if(!Number.isSafeInteger(n)||n<min||n>max)fail('Valeur numérique invalide.');return n}
function date(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail('Date invalide.');return v}
function id(v){if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(v))fail('Identifiant invalide.');return v}
// Champ facultatif : absent ou vide → non enregistré (les anciennes fiches restent identiques).
function optional(v,max,label){if(v===undefined||v===null||v==='')return undefined;if(typeof v!=='string'||v.length>max)fail(label+' : texte trop long ou invalide.');return v.trim()||undefined}
function customer(c){const email=text(c.email,200);if(!/^[^\s@]+@[^\s@]+$/.test(email))fail('Email invalide.');const out={id:id(c.id),name:text(c.name,120),email},address=optional(c.address,300,'Adresse'),phone=optional(c.phone,40,'Téléphone'),tag=optional(c.tag,40,'Étiquette');if(address)out.address=address;if(phone)out.phone=phone;if(tag)out.tag=tag;return out}
// Fiche « Mon entreprise » : coordonnées de l'émetteur reprises sur les documents imprimés. Tout est facultatif.
const COMPANY_FIELDS=Object.freeze({name:120,address:300,email:200,phone:40,siret:40,vatNote:200,paymentTerms:300});
function company(value){if(value===undefined||value===null)return {};if(typeof value!=='object'||Array.isArray(value))fail('Fiche entreprise invalide.');const out={};for(const [key,max] of Object.entries(COMPANY_FIELDS)){const v=optional(value[key],max,'Entreprise · '+key);if(v)out[key]=v}if(out.email&&!/^[^\s@]+@[^\s@]+$/.test(out.email))fail('Email de l’entreprise invalide.');return out}
function setCompany(data,value){data.company=company(value);return data.company}
// Modifie la fiche d'un client. Les documents déjà créés gardent leur instantané des coordonnées.
function updateClient(data,clientId,value){const index=data.clients.findIndex(c=>c.id===clientId);if(index<0)fail('Client introuvable.');const next=customer({...value,id:clientId});if(data.clients.some(c=>c.id!==clientId&&c.email.toLowerCase()===next.email.toLowerCase()))fail('Cet email est déjà associé à un client.');data.clients[index]=next;return next}
// Factures en retard, de la plus ancienne échéance à la plus récente, avec le nombre de jours de retard.
function overdue(data,today){date(today);return data.invoices.filter(i=>invoiceState(i,today)==='en retard').map(i=>({invoice:i,days:Math.round((Date.parse(today)-Date.parse(i.dueDate))/86400000),balanceCents:balance(i)})).sort((a,b)=>a.invoice.dueDate.localeCompare(b.invoice.dueDate))}
// Texte de relance prêt à copier (aucun envoi par l'application).
function reminderText(data,invoiceId,today){const entry=overdue(data,today).find(e=>e.invoice.id===invoiceId);if(!entry)fail('Cette facture n’est pas en retard.');const i=entry.invoice,c=data.company||{},eur=n=>(n/100).toFixed(2).replace('.',',')+' €';
 return ['Objet : Relance · facture '+i.ref,'','Bonjour,','','Sauf erreur de notre part, la facture '+i.ref+' du '+frDate(i.date)+', arrivée à échéance le '+frDate(i.dueDate)+', reste à régler pour un solde de '+eur(entry.balanceCents)+' HT'+(paid(i)?' (déjà reçu : '+eur(paid(i))+')':'')+'.','','Merci de procéder au règlement ou de nous indiquer la date prévue.'+(c.paymentTerms?' '+c.paymentTerms:''),'','Cordialement,',c.name||''].join('\n').trimEnd()}
// Échéances d'abonnement à venir dans les `days` prochains jours (les échéances déjà dues ne sont pas répétées ici).
function upcomingRenewals(data,today,days=30){date(today);const limit=addDays(today,integer(days,1,366));return (data.subscriptions||[]).map(s=>({subscription:s,date:nextRenewal(s)})).filter(e=>e.date&&e.date>today&&e.date<=limit).sort((a,b)=>a.date.localeCompare(b.date))}
function lines(values){if(!Array.isArray(values)||values.length<1||values.length>40)fail('Ajoute de 1 à 40 lignes.');return values.map(l=>({description:text(l.description),quantity:integer(l.quantity,1,10000),unitCents:integer(l.unitCents,1)}))}
function subtotal(doc){return integer(doc.lines.reduce((n,l)=>n+l.quantity*l.unitCents,0),1)}
// Total HT après remise. La remise est un montant fixe en centimes, strictement inférieur au sous-total.
function total(doc){const result=subtotal(doc)-(doc.discountCents||0);if(!Number.isSafeInteger(result)||result<1)fail('La remise doit rester inférieure au total des lignes.');return result}
function paid(doc){return (doc.payments||[]).reduce((n,p)=>n+p.cents,0)}
function balance(doc){return total(doc)-paid(doc)}
function invoiceState(doc,today=new Date().toISOString().slice(0,10)){return balance(doc)===0?'payée':doc.dueDate<today?'en retard':paid(doc)>0?'partielle':'émise'}
function initial(){return {version:2,counter:1,clients:[{id:'c1',name:'WarLike Group',email:'contact@example.invalid'}],quotes:[],invoices:[],subscriptions:[],company:{},services:[],tasks:[]}}
// ---- Abonnements (suivi manuel : aucune somme n'est prélevée par l'application) ----
// Une échéance par mois (par an pour la formule annuelle), au jour du début (ramené au dernier jour pour les mois plus courts).
const PLANS=Object.freeze({suite:'Suite complète',suiteYear:'Suite complète · annuelle',single:'Logiciel à l’unité'}),isSuite=plan=>plan==='suite'||plan==='suiteYear',periodMonths=s=>s.plan==='suiteYear'?12:1,PAYMENT_DAYS=15,MAX_CATCH_UP=36;
function addMonths(value,months){const [y,m,d]=date(value).split('-').map(Number),index=y*12+(m-1)+integer(months,0,2400),year=Math.floor(index/12),month=index%12+1,last=new Date(Date.UTC(year,month,0)).getUTCDate();return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(Math.min(d,last)).padStart(2,'0')}
function addDays(value,days){const t=new Date(date(value)+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+days);return t.toISOString().slice(0,10)}
const frDate=value=>value.slice(8)+'/'+value.slice(5,7)+'/'+value.slice(0,4);
function subscription(s,clients){
 if(!s||typeof s!=='object'||Array.isArray(s))fail('Abonnement invalide.');
 if(!clients.some(c=>c.id===s.client))fail('Client de l’abonnement introuvable.');
 if(!Object.hasOwn(PLANS,s.plan))fail('Formule d’abonnement invalide.');
 const software=isSuite(s.plan)?[]:(Array.isArray(s.software)?s.software:[]).map(x=>({id:id(x?.id),name:text(x?.name,80)}));
 if(s.plan==='single'&&(software.length<1||software.length>50||new Set(software.map(x=>x.id)).size!==software.length))fail('Choisis de 1 à 50 logiciels différents.');
 const out={id:id(s.id),client:s.client,plan:s.plan,software,unitCents:integer(s.unitCents,1,10000000),startDate:date(s.startDate),billedCount:integer(s.billedCount??0,0,1200),status:s.status||'actif'};
 if(!['actif','résilié'].includes(out.status))fail('État d’abonnement invalide.');
 if(out.status==='résilié'){out.endDate=date(s.endDate);if(out.endDate<out.startDate)fail('La résiliation précède le début de l’abonnement.')}
 else if(s.endDate!==undefined)fail('Un abonnement actif n’a pas de date de fin.');
 return out;
}
// Montant d'une échéance (un mois, ou un an pour la formule annuelle) et son équivalent mensuel arrondi au centime.
function subscriptionCents(s){return integer(isSuite(s.plan)?s.unitCents:s.unitCents*s.software.length,1)}
function monthlyCents(s){return Math.round(subscriptionCents(s)/periodMonths(s))}
const periodDate=(s,index)=>addMonths(s.startDate,index*periodMonths(s));
// Échéances arrivées et pas encore facturées (indices de période), limitées à 36 par appel.
function duePeriods(s,today){const out=[];date(today);for(let k=s.billedCount;out.length<MAX_CATCH_UP;k++){const d=periodDate(s,k);if(d>today||(s.status==='résilié'&&d>=s.endDate))break;out.push(k)}return out}
// Prochaine échéance à venir ou en attente de facturation ; null si l'abonnement est terminé.
function nextRenewal(s){const d=periodDate(s,s.billedCount);return s.status==='résilié'&&d>=s.endDate?null:d}
function mrr(data){return (data.subscriptions||[]).filter(s=>s.status==='actif').reduce((n,s)=>n+monthlyCents(s),0)}
function createSubscription(data,{client,plan,software=[],startDate,unitCents}){
 const s=subscription({id:nextId(data,'a'),client,plan,software,unitCents,startDate,billedCount:0,status:'actif'},data.clients);
 if(data.subscriptions.some(x=>x.client===s.client&&x.status==='actif'&&isSuite(x.plan))||(isSuite(s.plan)&&data.subscriptions.some(x=>x.client===s.client&&x.status==='actif')))fail('Ce client a déjà un abonnement actif incompatible avec la suite complète.');
 if(s.plan==='single'){const taken=new Set(data.subscriptions.filter(x=>x.client===s.client&&x.status==='actif').flatMap(x=>x.software.map(y=>y.id)));const dup=s.software.find(x=>taken.has(x.id));if(dup)fail('Ce client est déjà abonné à '+dup.name+'.')}
 data.subscriptions.push(s);return s;
}
function cancelSubscription(data,subscriptionId,endDate){const s=data.subscriptions.find(x=>x.id===subscriptionId);if(!s||s.status!=='actif')fail('Abonnement introuvable ou déjà résilié.');if(date(endDate)<s.startDate)fail('La résiliation précède le début de l’abonnement.');s.status='résilié';s.endDate=endDate;return s}
function removeSubscription(data,subscriptionId){const s=data.subscriptions.find(x=>x.id===subscriptionId);if(!s)fail('Abonnement introuvable.');if(s.billedCount>0||[...data.quotes,...data.invoices].some(d=>d.subscriptionId===s.id))fail('Abonnement déjà facturé : résilie-le au lieu de le supprimer.');data.subscriptions=data.subscriptions.filter(x=>x!==s)}
// Facture les échéances dues : pour chacune, un devis accepté puis sa facture (même chaîne que les autres documents).
function billSubscription(data,subscriptionId,today,paymentDays=PAYMENT_DAYS){
 const s=data.subscriptions.find(x=>x.id===subscriptionId);if(!s)fail('Abonnement introuvable.');
 const customerOf=data.clients.find(c=>c.id===s.client);if(!customerOf)fail('Client de l’abonnement introuvable.');
 const due=duePeriods(s,today);if(!due.length)fail('Aucune échéance à facturer pour cet abonnement.');
 integer(paymentDays,0,365);const created=[];
 for(const k of due){
  const from=periodDate(s,k),to=addDays(periodDate(s,k+1),-1),span=' · du '+frDate(from)+' au '+frDate(to);
  const docLines=isSuite(s.plan)?[{description:'Abonnement WarLike · '+PLANS[s.plan]+span,quantity:1,unitCents:s.unitCents}]:s.software.map(x=>({description:'Abonnement '+x.name+span,quantity:1,unitCents:s.unitCents}));
  const q=nextId(data,'d');data.quotes.push({id:q,ref:'DEV-'+q,client:s.client,customer:{...customerOf},date:today,dueDate:today,lines:lines(docLines),status:'accepté',subscriptionId:s.id});
  const inv=convert(data,q,today,addDays(today,paymentDays));inv.subscriptionId=s.id;s.billedCount=k+1;created.push(inv);
 }
 return created;
}
function normalize(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('Sauvegarde Business invalide.');
 if(raw.version!==undefined&&raw.version!==2)fail('Version non prise en charge.');
 const result={version:2,counter:integer(raw.counter,0,1000000000),clients:[],quotes:[],invoices:[],subscriptions:[],company:company(raw.company),services:[],tasks:[]};
 if(raw.goalCents!==undefined&&raw.goalCents!==0)result.goalCents=integer(raw.goalCents,1);
 for(const key of ['clients','quotes','invoices'])if(!Array.isArray(raw[key])||raw[key].length>5000)fail('Liste Business invalide.');
 result.clients=raw.clients.map(customer);const refs=new Set(),ids=new Set(result.clients.map(c=>c.id));if(ids.size!==result.clients.length)fail('Clients en double.');
 // Les sauvegardes antérieures aux abonnements n'ont pas ce champ : liste vide.
 if(raw.subscriptions!==undefined&&(!Array.isArray(raw.subscriptions)||raw.subscriptions.length>5000))fail('Liste d’abonnements invalide.');
 result.subscriptions=(raw.subscriptions||[]).map(s=>subscription(s,result.clients));
 for(const s of result.subscriptions){if(ids.has(s.id))fail('Référence ou identifiant en double.');ids.add(s.id)}
 const subscriptionIds=new Set(result.subscriptions.map(s=>s.id));
 // Catalogue de prestations : absent des sauvegardes plus anciennes.
 if(raw.services!==undefined&&(!Array.isArray(raw.services)||raw.services.length>500))fail('Catalogue de prestations invalide.');
 result.services=(raw.services||[]).map(service);
 for(const s of result.services){if(ids.has(s.id))fail('Référence ou identifiant en double.');ids.add(s.id)}
 // Tâches : absentes des sauvegardes plus anciennes.
 if(raw.tasks!==undefined&&(!Array.isArray(raw.tasks)||raw.tasks.length>1000))fail('Liste de tâches invalide.');
 result.tasks=(raw.tasks||[]).map(t=>task(t,result.clients));
 for(const t of result.tasks){if(ids.has(t.id))fail('Référence ou identifiant en double.');ids.add(t.id)}
 function doc(d,kind){
  if(!d||typeof d!=='object')fail('Document invalide.');
  const c=result.clients.find(c=>c.id===d.client);if(!c)fail('Client du document introuvable.');
  const out={id:id(d.id),ref:text(d.ref,80),client:c.id,customer:d.customer?customer(d.customer):{...c},date:date(d.date),dueDate:date(d.dueDate||d.date),lines:d.lines?lines(d.lines):[{description:text(d.description),quantity:1,unitCents:integer(Math.round(Number(d.amount)*100),1)}]};
  if(out.customer.id!==c.id)fail('Client du document incohérent.');
  if(d.discountCents!==undefined&&d.discountCents!==0)out.discountCents=integer(d.discountCents,1);
  {const note=optional(d.note,500,'Note');if(note)out.note=note}total(out);
  if(d.subscriptionId!==undefined){out.subscriptionId=id(d.subscriptionId);if(!subscriptionIds.has(out.subscriptionId))fail('Document lié à un abonnement introuvable.')}
  if(refs.has(out.ref)||ids.has(out.id))fail('Référence ou identifiant en double.');refs.add(out.ref);ids.add(out.id);
  if(kind==='quote'){out.status=d.status||'brouillon';if(!['brouillon','envoyé','accepté','refusé'].includes(out.status))fail('État de devis invalide.');if(d.invoiceId)out.invoiceId=id(d.invoiceId)}
  else{out.quoteRef=text(d.quoteRef,80);out.payments=(d.payments||(d.status==='payée'?[{cents:total(out),date:d.date}]:[])).map(p=>{const entry={cents:integer(p.cents,1),date:date(p.date)},m=paymentMethod(p.method);if(m)entry.method=m;return entry});if(out.payments.length>1000||paid(out)>total(out))fail('Règlements supérieurs au total.');}
  return out;
 }
 result.quotes=raw.quotes.map(d=>doc(d,'quote'));result.invoices=raw.invoices.map(d=>doc(d,'invoice'));
 for(const q of result.quotes){const inv=result.invoices.filter(i=>i.quoteRef===q.ref);if(inv.length>1||Boolean(q.invoiceId)!==Boolean(inv.length)||(q.invoiceId&&inv[0]?.id!==q.invoiceId))fail('Lien devis/facture incohérent.');}
 for(const inv of result.invoices)if(!result.quotes.some(q=>q.ref===inv.quoteRef&&q.invoiceId===inv.id))fail('Facture sans devis associé.');
 return result;
}
function nextId(data,prefix){let value;do{integer(++data.counter,1,1000000000);value=prefix+data.counter}while([...data.clients,...data.quotes,...data.invoices,...(data.subscriptions||[]),...(data.services||[]),...(data.tasks||[])].some(x=>x.id===value||x.ref==='DEV-'+value||x.ref==='FAC-'+value));return value}
function convert(data,quoteId,now,due){const q=data.quotes.find(q=>q.id===quoteId);if(!q||q.invoiceId)fail('Ce devis est déjà facturé ou introuvable.');if(q.status==='refusé')fail('Un devis refusé ne peut pas être converti.');const i=nextId(data,'f');const inv={id:i,ref:'FAC-'+i,client:q.client,customer:{...q.customer},date:date(now),dueDate:date(due),lines:q.lines.map(l=>({...l})),quoteRef:q.ref,payments:[]};if(q.discountCents)inv.discountCents=q.discountCents;if(q.note)inv.note=q.note;if(q.subscriptionId)inv.subscriptionId=q.subscriptionId;q.invoiceId=i;data.invoices.push(inv);return inv}
// Modes de règlement proposés ; un règlement sans mode reste valable (sauvegardes antérieures).
const METHODS=Object.freeze(['virement','carte','chèque','espèces','prélèvement','autre']);
function paymentMethod(value){if(value===undefined||value===null||value==='')return undefined;if(!METHODS.includes(value))fail('Mode de règlement inconnu.');return value}
function payment(data,invoiceId,value,when,method){const inv=data.invoices.find(i=>i.id===invoiceId);if(!inv)fail('Facture introuvable.');integer(value,1);if(value>balance(inv))fail('Le règlement dépasse le solde restant.');const entry={cents:value,date:date(when)},m=paymentMethod(method);if(m)entry.method=m;inv.payments.push(entry);return inv}
// Reporte l'échéance d'une facture non soldée ; jamais avant la date de la facture.
function setDueDate(data,invoiceId,due){const inv=data.invoices.find(i=>i.id===invoiceId);if(!inv)fail('Facture introuvable.');if(balance(inv)<1)fail('Cette facture est soldée : son échéance ne change plus.');if(date(due)<inv.date)fail('L’échéance ne peut pas précéder la date de la facture.');inv.dueDate=due;return inv}
// ---- Corrections : un devis se modifie tant qu'il est en brouillon, se supprime tant qu'il n'est pas facturé ----
function openQuote(data,quoteId){const q=data.quotes.find(q=>q.id===quoteId);if(!q)fail('Devis introuvable.');if(q.invoiceId)fail('Ce devis est déjà facturé : il ne peut plus être modifié ni supprimé.');return q}
// Remise, note et date de validité : facultatives ; `undefined` laisse la valeur en place lors d'une modification.
function quoteExtras(q,{discountCents,note,validUntil}){
 if(discountCents!==undefined){if(discountCents===0||discountCents===null)delete q.discountCents;else q.discountCents=integer(discountCents,1)}
 if(note!==undefined){const text=optional(note,500,'Note');if(text)q.note=text;else delete q.note}
 if(validUntil!==undefined){if(date(validUntil)<q.date)fail('La date de validité précède la date du devis.');q.dueDate=validUntil}
 total(q);return q;
}
function createQuote(data,{client,lines:next,discountCents,note,validUntil},today){const c=data.clients.find(c=>c.id===client);if(!c)fail('Choisis un client.');const checked=lines(next),i=nextId(data,'d'),q=quoteExtras({id:i,ref:'DEV-'+i,client:c.id,customer:{...c},date:date(today),dueDate:today,lines:checked,status:'brouillon'},{discountCents,note,validUntil});data.quotes.push(q);return q}
function updateQuote(data,quoteId,{client,lines:next,discountCents,note,validUntil}){const q=openQuote(data,quoteId);if(q.status!=='brouillon')fail('Seul un devis en brouillon peut être modifié. Repasse-le en brouillon ou duplique-le.');const c=data.clients.find(c=>c.id===client);if(!c)fail('Choisis un client.');const draft=quoteExtras({...q,lines:lines(next),client:c.id,customer:{...c}},{discountCents,note,validUntil});Object.keys(q).forEach(k=>delete q[k]);Object.assign(q,draft);return q}
// Un devis a une date de validité quand sa date limite dépasse sa date de création ; il expire ensuite s'il n'est ni facturé ni refusé.
function quoteExpired(q,today){return !q.invoiceId&&q.status!=='refusé'&&q.dueDate>q.date&&q.dueDate<date(today)}
// Solde une facture d'un seul règlement du montant restant.
function settle(data,invoiceId,when,method){const inv=data.invoices.find(i=>i.id===invoiceId);if(!inv)fail('Facture introuvable.');const rest=balance(inv);if(rest<1)fail('Cette facture est déjà soldée.');return payment(data,invoiceId,rest,when,method)}
// Synthèse d'un client : documents, abonnements et montants (facturé, encaissé, reste dû).
function clientSummary(data,clientId,today){const c=data.clients.find(c=>c.id===clientId);if(!c)fail('Client introuvable.');date(today);const quotes=data.quotes.filter(q=>q.client===clientId),invoices=data.invoices.filter(i=>i.client===clientId),subscriptions=(data.subscriptions||[]).filter(s=>s.client===clientId);
 return {client:c,quotes,invoices,subscriptions,billedCents:invoices.reduce((n,i)=>n+total(i),0),paidCents:invoices.reduce((n,i)=>n+paid(i),0),balanceCents:invoices.reduce((n,i)=>n+balance(i),0),overdueCount:invoices.filter(i=>invoiceState(i,today)==='en retard').length,openQuotes:quotes.filter(q=>!q.invoiceId&&q.status!=='refusé').length,monthlyCents:subscriptions.filter(s=>s.status==='actif').reduce((n,s)=>n+monthlyCents(s),0)}}
// Clients classés par montant encaissé (puis facturé), limités à `limit` ; seuls ceux qui ont au moins une facture.
function topClients(data,limit=5){integer(limit,1,100);const rows=new Map();for(const i of data.invoices){const r=rows.get(i.client)||{clientId:i.client,name:data.clients.find(c=>c.id===i.client)?.name||i.customer.name,billedCents:0,paidCents:0,balanceCents:0,invoices:0};r.billedCents+=total(i);r.paidCents+=paid(i);r.balanceCents+=balance(i);r.invoices++;rows.set(i.client,r)}return [...rows.values()].sort((a,b)=>b.paidCents-a.paidCents||b.billedCents-a.billedCents||a.name.localeCompare(b.name,'fr')).slice(0,limit)}
function removeQuote(data,quoteId){const q=openQuote(data,quoteId);data.quotes=data.quotes.filter(x=>x!==q)}
// Copie en brouillon, datée du jour, avec les coordonnées actuelles du client.
function duplicateQuote(data,quoteId,today){const q=data.quotes.find(q=>q.id===quoteId);if(!q)fail('Devis introuvable.');const c=data.clients.find(c=>c.id===q.client);if(!c)fail('Client du devis introuvable.');const i=nextId(data,'d'),copy={id:i,ref:'DEV-'+i,client:c.id,customer:{...c},date:date(today),dueDate:today,lines:q.lines.map(l=>({...l})),status:'brouillon'};if(q.discountCents)copy.discountCents=q.discountCents;if(q.note)copy.note=q.note;if(q.dueDate>q.date)copy.dueDate=addDays(today,Math.round((Date.parse(q.dueDate)-Date.parse(q.date))/86400000));data.quotes.push(copy);return copy}
// Retire un règlement saisi par erreur (par sa position dans l'historique de la facture).
function removePayment(data,invoiceId,index){const inv=data.invoices.find(i=>i.id===invoiceId);if(!inv)fail('Facture introuvable.');if(!Number.isSafeInteger(index)||index<0||index>=inv.payments.length)fail('Règlement introuvable.');return inv.payments.splice(index,1)[0]}
// Encaissements par mois sur les `months` derniers mois (mois en cours inclus), du plus ancien au plus récent.
function monthlyReceipts(data,today,months=6){date(today);integer(months,1,60);const first=today.slice(0,8)+'01',keys=[];for(let k=months-1;k>=0;k--){const [y,m]=first.split('-').map(Number),index=y*12+(m-1)-k;keys.push(String(Math.floor(index/12)).padStart(4,'0')+'-'+String(index%12+1).padStart(2,'0'))}
 const sums=new Map(keys.map(k=>[k,0]));for(const inv of data.invoices)for(const p of inv.payments){const k=p.date.slice(0,7);if(sums.has(k))sums.set(k,sums.get(k)+p.cents)}return keys.map(month=>({month,cents:sums.get(month)}))}
function subscriptionsCsv(data){const name=s=>data.clients.find(c=>c.id===s.client)?.name||'';const rows=[['Client','Formule','Logiciels','Montant HT EUR','Période','Équivalent mensuel HT EUR','Début','Prochaine échéance','Échéances facturées','État','Fin'],...(data.subscriptions||[]).map(s=>[name(s),PLANS[s.plan],s.software.map(x=>x.name).join(', '),(subscriptionCents(s)/100).toFixed(2),periodMonths(s)===12?'an':'mois',(monthlyCents(s)/100).toFixed(2),s.startDate,nextRenewal(s)||'',s.billedCount,s.status,s.endDate||''])];return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')}
// Étiquettes de clients utilisées, par ordre alphabétique.
function clientTags(data){return [...new Set(data.clients.map(c=>c.tag).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'))}
// Encaissé par mode de règlement sur une année (« non précisé » pour les règlements sans mode).
function receiptsByMethod(data,year){integer(year,1900,9999);const sums=new Map();for(const i of data.invoices)for(const p of i.payments)if(Number(p.date.slice(0,4))===year){const key=p.method||'non précisé';sums.set(key,(sums.get(key)||0)+p.cents)}return [...sums.entries()].map(([method,cents])=>({method,cents})).sort((a,b)=>b.cents-a.cents||a.method.localeCompare(b.method,'fr'))}
// Prévision d'encaissement : soldes des factures et échéances d'abonnement attendus par semaine, sur `weeks` semaines.
function forecast(data,today,weeks=4){date(today);integer(weeks,1,26);const buckets=Array.from({length:weeks},(_,k)=>({from:addDays(today,k*7),to:addDays(today,k*7+6),invoicesCents:0,subscriptionsCents:0,totalCents:0})),end=buckets.at(-1).to,slot=d=>buckets.find(b=>d>=b.from&&d<=b.to);let overdueCents=0;
 for(const i of data.invoices){const rest=balance(i);if(rest<1)continue;if(i.dueDate<today)overdueCents+=rest;else{const b=slot(i.dueDate);if(b)b.invoicesCents+=rest}}
 for(const s of data.subscriptions||[]){if(s.status==='résilié'&&!nextRenewal(s))continue;for(let k=s.billedCount;k<s.billedCount+60;k++){const d=periodDate(s,k);if(d>end||(s.status==='résilié'&&d>=s.endDate))break;if(d<today)continue;const b=slot(d);if(b)b.subscriptionsCents+=subscriptionCents(s)}}
 for(const b of buckets)b.totalCents=b.invoicesCents+b.subscriptionsCents;return {weeks:buckets,overdueCents,totalCents:buckets.reduce((n,b)=>n+b.totalCents,0)}}
// Clients déjà facturés mais sans facture depuis `days` jours et sans abonnement actif.
function inactiveClients(data,today,days=90){date(today);integer(days,1,3650);const out=[];for(const c of data.clients){const dates=data.invoices.filter(i=>i.client===c.id).map(i=>i.date).sort();if(!dates.length||(data.subscriptions||[]).some(s=>s.client===c.id&&s.status==='actif'))continue;const lastDate=dates.at(-1),since=Math.round((Date.parse(today)-Date.parse(lastDate))/86400000);if(since>days)out.push({client:c,lastDate,days:since,invoices:dates.length})}return out.sort((a,b)=>a.lastDate.localeCompare(b.lastDate)||a.client.name.localeCompare(b.client.name,'fr'))}
// Découpe une liste en pages ; une page hors limites est ramenée à la plus proche.
function paginate(list,page=1,size=25){integer(size,1,500);const pages=Math.max(1,Math.ceil(list.length/size)),current=Math.min(pages,Math.max(1,Number.isSafeInteger(page)?page:1));return {items:list.slice((current-1)*size,current*size),page:current,pages,total:list.length,size}}
// ---- Tâches : rappels à faire, avec échéance et client facultatifs ----
function task(t,clients){if(!t||typeof t!=='object'||Array.isArray(t))fail('Tâche invalide.');const out={id:id(t.id),text:text(t.text,220),done:t.done===true};if(t.dueDate!==undefined&&t.dueDate!==null&&t.dueDate!=='')out.dueDate=date(t.dueDate);if(t.client!==undefined&&t.client!==null&&t.client!==''){if(!clients.some(c=>c.id===t.client))fail('Client de la tâche introuvable.');out.client=t.client}if(out.done&&t.doneDate)out.doneDate=date(t.doneDate);return out}
function addTask(data,{text:label,dueDate,client}){if(data.tasks.length>=1000)fail('Liste limitée à 1000 tâches : supprime des tâches terminées.');const t=task({id:nextId(data,'t'),text:label,dueDate,client,done:false},data.clients);data.tasks.push(t);return t}
function toggleTask(data,taskId,today){const t=data.tasks.find(x=>x.id===taskId);if(!t)fail('Tâche introuvable.');t.done=!t.done;if(t.done)t.doneDate=date(today);else delete t.doneDate;return t}
function removeTask(data,taskId){if(!data.tasks.some(t=>t.id===taskId))fail('Tâche introuvable.');data.tasks=data.tasks.filter(t=>t.id!==taskId)}
function clearDoneTasks(data){const before=data.tasks.length;data.tasks=data.tasks.filter(t=>!t.done);return before-data.tasks.length}
// Tâches à faire, triées : en retard, aujourd'hui, à venir, puis sans date. `state` : retard, aujourd'hui, à venir, sans date.
function pendingTasks(data,today){date(today);const rank={'retard':0,'aujourd’hui':1,'à venir':2,'sans date':3};return (data.tasks||[]).filter(t=>!t.done).map(t=>({task:t,state:!t.dueDate?'sans date':t.dueDate<today?'retard':t.dueDate===today?'aujourd’hui':'à venir'})).sort((a,b)=>rank[a.state]-rank[b.state]||(a.task.dueDate||'').localeCompare(b.task.dueDate||'')||a.task.text.localeCompare(b.task.text,'fr'))}
// Message d'accompagnement d'un devis, prêt à copier (aucun envoi par l'application).
function quoteMessage(data,quoteId){const q=data.quotes.find(q=>q.id===quoteId);if(!q)fail('Devis introuvable.');const c=data.company||{},eur=n=>(n/100).toFixed(2).replace('.',',')+' €';
 return ['Objet : Devis '+q.ref,'','Bonjour,','','Veuillez trouver notre devis '+q.ref+' du '+frDate(q.date)+', d’un montant de '+eur(total(q))+' HT'+(q.discountCents?' (remise de '+eur(q.discountCents)+' incluse)':'')+'.','',...q.lines.slice(0,12).map(l=>'- '+l.description+(l.quantity>1?' × '+l.quantity:'')),...(q.lines.length>12?['- … ('+(q.lines.length-12)+' autres lignes)']:[]),'',(q.dueDate>q.date?'Ce devis est valable jusqu’au '+frDate(q.dueDate)+'. ':'')+'Nous restons à votre disposition pour toute question.','','Cordialement,',c.name||''].join('\n').trimEnd()}
// Relevé de compte d'un client : factures et règlements dans l'ordre des dates, avec solde cumulé.
function statement(data,clientId,today){const c=data.clients.find(c=>c.id===clientId);if(!c)fail('Client introuvable.');date(today);const moves=[];
 for(const i of data.invoices.filter(i=>i.client===clientId)){moves.push({date:i.date,kind:'Facture',ref:i.ref,debitCents:total(i),creditCents:0,order:0});for(const p of i.payments)moves.push({date:p.date,kind:'Règlement',ref:i.ref,debitCents:0,creditCents:p.cents,order:1})}
 moves.sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order||a.ref.localeCompare(b.ref,'fr',{numeric:true}));let running=0;const lines=moves.map(({order,...m})=>{running+=m.debitCents-m.creditCents;return {...m,balanceCents:running}});
 return {client:c,date:today,lines,billedCents:lines.reduce((n,l)=>n+l.debitCents,0),paidCents:lines.reduce((n,l)=>n+l.creditCents,0),balanceCents:running}}
// Bilan d'une année : par mois, montant facturé (date de facture) et encaissé (date de règlement).
function yearsAvailable(data,today){const years=new Set([Number(date(today).slice(0,4))]);for(const i of data.invoices){years.add(Number(i.date.slice(0,4)));for(const p of i.payments)years.add(Number(p.date.slice(0,4)))}return [...years].sort((a,b)=>b-a)}
function yearSummary(data,year){integer(year,1900,9999);const months=Array.from({length:12},(_,k)=>({month:String(year)+'-'+String(k+1).padStart(2,'0'),invoices:0,invoicedCents:0,receivedCents:0}));
 for(const i of data.invoices){if(Number(i.date.slice(0,4))===year){const m=months[Number(i.date.slice(5,7))-1];m.invoices++;m.invoicedCents+=total(i)}for(const p of i.payments)if(Number(p.date.slice(0,4))===year)months[Number(p.date.slice(5,7))-1].receivedCents+=p.cents}
 return {year,months,invoices:months.reduce((n,m)=>n+m.invoices,0),invoicedCents:months.reduce((n,m)=>n+m.invoicedCents,0),receivedCents:months.reduce((n,m)=>n+m.receivedCents,0)}}
function yearCsv(data,year){const s=yearSummary(data,year),rows=[['Mois','Factures','Facturé HT EUR','Encaissé HT EUR'],...s.months.map(m=>[m.month,m.invoices,(m.invoicedCents/100).toFixed(2),(m.receivedCents/100).toFixed(2)]),['Total '+year,s.invoices,(s.invoicedCents/100).toFixed(2),(s.receivedCents/100).toFixed(2)]];return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')}
// Totaux d'une liste de documents (déjà filtrée) : total HT, et pour des factures encaissé et reste dû.
function listTotals(list){return {count:list.length,totalCents:list.reduce((n,d)=>n+total(d),0),paidCents:list.reduce((n,d)=>n+(d.payments?paid(d):0),0),balanceCents:list.reduce((n,d)=>n+(d.payments?balance(d):0),0)}}
// Recherche globale : clients, devis, factures et abonnements qui contiennent le texte (5 résultats par famille).
function search(data,query,limit=5){const needle=String(query??'').trim().toLocaleLowerCase('fr');if(needle.length<2)return {clients:[],quotes:[],invoices:[],subscriptions:[],total:0};const has=value=>String(value||'').toLocaleLowerCase('fr').includes(needle),doc=d=>has(d.ref)||has(d.customer.name)||d.lines.some(l=>has(l.description))||has(d.note),nameOf=s=>data.clients.find(c=>c.id===s.client)?.name||'';
 const all={clients:data.clients.filter(c=>has(c.name)||has(c.email)||has(c.phone)||has(c.address)),quotes:data.quotes.filter(doc),invoices:data.invoices.filter(doc),subscriptions:(data.subscriptions||[]).filter(s=>has(nameOf(s))||has(PLANS[s.plan])||s.software.some(x=>has(x.name)))};
 return {clients:all.clients.slice(0,limit),quotes:sortDocs(all.quotes,'recent').slice(0,limit),invoices:sortDocs(all.invoices,'recent').slice(0,limit),subscriptions:all.subscriptions.slice(0,limit),total:all.clients.length+all.quotes.length+all.invoices.length+all.subscriptions.length}}
// ---- Catalogue de prestations : libellés et prix réutilisables dans les devis ----
function service(s){if(!s||typeof s!=='object'||Array.isArray(s))fail('Prestation invalide.');return {id:id(s.id),name:text(s.name,220),unitCents:integer(s.unitCents,1)}}
function addService(data,{name,unitCents}){const s=service({id:nextId(data,'p'),name,unitCents});if(data.services.length>=500)fail('Catalogue limité à 500 prestations.');if(data.services.some(x=>x.name.toLocaleLowerCase('fr')===s.name.toLocaleLowerCase('fr')))fail('Cette prestation existe déjà.');data.services.push(s);return s}
function removeService(data,serviceId){if(!data.services.some(s=>s.id===serviceId))fail('Prestation introuvable.');data.services=data.services.filter(s=>s.id!==serviceId)}
// Objectif d'encaissement mensuel (0 = aucun) et avancement du mois en cours.
function setGoal(data,goalCents){if(goalCents===0||goalCents===null||goalCents===undefined)delete data.goalCents;else data.goalCents=integer(goalCents,1);return data.goalCents||0}
function monthProgress(data,today){const month=date(today).slice(0,7),receivedCents=data.invoices.reduce((n,i)=>n+i.payments.filter(p=>p.date.slice(0,7)===month).reduce((m,p)=>m+p.cents,0),0),goalCents=data.goalCents||0;return {month,receivedCents,goalCents,percent:goalCents?Math.min(100,Math.floor(receivedCents*100/goalCents)):0,remainingCents:Math.max(0,goalCents-receivedCents)}}
// Factures non soldées dont l'échéance tombe aujourd'hui ou dans les `days` prochains jours.
function dueSoon(data,today,days=7){const limit=addDays(date(today),integer(days,1,366));return data.invoices.filter(i=>balance(i)>0&&i.dueDate>=today&&i.dueDate<=limit).map(i=>({invoice:i,days:Math.round((Date.parse(i.dueDate)-Date.parse(today))/86400000),balanceCents:balance(i)})).sort((a,b)=>a.invoice.dueDate.localeCompare(b.invoice.dueDate)||a.invoice.ref.localeCompare(b.invoice.ref))}
// Indicateurs : devis transformés parmi les devis tranchés (facturés ou refusés), délai moyen entre facture et solde.
function quoteStats(data){const own=data.quotes.filter(q=>!q.subscriptionId),invoiced=own.filter(q=>q.invoiceId).length,refused=own.filter(q=>!q.invoiceId&&q.status==='refusé').length,decided=invoiced+refused;
 const delays=data.invoices.filter(i=>balance(i)===0&&i.payments.length).map(i=>Math.max(0,Math.round((Date.parse(i.payments.map(p=>p.date).sort().at(-1))-Date.parse(i.date))/86400000)));
 return {quotes:own.length,invoiced,refused,open:own.length-decided,conversionPercent:decided?Math.round(invoiced*100/decided):null,paidInvoices:delays.length,averagePaymentDays:delays.length?Math.round(delays.reduce((a,b)=>a+b,0)/delays.length):null}}
// Tri d'une liste de documents ou de clients. Clés : recent, ancien, montant-desc, montant-asc, client, reference.
const SORTS=Object.freeze(['recent','ancien','montant-desc','montant-asc','client','reference']);
function sortDocs(list,key='recent'){if(!SORTS.includes(key))fail('Tri inconnu.');const name=d=>(d.customer?.name||d.name||'').toLocaleLowerCase('fr'),ref=d=>d.ref||d.id||'',amount=d=>d.lines?total(d):0,by={recent:(a,b)=>(b.date||'').localeCompare(a.date||'')||ref(b).localeCompare(ref(a),'fr',{numeric:true}),ancien:(a,b)=>(a.date||'').localeCompare(b.date||'')||ref(a).localeCompare(ref(b),'fr',{numeric:true}),'montant-desc':(a,b)=>amount(b)-amount(a)||ref(a).localeCompare(ref(b),'fr',{numeric:true}),'montant-asc':(a,b)=>amount(a)-amount(b)||ref(a).localeCompare(ref(b),'fr',{numeric:true}),client:(a,b)=>name(a).localeCompare(name(b),'fr')||ref(a).localeCompare(ref(b),'fr',{numeric:true}),reference:(a,b)=>ref(a).localeCompare(ref(b),'fr',{numeric:true})};return [...list].sort(by[key])}
// Import de clients depuis une liste collée : une ligne par client, « Nom ; Email » (ou virgule, ou tabulation).
function importClients(data,textValue){if(typeof textValue!=='string'||textValue.length>200000)fail('Liste trop longue ou illisible.');const rows=textValue.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);if(rows.length>500)fail('Import limité à 500 lignes.');
 const known=new Set(data.clients.map(c=>c.email.toLowerCase())),added=[],skipped=[];
 rows.forEach((row,index)=>{const parts=row.split(/[;\t]|,(?=[^,]*@)/).map(p=>p.trim().replace(/^"(.*)"$/,'$1').trim());const email=parts.find(p=>/^[^\s@]+@[^\s@]+$/.test(p)),name=parts.find(p=>p&&p!==email);
  if(index===0&&!email&&/nom|name/i.test(row))return;
  if(!email||!name){skipped.push({line:index+1,reason:'nom ou email manquant'});return}
  if(known.has(email.toLowerCase())){skipped.push({line:index+1,reason:'email déjà présent'});return}
  try{const c=customer({id:nextId(data,'c'),name,email});data.clients.push(c);known.add(email.toLowerCase());added.push(c)}catch(error){skipped.push({line:index+1,reason:error.message})}});
 if(data.clients.length>5000)fail('Répertoire limité à 5000 clients.');return {added,skipped}}
function quotesCsv(data){const state=q=>q.invoiceId?'facturé':q.status;const rows=[['Référence','Client','Date','Valable jusqu’au','Sous-total HT EUR','Remise EUR','Total HT EUR','État','Facture'],...data.quotes.map(q=>[q.ref,q.customer.name,q.date,q.dueDate>q.date?q.dueDate:'',(subtotal(q)/100).toFixed(2),((q.discountCents||0)/100).toFixed(2),(total(q)/100).toFixed(2),state(q),q.invoiceId?'FAC-'+q.invoiceId:''])];return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')}
function clientsCsv(data){const rows=[['Nom','Email','Téléphone','Adresse','Factures','Facturé HT EUR','Encaissé HT EUR','Reste dû HT EUR'],...data.clients.map(c=>{const inv=data.invoices.filter(i=>i.client===c.id),sum=f=>(inv.reduce((n,i)=>n+f(i),0)/100).toFixed(2);return [c.name,c.email,c.phone||'',(c.address||'').replace(/\s*\n\s*/g,', '),inv.length,sum(total),sum(paid),sum(balance)]})];return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+@\-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function csv(data){const rows=[['Référence','Client','Date','Échéance','HT EUR','Réglé EUR','Solde EUR','État'],...data.invoices.map(i=>[i.ref,i.customer.name,i.date,i.dueDate,(total(i)/100).toFixed(2),(paid(i)/100).toFixed(2),(balance(i)/100).toFixed(2),invoiceState(i)])];return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')}
const api={KEY,initial,cents,normalize,METHODS,setDueDate,clientTags,receiptsByMethod,forecast,inactiveClients,paginate,addTask,toggleTask,removeTask,clearDoneTasks,pendingTasks,quoteMessage,statement,yearsAvailable,yearSummary,yearCsv,listTotals,search,SORTS,sortDocs,addService,removeService,setGoal,monthProgress,dueSoon,quoteStats,importClients,quotesCsv,clientsCsv,subtotal,createQuote,quoteExpired,settle,clientSummary,topClients,total,paid,balance,invoiceState,nextId,convert,payment,csv,PLANS,PAYMENT_DAYS,addMonths,addDays,subscriptionCents,monthlyCents,periodMonths,periodDate,duePeriods,nextRenewal,mrr,setCompany,updateClient,updateQuote,removeQuote,duplicateQuote,removePayment,monthlyReceipts,subscriptionsCsv,overdue,reminderText,upcomingRenewals,COMPANY_FIELDS,createSubscription,cancelSubscription,removeSubscription,billSubscription};root.BusinessModel=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

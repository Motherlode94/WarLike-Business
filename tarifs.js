// Page Offres et tarifs : affichage seul. Tout texte passe par textContent ; aucun paiement n'est lancé ici.
(function(){
'use strict';
const O=globalThis.WarLikeOffers,C=O.CONFIG,$=id=>document.getElementById(id);
const make=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=text;return el};
for(const el of document.querySelectorAll('[data-period]'))el.textContent=C.period;
$('suite-price').textContent=O.euros(C.suiteCents);
$('single-price').textContent=O.euros(C.singleCents);
$('bundle-price').textContent='En lot, dès '+C.bundleMin+' logiciels : '+O.euros(C.bundleCents)+' par '+C.period+' et par logiciel.';
const Y=O.yearly();
$('suite-year').textContent='ou '+O.euros(Y.cents)+' par an'+(Y.savingCents?' : '+O.euros(Y.savingCents)+' d’économie sur l’année, soit '+O.euros(Y.monthlyCents)+' par '+C.period+'.':'.');
{const n=O.breakEven(),same=O.singlesTotal(n-1)===C.suiteCents;$('break-even').textContent=(same?'Avec '+(n-1)+' logiciels, le prix est le même que la suite complète ; à':'À')+' partir de '+n+' logiciels, la suite revient moins cher.'}
$('tax-note').textContent=C.taxNote;$('tax-note').hidden=!C.taxNote;
for(const item of C.software)$('suite-list').append(make('li','',item.name));
const open=!!(O.checkoutUrl('suite')||O.checkoutUrl('suiteYear')||O.checkoutUrl('single'));
$('sales-status').textContent=open?'Les abonnements sont ouverts. Le paiement se fait sur une page sécurisée externe.':'Les abonnements ne sont pas encore ouverts : cette page présente les offres à venir, aucun paiement n’est possible pour le moment.';
function action(id,plan,label){
 const el=$(id),url=O.checkoutUrl(plan);
 if(url){el.href=url;el.rel='noopener';el.textContent=label;el.removeAttribute('aria-disabled')}
 else{el.removeAttribute('href');el.setAttribute('aria-disabled','true');el.textContent=id==='suite-year-action'?'À l’année · bientôt':id==='suite-action'?'Au mois · bientôt':'Bientôt disponible'}
}
action('suite-action','suite','S’abonner au mois');
action('suite-year-action','suiteYear','S’abonner à l’année');
action('single-action','single','Choisir un logiciel');
// Comparateur.
const chosen=new Set(),box=$('software'),compare=$('compare');
for(const item of C.software){
 const label=make('label','software-choice'),input=make('input');input.type='checkbox';input.value=item.id;
 input.addEventListener('change',()=>{if(input.checked)chosen.add(item.id);else chosen.delete(item.id);render()});
 label.append(input,make('span','',item.name));box.append(label);
}
function row(title,amount,best){const el=make('div','compare-row'+(best?' is-best':''));el.append(make('span','',title));if(best)el.append(make('span','pill','Le moins cher'));el.append(make('strong','',amount+' / '+C.period));return el}
function render(){
 const q=O.quote([...chosen]);compare.textContent='';
 if(!q.count){compare.append(make('p','muted','Aucun logiciel coché.'));return}
 compare.append(row(q.count>=C.bundleMin?'Lot de '+q.count+' logiciels ('+O.euros(q.unitCents)+' chacun)':'1 logiciel à l’unité',O.euros(q.singlesCents),q.best==='single'&&q.savingCents>0),row('Suite complète ('+C.software.length+' logiciels)',O.euros(q.suiteCents),q.best==='suite'));
 const advice=q.best==='suite'?'La suite complète te fait économiser '+O.euros(q.savingCents)+' par '+C.period+' et inclut tous les autres logiciels.'
  :q.savingCents===0?'Les deux formules coûtent le même prix : la suite complète inclut en plus tous les autres logiciels.'
  :(q.count>=C.bundleMin?'Le lot':'L’achat à l’unité')+' te coûte '+O.euros(q.savingCents)+' de moins par '+C.period+' que la suite complète.';
 compare.append(make('p','compare-advice',advice));
 if(q.best==='suite'&&Y.savingCents)compare.append(make('p','muted','À l’année, la suite revient à '+O.euros(Y.cents)+', soit '+O.euros(Y.monthlyCents)+' par '+C.period+'.'));
}
render();
})();

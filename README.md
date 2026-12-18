# WarLike Business

Gestion commerciale locale dans le navigateur : https://warlike-business.pages.dev/.

## Édition enrichie — novembre 2026

- Répertoire clients avec recherche, contrôle des doublons d’email et suppression bloquée pour les clients liés à un document.
- Devis de 1 à 40 lignes, descriptions, quantités entières et prix unitaires HT. Calcul en centimes entiers, total vérifié et limites de montant.
- États manuels des devis : brouillon, envoyé, accepté, refusé. « Envoyé » est une indication personnelle, aucun email n’est envoyé.
- Conversion unique d’un devis en facture de démonstration, échéance choisie et instantané des coordonnées du client et des lignes.
- Historique des règlements manuels partiels, solde restant, rejet des montants excessifs et état de retard selon l’échéance.
- Tableau de bord calculé sur les montants effectivement saisis, recherche et filtres par état.
- Impression du document détaillé depuis la page, sans fenêtre surgissante. La commande d’impression du navigateur permet d’enregistrer un PDF local.
- Sauvegarde/restauration JSON validée, export des factures CSV (protection des cellules pouvant être interprétées comme formules) et récupération des données brutes en cas de contenu illisible.

Les données de l’ancienne démo sont migrées à la lecture sans changement de clé (`warlike-business-demo-v1`). Les écritures ne remplacent l’état en mémoire qu’après réussite du stockage. Une modification provenant d’un autre onglet bloque une écriture périmée et demande un rechargement. Un stockage illisible n’est pas écrasé automatiquement. L’import/remise à zéro exige une confirmation et remplace les données locales.

## Offres et tarifs

`tarifs.html` (lien « Offres et tarifs » dans le menu) présente les deux formules de la suite WarLike :

- **Suite complète** : 25 € par mois, ou 250 € par an (2 mois offerts), tous les logiciels.
- **Logiciel à l’unité** : 7 € par mois pour un logiciel ; en lot, de 2 à 4 logiciels pris ensemble, 5 € par mois et par logiciel. Au-delà de 4, seule la suite est proposée.

La page compare les deux formules pour les logiciels cochés ; à partir de 5 logiciels elle renvoie vers la suite. **Elle n’encaisse rien et ne bloque rien** : les boutons affichent « Bientôt disponible » tant que `salesOpen` vaut `false`.

Tout se règle dans `CONFIG`, en tête de `offers.js` : prix en centimes, liste des logiciels, mention fiscale (`taxNote`, vide pour l’instant : préciser TTC ou HT avant d’ouvrir les ventes), puis `salesOpen` et les adresses de paiement `checkoutUrls` (https uniquement) quand un prestataire de paiement sera choisi. Comptes, paiement réel et contrôle d’accès aux logiciels restent à réaliser.

## Abonnements (suivi manuel)

La vue **Abonnements** relie l’application aux deux formules de `offers.js` :

- un abonnement par client : **Suite complète** (25 € par mois), **Suite complète · annuelle** (250 € par an) ou **Logiciel à l’unité** (7 € par mois pour un logiciel, 5 € par logiciel de 2 à 4 logiciels cochés ensemble) ; le prix est figé à la création : les abonnements déjà enregistrés gardent leur ancien tarif ;
- une échéance par mois, ou par an pour la formule annuelle, au jour du début (ramené au dernier jour pour les mois plus courts) ;
- **Facturer** crée, pour chaque échéance arrivée, un devis accepté et sa facture (échéance de paiement à 15 jours), visibles dans Devis et Factures ; un mois n’est jamais facturé deux fois ;
- **Résilier** arrête les échéances après la date de fin ; un abonnement jamais facturé peut être supprimé ;
- le tableau de bord affiche les abonnés actifs, le revenu mensuel récurrent (un abonnement annuel y compte pour un douzième de son prix) et les échéances à facturer.

**Rien n’est prélevé** : les règlements se saisissent à la main comme pour les autres factures, et les montants restent HT. Les abonnements sont enregistrés dans le même stockage local et la même sauvegarde JSON (champ `subscriptions`) ; une sauvegarde plus ancienne, sans ce champ, se charge sans changement.

## Suivi au quotidien

- **Clients** : adresse et téléphone facultatifs, bouton **Modifier**. Les devis et factures déjà créés gardent les coordonnées d’origine.
- **Mon entreprise** : nom, adresse, email, téléphone, SIRET / identifiant, mention de TVA et conditions de règlement, tous facultatifs, repris en tête et en pied des documents imprimés. La mention de TVA est recopiée telle quelle : l’application ne calcule aucune TVA et ne vérifie pas la mention.
- **Relances** : sur une facture en retard, « Préparer une relance » affiche un texte à copier. Rien n’est envoyé par l’application.
- **Vue générale** : factures en retard (de la plus ancienne à la plus récente, avec les jours de retard), échéances d’abonnement des 30 prochains jours et encaissements des 6 derniers mois.
- **Devis** : un brouillon se modifie (client et lignes, la référence ne change pas) ; tout devis se duplique en nouveau brouillon ; un devis non facturé se supprime. Un devis envoyé, accepté ou facturé ne se modifie plus.
- **Règlements** : « Corriger un règlement » retire une ligne saisie par erreur et recalcule le solde. Ce n’est pas un remboursement.
- **Exports** : en plus des factures, les abonnements s’exportent en CSV.
- **Remise** : montant fixe HT sur un devis, strictement inférieur au total des lignes ; reprise sur la facture, les règlements suivent le total remisé.
- **Validité et note** : un devis a une date « valable jusqu’au » (30 jours par défaut) et devient « expiré » ensuite s’il n’est ni facturé ni refusé ; une note libre s’imprime sur le devis et sur la facture.
- **Solder** : un clic enregistre un règlement du solde restant à la date du jour.
- **Fiche client** : facturé, encaissé, reste dû, retards, devis en cours, abonnements et derniers documents d’un client.
- **Meilleurs clients** : classement par montant encaissé sur la Vue générale.
- **Abonnements** : recherche par client ou formule, filtre actif / résilié / à facturer.
- **Prestations** : catalogue de libellés et de prix ; dans un devis, « Prestation enregistrée » remplit une ligne. Les devis déjà créés ne dépendent pas du catalogue.
- **Tri** : devis et factures par date, montant, client ou référence ; clients par ordre alphabétique.
- **Objectif mensuel** : montant à encaisser par mois (page Mon entreprise) et barre d’avancement sur la Vue générale.
- **Échéances proches** : factures non soldées qui arrivent à échéance sous 7 jours.
- **Indicateurs** : part des devis transformés parmi les devis tranchés, délai moyen entre facture et solde.
- **Import de clients** : liste collée « Nom ; Email », doublons et lignes incomplètes signalés.
- **Exports** : devis et clients en CSV.
- **Tâches** : rappels à faire avec échéance et client facultatifs ; les tâches en retard ou du jour apparaissent sur la Vue générale.
- **Bilan annuel** : par mois, factures émises, montant facturé (date de facture) et encaissé (date de règlement) ; export CSV.
- **Relevé de compte** : depuis la fiche client, relevé imprimable des factures et règlements avec solde cumulé.
- **Message d’envoi** : texte à copier pour accompagner un devis ; un brouillon passe alors à « envoyé ». Rien n’est envoyé par l’application.
- **Filtre par mois et totaux** : devis et factures d’un mois donné, avec le total de la liste affichée (et pour les factures l’encaissé et le reste dû).
- **Recherche** : sur la Vue générale, recherche dans les clients, devis, factures et abonnements.
- **Rappel de sauvegarde** : la Vue générale signale l’absence de sauvegarde exportée depuis plus de 7 jours. La date du dernier export est gardée dans une clé séparée (`warlike-business-last-export-v1`), hors des données métier.

- **Mode de règlement** : virement, carte, chèque, espèces, prélèvement ou autre, facultatif à chaque règlement ; le Bilan annuel répartit l’encaissé par mode.
- **Reporter l’échéance** d’une facture non soldée (jamais avant la date de la facture).
- **Étiquette client** facultative (prospect, studio, école…) avec filtre dans le répertoire.
- **Nouveau devis depuis la fiche client**, client déjà choisi.
- **Prévision d’encaissement sur 4 semaines** : soldes des factures à leur échéance et échéances d’abonnement. C’est une estimation.
- **Clients à relancer** : déjà facturés, sans facture depuis plus de 90 jours et sans abonnement actif.
- **Pagination** des clients, devis et factures par 25 ; les totaux portent sur toute la liste filtrée.

## Sécurité

- **Sauvegarde chiffrée (facultative)** : dans Sauvegardes et exports, un mot de passe d’au moins 10 caractères chiffre la sauvegarde JSON sur l’appareil avant son enregistrement (`vault.js` : PBKDF2-SHA256 à 600 000 itérations, AES-256-GCM, sel et vecteur aléatoires à chaque export). Le mot de passe n’est ni envoyé ni conservé : **perdu, la sauvegarde est irrécupérable**. À la restauration, une sauvegarde chiffrée demande son mot de passe, puis passe par la même validation qu’une sauvegarde en clair. Sans mot de passe, l’export reste en clair comme avant. Les exports CSV et les données brutes ne sont jamais chiffrés, et les données restent en clair dans le `localStorage` du navigateur.
- **Politique de contenu stricte** : scripts et styles de la même origine uniquement, aucun script ni style en ligne, aucune connexion réseau, aucun formulaire envoyé, page non intégrable dans un cadre. Elle est servie par `_headers` (Cloudflare Pages) et reprise en `<meta>` dans les deux pages ; les deux doivent rester identiques.
- **Autres en-têtes** (`_headers`) : `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` sans capteur ni paiement, isolation d’origine, HSTS.
- **Autre onglet** : une modification faite ailleurs est signalée immédiatement, en plus du blocage de l’écriture périmée.
- **CI** : actions GitHub épinglées à un commit, jeton en lecture seule et non conservé après le checkout.

Limites : ce chiffrement protège le fichier exporté, pas l’appareil. Quiconque a accès à la session du navigateur lit les données locales. Il n’y a toujours ni compte ni serveur.

## Exécuter et vérifier

Servir la racine du dépôt avec un serveur HTTP statique ou Cloudflare Pages, sans compilation. `index.html` charge `app.css`, `model.js`, `vault.js`, `offers.js` et `app.js` depuis la même origine. Pas de dépendance distante.

```sh
node tests/smoke.mjs
node --check app.js
node --check model.js
node --check offers.js
node --check tarifs.js
node --check vault.js
node --test tests/model.test.mjs tests/offers.test.mjs tests/subscriptions.test.mjs tests/follow-up.test.mjs tests/corrections.test.mjs tests/batch-quotes-clients.test.mjs tests/batch-services-sort-goal.test.mjs tests/batch-tasks-year-statement.test.mjs tests/batch-payments-tags-forecast.test.mjs tests/security.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

Essais navigateur réalisés : création d’un devis, conversion, règlement partiel et conservation du solde après rechargement. À vérifier sur les appareils cibles : impression réelle, import/export de fichiers et très gros répertoires.

## Périmètre actuel

Données dans `localStorage`, non synchronisées. Les sauvegardes JSON contiennent des coordonnées ; elles ne sont chiffrées que si un mot de passe est saisi à l’export. Aucun compte, rôle serveur, paiement bancaire, envoi d’email ou archivage distant. Les documents sont des **démonstrations sans valeur fiscale**, tous les montants restent HT et aucune TVA n’est calculée. Quantités entières seulement. Les références locales ne constituent pas une numérotation fiscale garantie.

Les migrations SQL préparent une intégration future, elles ne sont pas appliquées automatiquement à une base de production. La connexion Keys/Server, les entreprises et l’émission de documents commerciaux opérationnels restent à réaliser selon [le plan d’intégration](docs/INTEGRATION.md).

## Version et règles

Version 0.1.0, déclarée dans `package.json` ; `npm test` lance les tests unitaires et le test de fumée. Les règles du dépôt sont dans `AGENTS.md`.

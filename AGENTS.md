# Règles du dépôt — WarLike Business

## Ce dépôt

Une gestion commerciale locale dans le navigateur : clients, devis, factures, règlements saisis à la main, abonnements, relances à copier, sauvegarde JSON (chiffrable, `vault.js`). `model.js` porte les règles et les calculs, `app.js` l'interface. `tarifs.html` présente les formules WarLike sans rien encaisser. `migrations/` prépare un schéma D1 qui n'est pas branché à l'application.

## Avant de proposer un changement

```sh
npm test
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

## Interdit ici

- Encaisser, prélever, envoyer un email ou une relance : l'application prépare des documents, l'utilisateur agit. Les boutons de vente restent « Bientôt disponible » tant que la vente n'est pas réellement ouverte (WL-HONEST-001).
- Faire sortir du navigateur un client, un devis ou une facture : pas de compte, pas de synchronisation, pas de mesure d'audience (WL-LOCAL-001). La politique est `connect-src 'none'`.
- Calculer un montant en nombres à virgule : tout se calcule en centimes entiers, totaux vérifiés et bornés.
- Modifier un devis envoyé, accepté ou facturé, renuméroter un document, facturer deux fois la même échéance, ou changer après coup les coordonnées figées sur un document.
- Présenter une mention de TVA, un taux ou une conformité légale comme vérifiés : les mentions sont recopiées telles que saisies, les montants restent HT.
- Casser la relecture des données déjà enregistrées (`warlike-business-demo-v1`) ou d'une sauvegarde, chiffrée ou non ; remplacer l'état en mémoire avant que l'écriture ait réussi (WL-DATA-001).
- Affaiblir le chiffrement des sauvegardes (AES-256-GCM, PBKDF2 à 600 000 itérations par défaut).
- Modifier une migration existante : un changement de schéma est une nouvelle migration.
- Affaiblir `_headers`, écrire un script ou un style dans une page, un `onclick="…"` (WL-WEB-004).

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer, appliquer une migration ou toucher à Cloudflare : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).

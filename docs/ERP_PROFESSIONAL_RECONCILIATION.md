# Rapprochement bancaire et financier professionnel

Le workspace compare lignes de relevé, paiements, mouvements de trésorerie et écritures sans fusionner ces objets.

Une correspondance conserve la ligne, l’opération, le montant, l’état, l’auteur et l’audit. Le serveur refuse les liens inter-tenant, montants dépassés, lignes utilisées deux fois et modifications de sessions clôturées.

Les critères explicables sont : montant exact, date proche, référence, tiers, compte et devise. Une correspondance ambiguë n’est jamais validée automatiquement.

Workflow : préparé → en cours → soumis → validé → clôturé. Rejet, correction et réouverture restent contrôlés.

## Écran et droits depuis #1389

- `visibleReconciliations` : toute l’entreprise, ou les comptes des boutiques de la personne (portée `CLOSE_CASH`), ce qu’elle a préparé, ce qu’elle a approuvé et ce dont la décision lui est confiée. La règle s’applique à la liste, à la fiche, aux lignes, à la soumission, à la décision, à l’abandon, aux commentaires et à la Vue d’ensemble. Hors portée, la réponse est 404.
- Un rapprochement ne commence que sur un compte de ses boutiques (`RECONCILIATION_ACCOUNT_INVALID`).
- Vues : « À valider » (`scope=TO_DECIDE`), « En préparation » (`scope=OPEN`), « En validation », « Rapproché ». Liens : `session`, `reconciliationId`, `tab=open|pending|closed`.
- La période est celle du relevé. Une caisse demande un comptage de tout le compte.
- « Envoyer à la validation » apparaît quand chaque ligne a son opération. Un refus revient à l’auteur avec son motif, sans perdre les lignes rapprochées.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

Le propriétaire a confirmé le 2 août 2026 la réussite des tests E2E authentifiés de correspondance manuelle, critères explicables, ambiguïtés, protection contre le double rapprochement, validation et clôture immuable. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

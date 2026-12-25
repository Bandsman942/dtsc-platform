# Dettes et factures fournisseurs professionnelles

## Chaîne métier

`ACHAT → COMMANDE FOURNISSEUR → RÉCEPTION → FACTURE FOURNISSEUR → DETTE → PAIEMENT → COMPTABILISATION`.

La facture approuvée produit une dette commune unique. La référence fournisseur, le tenant, la devise, la période et l’idempotence sont contrôlés côté serveur.

## Contrôle commande-réception-facture

Le détail conserve les quantités commandées, reçues et facturées, les prix, la devise et les écarts. Une dérogation exige une permission, un motif et un audit ; l’écart original n’est jamais effacé.

## Expérience

Vues : Factures fournisseurs, Dettes, Avoirs fournisseurs, À valider, À payer et En retard. Formulaire professionnel, fiche détaillée, documents privés, commentaires auditables et actions de workflow.

## Corrections

Avant comptabilisation : annulation contrôlée. Après comptabilisation : avoir fournisseur, remboursement ou contrepassation. Aucune modification silencieuse d’une facture comptabilisée.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

La campagne E2E authentifiée a été déclarée entièrement réussie par le propriétaire le 2 août 2026, notamment pour le contrôle commande-réception-facture, les écarts, l’approbation indépendante, la dette unique et les paiements partiels puis complets. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

## Écran depuis #1377

- Trois vues avec leur adresse : Factures, À payer (`?tab=balances`) et Avoirs (`?tab=credits`). Les anciennes adresses `to-pay`, `overdue`, `ageing` et `to-approve` mènent à la bonne vue.
- Le client ou le fournisseur est le titre de chaque ligne. La recherche porte sur son nom et sur le numéro.
- `statusTotals` compte chaque statut et chaque vue sur les pièces visibles qui répondent aux autres filtres. Une personne limitée à certains magasins ne compte que les leurs.
- `scope=TO_DECIDE` réunit les revues et les approbations confiées à la personne. `scope=LATE` : reste à payer après l’échéance, au jour UTC.
- `?invoice=<id>` ou `supplierInvoiceId`, `?creditNote=<id>` ou `supplierCreditNoteId`, et `?recordId=<id>&entityType=EnterpriseSupplierInvoice|EnterpriseSupplierCreditNote|EnterprisePayable` ouvrent la fiche.
- Le contrôle commande-réception-facture, le retour fournisseur et la créance sur fournisseur restent dans la fiche.
- Depuis #1384, une facture en brouillon ou refusée se modifie : `PATCH /supplier-invoices` avec `invoiceId` et `revision`, par la personne qui l’a créée. Le contrôle commande-réception-facture est recalculé, la revue et l’approbation recommencent. Une facture refusée ne se soumet qu’après cette correction.
- La dépense liée est réservée à la facture ; la retirer la libère.
- Depuis #1389, l’auteur annule une facture en brouillon ou refusée, avec un motif (`capabilities.canCancel`, action `CANCEL`). La dépense non comptabilisée est libérée.

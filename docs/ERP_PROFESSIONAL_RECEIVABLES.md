# Créances et factures clients professionnelles

## Chaîne métier

`VENTE → FACTURE CLIENT → CRÉANCE → PAIEMENT → ALLOCATION → TRÉSORERIE → COMPTABILISATION`.

Chaque objet reste distinct. L’émission utilise le moteur commun, une clé d’idempotence et produit une créance unique. La surfacturation d’une commande ou livraison et la double facture sont refusées côté serveur.

## Expérience

Le workspace dédié propose : Factures clients, Créances, Avoirs, Échéances et Retards. Le formulaire gère client, source, projet, devise, dates, conditions, lignes, quantités, prix, remises et notes. La fiche affiche total, payé, restant, échéance, lignes, statut, documents, commentaires et historique.

L’échéancier distingue : à échoir, 1–30, 31–60, 61–90 et plus de 90 jours. Les devises restent séparées.

## Workflow

Brouillon → validation → émission/comptabilisation → paiement partiel → paiement total. Les corrections après émission utilisent un avoir, remboursement ou une contrepassation contrôlée.

## Collaboration

Les justificatifs sont téléversés dans le module documentaire privé et liés structurellement. Les commentaires sont CRUD pour leur auteur, archivés logiquement et audités ; ils ne remplacent jamais une décision de workflow.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

Le propriétaire a confirmé le 2 août 2026 la réussite de la campagne E2E authentifiée couvrant facture client, approbation indépendante, émission, créance unique, paiements partiels, allocation, avoir et contrôles de sécurité. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

## Écran depuis #1377

- Trois vues avec leur adresse : Factures, À encaisser (`?tab=balances`) et Avoirs (`?tab=credits`). Les anciennes adresses `overdue` et `ageing` mènent à « À encaisser ».
- Le client ou le fournisseur est le titre de chaque ligne. La recherche porte sur son nom et sur le numéro.
- `statusTotals` compte chaque statut et chaque vue sur les pièces visibles qui répondent aux autres filtres. Une personne limitée à certains magasins ne compte que les leurs.
- `scope=TO_DECIDE` : factures dont la personne est le validateur désigné. `scope=LATE` : reste à encaisser après l’échéance, au jour UTC, comme les tranches des soldes. Le statut ne change pas de lui-même.
- `?invoice=<id>` ou `invoiceId`, `?creditNote=<id>` ou `creditNoteId`, et `?recordId=<id>&entityType=EnterpriseSalesInvoice|EnterpriseSalesCreditNote|EnterpriseReceivable` ouvrent la fiche avec les droits de la liste.
- La fiche montre les lignes, le sous-total, les remises, les taxes, le total, ce qui reste et le motif du dernier refus tant que la facture est chez son auteur.
- Une facture refusée peut être soumise de nouveau par la personne qui l’a créée. Depuis #1384, un brouillon ou une facture refusée se modifie : `PATCH /sales-invoices` avec `invoiceId` et `revision`, par son auteur. Le numéro reste, la facture redevient un brouillon.
- `INVOICE_MANAGED_BY_SOURCE` : une facture créée par une caisse, une pharmacie, un dossier de santé, une session de jeu ou un tournoi se corrige dans ce module.
- Depuis #1389, l’auteur annule un brouillon ou une facture refusée, avec un motif (`capabilities.canCancel`, action `CANCEL`). Refus : `SALES_INVOICE_CANCEL_ACTOR_FORBIDDEN` 403, `INVOICE_MANAGED_BY_SOURCE` 409.
- Le total avant taxes pendant la saisie est une estimation, jamais envoyée. Les taxes sont calculées par le serveur.

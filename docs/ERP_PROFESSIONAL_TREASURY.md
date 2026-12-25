# Trésorerie professionnelle

`FINANCE_TREASURY` gère les comptes bancaires, caisses, portefeuilles électroniques et comptes de transit du moteur commun, ainsi que les financements externes reçus (apport en capital, avance d’associé et emprunt).

Chaque compte possède une devise, un compte comptable lié, un responsable, un statut, des soldes et une référence masquée. Les numéros sensibles ne sont jamais affichés intégralement.

Les transferts conservent compte source, compte cible, montants, devises, taux éventuel, date et approbation. Le serveur interdit même compte, montant nul, devise incompatible sans change, auto-approbation, double transfert et inter-tenant.

Workflow : brouillon → approbation → exécution/confirmation → comptabilisation. Les deux côtés du transfert restent visibles et équilibrés.

## Écran depuis #1389

- Onglets Comptes financiers, Financements, Transferts, Historique. Liens : `accountId`, `transfer`, `fundingOperationId`, ou `recordId` avec `entityType`. `#cash-accounts` ouvre les caisses.
- `statusTotals` compte chaque vue avec la recherche et les filtres en cours. `metrics.balanceTotals` donne le solde par devise des comptes affichés, jamais additionné entre devises.
- Vues de décision : `scope=TO_DECIDE` sur les transferts et les financements.
- Historique : `transactionType` accepte un type précis ou une famille (`PAYMENT`, `TRANSFER`, `FUNDING`, `FUNDING_REVERSAL`, `TILL`, `MOBILE_MONEY_COUNTER`). Chaque mouvement mène à sa pièce d’origine.

## Qui voit quoi depuis #1392

| Personne | Comptes et soldes | Comptabilité, Clôture, États, Immobilisations, Valorisation |
| --- | --- | --- |
| Propriétaire, administrateur de l’entreprise | Tous, toujours, même s’il est affecté à une boutique | Ouverts |
| Collaborateur choisi dans Administration entreprise | Tous, comptes centraux compris | Ouverts, selon ses permissions |
| Collaborateur affecté à des boutiques | Ceux de ses boutiques | Fermés |
| Collaborateur sans boutique, aucun choix enregistré | Tous, sauf si l’isolation des boutiques est active | Même règle |
| Collaborateur sans boutique, après un premier choix | Aucun | Fermés |

- Un compte sans boutique est un compte central.
- Le choix ouvre la vue, jamais un droit : créer, approuver ou clôturer dépend toujours des permissions. Il n’ouvre pas les niveaux de stock des autres boutiques.
- `lib/enterprise/accounting/treasury-access.ts` porte la règle : listes, fiches, historique, aperçu, création, confirmation, contrepassation, relevés et commentaires. Hors portée : `TREASURY_ACCOUNT_NOT_FOUND` 404. Compte créé ou déplacé hors de ses boutiques : `TREASURY_ACCOUNT_SITE_REQUIRED` 403.
- Un validateur désigné garde l’accès au transfert ou au financement qu’on lui confie.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

Le propriétaire a confirmé le 2 août 2026 la réussite des tests E2E authentifiés sur les comptes financiers, références masquées, transferts, approbation indépendante, soldes équilibrés et idempotence. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

# ERP professionnel — Achats

## Périmètre

Module canonique : `SUPPLIERS_PURCHASES`.

Chaîne : besoin → demande d’achat → validation → fournisseur → commande → réception → stock.

## Référentiels

- Fournisseurs organisations ou personnes.
- Représentants distincts de l’organisation fournisseur.
- Départements, demandeurs et approbateurs.
- Catalogue, sites, entrepôts et emplacements.

## Règles

- Une demande d’achat décrit le besoin, la priorité, la date souhaitée et le centre concerné.
- L’approbation reste distincte de la création.
- La commande fournisseur conserve ses conditions, taxes, devise et site de livraison.
- Une réception peut être partielle ou complète.
- Les quantités reçues, refusées et les écarts sont historisés.
- La réception alimente le stock commun une seule fois.
- Les données nécessaires au contrôle commande-réception-facture sont conservées sans anticiper la refonte Finance.

## UX

- Workspace fournisseur professionnel.
- Workflow demandes, commandes et réceptions.
- Combobox pour membres, départements, fournisseurs, articles et entrepôts.
- Statuts et erreurs traduits en français.
- Formulaires utilisables sur téléphone.

## Sécurité

- Isolation stricte par `organizationId`.
- Validation serveur des fournisseurs et référentiels liés.
- Approbation indépendante selon la politique.
- Idempotence des réceptions et mouvements de stock.
- Journal API et audit sans données financières ou personnelles excessives.

## Maturité

`PROFESSIONAL_READY` en attente des scénarios E2E manuels. `COMMERCIAL_READY` reste interdit avant confirmation du propriétaire.

## Écran depuis #1373

- Deux vues avec leur adresse : Commandes et Fournisseurs (`?tab=SUPPLIERS`). La liste vient en premier ; montants par statut, exports, période, fournisseur, catégorie et pays sont dans « Filtres » et « … ».
- `scope=TO_DECIDE` : achats en attente dont la personne est le validateur désigné. `scope=TO_RECEIVE` : commandés ou partiellement reçus. `scope=LATE` : les mêmes, après leur jour prévu, compté au jour de l’entreprise. `statusTotals` compte chaque vue sur tous les achats visibles qui répondent aux autres filtres.
- `?purchase=<id>`, `?supplier=<id>`, ou `?recordId=<id>&entityType=EnterprisePurchase|EnterprisePurchaseReceipt|EnterpriseSupplier` ouvrent la fiche avec les droits de la liste. `returnMovement` continue de cibler un mouvement de réception.
- La prochaine étape est en bas de la fiche : soumettre, décider, commander, recevoir, clôturer. Les autres actions sont dans « … ».
- Modifier un brouillon garde la ligne budgétaire, le fournisseur, l’acheteur, le département et la demande d’origine, même quand la personne ne peut pas les lire.
- Un achat refusé se corrige depuis #1377 : `PATCH` accepte `DRAFT` et `REJECTED`, remet l’achat en `DRAFT` et trace `ENTERPRISE_PURCHASE_CORRECTED`. La décision passée reste dans l’historique et une nouvelle validation complète est nécessaire. L’avis de décision ouvre l’achat.
- `suppliers/[id]` et le nombre d’achats d’un fournisseur suivent `enterprisePurchaseVisibilityWhere`.
- Activer, suspendre et archiver un fournisseur demandent le droit de gestion ; créer une fiche ou un contact, le droit d’écriture.
- « Enregistrer la facture… » ouvre `FINANCE_PAYABLES?purchaseId=…&supplierId=…`. Le formulaire de Finance choisit les deux et reste modifiable. Rien n’est créé sans enregistrement.
- Le total estimé suit `preparePurchaseItems` : sous-total de ligne puis taxe, arrondis au centime. Il n’est jamais envoyé.

# Paiements et allocations professionnels

## Concepts

Un paiement n’est ni une facture ni une allocation. Le module prend en charge encaissement client, paiement fournisseur, paiement de paie, remboursement et autre paiement autorisé. Les transferts restent dans Trésorerie.

## Workflow

Brouillon → soumission → approbation indépendante → confirmation → allocation → comptabilisation. Rejet, annulation avant confirmation, remboursement et contrepassation utilisent les services communs.

## Allocation

L’écran d’affectation filtre les créances ou dettes compatibles par organisation, tiers et devise. Le serveur refuse : dépassement du paiement disponible, dépassement du solde, double allocation, lien inter-tenant, période interdite et modification silencieuse d’une allocation confirmée.

## Paiements non affectés

La vue dédiée expose montant, âge, tiers, compte et action recommandée. Un paiement confirmé peut rester non affecté sans perdre sa traçabilité.

## Sécurité

Les initiateurs et approbateurs sont séparés lorsque la politique l’exige. Les références externes sont masquées, les documents restent privés, et chaque mutation sensible est auditée et idempotente.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

Le propriétaire a confirmé le 2 août 2026 que les scénarios E2E de création, approbation, confirmation, paiement non affecté, allocation bornée, idempotence et permissions ont tous réussi. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

## Écran depuis #1377

- Trois vues avec leur adresse : Tous, Encaissements (`?tab=inbound`) et Décaissements (`?tab=outbound`). Les anciennes adresses `unallocated` et `approvals` ouvrent « Tous » avec le bon filtre.
- Chaque ligne nomme le client, le fournisseur ou l’employé, avec le montant signé, la nature, la date et le moyen de paiement. Le reste à affecter se dit à part.
- `scope=TO_DECIDE` : paiements dont la personne est le validateur désigné. `scope=UNALLOCATED` : confirmés ou rapprochés, avec un reste. `statusTotals` suit la recherche, la période, le sens et les magasins de la personne.
- `?payment=<id>`, `paymentId`, ou `?recordId=<id>&entityType=EnterprisePayment` ouvrent la fiche.
- « Confirmer » n’apparaît qu’après le contrôle complet fait à l’ouverture de la fiche.

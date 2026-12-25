# Vue d’ensemble Finance professionnelle

## Objet

`FINANCE_OVERVIEW` est le point d’entrée de préparation et de surveillance de la Finance opérationnelle. Il réutilise le moteur financier commun et ne crée aucune source concurrente.

## Assistant de configuration

L’assistant présente douze étapes : devise fonctionnelle, devise de présentation, exercice, première période, plan comptable, journaux, comptes financiers, taxes, tolérances, règles de comptabilisation, responsables/approbateurs et vérification finale.

La devise fonctionnelle ne peut pas être changée dangereusement après les premières écritures. Les périodes et la révision optimiste sont contrôlées côté serveur.

## Checklist métier

Les clés techniques sont remplacées par :

- Devise configurée ;
- Exercice actif ;
- Période ouverte ;
- Plan comptable disponible ;
- Journaux des ventes et achats configurés ;
- Compte bancaire ou caisse disponible ;
- Règles de taxes configurées ;
- Comptabilisation prête.

## Indicateurs

Créances, dettes, paiements non affectés, caisses ouvertes, rapprochements, factures non comptabilisées et opérations à valider sont affichés sans additionner silencieusement des devises différentes.

## Écran depuis #1384

- « Actions recommandées » : décisions confiées à la personne, créances et dettes en retard, factures à émettre ou à comptabiliser, paiements à affecter, rapprochements à valider. Un chiffre à zéro n’apparaît pas.
- « Situation » : créances et dettes ouvertes, caisses ouvertes, opérations à valider.
- Chaque nombre est celui de la liste qu’il ouvre. `pendingReconciliations` compte `PENDING_VALIDATION`, le statut réel d’un rapprochement soumis.
- Les cibles de validation sont déduites de `ENTERPRISE_APPROVAL_MODULE_BY_TARGET` : une nouvelle cible Finance y entre d’elle-même.
- Une personne limitée à certaines boutiques reçoit des totaux calculés pour elle, avec la portée de chaque liste, jamais mis en cache. Un module fermé donne `null`, et l’écran n’affiche rien.
- Exception connue : la liste des rapprochements n’est pas encore limitée par boutique. Elle le sera avec les écrans de trésorerie.
- Une étape bloquante de configuration passe en tête. Les autres sont sous « Voir les autres étapes ».

## Sécurité et maturité

Les routes appliquent tenant, membership, module, entitlement, permission, validation, rate limit, transactions et audit.

Maturité : `COMMERCIAL_READY` — `commercializable: true`.

La promotion commerciale repose sur la confirmation explicite du propriétaire du 2 août 2026 : tous les scénarios E2E authentifiés de l’itération 4 ont réussi. La preuve de recette est conservée dans `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

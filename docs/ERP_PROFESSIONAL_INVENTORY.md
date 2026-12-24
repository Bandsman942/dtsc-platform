# ERP professionnel — Stock

## Périmètre

Module canonique : `INVENTORY_LOGISTICS`.

Vues, chacune avec son adresse :

| Vue | Adresse | Contenu |
| --- | --- | --- |
| Stock | `/enterprise-modules/INVENTORY_LOGISTICS` | Quantité disponible par article, réservations et emplacements |
| Lots | `?tab=LOTS`, `?lotId=…`, `?custodyId=…` | Alertes, lots, traçabilité, retours isolés et règles par article |
| Transferts | `?tab=TRANSFERS`, `&transfer=…` | Demandes, validation, transit et réception |
| Inventaires | `?tab=COUNTS`, `&count=…` | Comptages et écarts |
| Ajustements | `?tab=ADJUSTMENTS`, `&adjustment=…` | Entrées, sorties et pertes |

Les liens des validations utilisent ces adresses et ouvrent l’opération. Si elle ne figure pas dans les 25 plus récentes, seule sa vue s’ouvre.

La recherche et les filtres ne concernent que la vue ouverte. Les totaux par unité et les exports sont dans le menu « … » de la liste.

## Invariants

- Stock physique et valorisation comptable restent distincts.
- Les mouvements sont idempotents.
- Le stock négatif est interdit lorsque la politique de l’article l’exige.
- Les validations sensibles sont indépendantes du demandeur.
- Aucun mouvement ni historique n’est supprimé par annulation ou rollback.

## Transferts

Le formulaire utilise les entrepôts et emplacements canoniques, l’article suivi, la quantité, le motif et l’approbateur. Le serveur refuse un trajet incohérent, une quantité invalide ou une sortie non disponible.

Cycle prévu : Brouillon/Soumission → Validation → Transit → Réception → Clôture. Le service existant peut compacter certaines transitions lorsque l’opération est transactionnelle ; l’historique reste la source de vérité.

## Inventaires

- Comptage complet, cyclique ou ciblé.
- Périmètre par entrepôt et emplacement.
- Quantité théorique et quantité comptée.
- Écart calculé côté serveur.
- Validation des écarts avant ajustement.

## Exports et droits

- Inventaires : entrepôt, type, date de soumission et, par article, théorique, compté et écart avec l’unité (#1368).
- Ajustements : article, entrepôt, sens, quantité, unité, motif et date (#1368).
- Sans droit d’écriture, les boutons de création ne s’affichent pas. Un responsable limité à ses magasins garde les siens.

## Mobile

- Au moins trois articles entiers à l’ouverture sur 390 × 844.
- Listes tactiles au lieu de tableaux débordants.
- Recherche article/code/SKU.
- Dialogues plein écran.
- Quantités saisissables au clavier numérique.
- Sélecteurs d’emplacement.
- Préparation à un scanner lorsque l’infrastructure navigateur le permet.

## Sécurité

- Isolation tenant.
- Transactions contrôlées.
- Validation des clés étrangères dans la même entreprise.
- Protection contre doubles mouvements et concurrence.
- Audit des transferts, comptages et ajustements.

## Maturité

`PROFESSIONAL_READY` après les contrôles automatisés et déploiement ; validation fonctionnelle manuelle encore requise.

## Décisions affichées selon le droit · #1370

Les listes de transferts, d’inventaires et d’ajustements renvoient `canDecide` par ligne : validateur désigné, droit d’administrer et d’approuver, site autorisé. Valider sa propre demande suit la règle de l’entreprise ; une perte demande toujours une seconde personne. `canReceive` suit le droit d’écriture et les droits sur le site de destination. Ces champs n’accordent rien : les routes de décision et de réception vérifient tout de nouveau.

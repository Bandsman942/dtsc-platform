# ERP professionnel — Projets et services

## Périmètre

Module canonique : `PROJECTS_SERVICES`.

## Fiche projet

- Référence et nom.
- Client et contrat éventuel.
- Chef de projet et équipe.
- Type, statut, période, budget indicatif et devise.
- Jalons, risques, incidents, livrables et temps.
- Historique et révision.

Les références inter-modules restent gouvernées par leur source de vérité : RH pour les collaborateurs et départements, Documents pour les pièces, Finance Budgets pour les budgets et Achats/Fournisseurs pour les acquisitions. Une référence transmise par le client est toujours revalidée dans la même entreprise et selon les permissions du module source.

## Cycle du projet

Le projet suit un cycle versionné et audité :

- `DRAFT -> PLANNED -> ACTIVE` ;
- `ACTIVE` peut passer à `AT_RISK` ou `BLOCKED`, puis reprendre ;
- `ACTIVE`/`AT_RISK` peuvent passer à `COMPLETED` seulement lorsque le travail métier restant est cohérent ;
- `COMPLETED -> CLOSED`, ou retour à `ACTIVE` par **Rouvrir**, avec un motif (#1440) ;
- l’annulation est motivée, ferme les validations en attente et conserve l’historique. `CLOSED` et `CANCELLED` sont définitifs.

La complétion est refusée tant qu’il existe :

- un livrable non `ACCEPTED`, sauf s’il est retiré du projet (`CANCELLED`) ;
- un jalon non `COMPLETED`/`APPROVED`, sauf s’il est retiré du projet ;
- un risque `OPEN` ;
- un incident projet `OPEN`.

Le serveur annonce toutes ces causes ensemble, avant l’essai. `project-rules.ts` porte cette règle pour la fiche, la liste, l’écriture et le tableau de bord.

L’avancement est la part des livrables acceptés. Sans livrable, c’est la part des jalons terminés. Ce qui est retiré du projet ne compte plus.

## Équipe

Les membres sont des collaborateurs actifs de la même entreprise. Chaque affectation possède un rôle, une part de temps, une date de début et un retrait logique. Le rôle et la part de temps se corrigent depuis la fiche du projet. Le retrait ne supprime pas l’historique.

## Jalons

Un jalon possède une échéance, un responsable, un statut et une révision.

- Sans validation obligatoire : un jalon `PLANNED` peut être terminé directement et devient `COMPLETED`.
- Avec validation obligatoire : le jalon est soumis à un validateur indépendant éligible pour `PROJECTS_SERVICES`, devient `SUBMITTED`, et crée une `EnterpriseApproval` dans le module canonique `VALIDATIONS`.
- Le demandeur ne peut pas s’auto-approuver.
- `VALIDATIONS` conserve une version immuable de la soumission avant décision.
- Une approbation fait passer le jalon à `APPROVED` ; un rejet à `REJECTED`, avec motif obligatoire côté file de validation.
- Un jalon rejeté peut être resoumis avec une nouvelle validation.
- L’annulation d’une validation en attente, ou **Reprendre** depuis la fiche, remet le jalon à `PLANNED` sans supprimer l’historique. Le validateur est prévenu.
- Un jalon terminé sans validation peut être rouvert. Un jalon approuvé ne se rouvre pas.

Il n’existe pas de second moteur de validation spécifique aux projets : `EnterpriseApproval` reste l’unique file d’approbation.

## Risques et incidents

Les risques portent probabilité, impact, sévérité, responsable, plan de réponse et échéance.

- un risque est créé `OPEN` ;
- sa clôture nécessite un motif et le fait passer à `CLOSED` ;
- un risque clôturé peut être rouvert ;
- les projets à risque restent visibles dans les indicateurs.

Les incidents/blocages projet disposent d’un cycle exploitable :

- `OPEN -> RESOLVED -> CLOSED` ;
- une résolution doit être renseignée ;
- un incident `RESOLVED` ou `CLOSED` peut être rouvert ;
- la résolution précédente est conservée dans l’historique opérationnel lors d’une réouverture.

Toutes ces transitions utilisent une révision optimiste, un contrôle d’accès serveur et un événement opérationnel auditable.

## Accès externe

Un compte global ou client ne reçoit jamais automatiquement l’accès au projet. Il faut :

1. une relation d’entreprise active ;
2. un partage explicite ;
3. une permission serveur sur le projet ;
4. une visibilité limitée aux éléments partagés.

## Règles (#1440)

| Geste | Qui | Quand |
| --- | --- | --- |
| Créer ou modifier un projet, son équipe et ce qu’il contient | Droit d’écriture sur Projets | Projet ouvert |
| Terminer, rouvrir, retirer ou remettre un jalon | Droit d’écriture | Un motif est demandé pour retirer, remettre et rouvrir |
| Reprendre un jalon envoyé | La personne qui l’a envoyé, ou droit de gestion | Avant la décision |
| Changer l’état du projet | Droit de gestion sur Projets | Selon le cycle |
| Décider d’un jalon | Le validateur choisi, jamais le demandeur | Jalon envoyé |
| Décider d’un livrable | Droit de gestion sur Livrables ; ni l’auteur, ni la personne qui l’a envoyé | Livrable envoyé |

- Modifier garde les anciennes valeurs dans l’historique, avec la personne et la date.
- Les dates du projet doivent contenir celles de ses jalons, livrables, risques et incidents.
- La personne à qui l’on confie un projet, un jalon, un livrable, un risque ou un incident est prévenue une fois. Le motif d’un refus se lit sur la fiche, jamais dans la notification.
- **Factures du projet** : total, payé et reste par devise, avoirs déduits, brouillons et factures annulées exclus. Il faut le droit de lire ces factures. Une personne limitée à certaines boutiques ne voit aucun total. Ce n’est pas une marge.
- Le titre d’un document lié n’est montré qu’à qui peut lire ce document.

## Écran (#1440)

Une liste, une fiche. Filtres en un geste : En retard, À risque, Les miens. `?project=`, `?milestone=`, `?deliverable=`, `?risk=` et `?issue=` ouvrent la bonne fiche, depuis une notification comme depuis Validations. L’export reprend tout ce que les filtres sélectionnent.

## Recette (#1440)

- [ ] Créer un projet client avec un collaborateur ; modifier son nom et sa fin prévue ; lire l’ancienne valeur dans Historique.
- [ ] Essayer une fin prévue avant l’échéance d’un jalon : le refus dit pourquoi.
- [ ] Envoyer un jalon à valider, le reprendre, le renvoyer. Le validateur ouvre la notification et approuve.
- [ ] Lire « Avant de terminer » : le bouton Terminer reste fermé tant qu’il manque quelque chose.
- [ ] Retirer un jalon avec un motif, terminer le projet, le rouvrir.
- [ ] Rattacher une facture client au projet : la fiche montre le total et le reste. Avec un compte sans droit Finance : rien.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.

## UX

- Portefeuille avec recherche, filtres et pagination.
- Détail plein écran mobile.
- Actions explicites d’équipe, jalons, risques, incidents et livrables.
- Dialogues de confirmation et de saisie des motifs/résolutions ; aucun `window.prompt`, `window.alert` ou `window.confirm` métier.
- Sélection des validateurs de jalon depuis la primitive canonique `approval-candidates` et jamais depuis une liste arbitraire de membres.
- États de chargement/sauvegarde et feedback local + toast global.
- Libellés FR/EN via le contrat i18n professionnel existant.

## Maturité

`PROFESSIONAL_READY` après validation technique ; E2E manuel du propriétaire requis avant commercialisation.

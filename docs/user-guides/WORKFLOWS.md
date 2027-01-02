# Guide utilisateur — Workflows
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Objectif et périmètre

Un **workflow** fait les suites tout seul : quand une dépense est envoyée, il demande une décision à la bonne personne, prévient, crée une tâche ou attend une date. Ce guide dit comment suivre les passages, corriger un arrêt et préparer un workflow.

## Voir ce qui se passe

- **À corriger** : les passages arrêtés, qui attendent quelqu’un. Cette vue n’apparaît que s’il y en a.
- **Workflows** : ce que l’entreprise a prévu, son départ et combien de fois il a servi en 30 jours.
- **Historique** : chaque fiche passée par un workflow, avec son état.

Un passage porte le nom de sa fiche. Ouvrez-le pour lire ce qui s’est passé, étape par étape, ce qui reste à venir et qui est attendu.

## Corriger un arrêt

Les personnes qui peuvent relancer un workflow reçoivent une notification quand il s’arrête. La fiche du passage dit pourquoi et quoi faire. Par exemple : « Le département Transport n’a pas de responsable. Choisissez-en un dans Collaborateurs et postes. »

1. Corrigez la cause.
2. Touchez **Relancer**. Le passage reprend à l’étape arrêtée ; les étapes déjà faites ne recommencent pas.

Après plusieurs essais sans succès, **Lancer de nouveau** reprend la même fiche depuis le début. **Annuler ce passage** demande un motif ; ce qui est déjà fait reste.

## Lancer à la main

Ouvrez un workflow actif, puis **Lancer**. Choisissez la fiche dans la liste : seules celles que vous pouvez ouvrir, et qui sont à la bonne étape, y figurent. Si la liste est vide, l’écran dit pourquoi et ouvre le module concerné.

## Préparer un workflow

**Nouveau workflow** part d’un modèle ou de zéro. Il crée un brouillon : rien ne se lance avant la publication.

Les étapes se lisent de haut en bas, comme des phrases. Touchez une étape pour la modifier : à côté de la liste sur ordinateur, dans une fenêtre sur téléphone.

- **Demander une décision** : quelqu’un accepte ou refuse.
- **Prévenir quelqu’un** : un message dans ses notifications.
- **Créer une tâche** : elle arrive dans Tâches.
- **Poser une question** : la suite dépend de la fiche, par exemple de son montant.
- **Attendre** : une durée, ou une date de la fiche.
- **Agir sur la fiche** : par exemple la clôturer.

Dans un titre ou un message, écrivez `[titre]`, `[référence]` ou `[workflow]` : ils sont remplacés par ceux de la fiche. **Si oui**, **Si non**, **Si accepté** et **Si refusé** disent où mène chaque réponse.

Chaque étape enregistrée est gardée aussitôt. Le menu **…** de la page annule ou rétablit les vingt derniers changements. Si un collègue a modifié le même brouillon entre-temps, votre changement est refusé et la dernière version s’affiche : rien n’est écrasé.

## Vérifier et publier

**Vérifier et publier** relit la version exacte qui va travailler et signale ce qui manque, avec un lien vers l’étape. Si le brouillon change pendant la lecture, la publication est refusée et il faut relire.

La version publiée ne change plus. Pour la modifier, **Modifier** en prépare une copie ; l’ancienne travaille jusqu’à la publication de la nouvelle, et les passages en cours finissent avec elle. Le départ d’un workflow est fixé à sa première publication.

## Statuts, validations et traçabilité

Un workflow est en brouillon, actif ou arrêté. Un passage est en cours, attend une décision ou une date, est arrêté, terminé, refusé ou annulé. Chaque passage garde la version qui l’a créé, ses étapes, leurs auteurs et leurs dates.

## Accès et permissions

- Le module Workflows demande un poste ou un rôle qui le donne. Une décision qui vous est confiée reste dans Validations, ouvert à tous.
- Vous voyez les workflows et les passages des modules qui vous sont ouverts. Sans droit de supervision, vous ne voyez que les passages que vous avez lancés ou auxquels vous participez, et seulement votre étape.
- Lancer, modifier, publier, relancer et annuler sont des droits distincts, donnés par un rôle ou un poste.
- Celui qui demande ne décide pas.

## Sécurité et confidentialité

Une notification donne le nom du workflow, jamais la fiche, le montant ni la cause. Tout reste limité à l’entreprise active, et le serveur vérifie les droits à chaque action.

## Dépannage

- **Personne ne peut décider** : le département n’a pas de responsable, ou cette personne n’a pas le droit d’approuver dans le module.
- **La même personne demande et décide** : choisissez quelqu’un d’autre dans le workflow.
- **« Vérifier et publier » reste grisé** : ouvrez les étapes marquées « À revoir ».
- **Un workflow ne se lance pas** : vérifiez qu’il est actif. Un brouillon ne se lance pas.

## Limites

Une étape dont le résultat n’est pas certain n’est jamais refaite toute seule : regardez la fiche avant de relancer. Les modèles Finance suivent une validation déjà demandée par leur module ; ils ne comptabilisent rien et ne confirment aucun paiement. Les workflows gardés par l’ancien module se lisent sous « Fiches d’une ancienne version » et ne s’exécutent plus.

# Guide utilisateur — Tâches et opérations
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Objectif et périmètre

Ce guide décrit l’utilisation opérationnelle de **Tâches et opérations** dans DTSC Platform et les contrôles réellement appliqués côté serveur.

## Créer et organiser le travail

Trois vues : **Mes tâches**, **Équipe** (« Confiées à d’autres » pour un membre qui ne voit que les siennes) et **Projets**, qui réunit les jalons, livrables et incidents dont vous êtes responsable. « En retard », « Aujourd’hui » et « Bloquées » se filtrent en un geste ; les tâches finies se retrouvent par les filtres ou la recherche.

Une tâche a un titre, une personne, une échéance (un jour), une priorité, un département et une description. La personne chargée est prévenue. Sur ordinateur, **Tableau** range les tâches par état : une carte se glisse d’une colonne à l’autre, ou change d’état par son menu.

## Statuts, validations et traçabilité

Le cycle canonique est :

- **À faire** — état initial d’une nouvelle tâche ;
- **En cours** (`IN_PROGRESS`) ;
- **Bloquée** (`BLOCKED`) ;
- **Terminée** (`DONE`) ;
- **Annulée** (`CANCELLED`).

Le serveur décide si la transition demandée est encore autorisée au moment de l’enregistrement. Chaque transition conserve l’acteur, l’état précédent, l’état suivant, la date et le motif lorsqu’il est requis. Les liens vers la source métier restent conservés.

## Checklist, blocages et dépendances

La checklist est facultative. Lorsqu’elle contient des éléments, tous les éléments actifs doivent être terminés avant de terminer la tâche.

Le serveur refuse également **Terminer** lorsqu’un blocage actif existe ou lorsqu’une tâche prédécesseur liée n’est pas encore terminée.

Les dépendances vers soi-même, vers une autre organisation ou créant un cycle restent interdites.

## Actions sensibles

**Signaler un blocage**, **Rouvrir**, **Annuler** et **Archiver** demandent un motif, lu dans la fiche et jamais dans la notification. Un blocage peut nommer la personne qui peut le résoudre ; elle est prévenue. La tâche reprend quand plus rien ne la bloque.

Une tâche terminée ou annulée peut être rouverte. Avant cela, ses points, ses blocages et ses liens ne se modifient plus.

## Expérience guidée

La fiche montre l’état, la personne, l’échéance, les points à cocher, les blocages, les tâches attendues et l’historique avec les anciennes valeurs. Son prochain geste reste en bas de l’écran. Si quelqu’un a modifié la tâche entre-temps, elle est relue et le geste peut être refait.

Un rappel part la veille de l’échéance, puis le lendemain si la tâche est en retard. L’entreprise règle ce délai dans **Administration entreprise › Paramètres › Rappels**.

## Accès et permissions

- Les actions dépendent du rôle, de l’assignation, des permissions et de l’organisation active.
- Une action masquée dans l’interface reste refusée côté serveur si elle n’est pas autorisée.
- Les révisions protègent contre une modification concurrente.

## Sécurité et confidentialité

Toutes les mutations sont limitées à l’organisation active et les références de membres, départements, dépendances et sources sont revérifiées côté serveur. L’interface ne constitue jamais la barrière de sécurité et aucune transition ne doit permettre d’agir sur une tâche d’un autre tenant.

## Dépannage

Si une terminaison est refusée, vérifiez successivement la checklist, les blocages actifs et les tâches prédécesseurs. Si la fiche a été modifiée simultanément, actualisez-la puis reprenez l’action à partir de la dernière révision affichée.
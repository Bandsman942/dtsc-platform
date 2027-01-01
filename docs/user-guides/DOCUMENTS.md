# Guide utilisateur — Documents
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Objectif et périmètre

Ce guide explique l’utilisation opérationnelle de **Documents** dans DTSC Platform. Il décrit uniquement les actions disponibles dans l’application, leurs règles métier et les contrôles appliqués.

## Rôle du module

Le module **Documents** conserve des métadonnées privées, des fichiers réels versionnés et des liens vers les objets de travail de l’entreprise.

Le bouton **Guide utilisateur** ouvre ce guide directement dans l’application.

## Trouver un document

La liste s’ouvre sur **Tous**, **À moi** et **Partagés avec moi**. Chaque ligne dit ce qui demande une action : **Expiré**, **Expire dans 12 jours**, **Fichier manquant**, **Accès limité**.

**À renouveler** réunit les documents expirés et ceux qui expirent dans les 30 jours, le plus proche en premier. **Filtres** ajoute le type, le responsable, le département, l’accès et la période. La liste ne montre que ce que vous pouvez ouvrir.

## Ajouter un document

1. Touchez **Ajouter** et choisissez le fichier : il donne son nom au document.
2. Vérifiez le type, la date de fin s’il y en a une, et qui peut le voir.
3. **Plus d’options** : description, responsable, département, catégorie.

Formats acceptés : PDF, Word, Excel et images, 10 Mo au plus. Si le fichier ne peut pas être enregistré, la fiche est gardée : réessayez, elle n’est pas créée deux fois.

Tout membre du module ajoute un document et son fichier. Il gère ensuite ce qu’il a ajouté.

## Ouvrir un document et ses versions

**Ouvrir** affiche la dernière version dans un nouvel onglet, par un lien privé de courte durée. **Ajouter une version** garde les précédentes : la fiche les liste avec leur auteur et leur date.

## Partager

**Partager** donne un accès à une personne :

- **Lire** : ouvrir le fichier et ses versions ;
- **Modifier** : en plus, corriger la fiche et ajouter une version.

La personne reçoit une notification, sans le titre du document. Elle ne peut pas le partager à son tour, ni changer qui le voit. Retirez ou changez un accès dans **Qui y a accès**. Une personne sans accès au module Documents doit d’abord l’obtenir d’un administrateur.

## Lier un document

**Lier à une fiche** rattache un document à une tâche, une demande, une validation, une réunion, un contrat, un projet, un actif, un fournisseur ou un achat. Le fichier n’est pas copié. Seules les fiches que vous pouvez ouvrir sont proposées et affichées.

Depuis une autre fiche, **Documents** ouvre l’ajout déjà lié à elle.

## Être prévenu avant une échéance

La personne responsable reçoit un rappel 30 jours avant la fin d’un document. L’entreprise règle ce délai dans **Administration › Paramètres › Rappels**, une fois le service activé par DTSC.

## Indexation documentaire avancée

L’indexation avancée est protégée par une configuration serveur.

Lorsque le fournisseur n’est pas configuré :

- l’état `NOT_CONFIGURED` est enregistré ;
- l’utilisateur reçoit une explication ;
- aucune erreur non contrôlée n’est produite ;
- aucune fausse indexation n’est annoncée.

Lorsque le fournisseur est configuré, le serveur :

1. revérifie les permissions ;
2. génère une URL signée courte pour la version ;
3. appelle le fournisseur depuis le serveur ;
4. conserve le fournisseur, le statut, le checksum, le nombre de segments et la référence d’index ;
5. n’expose jamais la clé API au client.

## Comparaison visuelle de versions

La comparaison exige deux versions différentes du même document.

Sans fournisseur configuré, la fonction reste désactivée proprement.

Avec un fournisseur configuré, le serveur transmet deux URLs signées temporaires, enregistre le statut, le résumé et la référence du résultat visuel, puis audite l’opération.

## Visibilité et sécurité

Les capacités dépendent du créateur, du propriétaire, du département, de la visibilité, des accès explicites et des permissions du module.

Toutes les routes de lecture, version, lien, indexation et comparaison revérifient les droits côté serveur.

## Archivage

Un responsable du module archive un document avec un motif. Il sort des listes ; ses versions et son historique sont conservés. **Filtres › Archivés** le retrouve, et **Restaurer** le remet en place.

## Accès et permissions

- Ouvrez le module depuis la navigation du contexte actif.
- Les boutons et actions dépendent du rôle, du poste officiel, des permissions individuelles, du tenant actif et de l’état du module.
- Une action masquée dans l’interface reste également refusée par le serveur lorsqu’elle n’est pas autorisée.
- Sur mobile, utilisez le parcours liste → détail plein écran → formulaire plein écran → retour.

## Statuts, validations et traçabilité

- Les statuts visibles correspondent aux états réellement persistés ; les codes techniques ne sont pas présentés comme libellés métier.
- Les validations, refus, annulations, réouvertures et actions sensibles conservent leur auteur, leur date et, lorsque requis, leur motif.
- Une action répétée avec la même clé métier ne doit pas produire de doublon ni un second impact.

## Sécurité et confidentialité

- Les données sont limitées à l’utilisateur ou à l’organisation autorisée.
- Les références reçues du navigateur sont revérifiées côté serveur dans le même contexte.
- Les documents et informations sensibles utilisent les routes privées et les contrôles d’accès prévus par le module.

## Dépannage

- Actualisez la vue si une opération validée n’apparaît pas immédiatement.
- Vérifiez le contexte d’organisation, les permissions, le statut du module et la connexion réseau.
- En cas de refus persistant, conservez le message affiché et contactez le responsable du module ou le support DTSC sans partager de donnée sensible.

# Guide utilisateur — Notifications
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Objectif et périmètre

Ce guide explique l’utilisation opérationnelle de **Notifications** dans DTSC Platform. Il décrit uniquement les actions disponibles dans l’application, leurs règles métier et les contrôles appliqués.

## Recherche et pagination

La recherche serveur filtre le titre, le contenu et le type avant le chargement. L’historique est paginé afin de ne pas lire toutes les notifications en mémoire.

## Filtres

Les choix fréquents sont au-dessus de la liste : Toutes, Non lues, Favoris et Archives. Le bouton Filtres ouvre les catégories et la période. Un filtre appliqué s'affiche au-dessus de la liste ; touchez-le pour le retirer.

Les filtres portent sur toutes les notifications accessibles dans la période conservée, avant pagination. Les types historiques non classifiables restent dans Toutes. Lire une notification ne valide jamais un objet métier.

## Lecture

Ouvrir une notification la marque comme lue puis dirige vers sa cible autorisée. Le menu « … » de la liste marque comme lues toutes les notifications de la page affichée.

## Liens profonds

Une notification actionnable doit viser l’objet précis lorsqu’il est connu. L’accès à cet objet est revérifié au moment du clic.

## Invitations hors contexte

Une invitation ou relation concernant une organisation non encore rejointe reste visible dans le compte personnel et ne dépend pas de l’activation préalable de cette organisation.

## Classement

Touchez Sélectionner pour choisir des lignes, puis Marquer lu, Archiver ou une autre action. Terminer quitte la sélection.

Les favoris conservent un repère personnel. Archiver masque la notification dans le fil courant et le compteur de non-lues ; la restauration remet l'élément dans le fil, avec son état de lecture et sa marque favorite conservés. Les sélections groupées concernent uniquement les lignes choisies sur la page affichée. Aucun de ces gestes ne change la décision métier.

## Durée de conservation

La phrase sous la liste donne la durée. Une notification plus ancienne est effacée la nuit suivante, lue ou non, archivée ou non. Une notification favorite reste tant que vous gardez l'étoile : retirez l'étoile d'une ancienne notification et elle part la nuit suivante. Quand vous quittez une entreprise, ses anciennes notifications partent aussi. Vos tâches, factures et validations restent.

## Suppression

Supprimer une notification ne supprime jamais l’objet métier correspondant. « Vider les notifications » se trouve dans le menu « … » de la liste et demande une confirmation.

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

## Période de tranquillité (candidat 2.0)
Depuis Préférences, activez une plage quotidienne selon le fuseau du compte. Les alertes système de notifications sont silencieuses durant la plage, mais les événements restent dans le fil et les décisions métier restent disponibles. Aucune alerte silencieuse n'est automatiquement renvoyée à la fin de la plage. Les appels en temps réel ne sont pas désactivés par ce réglage.

## Dates et échéances (candidat 2.0)
Les filtres Du/Au incluent les deux dates dans votre fuseau horaire. La boîte À traiter peut isoler les travaux attribués en retard ou attendus dans les 24 heures suivantes. Une alerte système ou erreur ne constitue pas nécessairement une urgence métier ; les priorités et délais des tâches proviennent des objets métier eux-mêmes.

## Travaux internes DTSC (candidat 2.0)
Dans le contexte interne actif, À traiter affiche les tâches COO et demandes collaboratives qui vous sont personnellement attribuées. Le bouton Examiner ouvre le dossier correspondant dans Activités. Les autres espaces ne présentent pas cette liste. Les validations communes restent liées à leur module d'origine et aux autorisations actuelles.

Les validations spécialisées sont proposées uniquement lorsque l'affectation, les droits et le périmètre du dossier le permettent. Les validations de boutique soumises à un périmètre particulier et les opérations réservées à un écran spécialisé restent dans leur module d'origine. Aucun montant, salaire, dossier patient ou rapport d'incident n'est reproduit dans la boîte À traiter.

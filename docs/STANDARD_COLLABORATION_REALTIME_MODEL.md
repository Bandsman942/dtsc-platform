# Synchronisation et événements de collaboration

## Source actuelle

DTSC réutilise les événements persistés des groupes et appels, le centre de notifications, Web Push et une synchronisation client bornée. Aucune seconde infrastructure temps réel n’est introduite dans cette itération.

## Catalogue

Les événements fonctionnels couvrent notamment : création/mise à jour de groupe, ajout/retrait de membre, création/édition/suppression de message, réaction, lecture, présence, sonnerie, acceptation, refus, annulation, appel manqué, fin d’appel, publication d’annonce et commentaire.

## Autorisation

Le client ne s’abonne jamais par simple identifiant. Chaque récupération revérifie la session, le contexte et la participation. Les canaux ou endpoints d’événements ne retournent que les groupes autorisés.

## Reconnexion

Les messages utilisent une clé `clientMessageId` stable. Après reconnexion, le client recharge un curseur serveur, remplace son état optimiste et ne recrée pas le message. Les compteurs non lus sont recalculés depuis les lectures persistées.

## Ordre

L’ordre canonique utilise `createdAt` serveur et les curseurs d’identifiants. L’heure locale du navigateur n’est pas une autorité.

## Limitation documentée

La synchronisation de secours reste un polling visible et borné. Une migration future vers un transport push unique devra conserver les mêmes contrôles d’accès, curseurs et clés d’idempotence.

## Contacts acceptés (#1268)
Le client confirme la livraison après réception de la réponse et la lecture quand une bulle entrante devient visible dans l'onglet actif. `CollaborationMessageDelivery` distingue réception et lecture; `CollaborationGroupMessageRead` reste la preuve de lecture. Ni polling ni présence ne prouvent seuls la lecture. L'ancien comportement des groupes professionnels reste inchangé.

L'ACK utilise `POST /api/collaborators/groups/[id]/read?receipt=1` avec les listes `delivered` et/ou `read`. La lecture historique sans paramètre reste inchangée; les contacts globaux ne marquent pas tout l'historique lu à la fermeture. Ce choix conserve le budget de routes.

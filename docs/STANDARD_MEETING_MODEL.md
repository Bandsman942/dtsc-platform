# Modèle standard des réunions

## Autorité canonique

`EnterpriseMeeting` est la source de vérité pour la réunion entreprise. Elle conserve l'organisateur, les dates, le mode, le lieu, le lien d'appel, le département, les participants, le statut, le compte rendu courant et la révision.

## Participants et planification

Les participants sont persistés avec leur rôle et leur réponse. Ils doivent être membres actifs de l'organisation. La détection de conflit compare les réunions qui se chevauchent pour l'organisateur et les participants non déclinés.

Le Calendrier affiche une projection de la réunion par son identifiant canonique et ouvre `/enterprise-modules/MEETINGS?meeting={id}`.

## Ordre du jour

`EnterpriseMeetingAgendaItem` porte : titre, description, responsable, durée, position, statut, auteur et dates. Un élément lié à une action de suivi ne peut plus être supprimé sans traiter ce lien.

## Compte rendu

`EnterpriseMeetingMinutesVersion` conserve chaque version, les présents, les absents, l'auteur, l'état brouillon/publié et la date de publication. L'enregistrement actualise le champ `minutes` de la réunion pour compatibilité, sans supprimer les versions.

## Décisions et actions

Les décisions existantes de réunion sont persistées séparément. Une décision peut créer une véritable tâche par la route dédiée. Le panneau de coordination peut aussi lier une tâche existante avec `EnterpriseMeetingAction`.

Ainsi, une action de suivi référence toujours un `EnterpriseTask` réel ; elle n'est pas un texte isolé dans le compte rendu.

## Appels

Le lien d'appel reste géré par l'infrastructure Collaboration. La réunion ne crée ni salle, ni jeton, ni état d'appel parallèle.

## Accès et audit

L'organisateur ou le gestionnaire autorisé modifie l'ordre du jour, le compte rendu et les liens de tâches. Les participants autorisés consultent la réunion. Les actions sensibles produisent des événements opérationnels et des audits API.

## Limites

- La proposition automatique de créneau et la réservation de salle ne sont pas introduites.
- Les invitations externes et calendriers tiers nécessitent une intégration distincte.
- Le modèle permet de lier ou créer une tâche depuis une décision ; il ne génère pas automatiquement une tâche pour chaque ligne du compte rendu.

## Candidat #1270 — première tranche de confidentialité IA

Le lecteur `ERP_MEETINGS_READ` sélectionne uniquement la dernière version `PUBLISHED` datée pour les réunions visibles de l’organisation, dans le même instantané que la liste. Il ne lit plus le champ de compatibilité `EnterpriseMeeting.minutes` : un brouillon ou une ancienne réunion sans version publiée vérifiable renvoie un compte rendu indisponible (`null`) à l'IA. Aucune donnée historique n'est modifiée. Cette tranche ne change pas encore les vues ERP ni les groupes ; leur politique de publication doit être achevée dans #1270 avant merge.

## Candidat #1270 — convergence initiale

`EnterpriseMeeting.collaborationGroupId` est nullable pour les historiques. Le formulaire principal exige le choix du groupe ; la création et les invitations en attente sont transactionnelles. Un groupe existant doit être interne à l'organisation et géré par l'organisateur. L'accès depuis le registre du groupe requiert le membership du groupe et une invitation à la réunion ou son organisation. Le lien seul ne confère aucun accès média.

La réponse RSVP exige l'identité de session, une invitation personnelle, le statut SCHEDULED et la révision courante. Le compte rendu affiché en lecture générale est la dernière version PUBLISHED datée. Les brouillons sont accessibles dans la coordination aux gestionnaires autorisés ; ils ne remplacent plus le champ de compatibilité. Une présence n'est jamais déduite d'une simple invitation. Les créateurs API/IA historiques doivent encore être migrés avant certification.

## #1270 — point 2 candidat

Tous les créateurs ERP connus exigent désormais un groupe, y compris l'IA avec confirmation du nom du nouveau groupe. Le lien nullable préserve les historiques. Les nouvelles réunions liées requièrent une relation personnelle dans les vues principales ; l'adhésion au groupe n'est pas suffisante. Le même panneau de coordination est utilisé dans ERP et Collaboration, avec contrôle du groupe supplémentaire à chaque lecture/mutation depuis le groupe. Versions publiées canoniques, verrou de la réunion, replay de la dernière sauvegarde identique et notifications non redoublées. Le formulaire distingue localisation et type de conférence, les champs d'idempotence sont additifs. Aucun média ERP activé, autres projections et E2E à certifier.

## #1270 — point 3 candidat

Le composant MeetingInvitationActions mutualise les réponses RSVP ; MeetingLobbyPanel mutualise la salle d'attente. Les participants sont sélectionnables par recherche et rôle obligatoire/facultatif/observateur. Une reprogrammation matérielle réinitialise les réponses, la programmation est verrouillée après réservation. L'admission en salle d'attente n'est ni une présence ni une connexion LiveKit. Les tests COO historiques restent opposables et sont complétés par les contrats ERP et un E2E navigateur isolé.

## #1270 — point 7 candidat

SECRETARY accepté et membre actif du groupe : brouillon seulement si droit module d'écriture. COORGANIZER accepté et admis : modération de la salle déjà réservée avec droit de soumission. L'organisateur reste seul habilité à déléguer et publier les comptes rendus des réunions liées ; compatibilité manager des historiques non liés conservée. Export PDF/DOCX de la version publiée explicite, aucune exportation de brouillon. Préparation par ERP_MEETINGS_READ et calendrier interne selon ACL. Média et validation avancée restent ouverts.


### Notes personnelles (#1270 candidat)

Une note personnelle appartient exclusivement à son auteur autorisé pour une réunion de son organisation ; ce modèle ne remplace ni EnterpriseMeetingMinutesVersion ni les commentaires officiels. Révision individuelle, API sans cache, pas de projection IA/rapport/notification, pas de backfill. La suppression effective de la réunion entraîne la suppression de ses notes. Voir MEETINGS_COLLABORATION_1270.md.


### Replay durable des comptes rendus (#1270 candidat)

La clé optionnelle de sauvegarde UUID et la version de départ sont conservées dans la version canonique et liées à l'auteur et au tenant. Un retry strictement identique ne crée ni nouvelle version ni nouvelle notification, même après une rectification ; une collision de contenu est refusée. La clé ne sort pas dans les projections de coordination. Notes personnelles : transport coordination?privateNote=1, sans route supplémentaire, sans mélange avec le contenu officiel.


### Récurrence finie (#1270 candidat)

Une série matérialise 2–8 EnterpriseMeeting indépendantes dans une transaction, avec recurrenceSeriesId, recurrenceIndex, recurrenceCount et recurrenceTimezone. Groupe résolu une seule fois, aucun RSVP pré-accepté. Même heure civile du fuseau de l'entreprise, dates impossibles/ambiguës rejetées. Pas de scheduler, édition/annulation globale ou reconstruction historique. Contrôle des conflits initial uniquement, chaque occurrence reste modifiable selon ses droits et son état.


### Préparation privée #1270

EnterpriseMeetingDraft est un tampon privé de formulaire (un par auteur/tenant), pas une réunion métier ni une invitation. La publication via le service canonique valide le groupe et les participants, et consomme le brouillon par référence/révision sous le verrou membership dans la même transaction. Pas de projection dans le calendrier, groupe ou IA avant confirmation. Pas de migration d'historique.

## Règles depuis #1530

- `lib/enterprise/core-v2/meeting-rules.ts` dit où en est une réunion (`NOW`, `AHEAD`, `PAST`, `CANCELLED`) et ce que chacun peut y faire. L’écran et les routes lisent la même règle.
- Une réunion programmée est « en ce moment » entre son début et sa fin, même si personne ne l’a démarrée. Démarrée et jamais terminée, elle passe dans les réunions passées 12 heures après sa fin prévue.
- `GET /meetings?view=` : `upcoming`, `invitations` et `past` se complètent. Chaque réunion est à venir ou passée, jamais les deux, jamais aucune. Les jours d’un filtre sont ceux de l’entreprise.
- L’organisateur n’est pas son propre invité : ni réponse attendue, ni place dans les comptes.
- L’ordre du jour, le compte rendu et sa revue demandent le droit de participer (`canSubmit`) et d’être organisateur, secrétaire accepté ou responsable du module. Ils demandaient le droit d’écriture du module : un membre pouvait réunir ses collègues sans pouvoir écrire le compte rendu.
- Une tâche ou une demande née d’une décision garde le jour saisi, et prévient une seule fois la personne chargée, sans citer la décision. Une demande peut partir tout de suite ; elle reste un brouillon sinon.

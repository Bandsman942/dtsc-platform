# DTSC Meetings & Collaboration 2.0 — #1270

Statut : DRAFT, non livrable. Baseline main 335d20b3c9d0d29bbc026957512b711b0546f71a (1.28.3). Le contrat complet, critères des huit lots et 21 parcours OWNER_E2E sont maintenus dans l’[Issue #1270](https://github.com/Bandsman942/dtsc-platform/issues/1270).

## Première tranche : protection de la lecture IA (L6/L7/L8)

- ERP_MEETINGS_READ ne lit plus le champ EnterpriseMeeting.minutes, potentiellement brouillon.
- Recherche de la dernière version publiée et datée, limitée aux réunions visibles et à l'organisation active ; les versions et la liste proviennent du même instantané RepeatableRead.
- Aucune version publiée vérifiable : minutes = null ; pas d'invention d'un statut pour les historiques, aucun backfill.
- QA statique étendue dans qa-hotfix-556-enterprise-ai-erp-read.mjs. Aucun test local complet : environnement sans pnpm et checkout GitHub impossible. CI, PostgreSQL et OWNER_E2E NOT_EXECUTED.
- Aucune modification UI, API de mutation, migration, fournisseur, entitlement, version de release ou production. L'édition officielle et ses droits spécifiques restent à implémenter.

## Séquence restante

L1 convergence/tenant/groupe ; L2 programmation et RSVP ; L3 appels programmés ; L4 Design 2.0 intermodules ; L5 workspace et présences ; L6 publication et suivi ERP ; L7 assistance IA ; L8 sécurité, administration, reporting et certification. Les contrôles de sécurité sont intégrés dès chaque tranche.

## Contrat de preuve

Cas DB obligatoires pour cette tranche : réunion avec uniquement brouillon, réunion avec publication v1 et brouillon v2 (v1 seule retournée), publication v3, historique sans version, autre tenant, utilisateur non invité sans canSeeAll, liste vide. Contrôler que la lecture IA est bornée, ne restitue aucun ID technique ajouté et ne modifie aucune donnée. Compléter ensuite tests du groupe, de toutes les routes de jetons et des projections UI/export, avec révoqués et non-invités. Pas de test affaibli.

D2-01..06 : aucune surface UI ou export modifiée dans cette tranche. D2-07 : matrice de preuves requise ; QA et documentation mises à jour. Les lots UI appliqueront les primitives DTSC, responsive 320..1440, zoom 200%, FR/EN, clair/sombre, clavier et toasts.

Rollback : revert de la tranche via PR traçable ; aucune migration. La réintroduction du champ de compatibilité dans une lecture IA serait un risque de confidentialité à traiter avant rollback. Aucune fusion sans validation propriétaire finale. Production depuis main uniquement.

## Tranche 2A — convergence backend (candidat 1.29.0)

- Correction du bump MINOR après refus SemVer de la CI initiale. Aucun tag/release.
- Lien optionnel en base pour préserver l'historique ; groupe existant de même organisation géré par l'acteur ou groupe privé créé transactionnellement avec invitations PENDING. Contrôle des participants ; aucun ajout sans consentement. Le champ sera obligatoire pour tous les chemins après migration des appelants, notamment IA. Aucun backfill ni appel média ni publication de message à ce stade.
- Réponses RSVP individuelles avec garde de révision, statut et identité, audit et deep links. UI et contrôles complémentaires à intégrer dans la tranche 2B.
- Tests non exécutés à ce stade, pas de merge ou déploiement.

## Tranche 2B — interface et présence

Formulaire de programmation principal : choix obligatoire d’un groupe existant ou nouveau, recherche bornée et autorisée, sélection FR/EN, prévention de soumission pendant chargement/enregistrement. RSVP sur la fiche ERP pour le participant lui-même. Saisie de présence explicite présent/absent/non renseigné ; aucune présence par défaut. Pas encore de refonte complète, d’onglet côté Collaboration, de média ou de workspace d’appel. Toutes les preuves navigateur restent à obtenir.

## Tranche 2C — lectures intermodules

Liste des réunions et versions publiées dans les informations du groupe, paginée, chargée seulement à l'ouverture du panneau et limitée aux organisateurs/invités membres du groupe. Navigation vers la réunion canonique et retour au groupe ; pas de copie du texte du compte rendu dans la conversation. Projections ERP et coordination filtrent les brouillons, le champ de compatibilité ne reçoit plus les nouveaux brouillons. Tests DB et navigateur non exécutés ; il reste à contrôler les autres lectures, les droits spécifiques et les changements d'audience. Pas d'appel LiveKit ERP programmé à ce stade.

## Tranche 2D — fondation appels et suivi

Protection de la transition de connexion existante contre la réactivation d'un appel terminé entre lecture et mutation ; token seulement après revendication réussie. Contrat de QA renforcé, aucune nouvelle salle ERP ni mode audio/vidéo de programmation exposé. Préparation de L3 sans attribuer un état terminé.

### État d'avancement indicatif (code candidat, non certifié)
L1 45%, L2 25%, L3 5%, L4 25%, L5 10%, L6 25%, L7 10%, L8 15%. Pondération issue #1270 : 22% environ du développement, 0 lot certifié sur 8. Ce score est une estimation de couverture fonctionnelle et non une preuve. CI, tests DB et OWNER_E2E restent opposables. Objectif intermédiaire 50% non atteint. Toutes les fonctionnalités restantes restent dans la même PR.

## Tranche 3 — groupe obligatoire, programmation intermodules et salles natives (non routées)

- Les créations ERP API et IA exigent un groupe ; action IA confirmée affiche explicitement le nom du nouveau groupe privé et le crée dans la transaction métier après contrôle des droits et de l'abonnement. Fixtures #1252 adaptées avec rollback et replay de groupe.
- Programmation depuis les informations du groupe, sélection préremplie vérifiée côté serveur, conversion des dates locales en ISO avec offset implicite du navigateur. Consultation du compte rendu canonique publié directement dans le panneau du groupe (requête autorisée, pas de copie).
- Mode de conférence séparé de la localisation : externe, DTSC_AUDIO ou DTSC_VIDEO. Migration additive ; association ERP distincte de COO dans CollaborationGroupCall, unique par occurrence. Routes génériques et flux de groupe n'exposent pas ces appels privés. Réservation interne de salle après contrôle entreprise, groupe, invitation, abonnement, module, fenêtre horaire et organisateur ; verrou PostgreSQL et contrainte unique. Aucun token ni appel effectivement ouvert dans cette tranche. La connexion reste désactivée jusqu'à révocation média, cycle de vie et UI certifiés.
- Nouveau test PostgreSQL de réservation et isolation, contrôles historiques renforcés. Tous les résultats doivent être liés au SHA exact. Aucun déploiement.

## Point de contrôle 2 — 11 décembre 2026

Cette section remplace les estimations et limites des tranches antérieures lorsqu'elles ont évolué. Candidat 1.29.0, PR draft #1271, production inchangée.

- Groupe obligatoire dans les créateurs ERP/API et IA connus ; le nom du nouveau groupe IA fait partie de la confirmation. Création atomique avec clé de requête optionnelle pour les clients historiques, liaison au contenu exact, verrou du membre et contrainte unique, replay sans nouvelles invitations. Création depuis Collaboration et retour au groupe. Historiques conservés sans backfill ; changement de groupe, intégrité référentielle complète et parcours d'invitation avancés restent ouverts.
- Programmation : mode physique/externe/audio/vidéo/hybride, contrôle des dates et lien externe, conversion ISO depuis le fuseau du navigateur, RSVP, filtres invitations et réunions en cours, indicateurs serveur. Récurrence, assistant de disponibilité multi-agendas, fuseau sélectionnable et brouillons restent ouverts.
- Appels : identifiant ERP distinct et unique, contrôle entreprise/groupe/invitation/abonnement/module/fenêtre/hôte, réservation atomique de salle interne. Aucun jeton ERP émis ni route média activée. Les lectures/commandes historiques de collaboration excluent les salles ERP. Cycle de vie média, révocation réelle et interface LiveKit restent bloquants avant activation.
- Coordination ERP et groupe réutilisent le même panneau et les mêmes versions. Lecture directe du texte publié, rédaction depuis le groupe pour utilisateurs autorisés, contrôle du groupe sur chaque requête, mise à jour des versions et de la fiche ERP après mutation. Verrou et déduplication de la dernière sauvegarde identique, notifications non répétées sur replay ; pas de garantie de replay durable des publications après d'autres versions, ni de Workflow Engine, secrétaire dédié, exports premium ou documents de réunion à ce stade.
- Confidentialité : les principales lectures, mutations ERP, calendrier, commentaires et choix documentaires passent par la visibilité personnelle des réunions liées. Conflits et choix de tâches filtrés ; les autres projections indirectes (approbations/workflows/rapports/exports) et révocations doivent être auditées avant livraison. Présence manuelle, pas de présence fictive ; aucun intervalle de présence média encore certifié.
- QA : fixture PostgreSQL réelle ajoutée au workflow Quality pour les réservations concurrentes, accès, replay de création et publication. Le HEAD antérieur 87c4ecb a validé Delivery Governance, Migration et Quality (run 48778780237), mais son navigateur authentifié a été annulé. Ce résultat ne certifie pas les nouveaux commits ; CI et E2E à obtenir sur le dernier SHA.

### Progression indicative pondérée

| Lot | Poids | Couverture estimée | Reste notable |
|---|---:|---:|---|
| L1 | 15 | 80% | réaffectation, relations et invitation avancée |
| L2 | 15 | 50% | récurrence, disponibilité, fuseaux, brouillons |
| L3 | 15 | 30% | connexion média effective, révocation et modération |
| L4 | 15 | 55% | refonte intégrale, calendrier, responsive et recette |
| L5 | 10 | 20% | workspace persistant d'appel, présence technique |
| L6 | 15 | 65% | secrétaire, workflow, exports, suivi complet |
| L7 | 5 | 25% | assistance contextuelle, propositions d'actions et sources |
| L8 | 10 | 45% | audit transversal, administration, certification |

Estimation de code candidat : 49,75%, proche de l'objectif de 50%. Aucun lot intégralement certifié. Les pondérations ne constituent pas une mesure instrumentée ni une preuve E2E. Pas de fusion, pas de déploiement. Aucun contournement des gates.

## Point de contrôle 3 — salle d'attente et tests historiques

- Admission persistée séparément de la présence média. Hôte ouvre explicitement dans la fenêtre horaire, invités éligibles demandent l'accès ; hôte admet/refuse, refus RSVP ferme l'admission, annulation/fin/archive clôturent la réservation et les demandes. Les modifications sont bloquées après réservation pour éviter une salle obsolète. Aucun jeton ERP ni appel média effectif. L'interface d'attente partagée utilise une actualisation manuelle bornée par le rate limit, sans polling agressif.
- RSVP partagé ERP/groupe et choix des rôles existants obligatoire/facultatif/observateur avec recherche. Une modification matérielle de programmation impose une nouvelle réponse. Les rôles ne délèguent pas de droits de modération.
- Contrats historiques de coordination et Collaboration actualisés pour les nouveaux composants partagés, tout en conservant les protections COO. La QA PostgreSQL étendue couvre concurrence, accès, lobby et invalidation RSVP ; recette navigateur isolée dédiée ajoutée au workflow sans désactiver les anciennes recettes.
- CI du précédent HEAD 26ff735 : 16 workflows réussis, Quality/Migration et navigateur authentifié inclus (run 48782864615). Les nouvelles preuves restent à établir au HEAD courant ; aucun OWNER_E2E ni test média LiveKit déclaré réussi.

Estimation pondérée de couverture du code candidat (non certifiée) : L1 80%, L2 60%, L3 45%, L4 65%, L5 35%, L6 65%, L7 25%, L8 55%, soit **57,50%**. Aucun lot complet certifié. Les principaux blocages restent le média effectif, la révocation côté fournisseur, la présence réelle, le calendrier avancé, les rôles de coordination, les workflows et l'IA.

## Point de contrôle 4 — préparation et contrôle de créneau

Le HEAD edbd8d7 corrige les trois erreurs TypeScript i18n ; 15 workflows réussis, Delivery Governance/Quality/Migration réussis et navigateur authentifié encore en cours lors de la vérification (48793440245). Nouvelle tranche : contrôle avant programmation des conflits ERP visibles avec bornes, appartenance à l'entreprise, filtre ACL et réponse sans titre ni identifiant de réunion. Aucune disponibilité certaine déduite de l'absence de conflit ; autres calendriers et absences restent à intégrer. Test local explicite des périphériques microphone/caméra dans le lobby partagé ; aucun média transmis ni token, arrêt des pistes à l'arrêt et au démontage. QA historique renforcée et fixture PostgreSQL étendue (conflit visible, confidentialité, borne adjacente, tiers non membre). Tests sur nouveau SHA non encore certifiés.

Estimation de couverture code : L1 80%, L2 65%, L3 50%, L4 67%, L5 40%, L6 65%, L7 25%, L8 57% = 60,00% pondéré. Aucun lot intégralement certifié. Réunion média effective toujours bloquée. Aucun merge ni déploiement.

### Correction CI point 4
Run 48796717256 : 15 workflows réussis, Quality et Migration bloqués par le même faux positif du détecteur historique i18n (opérateur fléché `=>` dans deux attributs onChange des dates). Le contrôle est corrigé sans relever les seuils, avec quatre cas de régression positifs/négatifs ; handlers nommés dans le formulaire. Le reste des tests précédents ne certifie pas le nouveau HEAD.

## Point de contrôle 5 — versions et convergence CI

Le détecteur historique i18n est corrigé pour les opérateurs fléchés JSX ; quatre cas de régression exécutés avec succès lors de la préparation du correctif. Les seuils et la baseline sont inchangés. L'éditeur partagé des comptes rendus affiche les versions autorisées, refuse les modifications obsolètes via expectedVersion sous verrou transactionnel et conserve le texte local en cas de conflit. Le numéro de base de l'éditeur est celui effectivement enregistré et non celui d'une éventuelle publication concurrente. Rechargement explicite avec avertissement de remplacement du texte. Le chargeur de coordination applique aussi la visibilité de réunion. QA PostgreSQL étendue pour le conflit de version et assertions historiques adaptées. Certification CI sur le nouveau SHA en attente. Estimation de couverture de code (non certifiée) : L1 80%, L2 65%, L3 50%, L4 70%, L5 42%, L6 75%, L7 25%, L8 60% = 62.45% pondéré. Aucun média natif activé ni déploiement.

## Point de contrôle 6 — réaffectation et robustesse des tests

Le run 48801389221 a validé Migration et Delivery governance ; Regression QA échoue dans le scénario historique #1259, dont la note v1.27.2 sort du contexte borné après enrichissement du changelog. Le scénario utilise désormais la note historique réellement archivée dans une fixture de lecture isolée et conserve une vérification distincte du vrai changelog, des limites, du statut runtime et de l'absence d'injection. Aucune preuve historique modifiée. Réaffectation explicite d'une réunion programmée par l'organisateur avant réservation, vers un groupe géré ou nouveau groupe privé ; anciens groupes conservés, réinitialisation RSVP et audit. QA PostgreSQL étendue ; aucun média activé, CI finale non certifiée. Estimation code L1 90%, L2 67%, L3 50%, L4 72%, L5 42%, L6 75%, L7 25%, L8 62% = 64.75% pondéré.

## Point de contrôle 7 — délégation, exports et préparation intermodules

- Référence antérieure 85a27c4 : 15/16 workflows réussis, Quality gates, Migration, Regression QA et navigateur authentifié #1270 réussis (48803948380). Shop 2 behavioral gates (48803948241) échoue sur ECONNRESET dans la recette Finance indépendante ; cause à confirmer, aucune neutralisation du test.
- Rôles SECRETARY et COORGANIZER dans le référentiel canonique des participants et les formulaires FR/EN. Seul l'organisateur délègue ces rôles ; le secrétaire accepté, membre actif du groupe et disposant du droit d'écriture peut rédiger un brouillon mais pas publier ni gérer les tâches. Pour les réunions liées, la publication reste réservée à l'organisateur ; la gestion historique des réunions non liées est préservée. Contrôle renouvelé dans le service transactionnel et à la lecture des brouillons.
- Coorganisateur accepté et admis, avec droit de soumission, peut modérer la salle existante, jamais s'admettre lui-même ni ouvrir une nouvelle salle. Admission toujours distincte de présence. Aucun média activé.
- Exports Word et PDF des versions publiées immuables via la route de coordination et les composants partagés. Contrôles d'accès ERP/groupe, version publiée et date, cache privé interdit, réutilisation des générateurs existants, texte Word littéral et métadonnées de publication. Le PDF existant est limité à son jeu de caractères pris en charge : refus explicite plutôt que substitution, repli Word. Logo et mise en page premium spécifique à la réunion restent à compléter.
- ERP_MEETINGS_READ fournit les prochaines réunions visibles avec ordre du jour structuré borné et agrégats RSVP, en plus des réunions historiques et comptes rendus publiés. Aucune modification IA automatique, ni lecture des brouillons. L'assistant de créneaux intègre les événements visibles du calendrier interne selon abonnement et ACL existants, sans titres ni motifs d'absence ; les horaires déclarés et absences RH hors calendrier ne sont pas inclus.
- QA historique renforcée, fixture PostgreSQL délégations et révocation, recette HTTP navigateur étendue aux signatures de fichiers, version publiée vs brouillon et accès refusé. Les nouveaux SHA doivent être certifiés ; aucune preuve OWNER_E2E.

Couverture fonctionnelle indicative : L1 90%, L2 77%, L3 55%, L4 77%, L5 45%, L6 85%, L7 45%, L8 67% = **71.05%** pondéré. Objectif final 100%, aucune prétention de certification globale. Blocages : média LiveKit effectif et révocation fournisseur, hôte persistant, présence réelle, récurrence/fuseau et absences, workflow de validation, IA et suivi des actions avancés. Pas de fusion ni déploiement.


## Point de contrôle 8 — file d'attente et reprise explicite

Le HEAD f1633be3 corrige le lint de la projection IA des réunions futures sans exposer les identifiants ni les participants. La CI du HEAD 88e1334 avait réussi les migrations, la QA Meetings PostgreSQL, TypeScript et Regression QA mais échoué au lint ; le build et le navigateur étaient donc non exécutés. Nouvelle tranche : la liste bornée de modération sélectionne exclusivement les demandes WAITING, avec tri stable, pour éviter que les admissions historiques ne masquent les nouvelles demandes. Une admission CLOSED redevient demandable explicitement après rétablissement de l'éligibilité ; DENIED reste refusée. Assertions PostgreSQL ajoutées sur la file, la non-réouverture d'un refus et le cycle RSVP refusé/réaccepté. Aucun jeton ni média activé, aucune migration, aucun changement d'autorisation. D2-01/02 : réutilisation du bouton et du libellé existants ; D2-03 à 06 non concernés. D2-07 : preuves CI du nouveau SHA requises, tests locaux NOT_EXECUTED ; E2E propriétaire reste obligatoire. Pas de fusion ni déploiement.


## Point de contrôle 9 — notifications et audit de publication

Les notifications de création, mise à jour, annulation et publication des réunions sont désormais persistées dans la transaction métier avec leurs événements Push canoniques, et non après le commit dans les routes. La clé déterministe distingue tenant, réunion, événement, révision/version et destinataire. Les destinataires sont les invités actuels dont le compte et l'adhésion à l'organisation sont actifs (y compris les invitations au nouveau groupe encore en attente) ; l'appartenance au groupe seule ne donne aucune notification. Texte neutre FR/EN selon la locale du destinataire, lien précis canonique, sans titre métier, ordre du jour, lieu ou contenu des minutes. Les brouillons ne déclenchent aucun envoi. Téléchargements des versions publiées : ajout d'une trace AuditLog sans contenu. La révocation après création du message ne retire pas les notifications anciennes ; leur lien reste soumis à l'ACL et le texte est neutre. Les anciennes notifications ne sont pas réécrites. QA PostgreSQL étendue aux destinataires, replay concurrent, outbox et absence de notification de brouillon ; assertions historiques adaptées à la transaction canonique, sans désactivation. D2-05/06 : lien métier et audit des exports ; D2-07 : certification CI requise, tests locaux NOT_EXECUTED. Aucun changement Prisma, secret, média ou production.


## Point de contrôle 10 — indisponibilités déclarées dans la programmation

L'assistant de créneaux consulte désormais les plages d'indisponibilité explicites du calendrier des entreprises clientes, en plus des réunions et événements visibles. L'ACL existante des disponibilités est appliquée séparément de celle des événements ; la projection ne sélectionne ni motif, ni titre, ni commentaire. Les dates civiles sont interprétées dans le fuseau de l'entreprise, avec bornes de récurrence et intervalles quotidiens, hebdomadaires et mensuels ancrés, comparaison semi-ouverte et maximum sept jours. Fuseau invalide ou changement d'offset : vérification déclarée indisponible, sans fausse confirmation. Les disponibilités positives, jours non renseignés, absences RH hors calendrier et horaires DTSC internes ne sont pas déduits. UI FR/EN distingue la vérification effectuée de son indisponibilité ; aucun créneau n'est déclaré libre sur la seule absence de conflit. Tests PostgreSQL ACL, tests de calcul fuseau/récurrence/bornes/DST et QA statique renforcés. Aucun changement de schéma ou fournisseur. D2-07 : CI et recette propriétaire restent requises ; pas de fusion ou déploiement.


## Point de contrôle 11 — notes personnelles et retrait du lobby

Un modèle additif EnterpriseMeetingPrivateNote conserve une seule note privée par réunion/organisation/auteur, avec garde de révision et cascade à la suppression réelle de la réunion. API dédiée sans cache, contrôle de contexte, adhésion active, droit de lecture MEETINGS, relation personnelle et groupe actif si lié ; même un administrateur ou organisateur ne peut lire les notes d'un autre. Les notes ne sont ni comptes rendus ni commentaires, ni données d'assistant IA, ni exportées ni notifiées. L'UI partagée ERP/groupe charge sur ouverture explicite ; masquer efface la saisie locale non sauvegardée, recharger après conflit est explicite. Réunion annulée : lecture seule ; archive : accès refusé. Aucun stockage navigateur persistant. Les notes historiques ne sont pas backfillées. Ajout du retrait idempotent d'une demande WAITING de lobby, distinct d'un départ média ; l'hôte ne peut retirer sa demande, une admission/refus déjà décidé n'est pas écrasé. Tests DB concurrence, ACL et isolation, test navigateur HTTP et QA statique ajoutés. Migration additive et CI du SHA requises. Aucune activation LiveKit ni présence synthétique. #1270 reste non livrable sans OWNER_E2E.


## Point de contrôle 12 — suivi des tâches et IA autorisée

La projection partagée des tâches liées filtre systématiquement le module Tâches et la visibilité de chaque tâche dans le tenant. Les liens non autorisés ou archivés ne sont plus retournés par le panneau de coordination ; statut réel, échéance et clôture restent issus de la tâche canonique, sans copie métier. Ajout/retrait vérifient également les droits Tâches dans la transaction. Le nouvel événement de liaison ne contient plus le titre confidentiel de la tâche (aucune réécriture de l'historique). ERP_MEETINGS_READ ajoute un maximum de huit tâches liées autorisées par réunion, sans ID technique, avec indicateurs d'accès et de troncature ; lecture seule, aucun brouillon ni note personnelle. Le plafond global est 300 liens, 35 réunions ; un résultat partiel ne prouve pas l'absence de suivi. Tests DB pour tâche assignée, absence de module, visibilité globale et tenant différent ; contrats statiques renforcés. UI FR/EN, statut et échéance, sans identifiant brut. Pas de migration, média ni fournisseur supplémentaire. CI du SHA et OWNER_E2E requis.


## Point de contrôle 13 — budget de routes et replay durable des comptes rendus

CI 21cf4b07 : 15/16 workflows réussis ; Quality gates 48828376491 échoue après build réussi sur ROUTES-01 (39 routes consolidées, seuil 40). La route dédiée privée introduite au point 11 est retirée au profit de coordination?privateNote=1, avec le même handler déplacé dans lib, mêmes contrôles de session/origine/ACL/cache/rate limit/audit ; combinaison export et note rejetée. Le seuil et les gates ne changent pas. Aucun endpoint déjà livré n'est retiré (branche candidate seulement). QA navigateur adaptée sans retirer les assertions d'isolation.

Les sauvegardes/publications avec clé UUID et version de départ enregistrent la clé dans la version canonique, unique par tenant/réunion/auteur. Sous verrou de réunion et contrôle de droits, un retry identique récupère la version d'origine même après une rectification ; une réutilisation pour un contenu différent est refusée. Les anciennes requêtes sans clé gardent leur comportement compatible. Aucun backfill ; migration additive. Clé conservée en mémoire du formulaire pour retry du même payload ; pas de stockage navigateur persistant. Métadonnées de replay exclues des réponses de coordination. QA DB de concurrence, replay tardif et collision ajoutée. Certifier migration, budget de routes, build et navigateur sur le nouveau SHA. Aucun média activé.


## Point de contrôle 14 — contrôles fournisseur et autorité transactionnelle

Contrôle serveur LiveKit Cloud borné à la salle : RemoveParticipant (cutoff de révocation en secondes) et DeleteRoom, JWT administratif 60 secondes sans roomJoin, HTTPS d'origine autorisée, aucun redirect, timeout et échec explicite y compris 404. Tests transport synthétique et grants, aucune requête réelle. Cette brique n'est pas branchée sur un endpoint d'émission et ne certifie ni la révocation effective ni la fin média ; il reste la file durable de révocation, la réconciliation et les preuves fournisseur. Les sources sont https://docs.livekit.io/reference/other/roomservice-api/ et https://docs.livekit.io/frontends/reference/tokens-grants/.

Réunions liées : seul l'organisateur encore autorisé peut modifier, changer l'état, consigner une décision ou générer une tâche ; garde dans transaction et routes, conservation du comportement legacy non lié. Les réponses RSVP restent issues du participant (création INVITED, mise à jour conserve la réponse réelle sauf changement matériel). La décision est bloquée avant démarrage et après annulation. Le lien de suivi de la tâche générée est créé dans la même transaction métier ; notification neutre idempotente. Tests DB de droits, réponse falsifiée, état et génération atomique. Aucune migration supplémentaire, aucune activation média. Les opérations Workflow existantes sur réunion liée doivent respecter l'autorité de l'organisateur ; recette dédiée encore nécessaire. CI/OWNER_E2E requis.

Complément point 14 : l'interface ne propose plus d'action de décision à un invité d'une réunion liée ; la file d'attente masque les invitations retirées ou appartenances devenues inactives. Fixture de notifications actualisée : deux mutations distinctes produisent deux notifications neutres, toutes deux adressées au seul invité autorisé. La recette reste à exécuter sur le SHA corrigé.


## Point de contrôle 15 — IA contextuelle explicite et modèles de compte rendu

Le HEAD e2af1947 a 16/16 workflows réussis, Quality gates 48833538224 et recette navigateur authentifiée #1270 réussies ; cette preuve ne certifie pas les appels média, encore désactivés. ERP_MEETINGS_READ accepte une recherche littérale sur titre dans le registre autorisé, indépendamment de la période glissante. Si plusieurs correspondances, liste bornée sans lecture des commentaires ; une seule correspondance permet une projection agenda/décisions/dernière version publiée et, uniquement sur demande explicite, huit commentaires opérationnels INTERNAL non supprimés de cette réunion. Aucun chat général du groupe, brouillon ou note privée ; titres, dates et liens sources canoniques, données non fiables traitées comme données. Les tâches liées restent soumises à leur module et ACL. Aucune mutation IA, validation humaine des suggestions. Test DB isolation, non-invité, commentaires supprimés/privés, recherche littérale et exclusion des brouillons.

Trois modèles FR/EN (standard, décisions, suivi) insèrent des rubriques en texte dans l'éditeur canonique, agenda autorisé pour le modèle standard, sans écraser le contenu, sans inventer de décision ou de présence. Limite 40000 caractères, compteur, droits existants. Ce n'est pas encore un éditeur riche. Pas de migration ni route supplémentaire. CI sur nouveau SHA requise. Média/révocation durable et présence non certifiés, pas de merge/déploiement.


## Point 16 — récurrence finie en heure civile

Séries de 2 à 8 occurrences, cadence quotidienne/hebdomadaire/mensuelle avec intervalle 1–4, maximum 200 invitations par transaction, fuseau IANA de l'entreprise lu côté serveur. Conversion civile exacte ; les heures inexistantes/répétées (DST), dates mensuelles impossibles et chevauchements internes sont refusés intégralement plutôt que décalés. Création atomique du groupe une seule fois, réunions canoniques indépendantes (RSVP, salles, compte rendu, annulation par occurrence), métadonnées de série additives et contrainte d'unicité. Clé de création de série scoped tenant/auteur, retry concurrent identique, collision refusée. Aucun ajout silencieux de membres ; les invités du nouveau groupe restent en attente d'adhésion. Pas de scheduler ni modification globale de série ; l'assistant de conflits existant ne vérifie que le créneau initial, mention explicite à l'UI. Tests DST, concurrence, invitations et collision. Documentation et locales mises à jour. Nouvelle migration à certifier ; aucune activation média.


## Point 17 — contrat média et révocation durable (candidat)

Preuve HEAD 001420bc : 16/16 workflows réussis, migration, build, budget routes et navigateur authentifié #1270 OK (récurrence et IA codées, navigateur lobby sans média réel). Ajout d'un registre durable de grants par tenant/réunion/identité, indépendant de la suppression d'un groupe, sans jeton ni présence. Service interne de préparation : ACL et fenêtre canonique sous verrou, ADMITTED obligatoire, LiveKit Cloud seulement, TTL initial ≤120 s et borné à la fin, aucun grant admin, pas de réémission après révocation. Aucune route publique d'émission, même en test. Refus de RSVP, annulation/fin/archive et commande de révocation du lobby mettent en file la révocation dans la transaction. Worker borné, lease/CAS, revalidation de l'accès et des droits, refus de confondre 404/échec et confirmation, retries après incident. Cutoff frais à chaque tentative (LiveKit impose +/-60 s et révocation 10 minutes ; voir documentation officielle). Worker accessible uniquement sur le transport interne workflows?meetingMedia=1 avec secret et activation distincts, non planifié pour l'instant. QA synthétique du JWT, panne fournisseur, récupération concurrente sans requête réseau, aucun compte de présence. Pas de garantie de révocation immédiate, de fermeture globale fournisseur, de webhook ou d'activation média ; ces éléments restent bloquants pour la recette réelle. Aucun secret ou réglage de production modifié.


## Point 18 — faits de présence authentifiés (candidat)

Ingress webhook LiveKit conditionnel sur le transport interne existant (?meetingMediaWebhook=1), POST seulement, MIME contrôlé, limite 256 Kio, HMAC HS256 constant-time, issuer/expiration/nbf et SHA256 sur le corps brut. Clé de signature dédiée distincte des clés média ; activation explicitement désactivée par défaut. Sélection du tenant via le registre de grants, pas de métadonnées arbitraires, stockage minimal event ID/room SID/participant SID/horaire/identité ; aucun payload ni jeton. Déduplication et faits tardifs acceptés dans la fenêtre bornée, réapparition post-révocation remet le retrait en file. Le rapport joint les faits par session de fournisseur et déduit uniquement des intervalles observés fermés ; fusion des chevauchements, fin manquante signalée, pas de fin inventée depuis la programmation ou room_finished. Projection hôte / propre identité invitée sur les deux surfaces de coordination ERP et groupe, sans export HR ou paie. Tests synthétiques signature, altération, expiration, désordre, répétition, isolation et intervalle manquant. Réception réelle non configurée et média non activé ; encore à vérifier sur LiveKit, y compris pertes de webhook, clôture fournisseur et navigateur.


## Point 19 — raccordement média de recette et host persistant

MEDIA_JOIN / MEDIA_CHECK sur la route actions existante, réservés à une organisation de recette explicitement configurée hors production, avec worker et webhook activés et clés distinctes. Aucun réglage réel n'est modifié. Jeton borné et sans privilège admin, sources audio limitées au micro, contrôle de droit périodique sans réémission. Host authentifié unique : appel ERP en mémoire, minimisation/navigation sans transfert de salle, vidéo via VideoConference, audio/micro, départ individuel distinct de la fin de réunion, blocage de double appel classique dans le même onglet, fermeture en cas de perte de droit, erreur ou heure de fin. Modération des admissions visible. Correction RoomService : DeleteRoom requiert roomCreate et non roomAdmin (documentation officielle). Tests du gate production/tenant, permissions, navigateur en mode désactivé (aucun grant). Connexion Cloud réelle, fermeture globale durable, cadence worker, changement de contexte et reconnexion réelle non certifiés ; recette de production toujours interdite. Aucun déploiement.


## Point 20 — fermeture globale durable du média

Registre EnterpriseMeetingMediaRoom créé avec le premier grant, indépendant des cascades de groupe. Fin/annulation/archive enqueue la clôture ; échéance traitée par le worker sans déclarer la réunion métier complétée. Sous verrou canonique, arrêt du call local, clôture du lobby et révocation de chaque grant ; le worker ne tente DeleteRoom qu'après confirmation des retraits individuels. Si DeleteRoom échoue, ListRooms filtré sur le nom exact doit attester l'absence, jamais un 404 seul. Lease/CAS et retries, erreurs conservées, aucune requête réseau dans QA. Tests de concurrence et de panne, migration additive. UI de modération exclut le bouton de retrait de l'organisateur. Aucun changement de configuration réelle ni activation production. La recette fournisseur et le déclenchement régulier du worker restent requis.


## Point 21 — correction CI et rappels transactionnels

Les workflows du HEAD 74ce7821 échouaient dans qa-standard-work-coordination-checks sur un contrat historique littéral mediaEnabled: false. Remplacement par le contrat de gate de recette exact, avec preuve explicite d'interdiction en production, tenant, worker/webhook, absence d'émission lobby ; aucun test supprimé. Rappels facultatifs 15/30/60 min ou 24 h, défaut aucun, modèle canonique EnterpriseWorkReminder et notification/outbox existantes. Synchronisation transactionnelle création/récurrence/édition/RSVP/état, annulation des rappels devenus obsolètes, absence de renvoi SENT. Worker borné avec verrou de réunion, revalidation droits/tenant/état et date, notification neutre FR/EN idempotente dans la même transaction, sans backfill historique ni envoi tardif après début. Transport interne ?meetingReminders=1 avec secret et activation distincts, planification réelle non activée. Migration additive et QA concurrence/replanification/annulation. Production média reste interdite et aucune configuration modifiée.

Complément point 21 : configuration cron des rappels chaque minute dans vercel.json, inactive tant que MEETING_REMINDER_WORKER_ENABLED et MEETING_REMINDER_CRON_ENABLED ne sont pas vrais. Secret partagé accepté seulement pour GET explicitement activé, secret manuel distinct. Aucun réglage Vercel réellement modifié ; politique main-only inchangée. Le worker média reste confiné au tenant de recette hors production, avec cadence à fournir par l'environnement isolé et contrôle de salle anticipé. Une réponse RSVP tardive ne supprime plus les rappels dus valides, ni ne crée de rappel en retard. Aucun contournement de CI.

Correction du QA point 21 : le run 48855735925 (job 150232994712) s'arrêtait au parsing sur une déclaration `moved` déjà existante. Renommage local `movedReminder` sans changement d'assertions. Vérification syntaxique ECMAScript de la fixture (imports retirés pour parsing uniquement) réussie ; exécution PostgreSQL et CI du nouveau SHA requises.


## Point 22 — programmation rapide et duplication

Correction du diagnostic TypeScript du gate ERP 48856349603 : valeurs de rappel typées littéralement, pas de cast permissif. Le QA Meetings du SHA 35cb28b1 a réussi avant type-check. Formulaire de programmation rapide : créneau d'une heure à partir de maintenant, confirmation obligatoire. Duplication depuis le registre par l'organisateur avec droit de création : titre/agenda/mode/lieu/département/rappel seulement, choix de groupe revérifié, dates et invités à choisir, lien externe non copié, aucun RSVP, compte rendu, décision, présence ou ID média réutilisé. Aucun objet créé avant confirmation. Les brouillons persistants et l'activation média restent distincts et ouverts. CI requise.


Complément point 22 : demande de suivi issue d'une décision, route existante ?kind=request, validation stricte, autorité de l'organisateur et droits MEETINGS/INTERNAL_REQUESTS revérifiés sous verrou canonique. État IN_PROGRESS/COMPLETED seulement. Source canonique et brouillon, concurrence/doublon refusé 409 sur cette voie. Formulaire ERP existant ; soumission et approbation demeurent dans le module Demandes/Validations. Aucun envoi au groupe ou approbation automatique. Tests de droits et concurrence, syntaxe fixture vérifiée uniquement. Le suivi et le workflow spécifique de validation des comptes rendus restent ouverts. Pas de migration, ni activation média.


## Point 23 — brouillon privé persistant et consommation atomique

Un brouillon de préparation par auteur et entreprise, volontairement distinct de la réunion canonique jusqu'à confirmation : formulaire incomplet accepté, aucun groupe/invitation/calendrier/notification/média/IA créé, aucun contenu dans les audits. Lecture/écriture scoped session organisation cliente active et MEETINGS create, verrou membership partagé avec création canonique, références UUID/révision et conflit d'onglets. Reprise explicite depuis Mon brouillon, suppression confirmée, restauration des champs et dates UTC, récurrence et participants sans RSVP. Publication valide via le parcours habituel et consomme la référence dans la même transaction single/series ; rollback conserve le brouillon, replay du même requestKey retourne l'objet déjà créé. Groupe et participants sont revalidés lors de la publication. Décision de conception : un seul brouillon par auteur/tenant, pas d'autosave ni de liste multi-brouillons. Migration additive, QA DB isolation/conflit/consommation/replay et syntaxe vérifiée ; CI à certifier. Aucun endpoint supplémentaire ou déploiement.


Complément point 23 : suivi consolidé des demandes issues des décisions et validations dans la coordination ERP/groupe et ERP_MEETINGS_READ sur réunion unique. Source canonique EnterpriseRequest.sourceEntityType/Id et EnterpriseApproval.targetEntityType/Id, pas de table d'état parallèle. ACL indépendantes Demandes et Validations, filtres tenant et réunion, bornes 100 décisions/100 demandes/200 validations ; IA 8 demandes/5 validations, liens sources et aucune observation privée ni ID brut. Statuts en lecture seule et avertissement périmètre partiel ; tests DB de projection et confidentialité (fixture d'approbation synthétique, ne certifie pas une transition de workflow). Pas de migration supplémentaire. Syntaxe QA vérifiée, CI à certifier. Le workflow spécifique du compte rendu reste ouvert.

Correction QA du HEAD 7c085f23 : run 48858932493 (job 150244502332) rejet MEETING_DRAFT_FORBIDDEN non capturé à la ligne 133 : le prédicat code était déclaré après son premier usage. Déclaration déplacée avant les tests ; aucune assertion supprimée, contrôle de confidentialité inchangé. TypeScript (runs 48858932539, 48858932382) : le formulaire de modification doit accepter recurrenceCount nullable des réunions historiques. Correction du type, défaut existant préservé. Syntaxe fixture vérifiée ; réexécution intégrale requise.


## Point 24 — éditeur de compte rendu structuré

Réutilisation du RichTextEditor en mode collaboration restreint, texte source et aperçu, conversion HTML inerte en tokens textuels (aucun HTML persisté), plafond 40 000 caractères, conversion initiale sans perte obligatoire, sauvegarde interdite si conversion invalide ; aucun changement des limites de messagerie par défaut. Format PLAIN/FORMATTED stocké sur la version canonique et inclus dans la comparaison de replay ; migration additive, historiques PLAIN inchangés. Activation explicite du format par l'auteur. Historique formaté sur coordination ERP/groupe. DOCX utilise le rendu structuré existant (titres/emphase/puces), PDF titres et gras de ligne uniquement ; autres marques littérales, pas de promesse de fidélité WYSIWYG complète. QA de schema et contrats, syntaxe fixture vérifiée, CI à certifier. Aucune publication automatique ni workflow de validation des minutes ajouté. Aucun déploiement.

Complément point 24 : host persistant avec onglet appel et coordination ERP existante, conservés montés pendant les changements d'onglet et minimisation. Agenda, notes, minutes et actions autorisés via route coordination existante, labels des seuls membres actifs invités/organisateur pour le host, réponses no-store. Roster LiveKit useParticipants et chat audio éphémère Chat, vidéo garde VideoConference (pas de double chat vidéo). Ne pas assimiler roster à présence ni chat éphémère à source IA. Aucun média réel testé et aucun gate production ouvert. Les documents/Studio contextuels et main levée ne sont pas encore couverts.

Complément QA point 24 : les nouvelles assertions de structure sont placées dans meetingChecks avant le verdict, et non après la sortie du script. La visibilité des panneaux utilise des classes conditionnelles explicites pour éviter qu'une règle de display ne neutralise hidden. Les composants restent montés. Syntaxe du script vérifiée ; exécution intégrale requise.

## Point 26 — demande de parole éphémère et microphone réel

Dans le host persistant audio/vidéo, la main levée est un signal volontaire sur le canal de données fiable de la salle autorisée, avec un topic dédié et un paquet d'un octet (lever, baisser, demander la synchronisation). L'identité et le SID proviennent exclusivement du participant fournisseur actuellement connecté ; aucun identifiant fourni par le paquet n'est accepté. Les réponses de synchronisation sont ciblées et limitées, les départs nettoient l'état, la reconnexion redemande l'état. Aucun grant supplémentaire, aucune écriture, notification, historique ou IA, aucune preuve de présence, aucun contrôle de microphone distant. Le signal reste best effort : pas d'accusé de réception individuel ni de garantie hors connexion. Le micro audio affiche l'état de piste issu du SDK, verrouille la mutation en cours et affiche l'erreur sans simuler une coupure. FR/EN, contrôle accessible et roster avec mains levées en tête ; QA statique ajoutée, recette média réelle à exécuter (deux participants, lever/baisser, arrivée tardive, départ, reconnexion et refus micro). Contrats D2-01/02/07 concernés ; aucune agrégation financière ou export D2-03 à 06. Aucun changement de route, schéma, permission, configuration ou production. Documentation SDK : https://docs.livekit.io/transport/data/packets/ et https://docs.livekit.io/reference/components/react/hook/uselocalparticipant/.

## Point 27 — documents ERP contextuels

Projection en lecture seule des documents actifs versionnés reliés à la réunion (référence canonique ou EnterpriseEntityLink dans les deux directions). Module DOCUMENTS lisible, prédicat exact du détail partagé, visibilité restreinte et droit de téléchargement distincts. Création des liens réunion/document : ACL MEETINGS et visibilité personnelle vérifiées dans la transaction même en cas de référence saisie à la main. Aucun fichier, URL signée, chemin, contenu ou libellé de lien dans la réponse. Liens profonds, liste non exhaustive (300 liens examinés, 20 documents affichés). Aucun brouillon ni archive, aucune indexation IA. ERP/groupe/host partagent la projection ; Studio reste à intégrer. QA synthétique droits et révocation, D2-01/02/07, FR/EN ; CI et recette requises. Aucune activation média ou migration.

## Point 28 — contexte IA exact et pièces liées sur demande

ERP_MEETINGS_READ accepte soit un titre littéral, soit le lien profond relatif exact issu d'une réunion visible. Validation stricte du lien et refus des combinaisons ambiguës, sans nouvelle route. Recherche toujours tenant-scoped et ACL réunion ; aucun accès d'un non-invité même avec un lien connu. Si explicitement demandé sur réunion unique, métadonnées des documents liés avec module DOCUMENTS et ACL de détail indépendants, huit maximum et indication non exhaustive ; aucun fichier, brouillon, note privée ou chemin de stockage. Les commentaires opérationnels restent opt-in, et aucune écriture ni publication IA n'est effectuée. QA de recherche, refus lien externe, tenant, double sélection et révocation ; CI à certifier. Studio et circuit de validation exact des minutes restent ouverts. Aucun média production activé.

## Point 29 — passerelle de préparation IA et contrôle média au retour

Le run 48863757843 échouait à la ligne 408 du QA Meetings : outsider avait été invité explicitement plus haut pour la recette de lobby ; son admission refusée ne supprime pas l'invitation et le droit de lire un compte rendu publié. Le test négatif exact est maintenant exécuté avant son invitation, avec un vrai membre du groupe non invité ; après invitation il vérifie la lecture légitime et conserve le refus d'un non-invité. Aucun ACL ni contrôle média affaibli. Les surfaces ERP/groupe/host proposent une passerelle vers Enterprise Intelligence uniquement si module, entitlement read tools et réglages autorisent la lecture ; le lien relatif exact est revérifié côté serveur dans l'entreprise active avant rendu. Aucune donnée de réunion copiée dans l'URL au-delà du lien opaque, aucun envoi, création de conversation ou activation d'outil automatique. Quatre demandes localisées préremplissent explicitement un champ vide, seulement avec outils de lecture activés ; un résultat peut être ouvert dans le Studio privé existant, indépendant des minutes canoniques. Aucun partage automatique ni association persistante de documents Studio. Ne pas considérer ce parcours comme un import Studio vers ERP. Réauthentification média à la reconnexion et au retour visible (single-flight du contrôle existant, pas de second poller ni de renouvellement de session/jeton), fermeture idempotente et validation date fin. Fenêtre de contrôle réseau toujours bornée à 8 s ; recette fournisseur réelle requise. FR/EN et D2-01/02/07, QA ajoutée. Aucun déploiement/activation média, aucun changement de schéma. CI à certifier.

### Point 29 — correction de la barrière de non-régression #670

Le run 48865037107 (job 150266086796) a signalé un import de chemin `core-v2` dans le routeur ERP ; plusieurs suites de régression ont échoué sur le même contrôle. Le service de contexte IA est désormais dans `lib/enterprise/meeting-assistant-context.ts`, avec les deux consommateurs et le contrat QA alignés. Aucun alias, aucun assouplissement du contrôle #670, aucune modification des droits. Le motif interdit ne correspond plus au routeur (vérification directe) ; CI intégrale requise sur le nouveau SHA. Le run 48865036976 a également échoué à l’initialisation Docker (pull pgvector : timeout/HTTP 500), avant les tests métier. Aucun résultat de recette réelle revendiqué.

## Point 30 — références privées Studio versionnées

Association persistante explicite à une révision immuable Studio entreprise, réservée à son propriétaire et à une réunion dont il est personnellement autorisé. Table de pointeurs uniquement, aucune duplication du contenu ni permission dérivée du groupe. Liste bornée 30 liens/50 candidats, lecture du texte exact sur demande (inert text), retrait idempotent, verrou canonique réunion, contrôle membre actif, module MEETINGS, AI_ASSISTANT, abonnement et réglage IA, groupe actif et entitlement si lié, conversation/message source non supprimés et auteur conversation. Aucun partage, import dans le compte rendu, envoi IA, transfert vers ERP Documents ou notification. Cascade sur suppression physique de la réunion/version, sources supprimées logiquement non lisibles. Le choix de présentation utilise le gate IA existant (outils de lecture actifs) ; le service vérifie indépendamment les droits Studio. FR/EN, QA DB version exacte, non-invité, autre propriétaire, tenant, doublon et suppression logique. Migration additive ; CI intégrale et recette navigateur requises. Workflow exact et media réel restent ouverts.

## Point 31 — vérification des conflits sur toutes les occurrences

Le formulaire transmet fréquence, intervalle et nombre au contrôle existant. Le serveur utilise le même algorithme civil et le même fuseau entreprise que la création. Deux à huit occurrences, 200 invitations maximum, limite dédiée de huit contrôles de série par minute en plus du quota normal. Chaque créneau vérifie séparément les réunions visibles, événements et indisponibilités autorisés ; aucune identité d'événement, aucun motif privé ni garantie de disponibilité. Résultats distincts, compteur de conflits et créneaux en heure entreprise, résultats invalidés si les paramètres changent. Vérification consultative sans réservation ni blocage de la création. QA PostgreSQL sur conflit de deuxième occurrence et absence de titre source ; FR/EN. Aucun schéma ni droit nouveau. CI requise.

# Architecture des appels audio et vidéo

## Média et signaling

DTSC réutilise LiveKit pour la salle, le signaling et le média WebRTC. Les identifiants de salle sont construits côté serveur. Les tokens sont temporaires, liés à l’utilisateur et à l’appel, et ne sont jamais logués ni exposés avant autorisation.

## Disponibilité

Les boutons et routes d’appel ne sont actifs que si les variables LiveKit sont configurées, si le plan autorise la collaboration, si le navigateur est compatible et si l’utilisateur est participant actif non bloqué.

## Circuit

Création serveur → participants invités → événement `RINGING` → acceptation ou refus → token temporaire → connexion média → événements persistés → fin/annulation/appel manqué → historique.

## STUN/TURN

La topologie STUN/TURN est fournie par le déploiement LiveKit configuré. L’application ne prétend pas disposer d’un TURN lorsque la configuration fournisseur n’est pas disponible.

## Appels de groupe

Ils utilisent la même salle et le même modèle de participants. Ils ne sont présentés que lorsque le fournisseur est configuré. La capacité maximale reste celle du plan et du fournisseur ; elle doit être surveillée en Production.

## Candidat #1270 — garde de concurrence avant convergence ERP

La connexion à un appel existant revendique atomiquement un état RINGING/ACTIVE avant d'inscrire la participation et d'émettre le token. Un appel passé à un état terminal entre la lecture et la mutation renvoie 409 sans réactivation. Le premier acceptedAt est conservé. Cette garde ne remplace pas les futurs contrôles d'invitation ERP, de révocation média et de fenêtre horaire. QA concurrence réelle et non-régression à exécuter ; aucun nouveau mode de réunion natif n'est encore activé.

## #1270 — salles ERP candidates, non activées

`CollaborationGroupCall.enterpriseMeetingId` identifie au plus une salle par occurrence ERP et ne coexiste pas avec le meetingId COO. La réservation interne sérialise les admissions par verrou de la réunion et vérifie contexte tenant, membre actif, droits module, abonnement, groupe, invitation personnelle non refusée, fenêtre [début, fin[ et hôte initial. Aucun participant n'est marqué présent lors de la réservation. Les flux Redis/DB, listes et routes historiques ignorent ces appels ERP ; aucun token n'est émis par ce service et aucune route native n'est activée. L'activation requiert encore le cycle de vie LiveKit, la révocation effective de média, l'interface persistante, et les tests réels.

## #1270 — admission en salle d'attente

Le modèle EnterpriseMeetingLobbyEntry conserve WAITING/ADMITTED/DENIED/CLOSED indépendamment de CollaborationGroupCallParticipant. L'admission est sérialisée sur la réunion et ne produit aucun token LiveKit ni présence effective. Hôte seul modère les demandes ; fermeture et retrait RSVP révoquent l'état applicatif. Pas de révocation fournisseur nécessaire tant que le média ERP reste désactivé. La future activation doit certifier la fermeture et la révocation réelle de chaque session média, y compris les changements de groupe et d'abonnement.

## #1270 — délégation et limite de l'activation média

Un coorganisateur accepté, admis, encore éligible et autorisé à soumettre peut modérer le lobby. La salle initiale reste ouverte par l'organisateur seul. L'admission et la modération applicatives ne sont pas une connexion média. Aucun token ERP émis. Avant activation, vérifier la révocation réelle des jetons renouvelés et des sessions côté fournisseur, y compris fermeture, suppression de membre et changement d'abonnement. LiveKit Cloud dispose d'une révocation de jeton que le self-hosted ne garantit pas ; ne pas considérer le TTL seul comme une déconnexion. Références : https://docs.livekit.io/frontends/reference/tokens-grants/ et https://docs.livekit.io/reference/other/roomservice-api/.


## #1270 — brique de contrôle fournisseur

controlLiveKitMeetingRoom effectue les appels RoomService Cloud RemoveParticipant (cutoff explicite) ou DeleteRoom avec JWT roomAdmin dédié, borné à la salle et 60 secondes. Échec HTTP, timeout ou origine non conforme = aucune confirmation de révocation. Le test utilise un transport synthétique sans réseau. Aucun client ni jeton ERP n'est activé à ce point ; l'intégration transactionnelle/outbox et la recette Cloud sont encore nécessaires. La documentation fournisseur distingue révocation des jetons et déconnexion active.


### #1270 — contrat durable de révocation

Le service interne prepareNativeMeetingMedia est non exposé ; son ledger ne contient pas le JWT et n'atteste aucune présence. L'enqueue de révocation est atomique avec les mutations canoniques. reconcileMeetingMedia reprend les lignes échues et les admissions devenues invalides, via lease et CAS, et ne confirme qu'après RemoveParticipant réussi. Cutoff recalculé à chaque retry conformément à https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/ ; LiveKit Cloud uniquement, TTL initial 120 secondes au plus. Transport interne explicite /api/internal/workflows/process?meetingMedia=1, MEETING_MEDIA_WORKER_SECRET et MEETING_MEDIA_WORKER_ENABLED distincts, sans cron automatique à ce point. Vérifier fin globale, rotation/reconnect, réadmission, supervision, cadence et vrais appels avant activation. Aucun changement des appels COO et classiques.


### #1270 — présence observée par webhook

Le transport ?meetingMediaWebhook=1 est désactivé tant que MEETING_MEDIA_WEBHOOK_ENABLED, MEETING_MEDIA_WEBHOOK_KEY et MEETING_MEDIA_WEBHOOK_SECRET (distincts du grant) ne sont pas configurés. Signature sur le corps exact selon https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events/. Aucun payload brut, uniquement faits canoniquement rattachés au ledger. Les durées ne comptent que des paires joined/left fiables, jamais un RSVP ni une fin planifiée. Les rapports sont partiels en cas de faits incomplets ; la recette fournisseur et la réconciliation restent obligatoires avant activation.


### #1270 — transport candidat et host de recette

MEETING_MEDIA_ACCEPTANCE_ENABLED=true, MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID exact, worker et webhook activés (secrets distincts), VERCEL_ENV différent de production. Le gate retourne 503 par défaut, y compris en production. MEDIA_JOIN et MEDIA_CHECK sont sans cache ; le host persistant est monté sous PersistentCallHost, garde le token exclusivement en mémoire et vérifie le droit toutes les 20 secondes. Les erreurs ferment le client ; cela ne remplace pas la révocation fournisseur. Le token AUDIO n'autorise que microphone, VIDEO autorise caméra et partage. DeleteRoom utilise roomCreate selon https://docs.livekit.io/reference/other/roomservice-api/ ; la fermeture globale durable reste à intégrer. Aucun fournisseur, clé ou cron de production modifié.


### #1270 — clôture du média

EnterpriseMeetingMediaRoom persiste l'intention de fin au-delà de la suppression locale. reconcileClosedMediaRooms ne confirme pas une fermeture tant qu'un grant reste non révoqué ; DeleteRoom doit réussir ou ListRooms (filtré sur la seule salle) doit attester une réponse vide. Le worker conserve les échecs et reprend avec lease et CAS. L'échéance ferme le média, pas le workflow métier de la réunion. Aucun cron nouveau activé. Source : https://docs.livekit.io/reference/other/roomservice-api/.

Le worker média de recette doit être déclenché périodiquement dans l'environnement isolé ; le transport refuse la production et filtre MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID. Aucun cron média de production ajouté. Le cron des rappels métier est indépendant de la maintenance média.

Le host candidat #1270 conserve une seule LiveKitRoom montée et ouvre la coordination ERP à la demande, avec roster technique et chat éphémère. Voir https://docs.livekit.io/reference/components/react/hook/useparticipants/ et https://docs.livekit.io/reference/components/react/component/chat/. Ne pas confondre chat d'appel avec échanges écrits persistants ; aucun enregistrement. Recette réelle requise.

## Tranche 3 — recette Cloud exécutable et arrêt sûr
- CI historique du SHA 22ac4a3 : 12 workflows réussis, Quality/Delivery/Migration et recette navigateur authentifiée (dont Meetings 1270, mobile Chromium/WebKit) vérifiés sur le run 49546142736. La recette historique ne transporte pas de média réel.
- Arrêt des admissions dissocié du worker : mode drain limité au tenant explicitement configuré, révocation même si l'utilisateur reste éligible, fermeture fournisseur et préservation de l'état métier. QA PostgreSQL ajoutée avec fournisseur synthétique. La production reste interdite avant recette réelle.
- Script `node scripts/qa-meeting-media-cloud-1280.mjs` (hors CI ordinaire) : deux comptes synthétiques, API ERP réelles, SDK Chromium installé localement, mesures RTP dans les deux sens, micro coupé/réactivé, vidéo et source écran synthétique, événements signés, révocation confirmée et rejeu du jeton encore valide refusé, fermeture fournisseur. Aucun token, trace ou secret enregistré; échec non masqué, ledger conservé. Ne couvre pas les périphériques physiques, le sélecteur écran OS ni le host UI complet.
- Préparer une DB locale vierge `dtsc_meeting_media_acceptance`, Redis local de test, appliquer migrations et seed ERP avec le tenant `e2e-erp-professional-org`, démarrer le build local de la branche (pas de déploiement Vercel). Renseigner les paramètres du projet LiveKit **dédié aux tests**, pas ceux de production, et un webhook accessible au fournisseur qui transmet exactement corps et signature vers `/api/internal/workflows/process?meetingMediaWebhook=1` du serveur isolé. Programmer le worker isolé avec son secret distinct; le script le sollicite aussi pour les preuves de fermeture. Voir env.example. Les secrets ne doivent jamais être committés.
- Nouvelle CI et recette Cloud non exécutées à la création de ce commit. Aucun E2E final BON ni activation déclarés.

## Tranche 4 — autorisation propriétaire et activation contrôlée (15 décembre 2026)
- Le propriétaire déclare avoir réalisé lui-même la recette LiveKit et autorise l'activation des médias en production. Attestation déclarative, sans journal de test ni détail des scénarios transmis; ne pas la présenter comme une exécution indépendante du script Cloud ou comme une validation globale du nouveau SHA.
- CI du SHA précédent ceb9a9f : 12/12 workflows réussis, Quality/Migration/Delivery et navigateur authentifié vérifiés (run 49561287693). Aucun média réel dans les tests synthétiques.
- Production opt-in distincte du sandbox : MEETING_MEDIA_PRODUCTION_ENABLED=true, scope explicite MEETING_MEDIA_PRODUCTION_ORGANIZATION_IDS (liste d'IDs ou * pour tous les tenants éligibles), worker et cron actifs, secret distinct de CRON_SECRET, webhook et clé de signature distincte des identifiants d'émission, configuration Cloud valide. Les contrôles personnels d'invitation, appartenance, module, abonnement, horaires et admission demeurent. Par défaut fermé.
- Maintenance production indépendante de l'admission : cron minute, batch de 8 identités / 2 salles, fermeture des entrées du ledger ERP même si le flag ou le scope est retiré. Le worker ne touche pas aux appels classiques ni COO. Capacité initiale prudente : 8 grants simultanés (y compris révocations pendantes) et 2 salles (y compris fermetures pendantes) au total, verrou transactionnel pour l'émission concurrente. Pas de promesse de montée en charge sans qualification supplémentaire.
- Inventaire Vercel Production effectué sans lecture des valeurs : LIVEKIT_URL/API_KEY/API_SECRET, CRON_SECRET et Redis présents; aucun MEETING_MEDIA_* présent. La clé de signature webhook et son secret doivent être créés/configurés sur le projet LiveKit de production, avec endpoint /api/internal/workflows/process?meetingMediaWebhook=1 et signature exacte. Ne pas réutiliser le secret d'émission. Ne pas activer avant vérification de la configuration et de la CI finale. Aucune valeur secrète publiée. Aucun déploiement manuel de branche.
- Le flag d'activation reste désactivé tant que les prérequis de production ne sont pas vérifiés. Pour rollback : désactiver l'admission, conserver worker, cron, webhook et clés fournisseur jusqu'à confirmation de la révocation et fermeture. Contrôle de santé fournisseur et capacité élargie restent à qualifier.

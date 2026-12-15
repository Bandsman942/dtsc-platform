# Hotfix P0 #1280 — Meetings Media Activation & UX 2.0

Baseline: main `dfaff4a18d34b602c168d8f9fa7a120a48e1f495` (1.31.0). Suite de #1270 / #1271. Version candidate 1.31.1, aucune livraison production.

## Tranche 1 — libellés métier
- Dictionnaires canoniques FR/EN: formulaire, salle d'attente, participants, rappels, répétitions. Les appels programmés restent indisponibles en production; l'alternative externe est explicite. Le statut d'accès ne prétend pas qu'un média est connecté.
- Aucune modification des règles de droits, du schéma, du flux d'appel classique ou de la configuration. Le gate sandbox, worker et webhook reste inchangé.
- QA de non-régression ajoutée à la suite coordination du travail, sans supprimer d'assertion existante. JSON et clés modifiées contrôlés lors de la préparation; la suite complète n'a pas encore été exécutée sur le SHA final.
- D2-02 et D2-05: aide concise, libellés métier; D2-01 et responsive visuel restent à certifier dans la refonte. D2-03/04/06 non concernés par cette tranche (aucun calcul, agrégation ou export modifié). D2-07: preuves distinctes, aucune promotion.

## Restant à implémenter
1. Activation contrôlée et source de disponibilité serveur commune aux choix, actions, salle d'attente et API; distinguer panne/configuration/plan/droits sans exposer de détails techniques. Préserver les réunions existantes, aucun faux succès.
2. Réutiliser la chaîne collaborative et ses contrôles, sans double salle ou source de vérité; préserver COO et appels classiques.
3. Vérifier révocation après perte de droits, expulsion, fermeture réelle, réessai durable, cadence/charge et mécanisme d'arrêt des nouvelles admissions indépendant du worker de fermeture.
4. Audit transversal des messages et erreurs FR/EN, notamment codes bruts.
5. Formulaire compact Design 2.0, disponibilité réelle, sauvegarde des saisies, mobile et clavier.
6. Cohérence invitations, groupes, calendrier, notifications, présence observée et compte rendu canonique.
7. Réseau faible, choix périphériques, micro, caméra, partage écran, minimisation, changement de contexte, reconnexion.
8. Recette réelle Cloud isolée et CI finale, puis validation propriétaire.

## Matrice OWNER_E2E (tous NOT_EXECUTED)
| Scénario | Attendu |
|---|---|
| Planification et lien groupe existant / nouveau | Réunion unique, groupe et invitations corrects |
| Appels audio / vidéo à deux comptes | Média réellement transmis dans les deux sens |
| Micro coupé et réactivé | Son absent puis rétabli chez l'autre compte |
| Caméra et partage d'écran | Flux réel, arrêt confirmé |
| Attente / admission / refus | Seuls invités autorisés peuvent rejoindre |
| Révocation et fin globale | Déconnexion réelle et ancien accès inutilisable |
| Réseau interrompu / navigation | Reconnexion autorisée sans double salle |
| Hors horaire, autre tenant, droits retirés | Refus serveur sans fuite |
| Calendrier, rappels, groupe, compte rendu | Même réunion, aucun doublon |
| Appels Mes collaborateurs / COO | Pas de régression |
| FR/EN, clair/sombre, 320–1440 px, clavier | Aucun jargon, débordement ou option trompeuse |

## Preuves exigées
Environnement isolé, deux comptes synthétiques, base et projet LiveKit de test, worker planifié, webhook authentifié, preuve de média et de révocation effective. Une CI verte qui teste seulement le refus ne suffit pas. Aucun secret dans le dossier. Aucune fusion ni déploiement avant validation propriétaire. Rollback: interrompre l'admission sans empêcher le retrait et la fermeture des salles déjà ouvertes.

## Tranche 2 — disponibilité réelle du choix (configuration et autorisation)
- Lecture privée sans cache sur la route Réunions existante, après session, accès MEETINGS, entitlement collaboration et quota. Uniquement un booléen, aucun secret. Le même helper exige le gate de recette et la configuration Cloud dans le formulaire, la salle d'attente et MEDIA_JOIN/CHECK. Ne prétend pas mesurer la santé du fournisseur.
- Nouvelles sélections audio/vidéo masquées tant que non disponibles; brouillons/duplicatas déjà sélectionnés doivent choisir un mode disponible avant soumission. Les réunions historiques peuvent conserver leur type sans modification silencieuse. Le contrat historique de planification API directe est conservé pour les clients/fixtures; il ne confère aucun accès média. La convergence de ces autres points d'entrée reste à traiter.
- Formulaire borné, aide disponible/en vérification/indisponible, choix explicite de non-répétition. Salle d'attente n'affiche plus un faux état avant réponse. QA historique navigateur conserve tous les refus et vérifie désormais le message métier, pas la fuite du nom du fournisseur.
- Aucun changement de gate production, de secret, de données ou migration. Le vrai média Cloud, le worker planifié et les autres lots restent à certifier. CI du nouveau SHA requise.

### Durcissement de la tranche 2
Le choix en ligne vérifie aussi l'entitlement d'appel (distinct de l'accès collaboration). MEDIA_JOIN/CHECK vérifient le contexte et les droits MEETINGS avant d'indiquer l'indisponibilité; les contrôles transactionnels personnels restent en place. Erreurs de salle traduites par code connu, sans restituer les messages serveur bruts. Le test navigateur couvre aussi le formulaire réel sans choix non disponible et le refus hors contexte. Suite non exécutée localement.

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

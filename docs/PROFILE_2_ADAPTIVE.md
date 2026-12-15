# Profil 2.0 — identité professionnelle adaptative (#1286)
Date : 2026-12-15. Candidat 1.33.0, première tranche non certifiée.
Base main : 65bde4deb5c659bb6c53765dc1418c6272245454.

## Contrat
Identité unique User ; contexte revalidé avec OrganizationMember actif ; poste DTSC HrcfoEmployee/DtscPosition et poste client EnterprisePosition actif. Ne jamais déduire des permissions du titre déclaré. Contacts acceptés distincts de la relation métier. Publications du profil limitées au contexte exact et à announcementVisibilityWhere. Informations privées jamais projetées vers un tiers. Pas de nouvelle dépendance : primitives Design 2.0, ConversationAvatar, Button, Dialog, ModuleWorkspace et liens Next.js. Couverture graphique neutre, pas de faux upload ni de pseudo inventé.

## Première tranche
- En-tête social plat, avatar, identité et contexte, compteurs distincts contacts globaux/publications et likes du contexte. Navigation URL par onglet, pas d'accordéons. Projection explicite de l'éditeur.
- Contacts : comptage distinct serveur, filtre utilisateur actif et blocs, recherche et pagination bornée, lien contactId autorisé indépendamment de la page. Présence seulement sur les contacts rendus.
- Publications : liste de titres et liens vers Annonces canoniques, sans réinterprétation HTML. Brouillons/favoris gérés par Annonces ; pas de duplication.
- Parcours : memberships actifs paginés ; liens vers Entreprise et Relations. Pas de qualification historique.
- Activité : lecture à la demande, notification canonique + rétention, conversation scoped, groupe actif avec membership et organisation exacte, pas de contenu de message ; historique récent encore borné à 30, non exhaustif.
- Éditeur : bouton direct, Dialog editor mobileFullscreen, verrou synchrone, conservation de saisie sur erreur et distinction upload/sauvegarde. Copie presse-papiers confirmée. Traduction partielle : reste à centraliser tous les libellés.
- D2-01/02/04/05 concernés ; D2-03/06 non concernés (aucun montant, quantité ou export). Pas de migration ni variable d'environnement.

## Restant obligatoire avant fusion
Couverture personnalisable et stockage privé, pseudo à qualifier, aperçu tiers et confidentialité fine, politique de blocage/cache avatar, sécurisation complète API profil/avatar (audit, same-origin, rate limit, intégrité stockage et concurrence), traduction exhaustive, recadrage, intégration des cartes médias Annonces, gestion des invitations, affectations Retail/sectorielles, résolution des postes et RH client plus complète, historique paginé et liens sécurisés, audit Impeccable visuel et performance, tests négatifs DB/API et navigateur multi-contextes, CI intégrale et OWNER_E2E. Aucun changement de production ; rollback applicatif. Toutes les dettes sont dans #1286.

## Adaptation des contrats historiques
Le test de collaboration qui exigeait explicitement un Accordion est remplacé par un contrat d’onglets accessibles, deep link et projection canonique des contacts acceptés ; les contrôles des actions réelles et de la modale restent inchangés. Audit personnel renforcé (DTO, contexte et visibilité). Guide profil actualisé. Aucune preuve d’exécution locale à ce stade.

## Tranche sécurité — mutations et avatar
PATCH profil et POST avatar : same-origin, session active, quotas fermés en cas d’indisponibilité Redis, erreurs bornées, ApiLog, mutation et AuditLog transactionnels. PATCH refuse les nouvelles URL de photo fournies par le client (les anciennes valeurs restent lisibles), et ne réécrit jamais la photo ; l’éditeur utilise l’upload dédié. Upload vérifie taille/signature, bucket privé, chemin UUID immuable et compare-and-set de l’ancienne référence. Lecture avatar refuse les comptes inactifs, chemins étrangers et relations bloquées authentifiées avant les autres droits ; cache privé no-store. Limites : anciens fichiers et URL externes déjà enregistrés, inventaire des objets orphelins, révocation des copies déjà en cache et test Supabase réel restent à qualifier. Aucun changement de bucket ni données de production. Tests non exécutés sur cette tranche.

## Tranche couverture et profil partagé
Migration additive 20261216000000_profile_identity_privacy : couverture privée et liste de champs partagés vide par défaut. Couverture propriétaire : recadrage central 3:1 et compression WebP, remplacement/suppression par API origin/session/quota et audit atomique, référence immuable ; aucun effacement physique automatique. Vue authentifiée /profile?profileId=ID : consentement explicite du nom et champ par champ, contacts acceptés ou membership partagé dans l’organisation active, blocage prioritaire, aucune donnée RH/financière/clinique ni email/téléphone/historique. Publications seulement dans le contexte exact et via announcementVisibilityWhere. Le consentement public historique reste distinct. Tests DB/Supabase/CI et navigateur non exécutés sur cette tranche ; recadrage interactif, inventaire stockage, couverture des entrées vers profils tiers et autres lots restent à certifier.

## Tranche identité métier et publications
Projection du dossier RH client lié au membership actif, postes/départements canoniques, site professionnel, affectations Retail de l'utilisateur et spécialité médicale active (sans données patients). Publications : extraits texte canoniques, premier média via proxy autorisé, compteurs réels de réactions et lectures, liens Annonces et ressources publiques DTSC. Aucun nouveau droit, aucune donnée sensible projetée au tiers. Recette navigateur dédiée ajoutée ; stockage réel et couverture multi-contextes complète restent à certifier.

## Tranche historique privé paginé
Filtrage par type et jour dans le fuseau du compte, pagination par curseur stable horodatage/source/id (21 lignes maximum par source), rétention propre aux notifications. Tickets et conversations bornés à l'organisation active ; messages de groupe sans contenu ni projection tierce. Extrait des annonces centralisé dans richContentSummary, sans HTML brut dans les cartes. Tests à exécuter en CI.

## Consolidation des routes (ROUTES-01)
Le run 49659607034 sur 1e49340f a validé gouvernance, migrations, type-check, régression, lint et build, mais échoué sur 878 routes sources (37 récupérées, minimum 40, plafond effectif 875). Trois nouvelles entrées encore inédites en production sont consolidées : profil partagé via /profile?profileId=ID, couverture POST/DELETE via /api/account/profile, lecture couverture et avatar partagé via /api/users/ID/avatar?kind=cover|shared-avatar. Les méthodes historiques restent intactes ; les contrôles du média partagé sont distincts du consentement avatar historique. Les seuils ROUTES-01/03 ne sont pas modifiés. Nouvelle CI requise. Aucun merge.

## Recadrage et qualité d’édition
Recadrage interactif carré et 3:1 avec aperçu canvas, zoom et déplacement par curseurs accessibles, compression WebP bornée et annulation explicite ; aucune dépendance. Validation client des longueurs, traductions FR/EN des erreurs et états d’édition, confirmation de suppression de couverture. Recette Chromium étendue au recadrage et au rejet des images invalides. Pas de preuve Supabase réel revendiquée ; CI du candidat à rejouer.

## Correctifs de qualification du recadrage
Sur 319bd573, le contrat historique `qa-build-warning-debt-closure` exigeait le constructeur Image dans profile-editor, alors que les deux parcours l'utilisent désormais dans ProfileImageCrop. Le contrôle suit l'implémentation réelle et vérifie en plus le canvas, l'encodage, les deux appels et la libération des URL. Le partage revalide le membership du contexte actif même pour un contact accepté. La couverture conserve l'image compressée en cas d'échec pour réessai explicite. La fixture PNG est générée et valide ; tests négatifs supplémentaires sur les variantes média et l'origine. Aucun test supprimé ni seuil abaissé. Certification du nouveau commit requise.

## Qualification multi-espaces
Recette isolée : publications synthétiques dans deux organisations et l’espace personnel, changement de contexte via API canonique, publication privée visible au seul auteur, brouillon exclu, partage par membership et contact avec audiences distinctes, révocation du membership. Captures clair/sombre mobile et desktop. L’accès au profil partagé n’est proposé dans les contacts que si le nom est partagé ; le serveur continue de contrôler tous les accès. Le test 720px est un contrôle de reflow à largeur réduite, pas une preuve de zoom navigateur 200%. Aucun changement en production. Audit Supabase en lecture seule précédent : bucket dtsc-documents privé ; parcours upload/download réel non encore certifié. CI à exécuter sur ce commit.

# Annonces 2.0 — chantier éditorial et performance
Date : 2026-12-15. Base vérifiée : 25688f504227d25ca1fd3c47d332c19f3994a45d.
Statut : DRAFT — première tranche, aucune certification ni mise en production.

## Direction graphique (Impeccable)
Référence : https://github.com/pbakaus/impeccable (méthode de design, pas une dépendance runtime).
Le produit est un espace professionnel de communication, non un formulaire ERP. Conserver les tokens DTSC, clair/sombre, police existante, primitives accessibles et navigation globale. Bleu = action principale, cyan = information, émeraude = réussite/média, violet = éditorial, ambre = brouillon/attention, rose = action destructive. Vérifier le contraste; ne jamais utiliser la couleur seule pour exprimer un état. Une surface par publication, séparateurs légers, priorité au contenu, pas de boîtes décoratives emboîtées. Sur mobile, éditeur dédié avec clavier/safe areas, actions courtes et média à ratio préservé. Desktop : navigation contextuelle, fil centré, informations secondaires facultatives. Pas de nouveaux compteurs inventés. Transitions CSS d'abord, Framer Motion à la demande, respect de prefers-reduced-motion.
Impeccable : critique, layout, polish, harden, audit responsive/accessibilité/performance avant recette. Skill non installé/exécuté dans cette tranche; principes documentés d'après le dépôt officiel.

## Lots et portes de validation
1. Publication : erreurs compréhensibles FR/EN, limites communes, verrou de soumission, brouillon préservé, idempotence serveur et notification hors chemin critique.
2. Sécurité : politique d'audience canonique, droits actifs par contexte, copy/transfer, médias privés, confidentialité des brouillons et archives, contrôles négatifs inter-tenant.
3. Design System 2.0 : fil plat, composer dédié, hiérarchie responsive, navigation claire, icônes sémantiques.
4. Éditeur : Tiptap/ProseMirror derrière un profil partagé, import HTML assaini, sélection, liens, listes, tableaux et médias compatibles, sauvegarde serveur, aperçu identique au rendu réel.
5. Fil : pagination serveur par curseur stable, recherche globale, extrait/lire la suite, commentaires à la demande.
6. Interactions : réactions optimistes avec rollback, commentaires, mentions, partage, favoris et liens profonds.
7. Éditorial : brouillons privés, versions, mes publications, archives, droits et modération.
8. Calendrier : programmation uniquement si worker durable activé et certifié; fuseaux horaires et transitions serveur explicites.
9. Indicateurs : impressions/vues/partages réellement enregistrés, pas de métriques fictives.
10. Certification : type-check, lint, QA standard, regression, build, tests négatifs PostgreSQL, navigateur FR/EN clair/sombre à 320/360/375/390/414/768/1024/1440px, E2E propriétaire.
11. Performance : Tiptap chargé seulement en édition; bundle analyzer dev-only aligné sur la version Next.js, budget CI après baseline, CSS avant animations JS, miniatures et médias privés, pas de requêtes globales supplémentaires. TanStack Query/Virtual, dnd-kit, Recharts uniquement sur preuve d'un besoin. Aucun changement de dépendances avant génération du lockfile et contrôle des versions, licences, advisories et compatibilité React 19. Ne pas ajouter Impeccable au bundle client.

## Première tranche
- Plafonds provisoires : titre 160, texte 30 000, HTML 180 000; les formats différenciés et média seul restent à implémenter.
- Retours de création FR/EN, verrou local, traitement réseau, reset par remontage éditeur, formulaire élargi, compteur, surface inline et couleur sémantique.
- Contrôles complémentaires copy/transfer, décompte de partages selon créations. Les audiences historiques GLOBAL_PRIVATE sont à qualifier avant migration; transfert de ce scope refusé par prudence.
- Reste à traiter : idempotence serveur, notifications durables (y compris transferts partiellement répétés), contrôle global des audiences, stockage privé, brouillons, pagination, nouvelles dépendances/lockfile, éditeur, programmation, statistiques, QA.
- Vérifier que le bouton n'est pas actif pendant upload et que la validation considère le contenu effectivement assaini. Les tests existants ne sont pas neutralisés.
- La première tranche n'est ni une preuve de résolution de l'incident en production, ni une certification de sécurité globale.

## Dépendances cibles
Documentation : https://tiptap.dev/docs/editor/getting-started/install/nextjs ; https://nextjs.org/docs/app/guides/package-bundling.
Familles : @tiptap/react, @tiptap/pm, @tiptap/starter-kit, extensions strictement requises ; @next/bundle-analyzer en devDependency (version alignée Next). Générer pnpm-lock.yaml via pnpm de la version du dépôt; aucun lockfile inventé ou installation --no-frozen-lockfile en CI de livraison.

## Livraison
Aucun merge avant E2E propriétaire. Aucun preview ou déploiement manuel de branche. Production uniquement depuis main.

## Reprise de gouvernance et deuxième tranche (2026-12-15)

- Issue #1283, PR #1284 ; #1282 fermée sans merge pour nommage non conforme. Même base main `25688f504227d25ca1fd3c47d332c19f3994a45d` et mêmes commits initiaux. La CI #49626083969 prouve le succès de la validation des métadonnées, puis l'échec SemVer ; correction candidat 1.32.0 (`81d1a751`).
- Transferts : les reçus nouveaux, compteurs, notifications et événements de Web Push sont créés dans la même transaction. Respect du consentement de diffusion ; les doublons n'incrémentent ni compteurs ni notifications. Tests DB concurrents encore NOT_EXECUTED. Les vues du fil ne sont plus incrémentées automatiquement ; mesure des lectures réelles restant à concevoir.
- Tiptap 3.35.2 et Bundle Analyzer 15.3.8 intégrés au manifeste et lockfile généré par pnpm 10.6.2 dans sandbox Node 22 ; commit `48685345`. Les hashes de blob vérifiés : lockfile `fdbbea32955ac26f345c258b80511e4dcd11830f`, manifeste initial `d82e399285a11978471ddb40a4f748a4754f8e42`. Le bump de version ultérieur ne nécessite pas de changement du lockfile. Les résolutions de pairs existantes ont été recalculées ; revue de non-régression nécessaire.
- Impeccable : dépôt officiel cloné en sandbox au SHA `9e3373e38ace4169a5c1f32fea6f0978a1dc2555`, référence de skill 4.13.16 consultée ; aucun script tiers lancé, aucune dépendance runtime Impeccable. L'audit visuel complet reste NOT_EXECUTED.
- `ANALYZE=true pnpm build` configuré, rapport non généré. Tiptap installé mais pas encore branché au composant partagé ; garder toutes les fonctionnalités existantes jusqu'à certification de la parité.
- Composer isolé dans la primitive Dialog existante, `presentation=editor` et `mobileFullscreen`, chargement dynamique de l'éditeur, conservation locale de la saisie à la fermeture du dialogue, pas de composer sur le détail. La sauvegarde persistante reste à implémenter. Commit `c353657a`.

### Preuves réelles (ne pas extrapoler à la tête finale)

| Contrôle | Statut | Preuve |
|---|---|---|
| Régénération lockfile | LOCAL_EXECUTED | pnpm 10.6.2, exit 0, commit 48685345 |
| Installation lockfile figé sans scripts | LOCAL_EXECUTED | sandbox Node 22, exit 0 |
| QA standard-announcements | LOCAL_EXECUTED | exit 0, SHA 2bfd413 |
| QA standard-experience | LOCAL_EXECUTED | exit 0, SHA 2bfd413 |
| Prisma generate | LOCAL_EXECUTED | exit 0, SHA 2bfd413 |
| Gouvernance métadonnées | CI_PROVEN | run 49626083969, étape metadata PASS ; run global FAIL SemVer |
| UI rendue, type-check, lint, build, sécurité DB, régression intégrale | NOT_EXECUTED | pas de résultat final vérifié |
| OWNER_E2E | NOT_EXECUTED | requis, aucune validation reçue |

Sandbox arrêté automatiquement après cinq minutes. Aucune modification de production ni déploiement Vercel. Tous les lots restent ouverts jusqu'à preuves finales.

## Troisième tranche — publication, fil et sécurité (15 décembre 2026)

- Création avec clé de réessai UUID liée à l'auteur, au scope et au contexte ; ID déterministe, contrôle du contenu au replay et réponse 409 en cas de conflit. La même clé est conservée dans la session de composition lors d'un réessai identique. Pas de promesse d'idempotence après effacement/rechargement de la page. Annonce, notifications inbox et Web Push outbox écrits dans la même transaction. Le plafond historique de 5 000 destinataires subsiste ; fan-out durable au-delà à réaliser (#1283).
- Politique d'audience : le serveur refuse les scopes non proposés. Fil = statuts ACTIVE/PUBLISHED modérés, contexte de l'organisation exact. GLOBAL_PRIVATE historique restreint par prudence à l'auteur ; pas de nouvelle publication privée individuelle tant que les destinataires ne sont pas qualifiés. Vérifier l'impact sur données historiques avant livraison, sans migration automatique de visibilité. Les actions d'archivage/restauration ont des préconditions.
- Recherche serveur sur titre, contenu et auteur autorisés, dix publications et une sentinelle, curseur vérifié dans le périmètre, ordre épinglé/date/id. Commentaires non préchargés dans le fil ; ouverture et pagination par date/id. Onglets Actualités, Mes publications, Brouillons, Archives, avec publication d'un brouillon via transition atomique. Sauvegarde automatique persistante, historique de versions, favoris et modération complète restant à livrer.
- Profil Tiptap Article structuré intégré et chargé à la demande. Profil historique multimédia/tableaux conservé pour la parité ; le changement de profil est bloqué dès qu'un contenu existe. Ce n'est pas encore une migration totale de l'éditeur. Blocage de l'envoi pendant upload du compositeur.
- Nouveaux fichiers : préfixe announcement-assets/ dans un bucket vérifié privé, validation des signatures, liaison AnnouncementMedia, lecture authentifiée selon la visibilité de l'annonce ou contexte auteur avant publication. Aucun accès anonyme à la nouvelle route. Les anciennes références publications/ restent inchangées et nécessitent inventaire/migration avec vérification des URLs publiques. Pas de changement du schéma Prisma dans cette tranche. Validation Supabase réelle, concurrence, copie/édition/archivage et lecture inter-tenant à tester. Suppression physique des médias orphelins non implémentée.
- Les tests historiques de notifications et pagination ont été mis à jour pour couvrir le service partagé et le fil borné, sans neutralisation de gate.

### Preuves de la troisième tranche

| Contrôle | Statut | Preuve |
|---|---|---|
| Installation / Prisma | LOCAL_EXECUTED | sandbox Node 22, SHA e6804828, exit 0 des étapes |
| Type-check | CI_PROVEN | SHA e6804828, run 49629576307 étape Type check success ; workflow ensuite annulé par nouveau commit |
| Régression historique | LOCAL_EXECUTED | SHA 183d3e870d593ba951038416cb7bc22dfc6ff06e, pnpm qa:regression exit 0, 29.6 s |
| QA Standard Modules 03, Annonces, Experience | LOCAL_EXECUTED | SHA 183d3e8, exit 0 |
| Sécurité HTML | LOCAL_EXECUTED | SHA 183d3e8, node --experimental-strip-types --test tests/public-rich-content-safety.test.mjs : 8/8 |
| ESLint ciblé | LOCAL_EXECUTED | SHA 183d3e8, exit 0 |
| CI nouvelle tête, build et tests DB spécialisés Annonces | NOT_EXECUTED | run en cours au moment du relevé, aucune certification de résultat final |
| Recette visuelle Impeccable, mesure de bundles, E2E propriétaire | NOT_EXECUTED | obligatoires avant livraison |

### Restant à terminer pour le périmètre des onze lots

Intégration complète Tiptap multimédia/tableaux, formats longs différenciés et autosave durable ; isolation et migration des anciens médias ; tests DB concurrents et sécurité ; interaction optimiste/rafraîchissement des commentaires modifiés, favoris, mentions et recherche des destinataires ; historique éditorial et modération ; planification seulement avec worker fiable ; statistiques de lectures uniques, engagement, dashboard ; budgets mesurés, vérifications FR/EN responsive clair/sombre et certification navigateur. Pas de merge ni de déploiement avant OWNER_E2E.

## Tranches 4–6 — candidature intégrée, non certifiée

- Engagement : tables additives AnnouncementBookmark et AnnouncementReader, favoris privés, lecture du détail après deux secondes visibles, réactions à valeur cible idempotente, agrégats bornés côté serveur. Les anciennes vues approximatives ne sont pas converties en lecteurs uniques. Articles textuels longs repliables ; médias/tableaux conservés.
- Gestion éditoriale : autosave serveur après 8 s sur contenu valide, édition avec version attendue, historique privé des snapshots pré-modification, traitement des signalements par modérateur habilité. Pas de restauration automatique des versions. Les versions anciennes avant la refonte ne sont pas inventées.
- Planification : provenance explicite, worker compare-and-set et outbox transactionnelle ; activation production interdite avant validation du worker et configuration des deux flags ANNOUNCEMENT_SCHEDULING_ENABLED / ANNOUNCEMENT_SCHEDULING_CRON_ENABLED et CRON_SECRET. Les anciennes planifications ne sont pas réactivées.
- Tiptap : profil structuré enrichi de tables, liens, images compressées et protégées, vidéos directes HTTPS. L'ancien profil reste disponible ; parité des fonctions avancées à vérifier. Aucun nouveau package au-delà des versions verrouillées.
- Médias historiques : migration additive 20261215190300_announcement_legacy_media_guard, registre de chemins canoniques, maintien des références publiques effectivement partagées, autorisation côté serveur sur les chemins enregistrés ; pas de déplacement ni suppression de fichiers. Les chemins non référencés (orphelins), caches déjà distribués, bucket réel et anciennes audiences nécessitent une qualification distincte ; le registre n'est pas une preuve de révocation des caches externes. Les nouveaux médias utilisent le circuit authentifié et les enregistrements réutilisables.
- Recette dédiée tests/e2e/issue-1283-announcements.spec.mjs intégrée au workflow authentifié (labels collaboration/mobile) : isolation, publication, répétition, autosave, historique, planification, engagement, tableau Tiptap et responsive. Présence du test ≠ exécution réussie.

### Évidence de pré-certification

- LOCAL_EXECUTED sur arbre de code a39d0fc6 : installation figée sans scripts, Prisma generate, 10/10 tests public-rich-content-safety, lint ciblé, syntaxe E2E et qa:regression (marqueur ALL_LOCAL_CHECKS_PASS). Le commit a été rejeté par la gouvernance car le type perf n'est pas autorisé ; remplacement de ce seul commit par un type accepté, même code applicatif, documentation complétée. Ne pas extrapoler au statut de la CI du nouveau SHA.
- CI_PROVEN intermédiaire : d166ca1 type-check, migration et contrôles ciblés ; ff6d553 migration appliquée, workflow annulé par nouvelle tête. Le build final, la recette navigateur, l'audit visuel Impeccable et les budgets mesurés restent NON CERTIFIÉS.
- Limites : fan-out historique 5 000 destinataires, pas de migration effective des fichiers orphelins, parité complète et modération exhaustive non certifiées. Aucun merge, aucune activation de production, aucun OWNER_E2E reçu.

### Recette locale authentifiée du candidat 1c05b30

- Sandbox Node 22, PostgreSQL 18 + pgvector, Redis et Chromium jetables, uniquement comptes de test et base localhost. Toutes les migrations appliquées depuis zéro et fixture seed réussie. Serveur Next en mode développement (pas un build production).
- LOCAL_EXECUTED : pnpm exec playwright test tests/e2e/issue-1283-announcements.spec.mjs --browser=chromium --workers=1 --reporter=line : 1 passed (1.1m). Le test couvre publication, replay et conflit, accès interentreprise, historique, favoris/réactions idempotents, lecteurs uniques, commentaires à la demande, 8 largeurs 320–1440, autosave Tiptap avec tableau, programmation/annulation et deux appels concurrents du worker, archivage et restauration.
- CI 49639276695 : gouvernance et migration PASS, Quality FAIL sur un espace final de documentation (git diff --check), corrigé sans modification du code applicatif. La preuve locale ne vaut pas preuve de build ni de recette GitHub production-like sur la nouvelle tête. Les tests de stockage Supabase réel, la revue visuelle et les budgets mesurés restent non certifiés.

### Consolidation des routes — budget ROUTES-01

Le build de production a réussi sur `a5fc889`, mais la vérification ROUTES-01 a mesuré 35 routes libérées au lieu des 40 minimales. Les six actions bookmark/read/history/moderation/reactions/status sont déplacées sans modification fonctionnelle vers `lib/announcements/actions/`, derrière un routeur dynamique à liste blanche. Les URL et méthodes historiques restent identiques ; les actions inconnues sont refusées et les méthodes non admises retournent 405. L'économie attendue est de cinq fichiers de route, sans modification du budget historique. La nouvelle tête doit être vérifiée par le contrôle de capacité et la recette navigateur. Le résultat Vercel effectif ne peut pas être déduit du seul inventaire source.

## Complément #1292 — fil compact

Le fil des publications publiées affiche un extrait texte borné (320 caractères environ, quatre lignes au plus) et « Voir plus » à droite vers `/announcements/[id]`. Ce choix initial a été remplacé à la demande du propriétaire : le fil affiche désormais une projection visuelle indépendante (images et vidéos), tandis que les tableaux et le corps intégral restent réservés au détail autorisé ; les originaux, l'édition, les interactions et les contrôles d'accès ne changent pas. Le test #1283 vérifie une publication longue avec tableau et marqueur final, le lien et le rendu intégral. CI non exécutée.

### Ajustement propriétaire du fil — 16/12/2026
Le texte reste limité à quatre lignes, extrait compact 320 caractères normalisés et Voir plus à droite. Galerie indépendante, médias dans l'ordre de la source HTML nettoyée : une image entière avec object-contain, mosaïque de deux colonnes pour les autres images, quatre médias maximum et lien +N vers le détail. Vidéos natives avec contrôles, playsInline et preload none, sans autoplay ; pas de vignette vidéo synthétique si aucun poster n'existe. Images lazy/async, réutilisation des URLs et du visualiseur existants, aucun proxy ni modification d'autorisation. Recette #1283 vérifie 4 tuiles (3 images + vidéo), image chargée via fixture HTTP interceptée, +1, corps absent du fil, détail complet. Cette fixture ne certifie ni la lecture d'un fichier vidéo réel ni le stockage Supabase. Tests unitaires projection et contenu hostile ajoutés. Nouvelle CI requise.

### Preuve vidéo renforcée — tranche 14
La fixture vidéo vide est remplacée par un clip VP8/WebM original synthétique (64x48, 1,5 s, 900 octets), servi par interception HTTP avec support des requêtes Range. Le test vérifie la pause initiale, puis demande la lecture et contrôle progression temporelle et dimensions décodées. Test à exécuter dans Chromium CI ; ne certifie pas le stockage réel ni les vidéos externes.

### Correctif CSP vidéo — tranche 16
Sur 21795f2b, le budget ROUTES-01/03 est validé ainsi que Quality (build, type-check, régressions) et Shop2 ; navigateur #1283 échoue à video.play() : NotSupportedError. Inspection du CSP : absence de media-src, donc héritage default-src self incompatible avec la vidéo HTTPS déjà acceptée par les éditeurs. Ajout ciblé de `media-src 'self' https:` ; le document initial conserve son CSP pendant la navigation Next.js, une exception par URL ne serait pas fiable. La permission concerne uniquement les ressources audio/vidéo HTTPS, globalement au document, sans changement de script-src, connect-src, frame-ancestors, object-src, default-src, ni des autorisations de médias internes. Le clip VP8 a été régénéré et vérifié par ffprobe local (900 octets, 64x48, 1,5 s). La recette vérifie le CSP reçu et l'absence de violation media-src, puis le décodage et la progression. Qualification navigateur à rejouer ; pas de preuve de stockage externe réel.

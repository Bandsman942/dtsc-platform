# SCALE-7 — Staged load certification

## Reprise du 17 décembre — Dashboard 500-ramp (#788)

Run [50007635170](https://github.com/Bandsman942/dtsc-platform/actions/runs/50007635170) en Production sur `47df53c` : FAIL, P95 Dashboard 1 073,55 ms (limite 1 000), global 864,51 ms, 35 936 requêtes, échecs HTTP 0 %, isolation 100 %. L’artefact contient 51 échantillons DB ; trois ont vu une connexion inactive dans une transaction en attente Client et aucune observation n’atteint 100 ms. Ce signal n’attribue la transaction ni au Dashboard ni à une tâche de fond. Le seuil de zéro est inchangé.

Première correction candidate : lectures de l’utilisateur actif et du contexte organisationnel chevauchées, sans lecture de données du workspace avant validation des deux ; réunions et conversations n’attendent plus le contrôle Calendrier, lequel reste obligatoire pour les événements de l’agenda ; messages et jetons sur un seul scan `UsageLog` avec filtres inchangés. Aucune migration, modification des permissions, réduction de la réponse attendue, modification du profil de charge ni du pool.

Validation : QA SCALE-7F/G/I et recette Dashboard sur le candidat, puis revue et validation propriétaire avant merge. Vérifier Vercel Production READY sur le SHA de fusion et déclencher un seul 500-ramp officiel à la fois. Contrôler P95 Dashboard et les échantillons d’attente PostgreSQL ; obtenir une attribution anonymisée avant de modifier une transaction métier. Même un échantillon à zéro ne prouve pas à lui seul la disparition de la cause. Pour chaque palier 500 → 1 000 → 2 500 → 5 000, appliquer les profils ramp, soak puis spike et les preuves exigées par le workflow existant. Revert applicatif si nécessaire.

Le [run CI 50017615919](https://github.com/Bandsman942/dtsc-platform/actions/runs/50017615919) sur `5996e4e` valide les contrôles de qualité, de migration et de livraison. La recette navigateur authentifiée n’a pas été exécutée sur ce SHA. La PR porte désormais le label Collaboration pour inclure cette recette : les lectures des réunions et conversations de l’agenda sont directement concernées. Le benchmark en production et l’origine de la transaction inactive ne sont pas démontrés.

## SCALE-7K-A — Diagnostic temporel du 500-soak et des transactions courtes (#795)

Sur `main@cc111ffa6733a3ba42340cf42302bd52deb4c08f`, 500-ramp #38068564282 PASS, mais 500-soak #38128821947, #38133052922 et #38364600810 FAIL. Le dernier : global P95/P99 1 134,73/2 504,76 ms, Dashboard 1 427,43/3 133,67 ms, Enterprise/Shop/Collaboration P99 2 154,37/2 266,86/2 340,07 ms et idle-in-transaction max 1 (<100 ms). Isolation 100 %, Redis OK, DB max 7,55 % connexions. Ces résultats suggèrent une instabilité de queue au plateau, sans prouver un mécanisme unique.

Cette tranche instrumente **sans relâcher aucun seuil** cinq fenêtres écoulées k6 `[0–5), [5–10), [10–15), [15–20), [20m+]` uniquement pendant le profil soak. Les tendances agrègent global et Dashboard P50/P95/P99 (durée HTTP complète). Les fenêtres suivent le temps total depuis le début du run, incluant montée et descente : ne pas confondre la fenêtre initiale avec un plateau à pleine charge. Aucun tag tenant/personne, aucune métrique additionnelle bloquante. Une valeur `null` signifie une absence de données pour une fenêtre, **pas un succès**.

Dans la requête **existante** `pg_stat_activity`, on ajoute trois agrégats strictement numériques et anonymes des connexions `idle in transaction` classées par `wait_event_type` Client / Lock / other. On n'extrait aucun SQL, PID, client, username, tenant, application_name ou adresse. Le rapport sanitizé conserve le nombre total d'échantillons concernés et au plus 16 événements `{timestamp UTC, count, clientWait, lockWait, otherWait, maxAgeSeconds}`. L'artefact contient toujours les observabilités individuelles déjà collectées. Aucun nouveau tour DB ni sonde de fréquence accrue.

**Interprétation requise** : comparer les fenêtres temporelles des P95/P99 aux échantillons de connexions/idle, phases Shop/Collaboration `access/data`, erreurs et ressources Vercel. Une observation Client-wait ne prouve pas l'identité du code responsable et n'autorise pas à relâcher `maxIdleInTransaction === 0`. Les logs d'erreur Vercel du 13 octobre comportent quelques échecs de streaming IA, dont la causalité avec la latence Dashboard n'est pas démontrée.

**Décision et dette** : il s'agit de la première tranche de diagnostic de SCALE-7K, pas d'une réparation vérifiée du 500-soak. Correctif runtime ultérieur à prendre dans l'Issue **#788** à partir de l'artefact instrumenté. Pas de modification des SLO globaux/sectoriels, Dashboard P99 temporaire <2 500 ms à 500 VUs jusqu'au 2026-11-10T00:00Z, isolement 100 %, Redis ou idle zéro. Après CI et Production READY sur nouveau SHA, OWNER doit relancer `RUN_SCALE7_500_RAMP` sur #360, puis `RUN_SCALE7_500_SOAK` seulement si ramp PASS même SHA ; jamais spike ni 1 000 avant soak PASS. Rollback : revert PR, sans migration.

## SCALE-7J-B — réduction de fan-out des droits ERP au palier 500 VUs (#793)

Le run Production `38059052637` sur SHA `a207bedaad09c2b47a4179a3ce6c900af9882f95` reste FAIL : global P95/P99 1 069/2 642 ms ; Dashboard 1 459/3 691 ms ; Enterprise P99 2 240, Shop 2 313, Collaboration 2 432 ms. Isolation 100 %, idle-in-transaction max 0, Redis OK, connexion DB max 7,21 %. Les phases `access` observées dans Shop (P99 1 249 ms) et Collaboration (P99 1 839 ms) orientent vers le fan-out des contrôles d'accès, **sans démontrer à elles seules une cause unique**.

`getEnterpriseAccessSnapshot` lisait d'abord son membership et ses modules/son sous-secteur, puis appelait `getOrganizationEntitlements`, qui recharge déjà une liste complète de modules activés et de sous-secteur. Désormais, les modules et le sous-secteur sont réutilisés depuis le **même snapshot d'entitlement courant**. Le comportement canonique/alias, les modules désactivés, les dépendances et tous les refus de permission restent inchangés. Si les entitlements ne peuvent pas être résolus, la branche de repli conserve la lecture et les refus précédents ; elle n'accorde aucun droit sans membership.

Dans `getEnterpriseCoreV2Access`, les deux vérifications indépendantes `requireEnterpriseMembership` et `resolveEnterpriseModuleCapabilities` sont lancées simultanément, **et les deux doivent réussir**. Aucune élévation de privilège, cache de droits ou nouvelle connexion persistante ; pour les lectures autorisées, la fenêtre d'attente séquentielle est réduite. Les refus peuvent effectuer deux lectures simultanées plutôt qu'une, coût surveillé.

**Invariants** : tous les SLO, la tolérance temporaire Dashboard < 2 500 ms uniquement à 500 VUs jusqu'au 2026-11-10 UTC, isolation tenant parfaite, idle-in-transaction strictement 0, quotas/entitlements et politiques RBAC demeurent opposables. Cette refactorisation ne constitue **pas** une preuve de P95/P99 amélioré avant un run Production du SHA exact.

Après Quality gates + merge + Vercel Production READY + Release, le propriétaire seul relance `RUN_SCALE7_500_RAMP` sur l'Issue #360. Comparer les nouvelles phases `access/data` Shop/Collaboration et les P95/P99 tous workloads. 500-soak interdit et #779/#788 ouverts tant que le run ne donne pas PASS. Revert de la PR si régression de permissions ou performance.

## SCALE-7J — Diagnostic comparatif des latences 500-ramp (#788)

Run #38054793062 sur Production `777190f` : FAIL, global P99 2 217,39 ms, Dashboard P95 1 080,19 ms, Shop P99 2 342,53 ms, Collaboration P99 2 215,55 ms. Dashboard P99 2 383,61 ms respecte le plafond provisoire à 500 VUs de #789 (<2 500 ms, expiration 2026-11-10 UTC). Isolation 100 %, Redis OK, DB 6,44 %, idle-in-transaction max 0 sur ce run uniquement.

Correction ciblée : `/dashboard` réutilise dans `AppShell` la session déjà vérifiée via `getSession` et `requireUser` durant la même requête ; les autres pages conservent leur propre `getSession`. Aucun cache d'authentification ni suppression de permission.

Instrumentation : les GET autorisés des routes Shop ventes et Collaboration tâches exposent un header `Server-Timing` purement numérique (`access` : contrôle d'accès ; `data` : lecture métier paginée) et attachent les mêmes chiffres au `ApiLog` existant. Les refus ne changent pas. Aucun ID client, user, session ou tenant dans le header, aucun nouveau polling ou round-trip DB.

Le profil k6 agrège ces durées uniquement pour les réponses 2xx via quatre tendances diagnostiques `scale7_shop_*` et `scale7_collaboration_*`. Le rapport sanitizé publie les P50/P95/P99 de `http.serverPhases`, sans identifiants et avec `null` lorsqu'un timing manque (jamais un faux PASS). Comparer ces phases aux durées HTTP totales pour localiser les ralentissements ; le logger AppShell `DTSC_APP_SHELL_PERF_LOG` existe déjà et demeure désactivé par défaut.

Tous les seuils et la règle idle-in-transaction strictement zéro sont préservés. Les résultats de cette PR ne certifient pas la capacité. Prochain 500-ramp uniquement après merge, Production READY sur SHA exact et déclenchement OWNER sur #360 ; pas de 500-soak ni clôture de #779/#788 sans résultat PASS. Rollback via revert conforme à docs/CONTRIBUTING.md.

## SCALE-7 — politique temporaire P99 Dashboard 500 VUs (#789)

**Décision explicite du propriétaire du 10 octobre 2026.** Seul le workload Dashboard bénéficie provisoirement d'un P99 **strictement inférieur à 2 500 ms** à **500 VUs**. Fenêtre UTC du **2026-10-10T00:00:00Z inclus** au **2026-11-10T00:00:00Z exclus**. À expiration, le P99 **< 2 000 ms** est restauré automatiquement. Pour les stages **1 000, 2 500, 5 000 VUs**, le Dashboard reste toujours à **< 2 000 ms**.

Source unique versionnée : `scripts/load/scale7-dashboard-p99-policy.json`. Le seuil k6 et la gate du rapport sont calculés depuis cette même source ; le rapport conserve limite appliquée, statut temporaire, date de fin et Issues **#789 / #788**. Pas de variable d'environnement permettant de repousser l'expiration ni de changer le seuil.

Invariants : Dashboard P95 **< 1 000 ms** ; global et workloads Enterprise/Shop/Collaboration P95/P99 **< 1 000/< 2 000 ms** ; HTTP failed < 1 %, isolation 100 %, DB sans épuisement, Redis toujours disponible, **noIdleInTransaction = maxIdleInTransaction === 0** sans exemption pour les sessions **<100 ms**. Ne pas augmenter les pools Prisma ou contourner les contrôles de progression/OWNER.

Origine : run 500-ramp Actions **#38049082880** sur `main@99a5cd6ccd82501cd3b1194d6dd3ef4a69540878` : **FAIL**, Dashboard P95/P99 **792,65/2 293,60 ms**, global P95/P99 **539,96/1 900,19 ms**, session idle-in-transaction courte (max 1), isolation 100 %, Redis OK, DB 6,10 %. Cet ajustement de SLO **n'améliore pas les performances** et ne ferait pas passer ce run tant que le contrôle idle reste non nul.

**Revue au 24 octobre 2026**. **Rétablissement automatique au 10 novembre 2026 UTC**, avec suivi durable de performance/transaction dans l'Issue **#788**. L'Issue **#779** reste ouverte jusqu'à un véritable nouveau 500-ramp PASS sur le SHA Production livré, puis 500-soak seulement après PASS. Aucun Preview Vercel ; rollback par revert de cette PR sans migration Prisma.

## SCALE-7I — chevauchement des lectures du workspace Dashboard

Le 500-ramp `37466782724` sur `main@c839d19a1f65710b46cc7205e9f5257bf7f25eb4` reste FAIL avec global P95/P99 **1 058,76 / 2 221,80 ms** et Dashboard **1 425,44 / 2 472,28 ms**, alors que l’isolation tenant est à 100 %, Redis est OK et la base reste sous 7 % d’utilisation.

SCALE-7I (#779) traite uniquement le séquencement du workspace Dashboard :

- les lectures qui ne dépendent pas des memberships sont lancées immédiatement ;
- seul le scope notifications attend la résolution des memberships ;
- les promesses support, conversations, billing, commercial et identity links continuent pendant cette résolution au lieu d’attendre une phase suivante ;
- aucun cache, aucune nouvelle source de vérité, aucun changement RBAC ou entitlement n’est introduit ;
- les seuils SCALE-7 et la gate idle-in-transaction zéro restent inchangés.

Le 500-soak reste bloqué tant qu’un nouveau 500-ramp sur le SHA Production livré n’est pas PASS.

## SCALE-7H — suppression des relectures Dashboard et Collaboration

Le run 500-ramp `37426549774` sur `main@312033fab1ea8603df3bf15453c4046cee031ad3` échoue encore sur le P99 global, le Dashboard et le P99 Collaboration alors que l’isolation reste à 100 %, Redis est OK et la base plafonne à 5,99 % d’utilisation.

SCALE-7H (#777) supprime des lectures redondantes sans cache de droits :

- le Dashboard transmet à l’AppShell le compteur de relations et le snapshot des memberships déjà chargés par `getPersonalWorkspaceSummary()` ;
- ce snapshot inclut logo et branding depuis la lecture membership existante, sans requête supplémentaire ;
- le compteur de messages Collaboration non lus devient un unique `collaborationGroupMessage.count` relationnel borné par groupe actif, membership actif, contexte autorisé et état de lecture ;
- les autres pages conservent l’AppShell autonome ;
- aucun seuil SCALE-7 ni contrôle idle-in-transaction n’est assoupli.

Le 500-soak reste interdit tant qu’un nouveau 500-ramp sur le SHA Production livré n’est pas PASS.

## SCALE-7G — fermeture du résidu 500-ramp AppShell

Le 500-ramp Production `37162367435` sur `main@f725fe1ff149ceac11f00ffed6824e256806181a` a exécuté k6 jusqu’au bout et localise le résidu de capacité au Dashboard :

- HTTP failed : **0 %** ;
- global P95/P99 : **592,41 / 1 966,41 ms** — PASS ;
- Dashboard P95/P99 : **1 034,01 / 2 525,42 ms** — FAIL ;
- Enterprise : **270,06 / 1 467,74 ms** — PASS ;
- Shop : **386,43 / 1 734,88 ms** — PASS ;
- Collaboration : **394,78 / 1 805,15 ms** — PASS ;
- isolation tenant : **100 %** ;
- DB max : **5,77 %** ;
- Redis : **OK** ;
- idle-in-transaction : maximum **1**, âge maximal observé **0 s**.

SCALE-7G (#775) réduit le fan-out exact du rendu `/dashboard` sans créer de cache de droits ni de seconde politique d’accès :

- l’AppShell peut recevoir les compteurs notifications/invitations déjà calculés par le workspace Dashboard ; les autres pages conservent leur résolution autonome ;
- le dossier `hrcfoEmployee` n’est interrogé qu’en contexte `DTSC_INTERNAL` ;
- navigation ERP et décision `ADMIN_DASHBOARD` sont dérivées d’un unique snapshot produit par le résolveur d’accès canonique ;
- les blocs d’activité réutilisent l’entitlement déjà chargé et court-circuitent les vérifications bloc par bloc uniquement pour un rôle administrateur entreprise dont le membership actif a déjà été prouvé ;
- l’observabilité publie désormais uniquement des compteurs agrégés idle-in-transaction <100 ms, ≥100 ms et ≥1 s afin de distinguer un état transitoire d’une attente persistante ;
- la gate de certification reste inchangée : **toute** session idle-in-transaction observée fait échouer `noIdleInTransaction`.

Aucun SLO n’est abaissé, le pool Prisma n’est pas augmenté et le 500-soak reste interdit tant qu’un nouveau 500-ramp sur le SHA Production de SCALE-7G n’est pas officiellement PASS.

## SCALE-7F — fermeture du 500-soak Dashboard

Deux soaks consécutifs sur `main@7cc7cca3a5ff352e4445b6cd9d74fbfb36130bef` ont confirmé un hotspot Dashboard sous plateau long, alors que la capacité DB globale reste faible (< 9 %), Redis reste OK et l’isolation tenant reste à 100 %.

- run `37021376106` : Dashboard P95/P99 1 618,11 / 2 598,45 ms ;
- run `37022663945` : Dashboard P95/P99 1 255,12 / 2 429,49 ms ;
- le second run fait passer Enterprise, Shop et Collaboration sous leurs seuils ;
- `idle-in-transaction` reste observé au maximum à 1 session, avec un âge de 0 à 0,01 s ; la gate reste strictement zéro.

SCALE-7F (#771 / PR #772) réduit le nombre de round-trips exacts du Dashboard sans cache ni approximation :

- `requireUser(session)` réutilise `idleTimeoutMinutes` déjà signé dans le JWT et ne relit la préférence en DB que pour une ancienne session ne contenant pas cette valeur ;
- `listUserIdentityLinksForWorkspace` résout le lien et l’organisation dans une seule requête SQL tenant/user-scoped ;
- abonnement personnel, usage du jour et nombre de documents sont regroupés dans une seule projection DB exacte ;
- les notifications, permissions et règles d’accès restent sur leurs chemins canoniques ;
- les SLO restent P95 < 1 000 ms et P99 < 2 000 ms ;
- `noIdleInTransaction` reste strictement `maxIdleInTransaction === 0`.

Aucun 500-spike n’est autorisé avant un nouveau 500-soak officiellement PASS.

## SCALE-7E — progression fondée sur les preuves CI_PROVEN

Le run Production SCALE-7D `37014598384` sur `main@649aeeae55f005827630d09e4f28a876bb3c918f` a certifié le 500-ramp **PASS**. Le 500-soak suivant (`37016167904`) a été bloqué avant k6 parce que l'ancien verrou de progression lisait le registre versionné `data/scalability/scale7-certifications.json`, encore vide et jamais alimenté automatiquement par le workflow.

SCALE-7E (#768 / PR #769) sépare désormais clairement deux responsabilités :

- le **registre versionné** reste une archive secret-free destinée à l'affichage CTO et à l'archivage manuel ;
- le **verrou d'exécution** consomme les preuves `CI_PROVEN` publiées par `github-actions[bot]` sur l'Issue #360 et recoupe chaque `githubRunId` avec l'API GitHub Actions.

Une preuve de progression n'est acceptée que si le run référencé est un vrai run SCALE-7 terminé en `success`, sur `main`, avec le SHA déclaré dans le résultat. Une preuve d'un SHA parent peut rester valable après un hotfix de gouvernance uniquement si le diff jusqu'au SHA courant ne touche que les fichiers SCALE-7 de workflow, vérification, QA et documentation explicitement autorisés. Tout changement applicatif/runtime invalide automatiquement la preuve et impose une nouvelle certification du profil préalable.

Ainsi, le ramp PASS `37014598384` reste admissible après SCALE-7E, mais il ne pourrait pas être réutilisé après une nouvelle modification de code applicatif.


## SCALE-7D — fermeture du workload Dashboard après #761

Les runs Production SCALE-7C sur `main@c2fb6051d6d4d12315000dab5e04fc3a92edb9af` ont fermé les régressions globales, isolation et idle-in-transaction. Le run #91 (`37004079918`) reste officiellement FAIL uniquement parce que le workload Dashboard dépasse encore les seuils : P95 1 149,06 ms et P99 2 447,86 ms, alors que les seuils restent P95 < 1 000 ms et P99 < 2 000 ms.

SCALE-7D (#764 / PR #765) :
- lance les lectures memberships et identity-links en parallèle ;
- borne la seconde rafale du workspace à neuf tâches DB-backed, cohérente avec `connection_limit=9` ;
- remplace le chargement des entitlements ERP complets par un résumé commercial workspace basé sur le contexte commercial canonique, sans charger modules ERP ni sous-secteur ;
- conserve tous les compteurs et données visibles exacts ;
- ajoute au rapport sanitizé les gates P95/P99 de Dashboard, Enterprise, Shop et Collaboration ;
- publie les percentiles workloads dans le commentaire OWNER afin que le statut du rapport ne puisse plus diverger de l'enforcement k6.

Aucun SLO n'est abaissé, aucun cache de droits n'est ajouté et aucun 500-soak n'est autorisé avant un 500-ramp officiellement PASS.

## SCALE-7C — fermeture du 500-ramp après #755

Le run Production `36987070876` sur `main@8597e83074acb9dc86c261d0a20ef4c00e5b18ab` reste **FAIL** malgré une forte amélioration : P95 1 034,80 ms, P99 2 197,14 ms, isolation 99,9142 % et un échantillon idle-in-transaction non nul. SCALE-7C (#760 / PR #761) conserve les mêmes SLO et `connection_limit=9`.

Le hotfix :
- réutilise la session déjà vérifiée par `/dashboard` et parallélise la lecture utilisateur avec sa préférence de durée de session, supprimant deux étapes séquentielles du chemin critique sans modifier les données affichées ;
- réutilise le fuseau de l’organisation déjà autorisée dans `business-context` et supprime une relecture `Organization` ;
- retente une sonde d’isolation une seule fois et uniquement après un échec transport (`status=0`), sans jamais transformer le timeout en succès ; la gate reste exactement 100 % ;
- conserve la gate idle-in-transaction à zéro et archive désormais le nombre maximal et l’âge maximal observés, sans SQL, utilisateur, tenant ni identifiant sensible.

Aucun 500-soak n’est autorisé avant un nouveau 500-ramp PASS en Production.
Si la nouvelle télémétrie confirme une session idle-in-transaction persistante, sa correction sera tracée par une Issue dédiée à partir de cette preuve Production ; aucune cause n’est présumée avant mesure.

Issue: #360
Parent programme: #352
Depends on: #359 / SCALE-6

## Objective

Certify DTSC Platform progressively at **500 → 1,000 → 2,500 → 5,000 simultaneous users** without turning a target into an unsupported capacity claim.

Each stage is tested with three explicit profiles:

- `ramp`: progressive ramp-up plus bounded plateau;
- `soak`: longer plateau for saturation/leak detection;
- `spike`: fast rise/drop/re-rise resilience.

A stage is certified only when all required profiles have archived PASS evidence for the relevant SHA/environment.

## Workload contract

`scripts/load/scale7-staged-certification.js` uses at least two authenticated tenant contexts and mixes:

- dashboard reads;
- notifications;
- common enterprise/ERP reads;
- Shop/Retail reads;
- collaboration reads;
- a low-frequency real AI request path governed by SCALE-6;
- explicit cross-tenant probes that must stay 403/404.

By default, the workflow provisions its dedicated multi-tenant auth pool through **GitHub Actions OIDC**. No cookie secret is required for this path.

The application accepts the provisioning request only when the OIDC token is cryptographically valid and all claims match the exact DTSC contract:

- issuer `https://token.actions.githubusercontent.com`;
- audience `dtsc-scale7`;
- repository `Bandsman942/dtsc-platform`;
- ref `refs/heads/main`;
- workflow `.github/workflows/scale7-staged-certification.yml`;
- event `issue_comment` or `workflow_dispatch`.

The managed pool uses two fixed synthetic organizations, no customer data, and synthetic identities that cannot authenticate with a product password. Sessions are signed by the application at run time and remain only in the GitHub Actions runner environment. The returned topology is never written to Issues, artifacts or the versioned certification registry.

The same OIDC verifier authorizes **only** `GET /api/admin/scalability/observability` for this exact workflow. An OIDC request must also carry an exact same-origin `Origin` header. The route keeps its existing `SECURITY_READ` path for human CTO users; OIDC is not a general Console bypass and does not authorize any other Administration DTSC route.

Because `/api/admin/*` is normally session-gated by `middleware.ts`, the middleware delegates only this exact observability path when a Bearer header is present. That delegation grants no access by itself: invalid or non-SCALE-7 bearers still fail in the route verifier. All other Admin APIs remain session/context protected in middleware.

To avoid measuring per-user AI/rate-limit ceilings as if they were platform capacity, the governed pool is deliberately larger than the minimum contract: it uses approximately **10% of the VU target**, i.e. 50 / 100 / 250 / 500 unique sessions for 500 / 1,000 / 2,500 / 5,000 VU, split across the two synthetic tenants.

An operator may still provide `SCALE7_AUTH_CONTEXTS_JSON` as an **operator override**. When present, the workflow uses it instead of OIDC provisioning. The same harness validation still requires at least two distinct tenants, unique sessions and the stage-specific minimum `max(8, ceil(targetVus / 100))`.

The AI path remains mandatory and intentionally represents about 1% of iterations so SCALE-6 user/organization/provider ceilings remain a governed subsystem rather than dominating the whole workload.

For SCALE-7B, that 1% workload uses the canonical **Enterprise AI** route `POST /api/enterprise/ai/chat`, bound to the current synthetic tenant with `useKnowledge=false` and `useTools=false`. The previous `/api/chat/v2` path is a PERSONAL chatbot surface and therefore measured STARTER/personal admission ceilings instead of the Enterprise organization provisioned for SCALE-7; it is no longer used as the representative Enterprise AI capacity probe.

Use only the managed synthetic organizations or an equivalent dedicated operator pool. Never point the certification harness at real customer records.

## SLO gates

Every run enforces:

- HTTP failure rate < 1%;
- aggregate P95 < 1,000 ms;
- aggregate P99 < 2,000 ms;
- checks > 99%;
- cross-tenant probe success = 100%;
- PostgreSQL connection utilization < 80%;
- no connection exhaustion;
- no idle-in-transaction sessions;
- Redis never observed as `UNAVAILABLE`.

The report additionally archives throughput, DB pressure, Redis state, queue state and AI concurrency/throttling signals.

## 500-ramp remediation baseline

The Production run `36906230174` on `main@036f550c1c9c470e335aa02b558b3be97d602def` established the SCALE-7B baseline after the Prisma pooled candidate 9:

- HTTP failure rate: 0.6218% — PASS;
- checks: 99.376% — PASS;
- tenant isolation: 100% — PASS;
- P95: 1,190.43 ms — FAIL;
- P99: 3,118.61 ms — FAIL;
- Dashboard: 1,950.49 / 3,504.73 ms;
- Shop/Retail: 1,206.44 / 2,598.60 ms;
- Collaboration: 871.71 / 2,284.22 ms;
- Enterprise: 725.13 / 1,776.83 ms;
- PostgreSQL: 63 / 901 max connections (6.99%), no P2024, no idle-in-transaction;
- Redis: OK.

SCALE-7B keeps `connection_limit=9` and all SLOs unchanged. Its first remediation targets are therefore application read-path fan-out and the representative AI surface, not additional database pool growth.

## Stage progression

The workflow enforces progression from **CI_PROVEN GitHub Actions evidence**, not from the static archive registry. `soak` requires a PASS `ramp` at the same stage, `spike` requires PASS `ramp` + `soak`, and 1,000/2,500/5,000 cannot start until the previous stage has PASS evidence for all three profiles.

The verifier reads only `SCALE7_RESULT_JSON` comments emitted by `github-actions[bot]` on Issue #360, validates the referenced Actions run and SHA, and fails closed when evidence is absent or inconsistent. A parent-SHA proof is reusable only across a bounded governance-only SCALE-7 diff; any application/runtime file change invalidates that lineage.

## Execution

Workflow: `.github/workflows/scale7-staged-certification.yml`

Manual inputs:

1. stage: 500 / 1,000 / 2,500 / 5,000;
2. profile: ramp / soak / spike;
3. exact confirmation: `RUN_SCALE7_CERTIFICATION`.

Required configuration:

- secret `VERCEL_AUTOMATION_BYPASS_SECRET`.

SCALE-7 no longer requires a human CTO session cookie. The workflow mints short-lived GitHub Actions OIDC tokens with audience `dtsc-scale7` and uses them only for the governed auth-pool endpoint and the Scalability observability snapshot. The normal Administration DTSC UI still requires a human session with `SECURITY_READ`.

Optional configuration:

- secret `SCALE7_AUTH_CONTEXTS_JSON` — operator override only. Without it, the workflow mints a GitHub Actions OIDC token and requests the managed synthetic pool from `/api/internal/scale7/auth-pool`.

Governed fallbacks reduce duplicate Production configuration:

- application origin: `SCALE7_LOAD_BASE_URL` overrides `SCALE1_LOAD_BASE_URL`; if neither repository variable exists, the canonical Production origin `https://app.dtsc-platform.com` is used.

The older SCALE-7 CTO-cookie fallback from #687 is intentionally superseded for this workflow because a human session can expire before a certification run. SCALE-1 may continue to use its own governed CTO session contract. SCALE-7 instead renews its short-lived OIDC authorization while sampling observability.

This does not weaken the workload topology. A dedicated SCALE-7 multi-tenant identity pool remains mandatory; it is either generated through the governed OIDC path or supplied explicitly by the operator override.

No workflow runs on push, pull request or schedule.

### Owner-only Issue #360 trigger

The repository OWNER may trigger the same bounded workflow by posting an exact command on Issue #360:

- `RUN_SCALE7_500_RAMP`, `RUN_SCALE7_500_SOAK`, `RUN_SCALE7_500_SPIKE`;
- the same form for `1000`, `2500` and `5000`.

The workflow rejects non-OWNER authors, comments outside #360 and unsupported commands. It does not bypass the versioned progression gate. After an owner-triggered run it posts a `SCALE7_RESULT_JSON` secret-free summary back to #360 so the evidence can be archived through the normal PR/CI path.

## Archived certification registry

GitHub Actions artifacts are the execution evidence. After a real run, download the sanitized `scale7-certification-report.json` and archive only its safe summary:

```bash
node scripts/load/archive-scale7-certification.mjs path/to/scale7-certification-report.json
```

This updates `data/scalability/scale7-certifications.json`. The versioned registry is intentionally secret-free and feeds **Administration DTSC → CTO → Scalabilité**, where archived certification is shown separately from live observability.

The registry stores no cookie, DSN, tenant identifier, prompt, response body or provider secret.

## Promotion rule

Do not attempt a higher user stage until the prior stage has the required PASS evidence. A FAIL is an engineering signal, not something to bypass.

## Rollback

All SCALE-7 repository changes are additive application/QA/workflow/documentation changes. Rollback is a revert. No Prisma migration is introduced by this iteration.

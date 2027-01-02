# Modèle d’accès Console DTSC

La décision serveur combine : session, contexte `DTSC_INTERNAL`, rôle global, bloc administratif, poste interne, permission individuelle et capacité demandée.

`requireConsoleCapability()` est l’autorité pour les API. La visibilité d’une section ne donne aucune mutation. Une route fondée sur le seul rôle global n’est pas conforme. Les reason codes incluent `UNAUTHENTICATED`, `NOT_DTSC_INTERNAL`, `SECTION_FORBIDDEN`, `CAPABILITY_REQUIRED`, `INDIVIDUALLY_DENIED`, `SECTION_READ_ONLY`, `ADMIN_ROLE_REQUIRED`, `ADMIN_ROLE_RESERVED`, `LAST_ADMIN_PROTECTED` et les codes métier.

Les données sensibles ont un contrôle additionnel : export, webhook, paramètres, rôle, organisation et facturation. Un utilisateur `CLIENT` ne reçoit jamais un accès Console. Le dernier administrateur global ou organisationnel est protégé.

## Ordre de décision (#1420)

`getConsoleAccessDecision()` et `canAccessAdminSection()` appliquent le même ordre :

1. `CLIENT` : refusé. `ADMIN` : autorisé. Une permission individuelle ne change ni l’un ni l’autre.
2. Refus individuel actif : refusé, quels que soient le rôle, le bloc et le poste. Un refus de rubrique (`admin.section.<bloc>.read`) vaut pour toutes les capacités de cette rubrique.
3. Autorisation individuelle active : autorisé.
4. Bloc du rôle et, pour les rubriques HR & CFO, SCO, COO, CEO, MPO, CTO et LA, poste officiel.

Un refus expiré, révoqué ou à venir ne compte pas. Le rôle `SUPPORT` traite les tickets seulement s’il peut les lire. `overview` et `module-maturity` partagent un bloc, comme `content` et `public-site` : refuser le bloc refuse les deux.

## Comptes administrateur (#1420)

- Seul un compte `ADMIN` donne le rôle `ADMIN`, ou change le rôle ou le statut d’un `ADMIN` : 403 `ADMIN_ROLE_RESERVED` sinon. `CONSOLE_USERS_MANAGE` ne suffit pas.
- Personne ne change son propre rôle : 409 `SELF_ROLE_CHANGE_PROTECTED`.
- Créer un compte `ADMIN` demande une vérification récente de l’identité : 428 `STEP_UP_REQUIRED`. `POST /api/admin/users` accepte 60 créations par heure et par personne : 429 `RATE_LIMITED`.

## Lecture des comptes (#1420)

Un écran nomme dans `select` les colonnes qu’il affiche. Le client Prisma partagé retire la colonne d’authentification de toutes les lectures de `User`, relations comprises ; les routes de connexion et de vérification d’identité la demandent par son nom.

Contrôle : `pnpm qa:console-access-model`, qui exécute les vrais modules pour chaque rôle et chaque capacité.

## Origine d’un droit (#1533)

`explainConsoleRights()` dans `lib/console/console-navigation.ts` explique chaque rubrique dans l’ordre de décision ci-dessus. La page, le menu et la fiche d’un compte lisent la même réponse : `getConsoleSectionAccess()` pour ouvrir, `canManageConsoleSection()` pour modifier. Les droits portent les noms du menu (`lib/admin-access.ts`, `lib/console/console-capability-catalog.ts`).

## Consulter et gérer un espace de poste (#1424)

Les espaces HR & CFO, SCO, COO, CEO, MPO, CTO et LA ont deux permissions individuelles :

| Permission | Effet |
|---|---|
| `admin.section.<bloc>.read` | Ouvre l’espace en consultation. |
| `admin.section.<bloc>.manage` | Ouvre l’espace et permet d’y créer, modifier et archiver. Aucun registre interne ne supprime (#1512). |

`canManageAdminSection()` autorise l’écriture à l’administrateur, au titulaire du poste officiel et à la personne qui a la permission « Gérer ». Le titulaire garde tous ses gestes, que l’espace soit ouvert par son rôle ou par une permission. Un refus de `manage` laisse la consultation ; un refus de `read` ferme tout.

Une permission `read` donnée avant la v1.72.0 à une personne sans le poste devient une simple consultation. Pour lui rendre l’écriture, un administrateur donne « Gérer l’espace ».

Les validations de paie et de prestations vérifient en plus le poste officiel dans leur service : « Gérer » ne permet pas de valider.

## Entrée unique des écritures (#1424)

`requireConsoleWrite(req, portée, { identity, perHour })` applique, dans cet ordre :

1. l’accès : une capacité, `{ block }` pour un espace de poste, ou `"ADMINISTRATOR"` ;
2. la limite de débit : 300 écritures par heure, par personne et par portée, sauf limite plus stricte de la route ;
3. la confirmation d’identité quand `identity` nomme une action sensible : 428 `STEP_UP_REQUIRED`, refus journalisé.

Quand l’action dépend du contenu envoyé, la route appelle `requireRecentIdentity()` après la validation. L’identité est demandée pour :

- les droits : matrice d’accès, permissions individuelles, rôle et statut d’un compte, création d’un administrateur ;
- la plateforme : réglages, identité publique, politique IA, serveurs MCP, offres ;
- un client : statut, archivage, abonnement, administrateur d’entreprise ;
- un envoi à tout le monde : diffusion générale et newsletter, écrites dans le journal d’audit ;
- un dossier interne : toute suppression, et l’écriture d’un collaborateur, d’un poste ou d’un compte financier.

Côté écran, `consoleFetch()` remplace `fetch()` pour ces écritures. Sur un 428, elle ouvre `ConsoleIdentityDialog`, puis renvoie la même requête : la saisie reste en place.

## Second accord (#1434)

Réglage `AppSetting.consoleSecondApproval`, faux par défaut. `PUT /api/admin/access` l’active pour un administrateur si `canStartApprovals()` trouve un CEO et un COO différents. Le désactiver crée une demande comme les autres.

| Geste | Action | Approbateur |
|---|---|---|
| Rôle Administrateur, retour d’un administrateur suspendu, compte créé administrateur | `ADMIN_ROLE`, `ADMIN_RESTORE` | CEO |
| Permission individuelle accordée, refus levé, rubrique ouverte à un rôle | `PERMISSION_ALLOW`, `PERMISSION_RESTORE`, `ACCESS_MATRIX` | CEO |
| Collaborateur ajouté, salaire ou poste changé, départ d’un CEO ou d’un COO, retour d’un collaborateur parti, code d’un poste | `EMPLOYEE_CREATE`, `EMPLOYEE_CHANGE`, `POSITION_CODE` | CEO |
| Client suspendu ou archivé, abonnement arrêté par son statut ou une date passée | `CLIENT_STATUS`, `CLIENT_ARCHIVE`, `SUBSCRIPTION_STEP`, `SUBSCRIPTION_TERMS` | COO |
| Règle désactivée | `APPROVAL_RULE_OFF` | CEO |

- **Qui décide** : `approversFor()` retire l’auteur et la personne concernée, puis passe à l’autre poste s’il ne reste personne. Sans approbateur, la route répond 409 `NO_APPROVER` et n’écrit rien. Le titulaire est lu au moment de la décision : poste officiel, dossier ni parti ni suspendu, compte actif et non client.
- **Demander** : la route appelle `holdForSecondApproval()` après ses propres contrôles et juste avant d’écrire. Sans motif : 428 `APPROVAL_REASON_REQUIRED`, et `consoleFetch()` ouvre la fenêtre du motif. Avec motif : 202 et l’en-tête `x-console-approval: requested`. Un écran teste `awaitsApproval()` avant d’annoncer un enregistrement.
- **Décider** : `POST /api/admin/access` avec identité confirmée. `decideApproval()` verrouille la demande, revérifie les droits de l’auteur et l’état du dossier, puis écrit le changement et la réponse dans la même transaction. Une seconde réponse reçoit `CLOSED`. Un dossier modifié entre-temps donne `OBSOLETE`.
- **Garder** : `ConsoleApprovalRequest` conserve l’avant, l’après, le motif et les deux noms. Le contenu à rejouer est vidé dès la fermeture. Une demande ne contient jamais de mot de passe : un compte créé administrateur s’ouvre avec le rôle Client, puis le rôle est demandé.
- **Couper reste immédiat** : suspendre un compte, retirer un rôle ou une permission, refuser un accès, fermer une rubrique. `tellAccessCut()` avertit le CEO et le COO.
- Personne ne demande pour soi : changer son propre salaire, son poste ou son dossier est refusé, même avec un second accord (#1512).
- Personne d’autre que l’auteur et l’approbateur ne lit une demande.

Contrôle : `pnpm qa:console-approvals` exécute la règle et échoue si une nouvelle route écrit un poste, un salaire, une permission ou l’état d’un client sans passer par là. `tests/e2e/issue-1434-console-approvals.spec.mjs` joue les parcours sur une base réelle.

Retour arrière : désactiver la règle, ou revert de la PR. La table et le réglage restent, sans effet.

## Dernier administrateur (#1424)

`applyProtectedUserMutation()` contrôle et écrit dans une transaction qui verrouille les administrateurs actifs. Deux retraits simultanés passent l’un après l’autre et le second reçoit 409 `LAST_ADMIN_PROTECTED`. Le dernier administrateur d’une entreprise cliente est protégé de la même façon.

## Lectures (#1424)

`oncePerRender()` partage la lecture des permissions et du poste pendant le rendu d’une page. Une route d’API les relit à chaque appel.

Contrôle : `pnpm qa:console-write-guards` trouve chaque route d’écriture de `app/api/admin` et l’appelle avec six profils. Une nouvelle route sans contrôle commun fait échouer la QA.

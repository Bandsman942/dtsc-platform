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

## Consulter et gérer un espace de poste (#1424)

Les espaces HR & CFO, SCO, COO, CEO, MPO, CTO et LA ont deux permissions individuelles :

| Permission | Effet |
|---|---|
| `admin.section.<bloc>.read` | Ouvre l’espace en consultation. |
| `admin.section.<bloc>.manage` | Ouvre l’espace et permet d’y créer, modifier et supprimer. |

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

## Dernier administrateur (#1424)

`applyProtectedUserMutation()` contrôle et écrit dans une transaction qui verrouille les administrateurs actifs. Deux retraits simultanés passent l’un après l’autre et le second reçoit 409 `LAST_ADMIN_PROTECTED`. Le dernier administrateur d’une entreprise cliente est protégé de la même façon.

## Lectures (#1424)

`oncePerRender()` partage la lecture des permissions et du poste pendant le rendu d’une page. Une route d’API les relit à chaque appel.

Contrôle : `pnpm qa:console-write-guards` trouve chaque route d’écriture de `app/api/admin` et l’appelle avec six profils. Une nouvelle route sans contrôle commun fait échouer la QA.

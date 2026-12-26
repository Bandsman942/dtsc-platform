# Modèle d’accès Console DTSC

La décision serveur combine : session, contexte `DTSC_INTERNAL`, rôle global, bloc administratif, poste interne, permission individuelle et capacité demandée.

`requireConsoleCapability()` est l’autorité pour les API. La visibilité d’une section ne donne aucune mutation. Une route fondée sur le seul rôle global n’est pas conforme. Les reason codes incluent `UNAUTHENTICATED`, `NOT_DTSC_INTERNAL`, `SECTION_FORBIDDEN`, `CAPABILITY_REQUIRED`, `INDIVIDUALLY_DENIED`, `ADMIN_ROLE_RESERVED`, `LAST_ADMIN_PROTECTED` et les codes métier.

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

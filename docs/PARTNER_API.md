# API et MCP partenaires

Programme #1537. Ce document décrit ce qui existe dans le code, lot par lot. Seule `GET /api/v1/me` répond, et seulement à une clé émise par DTSC : aucune clé n'existe tant que l'espace partenaires de la console (lot 4) n'est pas livré.

## Lot 1 — identité partenaire et clés d'accès (#1538)

### Modèle

- `ApiPartner` : une organisation partenaire (intégrateur, éditeur). Jamais une personne, jamais une session. Statut `ACTIVE`, `SUSPENDED` ou `ARCHIVED`.
- `ApiPartnerCredential` : une clé du partenaire, dans un environnement `TEST` ou `LIVE`, avec un libellé, des portées, une expiration obligatoire (366 jours au plus), la date de dernière utilisation, la révocation et son motif, et la clé qu'elle remplace après une rotation.
- `ApiPartnerGrant` : le consentement d'un établissement client pour un partenaire, dans un environnement, avec portées, finalité, version du texte de consentement, auteur, expiration facultative et retrait. Au plus une autorisation active par partenaire, organisation et environnement : une nouvelle autorisation termine la précédente dans la même transaction, et les autorisations d'un partenaire s'écrivent l'une après l'autre (verrou sur la ligne du partenaire).

Migration `20270101180000_partner_api_identity` : trois tables nouvelles, contraintes `CHECK` sur les statuts, les environnements, le format du préfixe et celui du hachage. Aucune ligne existante touchée.

### Clés

Format : `dtsc_<test|live>_<12 hex>_<43 base64url>`.

- `dtsc_<env>_<12 hex>` est le préfixe, gardé en clair et unique : il retrouve la clé sans parcourir la table et s'affiche dans les listes et les journaux.
- La partie secrète porte 256 bits aléatoires. Seul le SHA-256 de la clé entière est stocké. Un hachage rapide suffit ici : contrairement à un mot de passe, il n'y a rien à deviner.
- La clé en clair est rendue une seule fois, à l'émission, et n'est jamais écrite dans la base, un journal ou un audit.
- La vérification compare les hachages en temps constant, même quand aucun préfixe ne correspond.
- Une clé est refusée si elle est mal formée, inconnue, révoquée, expirée, si son environnement ne correspond pas, ou si le partenaire n'est pas actif.
- Rotation : la nouvelle clé reprend l'environnement et les portées ; l'ancienne reste valable pendant un délai de grâce (24 heures par défaut, 7 jours au plus, 0 pour la révoquer tout de suite).

### Portées

Catalogue fermé, en lecture seule, sans donnée clinique (`lib/partner-api/scopes.ts`) :

| Portée | Usage prévu |
|---|---|
| `partner:read` | Le partenaire lit sa propre identité et ses autorisations |
| `pharmacy.catalog:read` | Catalogue d'une pharmacie |
| `pharmacy.stock:read` | Stock d'une pharmacie |
| `health.appointment-slots:read` | Créneaux de rendez-vous d'une clinique, sans patient |

Une portée inconnue refuse toute la liste. Une portée ne s'utilise sur une organisation que si la clé et l'autorisation de l'établissement la donnent toutes les deux.

### Accès à une organisation

`resolvePartnerOrganizationAccess(db, principal, organizationId, scope)` est le contrôle unique de toute lecture partenaire : une autorisation active de cette organisation, du même environnement que la clé, non expirée, pour une organisation active, avec la portée des deux côtés. Sinon `NO_GRANT`, `SCOPE_NOT_GRANTED` ou `ORGANIZATION_INACTIVE`.

### Audit

Chaque changement écrit un `AuditLog` de risque `HIGH`, avec le préfixe et jamais la clé ni son hachage : `PARTNER_API_PARTNER_CREATED`, `PARTNER_API_PARTNER_SUSPENDED`, `PARTNER_API_PARTNER_RESUMED`, `PARTNER_API_KEY_ISSUED`, `PARTNER_API_KEY_ROTATED`, `PARTNER_API_KEY_REVOKED`, `PARTNER_API_GRANT_GIVEN`, `PARTNER_API_GRANT_REVOKED`.

### Ce que le lot 1 ne fait pas

- Aucune route, aucun écran. Qui peut émettre une clé (console DTSC, lot 4) et qui peut accorder l'accès (administrateur de l'entreprise, lot 3) est contrôlé par les routes de ces lots.
- Aucune variable d'environnement.

### Tests

- `scripts/qa-partner-api-keys-1538.mjs` (régression) : format, hachage, vérification, en-tête `Authorization`, catalogue de portées, absence de clé dans l'audit et la migration.
- `scripts/qa-partner-api-access-postgres-1538.mjs` (Quality gates, base migrée) : isolation entre organisations et entre partenaires, environnements séparés, consentement remplacé et concurrent, retrait, expiration, organisation suspendue, rotation, révocation, partenaire suspendu, audit sans clé.

## Lot 2 — socle `/api/v1`

### Chemin d'une requête

`lib/partner-api/request.ts`, `runPartnerRequest` :

1. identifiant de requête `req_<20 hex>`, renvoyé dans `X-Request-Id` et dans chaque erreur ;
2. clé lue seulement dans `Authorization: Bearer <clé>` ; un cookie de session n'est jamais lu : sans clé, sa seule présence donne `SESSION_COOKIE_NOT_ACCEPTED` ;
3. vérification de la clé (lot 1) ;
4. limite par clé : 600 requêtes par minute, clé de limite `partner-api:<id de la clé>`, politique `security-critical` (fermée : si le limiteur partagé est injoignable, 503 et jamais une clé sans limite) ; en-têtes `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, et `Retry-After` sur 429 ;
5. portée exigée sur la clé (`WWW-Authenticate: Bearer error="insufficient_scope", scope="…"`) ;
6. traitement ;
7. `ApiLog` avec `metadata.surface = "partner-api"`, l'identifiant de requête, le partenaire, le préfixe de la clé, l'environnement, l'organisation lue et le code d'échec ; jamais la clé.

Toutes les réponses : `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `DTSC-API-Version: v1`.

### Erreurs

Un seul format, `application/problem+json` (RFC 9457) : `type`, `title` (en français, sans détail interne), `status`, `code` stable, `requestId`, et au besoin `detail` et `scope`.

| Code | Statut |
|---|---|
| `API_KEY_MISSING`, `API_KEY_INVALID`, `API_KEY_REVOKED`, `API_KEY_EXPIRED`, `SESSION_COOKIE_NOT_ACCEPTED` | 401 |
| `PARTNER_SUSPENDED`, `SCOPE_REQUIRED`, `ORGANIZATION_NOT_AUTHORIZED` | 403 |
| `INVALID_PARAMETER` | 400 |
| `NOT_FOUND` | 404 |
| `METHOD_NOT_ALLOWED` | 405 |
| `RATE_LIMITED` | 429 |
| `INTERNAL_ERROR` | 500 |
| `TEMPORARILY_UNAVAILABLE` | 503 |

Une adresse inconnue sous `/api/v1` répond `NOT_FOUND` en problem+json, jamais une page HTML.

### Pagination

`limit` de 1 à 100 (50 par défaut) et `cursor` opaque (base64url) ; un paramètre inconnu ou répété est refusé. `partnerPage` prend `limit + 1` lignes triées et rend `data` et `nextCursor`.

### `GET /api/v1/me`

Portée de clé `partner:read`. Rend le partenaire (`id`, `name`), la clé (`prefix`, `label`, `environment`, `scopes`, `expiresAt`) et les organisations qui l'ont autorisé, chacune avec les portées utilisables (clé et établissement) et la fin de l'autorisation. Une organisation qui n'a rien accordé n'apparaît pas.

### Tests

`scripts/qa-partner-api-v1-postgres-lot2.mjs` (Quality gates, base migrée) : pagination, catalogue d'erreurs, routes sans session, 401 avec `WWW-Authenticate`, cookie refusé, clé d'un autre format, portée manquante, 429 et 503, partenaire suspendu, clé révoquée, journal sans clé.

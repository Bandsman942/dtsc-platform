# Modèle de routes Console DTSC

La source canonique est `lib/console/console-routes.ts`.

| Canonique | Aliases historiques |
|---|---|
| `/admin` | `section=overview` |
| `/admin/module-maturity` | `/admin/erp-readiness`, `erpReadiness` |
| `/admin/organizations` | `clientOrganizations` |
| `/admin/subscriptions` | `billing` |
| `/admin/content` | `publications` |
| `/admin/security-audit` | `audits` |
| `/admin/platform-settings` | `settings` |
| `/admin/site-messages` | `siteMessages` |
| `/admin/mailings` (#1508 ; `/admin/users?focus=users-newsletter` y mène) | |
| `/admin/support` | `activity` |
| `/admin/hr-cfo` | `hrCfo` |
| `/admin/legal` | `la` |

Plateforme (#1533) : `/admin/access?focus=access-roles|access-people|access-approval`, `/admin/platform-settings?focus=platform-preferences|platform-identity|platform-history`, `/admin/security-audit?focus=security-traces|security-incidents|security-access`. `&open=` ouvre un compte, une ligne du journal ou un incident. Les délais de traitement sont dans `/admin/coo?focus=sla`.

Les sept directions ouvrent leurs vues avec `?focus=<vue>` et un dossier avec `&open=<dossier>` (#1512). `?panel=` reste lu pour les liens déjà envoyés.

## Six espaces (#1426)

`CONSOLE_SECTION_GROUPS` et `CONSOLE_SPACE_SECTIONS` donnent les espaces, leurs rubriques et leur ordre. Une rubrique appartient à un seul espace. Son adresse ne change pas.

| Espace | Rubriques |
|---|---|
| À traiter | `/admin` |
| Clients | `organizations`, `subscriptions` |
| Messages et support | `support`, `site-messages`, `mailings` |
| Site public | `public-site`, `content`, `promotions`, `visits` |
| Équipe DTSC | `hr-cfo`, `coo`, `sco`, `mpo`, `cto`, `legal`, `ceo` |
| Plateforme | `users`, `access`, `security-audit`, `ai-control-center`, `platform-settings`, `module-maturity` |

- Un espace ouvre sa première rubrique autorisée. Fermé à une personne, il n’est pas affiché.
- `/admin?group=` ouvrait une page de cartes. L’adresse mène maintenant à l’espace : `governance` → À traiter, `customers` → Clients, `engagement` → Site public, `internal` → Équipe DTSC, `identity` et `platform` → Plateforme.
- Une rubrique à plusieurs vues en montre une à la fois, avec son adresse `?focus=`. `resolveConsoleView()` choisit la vue quand l’adresse ne la nomme pas : un lien qui filtre les paiements ouvre les paiements.

`/admin/organizations?organization=<id>` ouvre la page d’une entreprise (#1438). `organizationId=<id>` filtre les paiements, les tickets et les comptes sur elle.

Les filtres sont conservés lors de la normalisation. Un alias ne redirige qu’une fois et ne produit jamais de boucle. Les liens du registre, de la navigation et des guides utilisent les routes canoniques.

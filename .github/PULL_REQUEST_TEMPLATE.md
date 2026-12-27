## Issue

Closes #...

## Objectif

...

## Impact livraison

High / Medium / Low

## Changements

- ...

## Hors scope

- ...

## Dette de contribution

- Dette créée : Aucune / description + Issue obligatoire
- Dette maintenue : Aucune / description + Issue si matérielle
- Dette remboursée : Aucune / description
- Dette reportée : Aucune / `#issue` + critère de reprise

## Base de données / Prisma

- migration :
- backfill :
- compatibilité :
- rollback :

## Sécurité / RBAC / multi-tenant

...

## Variables d’environnement / secrets

Aucun / description sans valeur secrète

## Validation automatique

- [ ] diff check
- [ ] Prisma generate
- [ ] migrations
- [ ] type-check
- [ ] lint
- [ ] regression QA
- [ ] QA ciblée
- [ ] build

## Politique Vercel

Les commits de branche/PR restent sur GitHub et ne doivent pas déclencher de déploiement Vercel. Seul le commit fusionné sur `main` part vers Vercel Production. `OWNER_E2E` reste une preuve distincte et ne dépend pas d'un Preview Vercel.

## Validation UI / i18n / accessibilité

- [ ] non concerné
- [ ] desktop
- [ ] 320 px
- [ ] 360 px
- [ ] 375 px
- [ ] 390 px
- [ ] 414 px
- [ ] 768 px
- [ ] 1024 px
- [ ] FR
- [ ] EN
- [ ] mode clair
- [ ] mode sombre
- [ ] clavier / focus
- [ ] cibles tactiles / safe areas
- [ ] contenu long / libellés longs
- [ ] pas de jargon technique côté client

## Validation fonctionnelle

- [ ] desktop
- [ ] mobile
- [ ] FR
- [ ] EN
- [ ] dark mode si concerné
- [ ] permissions
- [ ] tenant isolation si concerné

## E2E

- [ ] non requis
- [ ] requis et exécuté
- [ ] requis mais restant à valider

## Matrice de preuves

Utiliser uniquement : `LOCAL_EXECUTED`, `CI_PROVEN`, `OWNER_E2E`, `NOT_EXECUTED`.

| Contrôle | Statut | Preuve |
|---|---|---|
| diff check | NOT_EXECUTED | — |
| type-check | NOT_EXECUTED | — |
| QA ciblée | NOT_EXECUTED | — |
| regression QA | NOT_EXECUTED | — |
| lint | NOT_EXECUTED | — |
| build | NOT_EXECUTED | — |
| E2E requis | NOT_EXECUTED | — |

## Risques

...

## Rollback

...

## Documentation

- [ ] J’ai adapté `README.md` à cette version, décrit son impact et revu les rubriques concernées.
- [ ] J’ai actualisé le changelog, la recette et les documents concernés.

Après Production READY, consigner ici la vérification du README au SHA déployé et le lien vers la Release.

## Release note

...

## Preuves

Screenshots / logs / tests / références pertinentes. Une inspection statique n'est pas présentée comme une exécution.

## Gouvernance de contribution

- [ ] J'ai lu et respecté `docs/CONTRIBUTING.md`.
- [ ] Je n'ai introduit aucune dette silencieuse ; toute dette reportée possède une Issue.
- [ ] Je n'ai déclaré aucun test, build, E2E ou déploiement réussi sans preuve réelle.

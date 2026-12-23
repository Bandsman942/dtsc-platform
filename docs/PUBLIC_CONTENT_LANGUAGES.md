# Langues du site public (#1338, #1333)

Une page publique est entièrement dans une langue. Le choix vient de `getPublicLocale()` : préférence enregistrée, puis langue du navigateur.

## Où écrire un texte

| Contenu | Fichier |
| --- | --- |
| Accueil, Tarifs, cadre des longues pages, formulaires, assistant, titres | `lib/public-i18n/*.ts` |
| Services et Solutions en français | `lib/public-site.ts` |
| Services et Solutions en anglais | `lib/public-site-en.ts` |
| Nom et description des offres | Console, traduits par `lib/billing/offer-texts-en.ts` |

- Le français et l'anglais ont les mêmes clés, le même nombre d'éléments et les mêmes liens.
- Aucun texte visible dans les pages ni dans les composants.
- Un visuel qui contient du texte français n'apparaît pas dans une page anglaise.
- Les « 7 leviers » se disent « 7 digital services » en anglais.

## Liens vers une section

Chaque section de Services et Solutions a un `id` identique dans les deux langues. `PublicSectionTarget`, monté avec l’en-tête public, atteint la section une fois l’écran de chargement remplacé par la page.

## Page sans version anglaise

`<main lang="fr">` et `PublicLanguageNotice` : l'avis apparaît seulement pour un visiteur en anglais. Pages concernées : Secteurs, Projets, À propos, Contact, BI et KPI, IA en entreprise, Data en Afrique, pages légales. Suite dans #1333.

## Offres

La traduction est retrouvée par le texte français exact. Une offre reformulée dans la Console s'affiche en français, déclarée comme telle, plutôt qu'avec une traduction périmée. Champs anglais dans la Console : #1339.

## Référencement

La même adresse sert les deux langues. Des adresses `/en` avec `hreflang` restent à décider après la traduction des pages commerciales (#1333).

## Recette

- [ ] Choisir EN, puis ouvrir Accueil, Services, Solutions et Tarifs : aucun texte français, titres d'onglet compris.
- [ ] Tarifs en anglais : noms et descriptions des offres en anglais, « Free », « / month », « GB », milliers avec virgule.
- [ ] Accueil en anglais : envoyer le formulaire de contact et poser une question à l'assistant.
- [ ] Accueil : le lien « Audit & optimization » arrive sur la bonne section de Services.
- [ ] Secteurs en anglais : l'avis annonce que la page est en français.
- [ ] Choisir FR : mêmes textes qu'avant, sans avis.
- [ ] Téléphone et ordinateur, clair et sombre.

Contrôles : `scripts/qa-public-english-content-1338.mjs` et `tests/e2e/issue-1338-public-english.spec.mjs`.

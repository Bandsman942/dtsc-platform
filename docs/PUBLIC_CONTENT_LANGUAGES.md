# Langues du site public (#1338, #1343, #1333)

Une page publique est entièrement dans une langue. Le choix vient de `getPublicLocale()` : préférence enregistrée, puis langue du navigateur.

## Où écrire un texte

| Contenu | Fichier |
| --- | --- |
| Accueil, Tarifs, Contact, cadre des autres pages, formulaires, assistant, titres | `lib/public-i18n/*.ts` |
| Services, Solutions, Secteurs, Projets, À propos en français | `lib/public-site.ts` |
| Les mêmes en anglais | `lib/public-site-en.ts` et `lib/public-site-company-en.ts` |
| BI, IA et Data | `lib/public-content.ts` et `lib/public-content-en.ts` |
| Missions de l’équipe | `lib/dtsc.ts` (`mission`, `missionEn`) |
| Nom et description des offres | Console, traduits par `lib/billing/offer-texts-en.ts` |

- Le français et l'anglais ont les mêmes clés, le même nombre d'éléments et les mêmes liens.
- Aucun texte visible dans les pages ni dans les composants.
- Un visuel qui contient du texte français n'apparaît pas dans une page anglaise.
- Les « 7 leviers » se disent « 7 digital services » en anglais.

## Liens vers une section

Chaque section de Services et Solutions a un `id` identique dans les deux langues. `PublicSectionTarget`, monté avec l’en-tête public, atteint la section une fois l’écran de chargement remplacé par la page.

## Page sans version anglaise

`<main lang="fr">` et `PublicLanguageNotice` : l'avis apparaît seulement pour un visiteur en anglais. Seules les pages légales sont concernées. Leur version anglaise attend la relecture du propriétaire (#1333).

## Offres

La traduction est retrouvée par le texte français exact. Une offre reformulée dans la Console s'affiche en français, déclarée comme telle, plutôt qu'avec une traduction périmée. Champs anglais dans la Console : #1339.

## Référencement

La même adresse sert les deux langues. Des adresses `/en` avec `hreflang` restent à décider après la traduction des pages commerciales (#1333).

## Recette

- [ ] Choisir EN, puis ouvrir les onze pages commerciales depuis le menu : aucun texte français, titres d'onglet compris.
- [ ] Tarifs en anglais : noms et descriptions des offres en anglais, « Free », « / month », « GB », milliers avec virgule.
- [ ] Accueil en anglais : envoyer le formulaire de contact et poser une question à l'assistant.
- [ ] Accueil : le lien « Audit & optimization » arrive sur la bonne section de Services.
- [ ] Contact en anglais : envoyer une demande, le message de confirmation est en anglais.
- [ ] À propos en anglais : visuels sans texte français, missions de l’équipe en anglais.
- [ ] Politique cookies en anglais : l'avis annonce que la page est en français.
- [ ] Choisir FR : mêmes textes qu'avant, sans avis.
- [ ] Téléphone et ordinateur, clair et sombre.

Contrôles : `scripts/qa-public-english-content-1338.mjs` et `tests/e2e/issue-1338-public-english.spec.mjs`.

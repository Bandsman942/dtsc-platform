# Langues du site public (#1338, #1343, #1349, #1333)

Une page publique est entièrement dans une langue, et son adresse décide de laquelle : `/services` en français, `/en/services` en anglais.

## Adresses

| Situation | Comportement |
| --- | --- |
| `/services`, `/en/services` | Toujours français, toujours anglais |
| Bouton FR / EN | Même page dans l’autre langue, choix gardé dans `dtsc_locale` |
| `/` à l’arrivée sur le site | Redirection vers `/en` si le choix enregistré, sinon le navigateur, est l’anglais |
| Autre page française, visiteur qui préfère l’anglais | Bandeau `EnglishVersionNotice`, sans redirection |
| `/en/ressources`, `/en/politique-cookies`… | Menus en anglais, adresse canonique française |
| `/documentation` | Garde son paramètre `lang` |

- `lib/public-urls.ts` contient toutes les règles. Une nouvelle page publique s’ajoute à sa liste et à la règle `/:page(…)` du middleware.
- Le middleware réécrit `/en/x` vers `/x` et transmet la langue. Aucun fichier sous `app/en`, une seule règle de routage de plus (limite Vercel, #1132).
- Un lien du site passe par `PublicLink` ou `publicHref`, jamais par une adresse écrite en dur dans un `Link`.
- `publicPageMetadata` donne à chaque page son titre, son adresse canonique, sa version dans l’autre langue et son aperçu de partage. Aucune adresse canonique dans `app/layout.tsx` : toutes les pages en hériteraient.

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

Après une mise en ligne qui ajoute des pages, envoyer `https://dtsc-platform.com/sitemap.xml` dans Google Search Console.

## Recette

- [ ] Ouvrir `/en/services` puis `/services` : anglais, puis français, quel que soit le navigateur.
- [ ] Depuis `/en`, parcourir le menu, le pied de page et la recherche : toutes les adresses commencent par `/en`, sauf la documentation.
- [ ] Bouton FR / EN sur Tarifs et Contact : même page dans l’autre langue. Le choix reste après un retour sur l’accueil.
- [ ] Partager `/en/tarifs` sur WhatsApp : l’aperçu porte le titre des tarifs en anglais.
- [ ] Connexion, tableau de bord et Console : inchangés.
- [ ] Choisir EN, puis ouvrir les onze pages commerciales depuis le menu : aucun texte français, titres d'onglet compris.
- [ ] Tarifs en anglais : noms et descriptions des offres en anglais, « Free », « / month », « GB », milliers avec virgule.
- [ ] Accueil en anglais : envoyer le formulaire de contact et poser une question à l'assistant.
- [ ] Accueil : le lien « Audit & optimization » arrive sur la bonne section de Services.
- [ ] Contact en anglais : envoyer une demande, le message de confirmation est en anglais.
- [ ] À propos en anglais : visuels sans texte français, missions de l’équipe en anglais.
- [ ] Politique cookies en anglais : l'avis annonce que la page est en français.
- [ ] Choisir FR : mêmes textes qu'avant, sans avis.
- [ ] Téléphone et ordinateur, clair et sombre.

Contrôles : `scripts/qa-public-english-content-1338.mjs`, `scripts/qa-public-english-urls-1349.mjs`, `tests/e2e/issue-1338-public-english.spec.mjs` et `tests/e2e/issue-1349-public-english-urls.spec.mjs`.

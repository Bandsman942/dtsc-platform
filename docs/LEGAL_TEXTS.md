# Textes légaux (#1354, #1355, #1357)

Conditions d’utilisation, politique de confidentialité et politique des cookies, en français et en anglais. Le français s’applique.

## Où écrire

| Contenu | Fichier |
| --- | --- |
| Articles | `lib/legal/{terms,privacy,cookies}-{fr,en}.ts` |
| Lois citées et liens | `lib/legal/references.ts` |
| Informations d’identification de DTSC | Console, Paramètres, « Identité de DTSC » ([règles](STANDARD_DTSC_PLATFORM_SETTINGS.md#identité-de-dtsc-1365)) |
| Libellés de la page | `lib/public-i18n/legal-frame.ts` |
| Mise en page | `components/public/legal-page.tsx` |
| Version, enregistrée à l’inscription | `lib/account-consent.ts` |

## Modifier un texte

1. Changer le français, puis l’anglais, dans la même PR.
2. Citer la loi appliquée dans `references`, avec ses articles.
3. Changer `ACCOUNT_LEGAL_DOCUMENT_VERSION`, puis `RELEASE` dans `scripts/qa-legal-texts-1355.mjs`.
4. Attendre la relecture du propriétaire avant la fusion.
5. Pour un contrat en cours, prévenir le client par écrit au moins 30 jours ouvrables avant (Code du numérique, article 34).

- Un texte décrit ce que le code fait aujourd’hui. Une évolution prévue va dans l’article qui les annonce, sans promesse.
- Un nouveau cookie s’ajoute à la politique des cookies : la CI compare la liste au code.
- Une information d’identification absente reste vide et ne s’affiche pas. Ne jamais l’inventer.

## Ce que la CI vérifie

`scripts/qa-legal-texts-1355.mjs` : mêmes articles, lignes, lois et nombres dans les deux langues, aucun texte français dans l’anglais, liste des cookies, durées de session, réglages des fournisseurs d’IA, version et empreinte des textes. `tests/e2e/issue-1355-legal-pages.spec.mjs` : lecture de 320 à 1440 px, clair et sombre, sommaire, tableaux et liens.

## À fournir par DTSC (#1362)

- À saisir dans la Console : forme juridique, adresse du siège, RCCM, identification nationale, numéro d’impôt et capital social (article 52).
- Confirmation des pays d’hébergement de l’application, de la base et des fichiers.
- Démarches auprès de l’autorité : déclaration et autorisation de transfert (articles 186 à 191 et 201).
- Durées chiffrées pour les journaux de sécurité et les demandes de contact.

## Recette

- [ ] Lire les trois textes en français, puis en anglais.
- [ ] Ouvrir un lien du sommaire et un lien vers le Code du numérique.
- [ ] Vérifier les informations de « DTSC et contact ».
- [ ] Lire « Vos droits » sur téléphone, en clair et en sombre.
- [ ] Créer un compte : l’inscription fonctionne comme avant.

# Textes légaux (#1354, #1355, #1356, #1357, #1411)

Conditions d’utilisation, politique de confidentialité et politique des cookies, en français et en anglais. Le français s’applique.

## Où écrire

| Contenu | Fichier |
| --- | --- |
| Articles | `lib/legal/{terms,privacy,cookies}-{fr,en}.ts` |
| Lois citées et liens | `lib/legal/references.ts` |
| Informations d’identification de DTSC | Console, Paramètres, « Identité de DTSC » ([règles](STANDARD_DTSC_PLATFORM_SETTINGS.md#identité-de-dtsc-1365)) |
| Libellés de la page | `lib/public-i18n/legal-frame.ts` |
| Ce que change chaque version, pour les comptes existants | `lib/legal/changes.ts` |
| Mise en page | `components/public/legal-page.tsx` |
| Version et phrase acceptée à l’inscription | `lib/account-consent.ts` |

## Modifier un texte

1. Changer le français, puis l’anglais, dans la même PR.
2. Citer la loi appliquée dans `references`, avec ses articles.
3. Changer `ACCOUNT_LEGAL_DOCUMENT_VERSION`, puis `RELEASE` dans `scripts/qa-legal-texts-1355.mjs`.
4. Ajouter dans `lib/legal/changes.ts` ce que la version change, en une à trois phrases, dans les deux langues.
5. Attendre la relecture du propriétaire avant la fusion.
6. Pour un contrat en cours, prévenir le client par écrit au moins 30 jours ouvrables avant (Code du numérique, article 34).

- Un texte décrit ce que le code fait aujourd’hui. Une évolution prévue va dans l’article qui les annonce, sans promesse.
- Un nouveau prestataire, ou une donnée de plus envoyée à un prestataire, change la politique de confidentialité dans la même PR. Les durées d’un prestataire viennent de sa documentation : [OpenAI](https://developers.openai.com/api/docs/guides/your-data), [Brave Search](https://api-dashboard.search.brave.com/privacy-policy).
- Un nouveau cookie s’ajoute à la politique des cookies : la CI compare la liste au code.
- Une information d’identification absente reste vide et ne s’affiche pas. Ne jamais l’inventer.

## Accord donné à l’inscription (#1356)

- `accountConsentStatement(locale)` est le seul endroit où la phrase est écrite. La page affiche `parts`, la preuve garde `text`.
- `AccountConsentRecord` contient la langue de l’écran, la version, la date et l’empreinte SHA-256. `metadataJson.statement` contient la phrase entière.
- Le formulaire renvoie la phrase affichée (`legalStatement`). Si ce n’est plus la phrase en vigueur, le serveur répond `409 LEGAL_TEXT_CHANGED` : aucun compte n’est créé, la page affiche la nouvelle phrase et la case est à cocher de nouveau. Le contrôle a lieu avant l’envoi du code et avant la création du compte.
- La case n’est jamais cochée d’avance.
- Une preuve ne se modifie pas et ne se supprime pas seule.

Avant la version 1.69.0, la preuve gardait seulement l’empreinte, dans la langue du navigateur. L’écran affichait alors une autre phrase, sans lien ni version : « J’accepte les conditions d’utilisation et la politique de confidentialité applicables. » Les empreintes de cette période correspondent à :

| Phrase enregistrée | Empreinte |
| --- | --- |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité DTSC, version 2026-08-06.` | `d2b3029ab9709b10daa4e5979b6e3b7ad98c7a94bca990ac8da506571eb971d3` |
| `I accept the DTSC Terms of Use and Privacy Policy, version 2026-08-06.` | `a89441e96cc798c68a7513b4fe2b3b5b7077cff6e161a930eb2f409d6367e671` |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité DTSC, version 2026-12-24.` | `0b79e73e648bb33da230cc42ab3cfbcaf271173e28f6ff2d6e83fb1345e441d3` |
| `I accept the DTSC Terms of Use and Privacy Policy, version 2026-12-24.` | `38abbff32e422dea2a2500d9eb70146a51508625fe7b49f69b4b009474b5b4b0` |

Depuis la version 1.69.0, la preuve contient la phrase entière. Anciennes phrases de cette période :

| Phrase enregistrée | Empreinte |
| --- | --- |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 24 décembre 2026.` | `de2eeeed85fa8c2da83916d460ffcc3e242b6a00b6bfff287144b6f8e6157aa8` |
| `I accept the DTSC Terms of Use and Privacy Policy, version of 24 December 2026.` | `9c38295ad73cef8cd6ba7a6cc3cb8fa53ad54761e8c26392bc94fceae575351f` |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 26 décembre 2026.` | `043db1aa6c6a048ebc8307ea4ce38b1cf87d3bca28061760b59f25127d0be098` |
| `I accept the DTSC Terms of Use and Privacy Policy, version of 26 December 2026.` | `a98d3ce438c05688bfbf1f1f4d16e607b8ce6450ba7b5879d72b75e92f1df345` |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 2 janvier 2027.` | `bd166041f24979139975e4c577297a090925628579f88c1b20ea2824732ae529` |
| `I accept the DTSC Terms of Use and Privacy Policy, version of 2 January 2027.` | `7e2d0e34b1ad7b1c7db6f14cccfd284daa7377b6ec729117c422740576424ca3` |
| `J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 3 janvier 2027.` | `2f57b42c0f80a4a4a1ef857c3dfb28ebf9b2eadf27326b65011731de4e544465` |
| `I accept the DTSC Terms of Use and Privacy Policy, version of 3 January 2027.` | `c50d9962927d5abe72c5524131f6ddd8b78d973acf64f7ab36db2f0acfd1957e` |

Changer la phrase ou la version : ajouter ici l’ancienne, puis corriger `sentences` dans `scripts/qa-sign-up-consent-1356.mjs`.

## Comptes existants (#1411)

- Un compte sans accord sur la version en vigueur voit une fenêtre à l'ouverture de l'application : ce qui change depuis sa dernière version, la phrase et les deux liens. Un compte créé par un administrateur n'a encore rien accepté : la fenêtre lui demande un premier accord.
- « J'accepte » ajoute une preuve `ACCOUNT_LEGAL_UPDATE`. « Plus tard » ferme la fenêtre jusqu'à la prochaine ouverture. L'accès n'est jamais bloqué : le rendre obligatoire est une décision du propriétaire, avec le préavis de l'article 34.
- `GET|POST /api/account/legal-consent` : même contrôle qu'à l'inscription, une preuve par compte et par version.
- Paramètres, Compte : version acceptée, date, et « Lire et accepter » si une version attend.
- Tests : `tests/e2e/support/test.mjs` masque la fenêtre. Un scénario qui la teste ajoute `test.use({ legalNotice: true })`.

### Recette propriétaire (#1411)

- [ ] Ouvrir DTSC avec un compte existant : la fenêtre résume ce qui change.
- [ ] « Plus tard », puis fermer et rouvrir l'application : la fenêtre revient.
- [ ] Accepter : elle ne revient plus. Paramètres, Compte affiche la version et la date.
- [ ] Même parcours avec un compte en anglais.

## Ce que la CI vérifie

`scripts/qa-legal-texts-1355.mjs` : mêmes articles, lignes, lois et nombres dans les deux langues, aucun texte français dans l’anglais, liste des cookies, durées de session et de conservation de l’IA d’entreprise, réglages des fournisseurs d’IA, envoi des documents et des recherches, durées des journaux, des notifications et des fichiers joints, règles de l’accès d’assistance, tri des documents sensibles, données partagées avec un partenaire ou MSO / HIRMS (durée, sujets, lecture seule, personne nommée, mention « Compte DTSC »), version et empreinte des textes. `tests/e2e/issue-1355-legal-pages.spec.mjs` : lecture de 320 à 1440 px, clair et sombre, sommaire, tableaux et liens.

`scripts/qa-sign-up-consent-1356.mjs` : phrase affichée égale à la phrase enregistrée, anciennes empreintes, ordre des contrôles du serveur, messages dans les deux langues. `tests/e2e/issue-1356-sign-up-consent.spec.mjs` : inscription complète en français et en anglais, preuve lue en base, texte modifié entre les deux étapes.

## À fournir par DTSC (#1362)

- À saisir dans la Console : forme juridique, adresse du siège, RCCM, identification nationale, numéro d’impôt et capital social (article 52).
- Confirmation des pays d’hébergement de l’application, de la base et des fichiers.
- Démarches auprès de l’autorité : déclaration et autorisation de transfert (articles 186 à 191 et 201).
- Durées chiffrées pour le journal des actions sensibles et les demandes de contact.

## Recette

- [ ] Lire les trois textes en français, puis en anglais.
- [ ] Ouvrir un lien du sommaire et un lien vers le Code du numérique.
- [ ] Vérifier les informations de « DTSC et contact ».
- [ ] Lire « Vos droits » sur téléphone, en clair et en sombre.
- [ ] Ouvrir l’inscription en français puis en anglais : la phrase, les deux liens et le formulaire changent de langue.
- [ ] Envoyer sans cocher la case : le message s’affiche sous la case.
- [ ] Créer un compte avec le code reçu par e-mail.

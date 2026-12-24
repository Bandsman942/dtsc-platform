# Paramètres plateforme et feature flags

Les paramètres globaux sont typés par le schéma serveur. Toute modification exige une capacité forte, un motif et crée `PlatformSettingHistory` avec avant/après, environnement, effet et request ID.

Les feature flags définissent code, descriptions FR/EN, statut, audience, environnement, pourcentage, organisations, utilisateurs, période et propriétaire. Le pourcentage est contraint entre 0 et 100.

Aucune valeur complète de secret n’est affichée. Une surface de secret doit seulement indiquer `CONFIGURÉ`, `NON CONFIGURÉ`, `INVALIDE` ou `EXPIRANT`.

## Identité de DTSC (#1365)

Administration DTSC → Paramètres → « Identité de DTSC ». Un seul formulaire pour le nom, les contacts, le siège, les mentions légales et les réseaux sociaux. La publication est visible à la page suivante, sans livraison technique.

| Élément | Où |
| --- | --- |
| Champs, contrôles et valeurs d’origine | `lib/identity/dtsc-identity.ts` |
| Lecture par les pages | `getDtscIdentity()` dans `lib/identity/get-dtsc-identity.ts` |
| Enregistrement | `PUT /api/admin/settings`, table `DtscPublicIdentity` (une ligne) |
| Formulaire | `components/admin/dtsc-identity-panel.tsx` |

### Où l’identité s’affiche

Logo, pied de page et droits d’auteur, textes légaux, Contact, accueil, À propos, page hors ligne, documentation, données des moteurs de recherche, assistants IA, signature des e-mails, PDF de factures et de paies.

### Règles

- Une page lit `getDtscIdentity()`. Elle ne recopie ni e-mail, ni numéro, ni nom : `scripts/qa-dtsc-identity-1365.mjs` échoue sinon.
- Un texte déjà rédigé passe par `withIdentity(texte, identity)`, qui remplace le nom, l’e-mail et « basé à Kinshasa ». Les noms de produits et la clause sur les tribunaux de Kinshasa ne changent pas.
- Une mention vide vaut `null` et ne s’affiche pas. Ne jamais l’inventer.
- Modifier exige `CONSOLE_SETTINGS_MANAGE`, la même origine et un motif. `PlatformSettingHistory` et le journal d’audit gardent les valeurs avant et après. Deux modifications en même temps : la seconde est refusée (`REVISION_CONFLICT`).
- Base indisponible : une page publique garde la dernière identité lue, sinon les valeurs d’origine.
- Donnée structurée : toujours `jsonLd()`, qui échappe `<`.

### Ce que ce formulaire ne change pas

- La boîte qui reçoit les demandes du site : variable `DTSC_CONTACT_EMAIL`.
- Le nom de domaine et les adresses du site.
- Le nom « DTSC » écrit dans les phrases des pages de présentation, des articles et des guides.
- La version des textes légaux. Après un changement de dénomination ou de forme juridique, relire les textes et publier une nouvelle version ([règles](LEGAL_TEXTS.md)).

### Recette

- [ ] Changer le numéro WhatsApp, donner un motif, publier. Le pied de page, Contact et les textes légaux montrent le nouveau numéro.
- [ ] Remplir le RCCM : il apparaît dans « DTSC et contact » des trois textes légaux. Le vider : la ligne disparaît.
- [ ] Saisir un e-mail incomplet : le champ est signalé et rien n’est publié.
- [ ] Relire le formulaire en anglais, sur téléphone et en sombre.

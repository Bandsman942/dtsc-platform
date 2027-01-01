# Réglages de la plateforme

## Réglages généraux (#1533)

Console → Plateforme → Réglages. La liste, les effets et les bornes viennent de `lib/console/platform-settings-catalog.ts`.

- Un réglage affiché est lu par l’application. `pnpm qa:console-platform` échoue sinon : le brancher ou le retirer de l’écran.
- `PATCH /api/admin/settings` reçoit seulement les réglages changés, avec un motif. Il exige `CONSOLE_SETTINGS_MANAGE` et une identité confirmée. `PlatformSettingHistory` et le journal gardent avant et après.
- Les limites par défaut de l’assistant concernent l’équipe DTSC. Un client suit la limite de son offre.
- L’écran des fonctionnalités activables est retiré : aucun code ne lisait la table `FeatureFlag`. La table reste, sans écriture.

## Mode maintenance (#1533)

`lib/maintenance.ts`, appliqué par `middleware.ts`.

| Qui | Pendant la maintenance |
| --- | --- |
| Client | Lit ses pages. Un enregistrement reçoit `503 MAINTENANCE` et un message dans sa langue. |
| Équipe DTSC | Travaille normalement. L’assistant IA est arrêté pour tous. |
| Visiteur | Lit le site et écrit à DTSC. L’inscription est fermée. |

- Restent ouverts : connexion, compte, support, webhooks, retour de paiement, tâches automatiques, site public.
- Le réglage vit dans la base. L’API écrit d’abord la clé Redis `dtsc:platform:maintenance`, que le middleware relit toutes les 15 secondes au plus. Redis indisponible : rien ne change (`503 MAINTENANCE_UNAVAILABLE`).
- Redis devient indisponible pendant la maintenance : les clients peuvent enregistrer de nouveau. Une panne n’arrête jamais leur travail.
- La page des réglages compare les deux valeurs et prévient si elles diffèrent.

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

# Accès d’assistance (#1546)

Une entreprise cliente laisse une personne de DTSC lire une partie de son espace, pour un temps court. Sans cet accord, un rôle chez DTSC ne donne aucun accès.

## Parcours

1. **Demande.** Console → Support → un ticket, ou la fiche de l’entreprise → « Demander un accès ». Motif, sujets, identité confirmée. Il faut `CONSOLE_SUPPORT_MANAGE`.
2. **Réponse.** Les administrateurs de l’entreprise sont notifiés. Dans Administration → Accès d’assistance, ils retirent un sujet, choisissent 1, 4 ou 24 heures, puis acceptent ou refusent. Sans réponse, la demande tombe après 72 heures.
3. **Lecture.** `/admin/support?assistance=<id>`, pour la personne nommée seulement.
4. **Fin.** À l’heure choisie, ou dès qu’un des deux côtés arrête.
5. **Compte rendu.** L’entreprise relit chaque écran ouvert, avec l’heure. Il reste après la fin.

La fonction est fermée par défaut : Console → Plateforme → Réglages, « Accès d’assistance ». La fermer arrête les accès ouverts et retire les demandes ; la rouvrir n’en rétablit aucun.

## Règles

| Règle | Où |
| --- | --- |
| Le droit est relu à chaque page : réglage, entreprise active, accord, fin, personne nommée, sujets encore possibles | `openAssistance()` |
| L’ouverture est écrite avant la lecture. Si elle ne peut pas l’être, rien ne s’affiche | `noteAssistanceView()` |
| La liste des lectures est fermée, colonne par colonne. Rien n’écrit | `lib/assistance/reading.ts` |
| Un compte DTSC ne répond jamais au nom d’une entreprise, même administrateur de celle-ci | `companyAdministratorIds()` |
| Une seule demande ou un seul accès à la fois par personne et par entreprise | `openKey`, unique |
| 24 heures au plus, aussi dans la base | `AssistanceAccess_accepted_check` |
| L’état vient des dates : aucune tâche planifiée | `assistanceState()` |

**Sujets** : réglages et droits, ventes, achats, stock, finance. Le nom des clients, les coordonnées des fournisseurs, les numéros de compte et les notes ne sont pas lus. Un paiement à un employé n’est ni montré ni compté.

**Secteurs** : santé, pharmacie, assurance, éducation, finance, administration publique, « autre » et secteur inconnu ne montrent que leurs réglages. Un module de santé, de pharmacie, d’assurance ou d’éducation ouvert dans une entreprise a le même effet. Un nouveau secteur reste fermé tant qu’il n’est pas écrit dans `lib/assistance/catalog.ts`.

**Jamais lisibles** : patients, soins, ordonnances, élèves, salaires, documents, messages, réunions, conversations avec l’IA.

## Ajouter une lecture

1. Écrire l’écran dans `ASSISTANCE_SCREENS` et sa lecture avec un `select` nommé et `organizationId`.
2. Ajouter la table à la liste de `scripts/qa-console-assistance-1546.mjs`, après relecture de chaque colonne.
3. Un nouveau sujet, ou une lecture plus large, change ce que l’entreprise accepte : nouvelle version dans `ASSISTANCE_CONSENT`. Les anciennes versions restent.

## Comptes de DTSC dans une entreprise

- La liste des collaborateurs de l’entreprise signale « Compte DTSC », et la fiche de la Console aussi. L’entreprise peut les retirer.
- La Console n’ajoute plus de compte DTSC comme administrateur d’une entreprise qui a un administrateur ou ses propres personnes (`companyRefusesDtscAccounts()`). Une invitation plus ancienne est refusée de la même façon. L’ouverture d’une entreprise neuve reste possible.
- Un compte créé par DTSC n’a pas de mot de passe connu : la personne reçoit un lien à usage unique, valable 72 heures (`lib/account-welcome.ts`). Si l’e-mail ne part pas, l’écran le dit et « Mot de passe oublié » donne le même lien.

## Avant d’activer

1. La politique de confidentialité annonce cet accès depuis la version du 2 janvier 2027 (#1552) : articles « Pourquoi nous les utilisons », « Santé et autres données sensibles », « Qui voit vos données » et « Combien de temps nous les gardons ».
2. Prévenir par écrit les entreprises dont le contrat est en cours, selon [Textes légaux](LEGAL_TEXTS.md).
3. Le propriétaire active le réglage.

Un nouveau sujet, une durée plus longue ou un droit de modifier change la politique dans la même PR : `scripts/qa-legal-texts-1355.mjs` le vérifie.

## Contrôles

`pnpm qa:console-assistance`, puis `tests/e2e/issue-1546-console-assistance.spec.mjs`. Retour arrière : fermer le réglage, puis revenir à la version précédente. La migration ajoute deux tables et une colonne.

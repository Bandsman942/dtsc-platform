# Comptes de la plateforme

Console → Plateforme → Comptes. La liste est paginée par le serveur, avec une recherche et des filtres par rôle, état et entreprise. `?open=<compte>` ouvre la fiche.

## Fiche d’un compte (#1533)

`lib/console/console-account.ts` prépare la fiche ; `components/admin/account-board.tsx` l’affiche.

- **Ce que cette personne peut ouvrir** : `explainConsoleRights()` donne pour chaque rubrique le niveau (gère, consulte, fermé) et l’origine (rôle, poste, permission ou refus individuel). Le niveau est la réponse des règles qui protègent les pages, jamais un second calcul.
- **Assistant IA** : la limite réellement appliquée. Un client suit son offre ; un collègue, la limite de l’espace DTSC.
- **Connexion** : seulement pour une personne qui ouvre « Sécurité et journal ».
- **Historique** : les dix derniers changements du compte, avant et après.

## Nouveau compte (#1546)

DTSC ne choisit plus de mot de passe. La personne reçoit un lien à usage unique, valable 72 heures. [Règles](STANDARD_DTSC_ASSISTANCE_ACCESS.md#comptes-de-dtsc-dans-une-entreprise).

## Protections

Changer un rôle, un état ou des limites exige `CONSOLE_USERS_MANAGE`. Le rôle et l’état demandent en plus une identité confirmée. Personne ne change son propre rôle ni ne se suspend. Un accès administrateur est donné, modifié ou suspendu par un administrateur seulement ([règles](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#comptes-administrateur-1420)), et le dernier administrateur reste. L’historique métier n’est jamais supprimé. L’export est borné et journalisé. Aucune connexion à la place d’une autre personne n’existe.

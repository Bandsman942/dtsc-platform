# Hiérarchie visuelle des produits DTSC

| Produit | Rôle | PWA | Indexation |
|---|---|---|---|
| Public | Découverte et confiance | Activée | Oui |
| Account | Sécurité et identité | Désactivée | Non |
| App | Productivité et travail | Activée | Non |
| Console | Gouvernance et pilotage | Désactivée | Non |
| Support | Assistance et résolution | Limitée | Tickets non indexables |

Les cinq produits ont le même accent DTSC, `dtsc-accent`. Le nom du produit suffit à situer. L’accent reste léger et ne colore jamais un état ni une action. Les valeurs et les règles de couleur sont dans le [design system](DTSC_FRONTEND_DESIGN_SYSTEM.md).

## Accent d’une entreprise cliente

Dans le contexte d’une organisation, la couleur choisie dans l’administration d’entreprise remplace l’accent DTSC. Elle est lue seulement si elle est au format `#rrggbb`. Elle s’applique au logo de remplacement, aux barres de progression et aux survols. Le texte posé dessus est blanc ou noir, selon le contraste. Les boutons gardent la couleur d’action DTSC.

## Décision adoptée, non livrée

La couleur d’une entreprise sera validée par le serveur, affichée en aperçu et adaptée au mode sombre. Suivi : [#1329](https://github.com/Bandsman942/dtsc-platform/issues/1329).

## Éléments communs

Les cinq produits partagent le logo, les tokens, la typographie, les contrastes, le focus et les primitives d’interaction. Les futurs produits Docs, Status, Academy, Partners, Community et Developers restent `PLANNED/HIDDEN`.

Le hub d’actions flottantes est autorisé uniquement sur App, Console et Support. Il reste absent de Public et Account.

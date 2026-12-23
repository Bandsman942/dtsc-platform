# Hiérarchie visuelle des produits DTSC

| Produit | Rôle | Accent | PWA | Indexation |
|---|---|---|---|---|
| Public | Découverte et confiance | Bleu | Activée | Oui |
| Account | Sécurité et identité | Cyan | Désactivée | Non |
| App | Productivité et travail | Bleu | Activée | Non |
| Console | Gouvernance et pilotage | Indigo | Désactivée | Non |
| Support | Assistance et résolution | Vert | Limitée | Tickets non indexables |

L’accent est la variable `--dtsc-product-accent`, déclarée par produit dans `app/design-system.css`. Il reste léger et ne colore jamais un état. Les valeurs et les règles de couleur sont dans le [design system](DTSC_FRONTEND_DESIGN_SYSTEM.md).

## Accent d’une entreprise cliente

Dans le contexte d’une organisation, la couleur choisie dans l’administration d’entreprise remplace l’accent du produit. Elle est lue seulement si elle est au format `#rrggbb`. Elle s’applique au logo de remplacement et à l’administration d’entreprise : barres, survols et boutons pleins. Écart connu : ces boutons portent un texte blanc sans contrôle de contraste.

## Décision adoptée, non livrée

Un seul accent DTSC remplacera les cinq accents. Chaque entreprise cliente pourra définir le sien, avec validation, aperçu et contraste garanti dans les deux thèmes. Suivi : [#1329](https://github.com/Bandsman942/dtsc-platform/issues/1329). Jusqu’à cette livraison, le tableau ci-dessus reste en vigueur.

## Éléments communs

Les cinq produits partagent le logo, les tokens, la typographie, les contrastes, le focus et les primitives d’interaction. Les futurs produits Docs, Status, Academy, Partners, Community et Developers restent `PLANNED/HIDDEN`.

Le hub d’actions flottantes est autorisé uniquement sur App, Console et Support. Il reste absent de Public et Account.

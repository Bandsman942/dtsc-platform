# Banque et relevés professionnels

## Formats

L’itération expose le CSV réellement supporté. Les formats additionnels ne sont pas simulés : ils seront ajoutés lorsqu’un parseur et des tests existent. Cette limite de périmètre n’empêche pas la commercialisation du format officiellement supporté.

## Assistant d’import

1. choisir le compte bancaire ;
2. sélectionner un CSV ;
3. contrôler type et taille ;
4. détecter les colonnes ;
5. prévisualiser ;
6. vérifier période, devise et soldes ;
7. confirmer ;
8. ouvrir le résultat.

Le navigateur borne le fichier à 5 Mo et 10 000 lignes. Le backend reste l’autorité pour le tenant, la devise, l’unicité et les doublons. Les valeurs de type formule sont neutralisées avant usage et aucune donnée bancaire complète n’est journalisée.

## Détail

Le détail affiche compte masqué, période, soldes, lignes, statut de rapprochement et historique. Une ligne suspecte n’est jamais supprimée automatiquement.

## Écran depuis #1389

- Vues : « À rapprocher » (`IMPORTED`), « Rapproché » (`RECONCILED`), « Import en cours » (`IMPORTING`), « Import interrompu » (`IMPORT_FAILED`). Lien : `statementId`.
- `GET /bank-statements/[id]` rend les lignes, la référence masquée du compte, `reconciliation` (si la personne peut la voir) et `capabilities.canReconcile`.
- « Rapprocher ce relevé » ouvre Rapprochements avec `accountId` et `statementId`.
- `lib/enterprise/accounting/bank-statement-csv.ts` lit le CSV d’Excel en français (`;`, virgule décimale, `31/12/2026`, en-têtes accentués) et en anglais. Une date illisible arrête la lecture et donne le numéro de la ligne.
- Le choix du compte propose les comptes bancaires et les portefeuilles Mobile Money.

- Depuis #1392, la liste, la fiche, l’import et le modèle suivent les comptes de la personne. Voir [Trésorerie](ERP_PROFESSIONAL_TREASURY.md#qui-voit-quoi-depuis-1392).

## Maturité

`COMMERCIAL_READY` — `commercializable: true` pour le format CSV officiellement supporté.

Le propriétaire a confirmé le 2 août 2026 la réussite des tests E2E authentifiés d’import, prévisualisation, doublon, fichier invalide, neutralisation des formules, confidentialité et navigation vers le détail. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

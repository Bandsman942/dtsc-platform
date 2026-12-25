# Caisse professionnelle

## Usage quotidien

La liste des sessions s’affiche à l’ouverture. Chaque fiche montre le solde d’ouverture, les entrées et sorties, le total théorique, le comptage, l’écart et une seule étape suivante.

## Règles

Une caisse ne possède qu’une session active compatible. Chaque mouvement conserve session, utilisateur, source, date et justificatif lorsque requis.

## Clôture

Assistant : vérifier les opérations, saisir les dénominations, calculer le physique, comparer au théorique, expliquer l’écart, soumettre puis faire valider par une autre personne lorsque la politique l’exige.

Le caissier ne peut pas auto-valider sa clôture. Les rejets demandent un motif et conservent l’historique.

## Écran depuis #1389

- Vues : « À valider » (`scope=TO_DECIDE`), « Ouvertes », « En validation », « Écarts à expliquer » (`scope=TO_REVIEW`), « À recompter ». Liens : `session`, `cashSessionId`, `tab=open|pending|closed`.
- Une clôture refusée montre son motif et se recompte, par le même caissier (`capabilities.canRecount`). Le nouveau comptage remplace l’ancien et repart à la validation. L’écart du comptage refusé devient `RESOLVED_COUNT_ERROR` : il n’est jamais comptabilisé.
- `CASH_RECOUNT_STORE_CLOSE_PENDING` : une clôture de magasin soumise tient encore cette caisse. Elle doit être décidée d’abord.

## Mobile

Formulaires plein écran, montants lisibles, clavier numérique, boutons tactiles et aucune table large imposée.

## Maturité

`COMMERCIAL_READY` — `commercializable: true`.

Le propriétaire a confirmé le 2 août 2026 la réussite du test E2E tactile et authentifié couvrant ouverture, session unique, mouvements, comptage physique, écart, justification et validation indépendante. Référence : `docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md`.

# CRM professionnel — Itération 2

Le module `CRM_PIPELINE` offre une vue liste et une vue pipeline accessible. Chaque prospect ou opportunité possède une source, un responsable, une valeur, une probabilité, une échéance et une prochaine action.

La conversion d’un prospect est transactionnelle. L’utilisateur choisit explicitement une fiche existante ou confirme la création d’une nouvelle fiche. Les correspondances possibles sont affichées avant conversion ; aucune fusion ou création silencieuse n’est réalisée.

Les changements d’étape sont validés côté serveur avec contrôle de révision. Un menu d’actions porte chaque changement d’étape. Les notifications ciblent l’objet précis et la section « prochaine action ».

La liaison DTSC d’un prospect personne reste facultative et suit le contrat de consentement. Une relation non active ne donne aucun avantage.

## Écran depuis #1370

- Trois vues avec leur adresse : Pipeline, Liste (`?view=OPPORTUNITIES`) et Prospects (`?view=LEADS`). La recherche et la période sont communes, l’étape et le statut appartiennent à la vue ouverte.
- Pipeline : `scope=OPEN` garde les quatre étapes ouvertes. `stageTotals` donne nombre et valeur par étape et par devise sur toutes les opportunités filtrées. Gagnées, perdues et clôturées sont un résumé qui mène à leur liste.
- `?opportunity=<id>` et `?lead=<id>` ouvrent la fiche avec les droits de la liste.
- La prochaine action est en rouge quand son jour est passé et que le dossier est ouvert.
- « Modifier, notes et historique » ouvre le même gestionnaire que la fiche du client.

# Tableaux internes DTSC

Routes canoniques : `/admin/hr-cfo`, `/admin/sco`, `/admin/coo`, `/admin/ceo`, `/admin/mpo`, `/admin/cto`, `/admin/legal`.

Chaque route vérifie poste, bloc ou permission individuelle et charge uniquement ses sources canoniques. HR & CFO consomme RH/finance ; SCO achats/stock/actifs ; COO opérations ; CEO indicateurs et arbitrages ; MPO projets ; CTO projets techniques/incidents/API ; Legal dossiers/contrats/risques.

Aucune donnée GitHub ou Vercel n’est inventée. Chaque indicateur absent est rendu comme indisponible, non comme zéro fictif.

## Règles (#1512)

`lib/console/registers/catalog.ts` décrit les vues de chaque direction : colonnes d’une ligne, date qui compte, premiers champs du formulaire. `app/admin/sections/department.tsx` les affiche. L’adresse porte la vue et le dossier : `?focus=<vue>&open=<dossier>`. Les anciennes adresses `?panel=` des notifications déjà envoyées restent valables.

| Geste | Ce que fait le serveur |
|---|---|
| Archiver | Le dossier prend l’état Archivé. `DtscRecordArchive` garde l’état d’avant, le motif, l’auteur et la date. |
| Remettre en service | L’état d’avant revient. Un budget doit encore être couvert par son compte. |
| Mettre fin à la collaboration | Motif et identité. L’accès interne est coupé, le dossier reste. Second accord si la règle est active. |
| Annuler une transaction | Motif et identité. L’écriture et sa facture restent, annulées ; compte et budget sont recalculés. Pas de retour. |

- **Refus** : département ou poste encore occupé, compte non soldé ou avec un budget ouvert, budget utilisé par une paie ou une transaction en attente, opération avec des tâches ouvertes, matériel encore en stock ou affecté, collaborateur qui dirige encore une équipe, dernier administrateur.
- **Transaction validée** : titre, sens, montant, devise, date, compte, budget et département sont figés. La pièce, le moyen de paiement et les notes restent modifiables.
- **Son propre dossier** : 403 `SELF_CHANGE_REFUSED` pour le salaire, le poste et le départ, quel que soit le rôle.
- **Concurrence** : chaque écriture nomme la version lue. Sinon 409 `CONCURRENT_MODIFICATION`, avec le nom de la personne, et la saisie reste à l’écran.
- **Journal** : noms des champs, état d’avant et d’après, motif. Aucune valeur.
- **Vues d’un poste** : la paie est proposée au RH et finances, les validations au CEO ou au COO, les factures à qui peut les lire.

Une nouvelle route de registre passe par `openRecord()` avant d’écrire et n’expose pas de `DELETE`. Contrôles : `pnpm qa:console-team` et `tests/e2e/issue-1512-console-team.spec.mjs`.

Retour arrière : revert de la PR. La table reste, sans effet. Un dossier archivé garde l’état Archivé, un collaborateur parti l’état Sorti.

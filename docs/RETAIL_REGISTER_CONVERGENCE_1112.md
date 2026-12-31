# Retail — convergence des registres commerciaux (#1112, #1329)

Tranche #1466 du candidat v1.82.0 sur main `792b5df36ec5aedcf9c64388e924d5b5dd82c4d0`. La PR historique #1114 reste draft, son contenu antérieur majoritairement livré via #1118 est préservé dans l'historique sans écraser les évolutions actuelles. Aucun critère global n'est déclaré clos.

- Registres règles tarifaires, promotions, retours Finance : annulation GET au changement du filtre, onglet actif neutre, indicateur d'attente ; relance des filtres courants après confirmation de mutation. Tri stable par identifiant. Remontage lors du changement utilisateur/organisation.
- Échec de lecture : message local FR/EN distinct du vide, pas de pagination ancienne, réessai avec les filtres actuels, export indisponible avant récupération réussie. Recette ciblée ajoutée au test navigateur existant pour les trois registres avec téléchargement CSV filtré.
- Exports : contrôle de page, taille, compte, limite 5000, identifiants uniques. Annulation si espace quitté. Libellés et filtres localisés, montants décimaux conservés, valeur tarifaire absente non assimilée à zéro. L'offset pagination ne garantit pas un snapshot ; seuls les changements détectables sont refusés. Les exports restent soumis aux endpoints autorisés existants.
- Pas de migration, changement de permission, transaction financière ou stock. Rollback par revert.
- Recette : QA isolée `pnpm qa:retail-register-1112`, type-check, lint, build, QA globale, e2e authentifiée et propriétaire ; exports et listes dans deux tenants et deux rôles. Voir checklist.
- Restent matériels réels, cache PWA privé après redémarrage, lots offline, OMS multisource, packs pays, couverture exports de tous écrans et recette complète. L'isolation locale par acteur existe déjà sur main : à certifier, pas à recréer.


**Reconciliation 28/12/2026** — candidat v1.82.0 depuis main `3654d07f` (#1437). Le delta métier ci-dessus est conservé ; CI et OWNER_E2E doivent être rejoués sur le nouveau SHA. Les mentions antérieures de version et de base décrivent l'historique.

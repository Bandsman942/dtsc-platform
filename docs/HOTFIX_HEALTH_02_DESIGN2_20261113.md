# HEALTH-02 / #1147 — Design 2.0 transversal Santé — tranche Navigation
Date : 2026-11-13 · Branche : `fix/1147-health-design-2-0` · non fusionnée.

## Livré dans la tranche Navigation
- Navigation principale reconfigurée : répertoire de cartes compactes et réactives en dashboard, accès à l'espace Santé spécialisé en plein écran.
- Sur le détail : barre sticky compacte, bouton retour « Retour aux modules », changement de module par liste accessible.
- Recherche de modules par titre et description avec état vide.
- FR/EN pour tous les libellés et descriptions d'accès aux onze modules, focus clavier, états hover/active, break-words et adaptativité responsive.
- Respect des entitlements : modules inactifs absents de la navigation, retour au dashboard si le module actif n'est plus accessible.
- Suppression du compteur legacy trompeur calculé depuis les 300 premières projections historiques.
- Réutilisation des workspaces existants; aucune donnée clinique copiée dans des composants génériques.

## Tranche Patients — fiabilité des lectures (28/12/2026)

> Qualification intermédiaire #1467 (29/12/2026) : workflow dédié Health #1467 prévu sur application locale construite et PostgreSQL éphémère ; fixtures 505 rendez-vous/13 patients, deux tenants et deux rôles. Recette HTTP et navigateur FR/EN, pages, erreurs et relance, refus clinique et isolation. Aucune donnée réelle. Résultats CI et E2E propriétaire requis. Le PATCH refuse les champs cliniques non vides sans habilitation et ignore les valeurs vides, et les réponses POST/PATCH/actions sont projetées selon les mêmes droits que GET. Aucun changement des conflits, transitions ou modèle.
- Liste et détail : annulation et invalidation des réponses obsolètes, réinitialisation par tenant/module ; échec de lecture distinct d'un registre vide ou d'une recherche vide, relance explicite FR/EN.
- Après refus/échec liste ou révocation constatée, retrait des compteurs, autorisations, formulaire, détail et données liées ; droits de détail bornés par la liste et la fiche. Les contrôles d'accès, masquage et écritures serveur restent inchangés.
- Instantané PostgreSQL cohérent pour page et compteurs, tri stable date/id, GET de liste et fiche `no-store`. Aucune migration.
- QA ciblée du garde de lecture et des invariants ; recette navigateur et PostgreSQL avec deux tenants/rôles et fixtures synthétiques encore requise. Les dix autres workspaces et les exports ne sont pas déclarés terminés.

## Tranche Rendez-vous — pagination et fiabilité des lectures (28/12/2026)
- GET liste : pages explicites, recherche/filtres, comptes et page sur même instantané PostgreSQL Repeatable Read, tri stable et maintien du défaut historique 500 pour consommateurs non paginés. Registre et planning parcourent la même page de 12 ; planning annonce la page.
- Recherche sensible limitée au droit clinique, GET no-store. Lectures liste/détail annulables, état isolé par tenant, références et droits retirés après erreur ou baisse de droits ; relance et état vide contextuel FR/EN. Fiche bornée par les capacités actuelles listées et celles du détail. Édition administrative ne transmet plus motif/description/notes masqués ; aucun nouveau droit ni changement des transitions serveur.
- QA ciblées de recherche sensible, états, pagination et conflit existant ; recette PostgreSQL et navigateur avec fixtures synthétiques restante. Les neuf autres registres, exports, UI complète et OWNER_E2E restent ouverts.

## Restant obligatoire avant clôture #1147
- [ ] Harmoniser les 11 en-têtes, formes et registres avec le contrat Design 2.0 POS, tout en gardant la spécificité médicale.
- [ ] Généraliser recherche/date précise/intervalle/rails/tri/pagination serveur sur les onze API/workspaces.
- [ ] Ajouter exports professionnels sécurisés CSV/XLSX/PDF, masquage PHI et audit d'export par action et module.
- [ ] Toasts globaux et messages FR/EN à tous les formulaires, états erreur/succès/loading accessibles.
- [ ] Test visuel 320/360/375/390/414/768/1024, clair/sombre, focus/tactile et dialogues.
- [ ] E2E fonctionnel complet et validation du propriétaire.

## Sécurité
L'interface ne confère jamais de permissions supplémentaires. Les données de santé sont contrôlées par les routes et services spécialisés; il est interdit d'inférer un droit clinique depuis la navigation.

## Tests
`pnpm qa:health-02`, QA régression, TypeScript, lint, build, navigateur FR/EN mobile, E2E propriétaire. Les contrôles n'ont pas encore été certifiés pour ce SHA.
### Correction structurelle : navigation sur les véritables routes des onze modules
La version initiale améliorait `HealthcareAdminWorkspace`, qui n'est pas le point d'entrée effectif des pages /enterprise-modules/:moduleCode. Cette tranche étend `EnterpriseSectorModuleWorkspace`, chemin réellement rendu pour chacun des onze modules. En tête de module : retour au catalogue, titre, menu compact accessible, recherche FR/EN de sous-modules activés et navigation sans changement de droits. Le composant reste désactivé pour le secteur PHARMACY. Le contrat QA doit échouer si l'amélioration ne touche pas le routeur réel.


### Convergence du 28/12/2026 — Design 3.0

Le code de main comporte déjà la navigation des onze modules et les garde-fous de confidentialité. Ce candidat réconcilie la branche historique sur main 7aa69060, sans restaurer une ancienne branche de sécurité. Le sélecteur utilise les décisions de lecture canoniques du shell par utilisateur/tenant (pas la seule activation), conserve les contrôles des routes, utilise Button secondaire, état neutre, recherche bilingue et Échap avec restitution du focus. La Pharmacie indépendante et le chiffrement clinique restent inchangés. QA ciblée locale puis CI et E2E sur données synthétiques ; #1147 demeure ouvert, les scénarios de navigation/confidentialité historiques doivent être recertifiés sans fixture clinique réelle.


**Reconciliation 28/12/2026** — candidat v1.82.0 depuis main `3654d07f` (#1437). Le delta métier ci-dessus est conservé ; CI et OWNER_E2E doivent être rejoués sur le nouveau SHA. Les mentions antérieures de version et de base décrivent l'historique.


**Réconciliation après fusion #1114 — 29/12/2026.** Candidat v1.83.0 depuis main `22718be09b2ce7987e4a96fe417c4a44001cf41a`. Le delta Santé est préservé à l’identique ; la QA Retail #1466 reste intégralement dans l’arbre du candidat. Nouvelle CI obligatoire sur le SHA réconcilié, puis recette Santé ciblée et OWNER_E2E. Les neuf autres workspaces, exports et certification globale #1147 restent à qualifier.

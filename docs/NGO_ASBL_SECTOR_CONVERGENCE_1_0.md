# DTSC NGO & Nonprofit ERP — Sector Convergence 1.0
Date : 12 décembre 2026. Statut : chantier ouvert, non certifié. Base audit : 9d18a25173852cd5411756ab41f0643800b3bf8e.

## Objectif et contraintes
Client ONG/ASBL en attente. Un seul ERP Core, plusieurs expériences sectorielles. Aucune duplication de projet, tiers, stock, paiement, écriture, document ou workflow. Livraison opérationnelle prioritaire puis certification réglementaire. Aucun module fictif ou indicateur renommé sans source métier correspondante. Production uniquement depuis main après CI complète, documentation et validation E2E propriétaire. Pas de preview ni de déploiement manuel prod. Migrations additives, tenant-scoped, FR/EN, Design 2.0 desktop/mobile, audit, permissions objet, pagination, recherche, filtres, imports et exports professionnels. Pas de données client réelles dans GitHub ou les fixtures.

## État vérifié
- NGO_ASBL existe; PROGRAMS_PROJECTS, BENEFICIARIES, FIELD_ACTIVITIES sont PLANNED/HIDDEN, non provisionnables. Le template historique prévoit également DONORS, BUDGET_LINES, INDICATORS_ME, SUPPORTING_DOCUMENTS, DONOR_REPORTS, FIELD_INCIDENTS, LOGFRAME. Ne pas activer sans workspace et QA réels.
- Modules communs ALL compatibles sous réserve du plan et RBAC. Registres module-registry-data/common-domains/finance; module-access, sector-template-application, module-subscription-reconciliation. getEnterpriseModuleLabel et GroupLabel ne prennent aujourd'hui que la langue.
- EnterpriseBusinessParty porte DONOR et BENEFICIARY; EnterpriseProject et ses membres/jalons/livrables/risques; types CLIENT/INTERNAL/SERVICE/IMPLEMENTATION; EnterpriseBudgetLine porte projectId, fundingFinancialAccountId, accountCode, siteId, departmentId, costCenterCode. EnterpriseFundingOperation limité à CAPITAL_CONTRIBUTION, SHAREHOLDER_ADVANCE, LOAN_DRAW.
- Réutiliser EnterpriseDocument, EnterprisePurchase, EnterpriseStockMovement, EnterpriseEmployee, EnterpriseTask/Request/Approval/Meeting, EnterpriseWorkflowDefinition, EnterpriseReport, moteur de trésorerie et comptabilité. Les bénéficiaires ne sont pas des clients; adhérents statutaires distincts des utilisateurs.
- SYCEBNL prévu par architecture comptable versionnée, aucun dataset publié identifié. Sources officielles à vérifier avant publication.
- Sélecteur : plafond 12 dans fallback AppShell, plafond 20 et absence de removedAt dans getAccessibleOrganizationsForEmail; inspecter aussi pré-calcul Dashboard et session. Cause du cas réel non confirmée; ne pas recréer le tenant ni contourner RBAC.

## Lots et critères d'acceptation (pondération indicative, non avancement)
### L1 (10 %) — Accès, profil et expérience sectorielle
- P0 : harmoniser membres actifs non retirés, org active non supprimée; liste complète ou pagination recherchable; même résultat mobile/desktop/login/dashboard; test >12/>20, admin retiré, multi-tenant; aucune réactivation implicite.
- Registre central FR/EN : secteur/sous-type/configuration tenant, libellés, groupes, visibilité, métriques; contexte autorisé sans fuite lors du changement d'organisation. Aucun changement aux codes, routes ou permissions existants.
- Sous-types proposés : ASBL généraliste, ONG humanitaire, développement, santé, fondation, association professionnelle, confessionnelle/caritative. Onboarding idempotent pour nouveau tenant et existant; préférences activités commerciales accessoires, salariés, stocks, avantages membres, sites. Préserver données, dépendances et historique, expliciter prérequis, respecter abonnement.
- Terminologie : entreprise→organisation (contexte tenant uniquement), administration/paramètres/activités/assistant IA de l'organisation, sites→sites/antennes, tiers & clients→tiers & partenaires, catalogue des biens & prestations, contrats & conventions (lorsque conventions réelles), projets & services→projets puis programmes & projets après implémentation, temps & livrables, patrimoine & maintenance, budgets & dépenses, créances & sommes à recevoir, rapports & redevabilité. Ventes & relation client→partenariats & financements lorsque fonctionnalité réellement présente; CRM adapté aux opportunités de financement. Libellés neutres avant livraison métier.
- Masquer par défaut SALES_QUOTES_ORDERS, CRM_PIPELINE commercial jusqu'à adaptation, RELATIONSHIP_BENEFITS sauf besoin; activation explicite selon plan/RBAC. Ne pas désactiver les dépendances ni supprimer les historiques; séparer visibilité navigation et interdiction mutation (serveur si réelle restriction métier). FINANCE_RECEIVABLES conservé : onglets factures/avoirs commerciaux facultatifs; catalogue sans tarifs/remises/marges hors commerce; paiements et trésorerie sans actions commerciales non pertinentes; rapports/exports/IA et dashboards alignés. RH/paie, sites, stock, valorisation, immobilisations selon besoins; fiscalité maintenue. Autres secteurs exclus par compatibilité existante. Ne pas remplacer client par bénéficiaire.
### L2 (15 %) — Programmes, projets, bailleurs, conventions
- Programme regroupant projets canoniques; types de projets sociaux/humanitaires/développement; zones, responsables, risques, jalons, livrables, clôture technique/financière; relations n:n convention/projet; réutiliser tiers DONOR/PARTNER, contrats et documents, échéances et conditions. Pas de projet miroir ni contrat fictif.
### L3 (20 %) — Dons, subventions, fonds et budgets
- Convention/tranches, fonds affectés/non affectés, allocations aux lignes budgétaires, restrictions/éligibilité, dons financiers/en nature, cotisations, restitutions, financement multi-projets; distinguer accordé/reçu/acquis à recevoir, engagement/consommation/paiement. Étendre moteur financement, trésorerie, validations, posting idempotent et contrepassation; ne jamais simuler ventes ou apports capital. Contrôles devises, budgets, périodes, justificatifs. Moteur comptable non certifié : blocage explicite des automatismes non validés.
### L4 (15 %) — Bénéficiaires, terrain et distributions
- Profils liés aux tiers, ménages/communautés, éligibilité, inscriptions projets, historique, déduplication, consentement, confidentialité; missions/visites/participation, preuves privées, incidents, feedback, validation. Distribution gratuite : mouvement stock canonique atomique, lots/péremptions, pas de facture commerciale. Réutiliser demandes terrain déjà déclarées; justificatifs via stockage privé. Accès agent terrain limité à ses affectations.
### L5 (10 %) — Gouvernance et bénévoles
- Membres adhérents, catégories, renouvellements, cotisations, mandats, organes, résolutions/votes, AG et PV via réunions/documents existants. Volontaires via extension RH distincte du salarié, pas de paie automatique. Confidentialité et droits dédiés.
### L6 (10 %) — MEAL, reporting et design
- Cadre logique, indicateurs/baseline/cibles/observations, désagrégation autorisée, preuves, approbation, évaluations, feedback; rapports bailleurs/activité/distribution/impact/gouvernance via EnterpriseReport; agrégats non nominatifs par défaut. Vue consolidée : financement accordé/reçu/reste à recevoir, dépenses engagées/réalisées/payées, budget disponible, trésorerie libre/affectée, excédent/déficit, résultats; définitions calculées serveur, pas de relabel du CA ni marge; filtres bailleur/projet/fonds/site/devise/période, détails et exports traçables. Navigation, formulaires, erreurs, notifications, aides, recherche/palette, exports, IA et mobile cohérents.
### L7 (20 %) — SYCEBNL, intégration et certification
- Source officielle OHADA et provenance/hash/licence, dataset versionné, plan/mappings sémantiques, règles dons/subventions/fonds/contributions en nature, journaux, clôture, états réglementaires, revue comptable. Réutiliser moteur existant; pas de fallback commercial silencieux; distinguer reconnaissance comptable et cash.
- Tests unitaires, intégration PostgreSQL, migrations, API/RBAC, fixtures multi-tenant, double-posting, rollback, dépenses multi-fonds, stock, devise, non-régression RETAIL/Health/autres secteurs, changement contexte, responsive, exports; CI complète et recette E2E propriétaire documentée. Aucun claim de conformité avant preuve.

## Livraison
1. Priorité client : accès et profil, ERP autorisés, projets/bailleurs/conventions, financements opérationnels, bénéficiaires/terrain, membres/cotisations de base, reporting essentiel. Les capacités non certifiées restent masquées ou bloquées avec explication.
2. Certification complète : SYCEBNL, MEAL avancé, gouvernance et rapports réglementaires, sécurité et E2E. Une seule PR de chantier initiale en brouillon; séparer un correctif P0 livrable si nécessaire, uniquement après validation explicite. Pas de merge sans E2E propriétaire.

## Suivi
- [ ] L1 accès / expérience / onboarding
- [ ] L2 programmes / bailleurs
- [ ] L3 financements / budget
- [ ] L4 bénéficiaires / terrain / distribution
- [ ] L5 gouvernance / volontaires
- [ ] L6 MEAL / reporting
- [ ] L7 comptabilité / certification
Les cases ne sont cochées qu'avec preuves code + tests. Aucun pourcentage de développement annoncé à partir de la seule rédaction de ce document.

## Tranche 1 — #1273 (remplace #1272)
- Correction des plafonds du sélecteur et du filtre removedAt, QA intégrée au runner de régression.
- Résolution FR/EN de libellés neutres en navigation depuis le snapshot d'accès existant. Préférences de visibilité explicites dans settingsJson.ngoExperience (commercialActivities/memberBenefits), sans modifier les droits; avant onboarding, destinations autorisées conservées pour ne pas masquer l'historique. Aucun nouvel écran de configuration livré dans cette tranche.
- Trois types de projets non lucratifs sur EnterpriseProject, validation du secteur côté serveur, choix de projet par défaut et tiers associé; bailleurs/partenaires dans les lookups et validation pour les projets ONG. Pas de nouveau modèle de programme, de convention, ou de comptabilité.
- QA de contrat ajoutée au runner. E2E, CI et validation UI encore NOT_EXECUTED. Les autres lots restent ouverts. Aucun changement de schéma ni déploiement.

## Tranche 2 — préférences et correction CI
- Candidat 1.30.0 (minor, fonctionnalité), base main 1.29.0. Run 49013642658 : SemVer non incrémenté; sept régressions arrêtées sur l'ancien contrat Dashboard exigeant .slice(0, 20). Le test historique vérifie maintenant les adhésions actives non tronquées, et le filtre removedAt reste obligatoire. Aucun test supprimé.
- Administration > Paramètres : panneau FR/EN ONG uniquement, choix commerce et avantages, confirmation par sauvegarde, rafraîchissement navigation; GET/PUT /api/enterprise/:organizationId/ngo/navigation-preferences. Contexte actif exact, ADMIN_DASHBOARD manage, secteur/tenant actif, same-origin/quota pour PUT, validation stricte, CAS updatedAt, transaction sérialisable et audit atomique, no-store. Préférences sans effet sur les autorisations et sans effacement de données; choix non enregistré = conserver les destinations autorisées. Relecture en cas de conflit. La mutation des paramètres généraux protège désormais aussi contre un écrasement concurrent par CAS.
- Message FR/EN pour refus de type projet hors secteur. QA ciblée enrichie. Aucun changement Prisma ni nouveau module activé. Sous-types, sections commerciales internes, exports, IA et parcours navigateur restent à compléter. Tests du nouveau SHA non encore exécutés au moment du commit.

## Tranche 3 — répertoire bailleurs et portefeuille projets
- Réutilisation de EnterpriseBusinessParty et rôle DONOR : création manuelle de fiches, filtre paginé Bailleurs & donateurs, métriques de tiers actifs distincts DONOR/PARTNER (pas de calcul de financements). FR/EN; aucun doublon de référentiel. L'ONG propose PARTNER plutôt que PROSPECT par défaut, conserve les rôles commerciaux historiques; le parcours bénéficiaires sensibles n'est pas ouvert par cette tranche.
- Filtre type de projet ONG dans le portefeuille et les exports; requête, pagination et agrégats filtrés alignés. Les tiers dérivés d'un contrat de projet ONG doivent aussi être actifs, non archivés et avoir un rôle admissible. Erreur de création localisée via la requête. Pas de nouveau modèle de programme ou de convention financière.
- Preuves du SHA ef6d9a4 à la dernière lecture : Delivery governance et Migration réussies, Type check en cours; aucune preuve globale. Nouvelle QA structurelle et dictionnaires; pas de tests locaux exécutés. Aucun changement Prisma, activation de module PLANNED ni déploiement.

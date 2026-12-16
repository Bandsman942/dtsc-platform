# Notifications & Action Center 2.0 — #1288

Candidat v1.34.0, base main fb8cc151a59a55ff27fe7d0174ca4719a6d54644. Design 2.0 / Impeccable. Un seul périmètre de livraison, aucune nouvelle dépendance. Référence #943 : l'onboarding reste hors de cette première tranche.

## Tranche 1 — code candidat
- Réutilise ModuleWorkspace/Header/Metrics/Content/Section inline et Dialog, expérience FR/EN canonique. Fil plat, un seul formulaire et une pagination serveur de 30, filtres URL, résultats calculés avant pagination, nombre affiché sur tout le périmètre filtré, DTO explicite, locale/fuseau utilisateur.
- Types et familles de routes historiques filtrées côté serveur. Les anciennes heuristiques de texte libre pour appels/mentions/critiques ne sont pas une preuve métier ; audit des producteurs et migration additive si nécessaire à traiter en L3. Aucun KPI urgent ni action à traiter fictif.
- Retient l'autorité de Notification, du périmètre notification-access, et des cibles existantes ; membership actif exigé pour les notifications de contexte. Exceptions invitation et identité globale inchangées. Pas de nouvelle information sensible. Les routes cibles restent leurs propres autorités.
- Contrôles same-origin et quota borné des mutations, relecture idempotente préservant readAt, confirmation de suppression globale au périmètre visible, feedback réseau sans succès fictif. L5 doit encore auditer tous les producteurs et cibles, tests de permissions et de concurrence.
- Contrats D2-01/02/04/05 concernés. D2-03/06 non concernés par ce fil sans montant ni export. Ne pas présenter les catégories comme des décisions métier. Pas de polling, migration, secret ou changement Push dans cette tranche.

## Restant
L1/L2 : dates et qualification géométrique, clavier, zoom. L3 : classification exhaustive vérifiée, statut/urgence canonique. L4 : actions réelles, ERP/approbations/tâches/demandes/échéances/invitations, scopes et RBAC, pas de nouvelle vérité métier. L5 : audit cibles et tests. L6 : mécanismes de synchronisation existants. L7 : archives, favoris et mutations groupées persistés. L8 : préférences/push/quiet hours. L9 : CI complète, QA et E2E authentifié, 320–1440, FR/EN, sombre/clair, 200%, OWNER_E2E. Risque P0 #1164 à préserver.

## Preuves
Inspection statique et implémentation candidate, NOT_EXECUTED pour tests locaux, CI et propriétaire. Ne pas fusionner avant couverture complète et validation explicite. Rollback applicatif, pas de migration dans la tranche.

## Recette de fondations (codée, non exécutée)
CI isolée : historique synthétique de 32 notifications visibles + deux refus, navigation deux pages, non-lues sur ancienne page, résultats exacts, refus inter-utilisateur/organisation et cross-origin, timestamp de lecture idempotent, 8 largeurs, FR/EN. La suite utilise les fixtures jetables déjà présentes. Aucun test de production ni OWNER_E2E.

## Tranche 2 — boîte À traiter, projection initiale
Réutilisation de getDashboardActions avec option assignedWorkOnly : tâches/demandes affectées, droits write/manage, approbations de tâches/demandes attribuées et autorisées, hors auto-approbation. Aucun nouveau modèle métier, aucune mutation décisionnelle depuis Notifications. Les liens workCoordinationDeepLink existants restent canoniques. Les approbations spécialisées (Finance, santé, retour stock, réunions privées) ne sont pas projetées avant qualification de leurs contrôles spécifiques ; le dashboard historique n'est pas modifié hors option. Invitations actives en attente : compte global canonique, aperçu borné 12, lien organisation exact ouvre la section reçue si autorisée. Aucune requête actions au chargement du fil ; liens de catégories sans prefetch systématique. Recette invitation et lien exact ajoutée, tests non exécutés pour ce SHA. L4 reste partiel : sources internes DTSC, échéances et domaines spécialisés à qualifier. L7/L8/L6 restent ouverts.

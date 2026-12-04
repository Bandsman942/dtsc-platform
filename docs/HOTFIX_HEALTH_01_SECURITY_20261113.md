# HEALTH-01 / Issue #1146 — Sécurité clinique et intégrité (hotfix)
Date : 2026-11-13 · Candidat : v1.17.2 · **Socle intégré via PR #1160 ; Issue #1146 toujours ouverte.**

## Risques et corrections embarquées
1. Consultations, saisie/validation des résultats laboratoire, conversion des rendez-vous en consultation et modification des dossiers médicaux ne sont plus des droits automatiques du seul rôle administratif. L'utilisateur doit avoir une affectation clinique Santé active (DOCTOR, SPECIALIST_DOCTOR, MEDICAL_DIRECTOR) et l'autorisation `health.consultations.view_sensitive`. Les administrateurs sans habilitation restent hors de ce droit.
2. La lecture des données médicales sensibles du patient repose sur des autorisations cliniques explicites. Les modifications administratives rejettent les valeurs médicales non autorisées et ne peuvent écraser des notes sensibles.
3. Laboratoire : `HealthLabRequestItem` reçoit ses résultats **par identifiant d'examen**. Une demande multi-examens exige un résultat indépendant par ligne, refuse les IDs en double/hors demande, interdit la validation d'éléments manquants et conserve les résultats lors d'une correction motivée. Écriture avec contrôle d'état et transaction `Serializable`. Le formulaire affiche un bloc par examen.
4. Registres Santé : les nouvelles projections historiques portent un numéro neutre, sans nom patient, motif ni résumé clinique. Les anciennes projections sont maintenant expurgées à la lecture via l'API générique et le loader Admin pour les onze modules dédiés. Les copies stockées en base et autres lecteurs directs nécessitent toujours un backfill sûr et une revue d'accès.
5. Tableau de bord : nouveaux KPI `GET .../healthcare/dashboard`, agrégations Prisma sur les tables Santé canoniques, date d'entreprise résolue dans son timezone. Le panneau ne montre aucun chiffre extrapolé depuis une sélection partielle de 300 objets historiques.
6. QA statique et tests comportementaux sur le vrai service TS avec Prisma simulé et transactions atomiques, puis CI/régression. Ces tests ne remplacent pas la recette PostgreSQL ni l'E2E métier.
7. QA contractuelle `pnpm qa:health-01`, régression et documentation ajoutées.

## Restes bloquants pour clôturer #1146
- [ ] Anonymiser les anciennes projections `EnterpriseSectorRecord` avec script dry-run, sauvegarde, audit des consommateurs et opération réversible.
- [ ] Revoir toutes les surfaces de lecture indirecte, y compris activités, exports, logs, outils IA et notifications.
- [ ] Élargir la matrice de permissions explicites aux autres modules cliniques et à la relation de soin (pas de gestionnaire implicite).
- [ ] Tester les transactions réelles Prisma/Postgres et les accès multi-acteurs, y compris la concurrence et la révocation.
- [ ] Harmoniser les statuts financiers/concurrence dans HEALTH-05.
- [ ] Documenter et valider l'acceptance E2E propriétaire.

## Recette E2E attendue (base isolée, données fictives)
- HEALTH-P0-01 Directeur admin sans affectation médicale : impossible créer/éditer consultation (403) et accès données sensibles masqué.
- HEALTH-P0-02 Médecin avec affectation active et droit explicite : peut créer/éditer et clôturer selon droits.
- HEALTH-P0-03 Médecin suspendu ou sans autorisation : refus immédiat après révocation.
- HEALTH-P0-04 Réceptionniste : peut créer et modifier identité/contact sans écraser allergies, traitements ni notes médicales.
- HEALTH-P0-05 Laborantin : prélèvement puis analyse 3 examens distincts, 3 résultats et unités distinctes, aucune propagation.
- HEALTH-P0-06 Résultat manquant, ID étranger, ID dupliqué, mauvaise organisation : rejet sans aucune mutation.
- HEALTH-P0-07 Validation sans tous les résultats ou concurrence de transitions : rejet sans état incohérent.
- HEALTH-P0-08 Correction motivée après validation : résultats antérieurs conservés jusqu'à remplacement contrôlé; historique présent.
- HEALTH-P0-09 Plus de 300 patients, 500 rendez-vous, 600 examens : compteurs totaux exacts sur le modèle canonique.
- HEALTH-P0-10 Fuseau et bornes jour/mois (incluant DST) conformes à l'entreprise.
- HEALTH-P0-11 Tenant voisin, utilisateur sans ADMIN_DASHBOARD.manage : aucun KPI (403/404).
- HEALTH-P0-12 Aucune donnée médicale dans le JSON KPI, miroir neuf, journaux et notifications; historique existant explicitement audité.
- HEALTH-P0-13 Navigation et lisibilité mobile, FR/EN, accessibilité clavier.
- HEALTH-P0-14 `pnpm prisma generate`, `pnpm type-check`, `pnpm lint`, `pnpm qa:health-01`, `pnpm qa:regression`, `pnpm build`, E2E réel et feu vert propriétaire.

La QA statique ne remplace pas les tests de bout en bout ni la certification patient/labo. Toute fonction inachevée reste ouverte dans l'issue.

### Lecture indirecte minimisée (délivré dans le hotfix)
Les loaders Administration Santé, Activités Santé, routes historiques dédiées et vues BETA de module expurgent les contenus des onze modules dédiés. L'index de consultation du patient ne lit plus les titres historiques. Le moteur d'IA ne déclare `canReadClinicalData` que si l'accès module ET l'autorisation de lecture médicale explicite sont présents. Les autres lectures directes et les copies historiques restent à auditer avant E2E final.

## 2026-11-14 — PR de suivi (données historiques)

Un outil par organisation, borné et en lecture seule par défaut, prépare l'assainissement des anciennes lignes `EnterpriseSectorRecord` : `scripts/health-legacy-projection-redact.mjs`. L'activation en écriture exige une sauvegarde restaurable attestée et un accord opérateur distinct. Voir `docs/HOTFIX_HEALTH_01_LEGACY_REDACTION_20261114.md`. Ni l'exécution Production, ni la revue complète des lecteurs, ni l'E2E propriétaire ne sont réalisés par ce changement. L'Issue #1146 reste ouverte.


## 04/12/2026 — #1234 : confidentialité laboratoire et suspension (candidat v1.24.7)
Audit main f0d4d19b : détail laboratoire avec patient et consultation complets ; masque historique partiel ; mutations retournant le parent brut ; disponibilité SUSPENDED non exclue du résolveur médical. Le correctif limite les sélections imbriquées, applique une liste positive aux objets imbriqués non cliniques et masque motifs, notes de prélèvement, qualité, résultats et événements. Les réponses de mutation utilisent le même masque et les réponses cliniques ne sont pas mises en cache. Les motifs restent dans l'événement métier protégé, pas dans l'audit générique. Une affectation suspendue ne fournit plus de permissions médicales. Les droits administratifs non cliniques restent inchangés.
QA comportementale du vrai module et du résolveur sur données fictives, garde des routes ; nouvelle CI requise, aucune exécution locale revendiquée. Recette : lecteur administratif du labo ne reçoit aucun diagnostic/traitement/notes via détail/liste/mutations ; professionnel explicitement autorisé conserve l'accès ; suspendre puis relire et tenter une mutation, refus des droits médicaux ; tenant voisin refusé. Aucune migration ni redaction Production. #1146 reste ouvert pour revue des autres lecteurs, concurrence, historique des corrections, relation de soin et certification globale réelle.

### Extension de recette #1235
Les handlers réels GET/PATCH/actions sont exercés sur des frontières de persistance simulées ; contrôle de sélection, révocation, refus inter-tenant, réponses et métadonnées d'audit. Les erreurs inattendues de persistance ne sont plus renvoyées brutes par PATCH/actions ; les codes métier connus restent disponibles. La liste ne sélectionne plus le motif de consultation imbriqué. Aucun test PostgreSQL réel n'est revendiqué ici.


## 04/12/2026 — #1237 atomicité laboratoire (candidat v1.24.8)
PATCH et actions vérifient organizationId + statut + updatedAt lu et avancent strictement updatedAt. Transaction Serializable, conflit P2034 normalisé STATE_CHANGED (409), aucune suppression d'items ni écriture d'événement en cas de conflit. PATCH revalide la relation patient-consultation effective et réassocie le dossier lorsque la relation change avant prélèvement. Catalogue, prélèvement et références sont protégés ; les notes de prélèvement ne sont pas écrasées par les valeurs par défaut d'actions non liées. Pas de migration ni secret. QA PostgreSQL locale isolée : trois courses forcées après lecture, relations, tenant, prélèvement ; à exécuter dans CI. Les formulaires client obsolètes hors concurrence serveur et l'historique immuable des corrections restent #1236. Pas d'effacement Production. Recette propriétaire obligatoire : conflit 409, actualisation et resoumission consciente, vérification des références avant prélèvement, refus après prélèvement. Rollback par correction forward sans retirer les gardes de sécurité.

### Correction de la première CI #1238
Le test PostgreSQL a révélé une incompatibilité Prisma de création imbriquée : organizationId appartient à la FK composite parent/item. Le service de création utilisait le même motif. La création du parent puis des items via createMany est désormais explicite dans une unique transaction Serializable, avec validation des références dans la transaction. Le test de concurrence crée réellement les demandes via le service canonique, avec personnel, catalogue, patients et dossiers fictifs, puis avance les états via les actions métier. Aucun test supprimé. Nouvelle CI requise.

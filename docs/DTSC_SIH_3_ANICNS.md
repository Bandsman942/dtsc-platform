# SIH 3.0 — programme #1489 · dossier de preuve progressif

**Statut : développement, non homologué.** Référence de cadrage : avis ANICNS/AMI/001/SIH/2026 du 12 juin 2026, §3.3 ([avis publié](https://www.mediacongo.net/appel-societe-43935.html)). Le dossier formel et les annexes techniques à jour doivent être obtenus de l’autorité avant qualification externe. Les éléments ci-dessous sont une matrice d'ingénierie DTSC, et non une décision de l'ANICNS.

| Lot | Domaine | Preuve exigée | État initial |
|---|---|---|---|
| L0 | Cadre / architecture | Matrice, référentiels, analyse des écarts, conditions d'hébergement | Matrice initiale, annexes à obtenir |
| L1 | Admission, identité / INS | Séjour durable, identité locale, dédoublonnage, validation nationale réelle, cloisonnement | Tranches 1A/1B : admission locale, registre, lits, transferts, revue de correspondances exactes codés ; fusion d’identité, INS et qualification externe restent ouverts |
| L2 | DPI | Données longitudinales et actes liés, droits cliniques, confidentialité, audit | #1494 : consolidation locale codée, qualification E2E/externe, accès par unité et rétention à compléter |
| L3 | Consultations | RDV → acte → compte rendu → DPI, autorisations |  #1506 : identité canonique, acte et DPI, transactions et recherche serveur ; qualification CI et propriétaire requise |
| L4 | Prescription | Ordonnance structurée, prescripteur, états, dispensation et contrôle | À compléter |
| L5 | Laboratoire | Demandes, prélèvements, résultats, validation et retour DPI | Réutiliser LABORATORY et qualifier |
| L6 | Imagerie | RIS/PACS, métadonnées, accès DICOM et compte rendu lié | À développer |
| L7 | Pharmacie / stocks | Validation, lot/péremption, dispensation, lien stock canonique | Contrat de validation pharmacien corrigé ; parcours complet à qualifier |
| L8 | Facturation / assurances | Actes → facture → assurance/créance → paiement/caisse → écritures | Adapters existants à qualifier et synchroniser |
| L9 | Administration | Sites, personnel, rôles, configuration métier et ERP partagé | Premiers libellés contextuels ; onboarding à développer |
| L10 | Rapportage | Agrégats, contrôle de périmètre, exports et formats officiels | À compléter ; contrats officiels à obtenir |
| L11 | Interopérabilité / sécurité | INS/FHIR/DICOM, échanges, journalisation, PRA/PCA, hébergement conforme | À développer et valider avec les spécifications et endpoints réels |
| L12 | Qualification | Migrations, CI complète, E2E multi-rôles et multi-tenant, recette propriétaire | Tests ciblés initiaux ; non qualifié |

## Principes d'intégration et de design

- Les modules spécialisés sont des projections et des parcours métier ; le tiers financier, le catalogue, le personnel, les sites, les écritures et les mouvements de l'ERP commun restent leurs référentiels canoniques.
- Les libellés du menu Santé/Pharmacie utilisent le contrat de présentation déjà introduit pour ONG/ASBL : tiers/payeurs, catalogue ERP, sites/dépôts, équipements, finances, sans grant de permission ni activation fantôme. Les états, droits, alertes, erreurs, loading/retry et actions doivent être vrais, avec navigation contextuelle et densité conforme aux primitives DTSC. Les parcours ONG/ASBL offrent un modèle de convergence ; leurs règles comptables spécifiques ne sont pas transplantées à la Santé.
- Les flags de convergence existants restent désactivés par défaut ; aucune activation massive ou migration de données en production n'est lancée par cette branche.
- Les données patients ne sont pas copiées dans les journaux financiers et les exports par défaut. Aucun secret, patient réel, INS simulé ou revendication d'homologation dans les fixtures ou le dépôt.

## L1 : admission locale (tranche initiale)

La fiche patient, via sa route existante et une opération explicite `sihOperation=admissions`, comporte un panneau FR/EN. La lecture renvoie une admission active et un historique paginé. Le registre patients prend en charge le filtre serveur admissions ouvertes/sans admission ouverte et un badge tenant-scoped ; le mode opt-in garde les autres consommateurs compatibles. Aucune nouvelle route publique. Les écritures exigent le contexte entreprise actif, la permission Patients submit/write, un contrôle same-origin, le rate-limit et une identité patient locale appartenant au tenant.

`HealthAdmission` contient une clé de requête idempotente scoped au patient local, dates serveur et révision. La FK composite empêche les associations inter-entreprises ; verrou patient + index unique partiel empêchent deux admissions ouvertes. Une clôture est définitive, CAS par révision, avec audit transactionnel minimal. **Une admission ouverte par patient est un choix initial** ; les décès en cours de séjour, rattachement à un acte et permissions spécialisées d’admission devront être spécifiés et qualifiés avant recette hospitalière complète. Les patients inactifs ne peuvent pas ouvrir de nouveau séjour ; la clôture d'une admission existante reste possible. Le numéro local du patient n'est pas un INS.

Le modèle/migration sont additifs, sans backfill ni suppression. Retour arrière applicatif : masquer le panneau et conserver les tables/historique, jamais supprimer les admissions ni désactiver les protections. Toute rétention ou suppression doit suivre la politique santé existante et une décision autorisée.

Tests : `node --experimental-strip-types scripts/qa-health-admissions-1489.mjs` (contrats et i18n), `node scripts/qa-health-admissions-1489-postgres.mjs` sur DB isolée `dtsc_quality_test` après migrations (concurrence, audit, isolation, refus accès, idempotence). Le second exerce le vrai handler et les vraies transactions ; l'auth/RBAC externe est substituée pour tester sa frontière, et doit être validée via E2E authentifié distinct.

## L1B : registre hospitalier, lits et identité locale

- Unité de soins = département ERP actif ; pas de second référentiel. Code de lit unique par entreprise et immuable ; état technique ACTIVE/OUT_OF_SERVICE/ARCHIVED. L’occupation est dérivée des affectations ouvertes, jamais écrite séparément. Un lit d’un département inactif ne peut pas accueillir une nouvelle affectation ; une occupation existante reste visible. Archivage définitif d’un lit libre ; aucune suppression.
- Seuls les séjours ouverts INPATIENT/EMERGENCY sont éligibles à un lit. Une mise à jour de séjour verrouille le patient puis les lits dans l’ordre de leurs identifiants ; contrôle de révision, idempotence et index partiels. Le transfert conserve l’ancienne affectation fermée et les libellés historiques des unités. Sortie/annulation libère le lit dans la transaction. Pas de création rétroactive, réservation de lit ou occupation fictive pour les séjours historiques.
- API via routes Patients : droits read pour les registres et revue d’identité, manage pour les lits, write pour affectation/transfert/clôture. Les permissions cliniques spécialisées et le périmètre des unités sont à qualifier. Les retours sont privés et no-store ; l’audit ne contient ni noms ni téléphone. Les correspondances exactes nom + téléphone ou date de naissance sont des suggestions locales, pas une détection exhaustive ni une fusion ou un INS.
- Migration additive `20261231120000_health_ward_beds` ; les FK RESTRICT préservent l’historique et empêchent la suppression d’un département portant des lits. Retour arrière applicatif : conserver la migration et les tables, masquer le nouveau parcours ; aucune suppression de données. Une politique de rétention dédiée aux lits/historiques reste à qualifier.
- Tests : `node --experimental-strip-types scripts/qa-health-ward-1492.mjs` ; `node scripts/qa-health-ward-1492-postgres.mjs` après migrations sur DB qualité isolée. Test du handler réel avec frontières RBAC/rate-limit substituées ; la recette authentifiée multi-rôles demeure nécessaire. Le statut homologation reste inchangé.

## L2 : DPI longitudinal (#1494)

- Le registre MEDICAL_RECORDS garde le dossier unique par patient, projections minimales de liste, recherche insensible à la casse et pagination serveur. Les patients éligibles sans dossier sont recherchés (30 au plus) ; l’arrivée depuis un patient utilise la référence historique tenant-scoped, sans dépendre de la page en cours. Aucun nouveau modèle, droit ERP ou activation d’entitlement.
- Le détail clinique requiert explicitement `view_sensitive`. MEDICAL_RESTRICTED exige aussi la capacité notes confidentielles ; HIGHLY_CONFIDENTIAL requiert celle-ci et une affectation active au poste MEDICAL_DIRECTOR. Les lecteurs administratifs conservent une fiche minimale sans contenu clinique. Les notes MEDICAL_DIRECTOR_ONLY ne sont accessibles qu’à ces directeurs ; les événements liés aux notes ne révèlent pas leur existence aux lecteurs non autorisés. Les politiques par unité/équipe et qualification externe restent #1489. La classification est appliquée aux routes DPI ; les modules sources gardent leurs propres politiques, à qualifier individuellement dans leurs lots.
- Chronologie unifiée en lecture : séjours, consultations, demandes labo, dispensations, documents autorisés, éléments structurés et événements non confidentiels. La sélection exige l’accès au module source ; les résultats laboratoire ne sont visibles qu’à l’état VALIDATED ou TRANSMITTED avec une date de validation, sans clé de stockage ni données privées inutiles. Les documents sont des références, leur téléchargement reste dans le module privé dédié. Pour la chronologie, chaque source lit au plus 16 lignes, les 15 premières sont retournées, curseur date/source/id stable sans chargement global ; un événement ajouté plus récemment apparaît au rafraîchissement. Les dates sources ne sont pas inventées. L’alerte active affiche un aperçu borné et le total serveur; la chronologie permet la suite de lecture et les transitions permises.
- Le dossier utilise le champ `updatedAt` comme révision attendue ; les mutations touchent la version, verrouillent le dossier et valident état, tenant, classification et patient. Les motifs d’archivage et résumés d’événement nouveaux utilisent le chiffrement DTSC #1455. Les anciens textes restent lisibles via le mécanisme existant de reprise autorisée, sans lancer de backfill ici ; aucun secret, donnée de patient réel ou journal clinique dans GitHub. L’historique canonique est conservé. Les anciennes projections legacy existantes restent minimales et compatibles ; une identité canonique sans référence legacy peut avoir un dossier.
- QA #1494 locale et PostgreSQL isolée, testant routes et transactions réelles avec frontières session/entitlements/sources substituées. Qualification navigateur séparée. Rollback applicatif : conserver les données, ne pas réintroduire les accès non autorisés ; le chiffrement étendu doit rester lisible et la politique de confidentialité ne doit pas être affaiblie. Aucun changement de schéma ni migration de données, aucune homologation.

## L3 : Consultations (#1506)

Consultation autonome ou issue d’un rendez-vous convertible, sans dépendance à `legacyRecordId`. Rattachements immuables ; verrou, statut et révision attendue garantissent les opérations concurrentes. Nouvelle consultation directe : UUID de requête scoped à l'organisation et à l'auteur, rejouée = refus 409 sans doublon. Les archives de consultations historiques ne sont plus écrites ; les fiches Patients et DPI lisent la source canonique. Les sources externes et financières restent inchangées, sans revendication de qualification. Détails et recette : [module Consultations](ERP_PROFESSIONAL_HEALTH_CONSULTATIONS.md).

## L7/L8 : anomalie validation pharmacie

La validation métier de PharmacySale écrit VALIDATED ; l'adaptateur financier exigeait APPROVED, état d’un autre workflow. Le stock et l'adaptateur utilisent désormais le même contrat, sans contourner les autres contrôles ni les flags. La preuve de la facturation complète, des paiements et des écritures sur données synthétiques reste obligatoire.

## Critères de livraison

Tous les lots sont ouverts jusqu'à leurs preuves. Dépendances externes (contrats INS/FHIR nationaux, intégration DICOM/PACS, modalités d'hébergement et rapportage) à obtenir/qualifier. Ne pas inventer l’INS ni simuler une attestation. CI complète, migrations depuis base neuve, tests fonctionnels/navigation FR/EN, responsive, sombre, rôles cliniques/administratifs, séparation de deux entreprises, documentation, OWNER_E2E explicite sur SHA final. Jamais de preview Vercel ou de déploiement de branche. Fusion et production uniquement après accord propriétaire.

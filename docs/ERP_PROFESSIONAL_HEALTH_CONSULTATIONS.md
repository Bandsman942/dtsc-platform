# Module professionnel Health — Consultations

**Code canonique :** `CONSULTATIONS`
**Maturité :** `PROFESSIONAL_READY`
**Commercialisable :** non, validation manuelle en attente

## Périmètre

Le module organise la consultation clinique en sections : patient et rendez-vous, motif, antécédents utiles, allergies, constantes vitales, examen, hypothèses, diagnostics, actes, prescriptions, examens demandés, conduite à tenir, suivi et documents.

## Cycle de vie

Les consultations peuvent être préparées, ouvertes, complétées, mises en attente d’examens, clôturées et rouvertes uniquement par une action autorisée. Une consultation clôturée n’est jamais modifiée silencieusement ; la raison et l’acteur d’une correction sont conservés.

## Expérience

Le workspace dédié propose recherche, filtres par patient, praticien, date et statut, détail professionnel, calcul de l’IMC lorsque les mesures sont disponibles, actions contextuelles et formulaire responsive.

## Confidentialité

Les informations cliniques sont masquées ou refusées selon les permissions. Finance ne peut pas accéder au diagnostic, aux notes cliniques ou aux prescriptions détaillées. Toute référence patient, rendez-vous ou praticien est revalidée dans l’entreprise active.

## Intégrations

Une consultation peut alimenter le dossier médical, le laboratoire, la prescription, la pharmacie interne, la facturation et les documents via des relations structurelles, sans dupliquer la source financière commune.

## Validation

QA automatisée : modèles dédiés, constantes, transitions, clôture, permissions, audit et responsive.
E2E propriétaire : scénario `I06-H-002` et confidentialité `I06-H-005`.


## SIH 3.0 — L3 #1506

- `GET /healthcare/consultations` : `page` (12), `q` (nom/numéro patient et consultation, insensible à la casse), statut, priorité, type, professionnel, dates ISO jour UTC. Compteurs agrégés serveur, sélecteurs bornés à 30 avec `patientQuery`, `appointmentQuery`, `patientId`; compatibilité du lien `patientLegacyId`. Aucune recherche dans le texte chiffré. Sélecteurs autorisés seulement au créateur clinique. La pagination est ordonnée par date, création et ID ; changements simultanés peuvent déplacer les résultats entre pages, actualiser pour resynchroniser.
- `POST` exige `requestId` UUID ; le serveur produit une clé scoped à l’auteur/tenant. Un replay renvoie 409 sans second acte. Conversion RDV unique, état autorisé, verrou de la ligne, événement atomique et statut RDV ; patient et RDV ne peuvent être réassignés après création. Les écritures du legacy CONSULTATIONS cessent ; les archives restent disponibles par les canaux historiques. Aucun nouveau mapping financier.
- `PATCH` et `POST /{id}/actions` exigent `expectedUpdatedAt` ISO issu de la lecture ; le verrou vérifie tenant/révision, une transition ou mise à jour réussie avance la date explicitement. Conflit 409, sans perte de données. Reprise/annulation avec motif ; audit ne reçoit jamais le motif libre. Les champs motif/event sont désormais scellés par le registre de chiffrement existant ; anciens contenus lisibles, éventuelle reprise historique seulement avec autorisation (pas de migration automatique).
- La fiche administrative sélectionne uniquement les champs nécessaires ; accès aux états des demandes labo après habilitation labo et classification autorisée (résultats uniquement validés), aux dispensations après habilitation pharmacie, et au DPI via son contrôle propre. Aucune duplication du contenu DPI. Les droits du DPI sont indépendants de ceux du module Consultation ; politique par unité, conservation et qualification nationale toujours ouvertes dans #1489.
- FR/EN : header/indicateurs/listes DTSC, recherche serveur, formulaire patient et RDV borné, détail et actions, lien DPI depuis l’acte et lien depuis la chronologie. Réutilisation des primitives et tests D2-01/02/05 ; quantités financières/export non concernés (D2-03/04/06).

### Recette propriétaire sur données fictives uniquement
1. Créer un patient canonique sans lien historique (fixture isolée) ; créer une consultation depuis Patients ou le registre. Chercher par nom ou numéro ; vérifier navigation et 2 pages après 13 actes. Vérifier traitement des filtres invalides et états vides/réseau.
2. Choisir un RDV éligible et créer l'acte ; actualiser le RDV et contrôler statut CONVERTED, association unique et historique, y compris lors d'une seconde tentative. Contrôler le refus sur RDV annulé/autre patient/tenant.
3. Ouvrir le détail, démarrer, mettre en attente, reprendre/réviser, clôturer ; vérifier que l'édition est bloquée. Rouvrir avec motif autorisé. Dans deux fenêtres ouvrir le même acte et modifier ; la deuxième écriture obsolète doit refuser sans perte. Effacer une mesure et vérifier le recalcul IMC.
4. Ouvrir le DPI pour le même patient ; la chronologie référence l'acte et permet d'ouvrir son détail. Vérifier la classification DPI et droits indépendants. Vérifier absence de notes, motifs, résultats et dispensations pour un lecteur administratif et absence de résultats non validés ou sans droit source.
5. Vérifier FR/EN, sombre, 320–1024 px et 200 % zoom, clavier mobile, menus, dialogues, chargement, absence de débordement. Recette authentifiée distincte de la QA des handlers.
6. Comparer données ERP Finance avant/après : aucun flux financier ajouté. Pas de preview ni saisie patient réel ; autorisation propriétaire avant fusion.

QA : `node --experimental-strip-types scripts/qa-health-consultations-1506.mjs`, `node scripts/qa-health-consultations-i18n-457.mjs`, `node scripts/qa-health-consultations-1506-postgres.mjs` uniquement sur DB qualité migrée `dtsc_quality_test` localhost, contrôles de régression et CI. Le test PostgreSQL substitue session/entitlements/journaux et autorisations sources, pas les services/transactions. Aucun nouveau schéma ni dépendance.

Les sept permissions Consultations figurent dans les catalogues de postes et d’affectation Santé (FR/EN). Aucun droit nouveau n’est accordé automatiquement : l’administrateur habilité doit vérifier les permissions de l’affectation et les droits ERP du professionnel.

# Module professionnel Health — Dossiers médicaux

**Code canonique :** `MEDICAL_RECORDS`
**Maturité :** `PROFESSIONAL_READY`
**Commercialisable :** non, validation manuelle en attente

## Périmètre

Le dossier médical est la vue longitudinale autorisée du patient : résumé, antécédents, allergies, traitements actifs, alertes, consultations, examens, documents, prescriptions et notes confidentielles.

## Modèle

Un patient possède un dossier principal unique par organisation. Les éléments longitudinaux sont des objets dédiés et historisés, pas des champs JSON génériques.

## Expérience

Le workspace permet de rechercher le patient, ouvrir le dossier, consulter les alertes actives, les consultations liées et les documents, puis ajouter les éléments autorisés. Les sections confidentielles sont séparées des informations administratives.

## Sécurité

Les rôles administratifs et Finance ne voient pas le contenu clinique. Les notes confidentielles exigent une permission renforcée. Les accès, téléchargements et changements sensibles sont audités. Toute tentative inter-tenant est refusée.

## Intégrations

Le dossier agrège les références Health sans recopier les données cliniques dans Finance. La révocation d’une relation DTSC retire les accès dérivés sans supprimer l’historique médical.

## Validation

QA automatisée : dossier unique, objets dédiés, alertes, confidentialité, routes privées et responsive.
E2E propriétaire : scénarios `I06-H-002` et `I06-H-005`.


## SIH 3.0 L2 — #1494

Depuis Patients, ouvrir Dossiers médicaux ; rechercher un patient éligible et créer son dossier unique. Les filtres de registre et la recherche utilisent le serveur ; ouvrir la fiche, consulter la synthèse et les alertes, puis filtrer la chronologie par source. Utiliser Modifier la synthèse ou Ajouter un élément si habilité. Une modification concurrente est refusée : relire le dossier avant de ressaisir. L’archivage exige un motif, conserve l’historique et interdit toute modification jusqu’à réactivation.

L’administrateur configure les capacités médicales explicites dans Équipe médicale sans accorder de droit clinique aux rôles administratifs. Les notes réservées à la direction nécessitent une affectation active MEDICAL_DIRECTOR et la capacité notes. Les sources de la chronologie sont autorisées séparément. Les documents s’ouvrent et se téléchargent exclusivement par leur module privé ; aucune prescription structurée, imagerie ou connexion INS fictive.

La qualification globale du programme reste ouverte (#1489).
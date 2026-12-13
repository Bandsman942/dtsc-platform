# SYCEBNL — dossier de qualification technique
Statut : non certifié, non publiable. Date : 2026-12-13.

## Sources et périmètre
Acte uniforme OHADA (adoption 22/12/2022, JO 22/02/2023, application 01/01/2024) : lien officiel dans source-manifest.json. Copie du JO fournie par le propriétaire : SYSCEBNL.pdf, 438 pages, 33 732 462 octets, SHA-256 ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a. Empreinte calculée localement; authenticité indépendante et droits de réutilisation non attestés. Le guide officiel a été examiné aux pages 11, 22, 28, 30, 32 et 33. Le cas 4 comporte une divergence de date entre récit et tableau : le simulateur ne génère aucune date et sépare l'encaissement effectif de la consommation. Dans le cas 20, le total de l'exemple de note annexe ne concorde pas avec la valeur de bénévolat de l'écriture ; aucun de ces montants imprimés n'est importé. Les simulations utilisent des montants hypothétiques.

## Matrice de certification
| Domaine | Preuve requise | État |
| --- | --- | --- |
| Champ d'application (art. 1–3) | Situation juridique, exceptions nationales | Revue par entité |
| Système normal associations (art. 4) | Bilan, résultat, flux, notes | Mappings et états à coder/valider |
| Système normal projets (art. 4) | Emplois-ressources, exécution budgétaire, réconciliation de trésorerie, bilan, exploitation, notes | Mappings et états à coder/valider |
| SMT (art. 5–6) | Éligibilité, option et équivalent monnaie légale, seuils sur catégories et deux exercices | Pas de sélection automatique |
| Plan classes 1–9 | PDF complet authentifié, comptes exhaustifs et revue par page | Bloqué |
| Classe 9 | Règles de valorisation, journal/états hors trésorerie | Simulation seulement |
| Dons, fonds, subventions, cotisations | Reconnaissance, encaissement, reprise, restitution, idempotence, extourne et clôture | Six cas de simulation, aucun posting |
| Publication | Empreintes, droits d'usage, revue comptable documentée, CI et recette | Non autorisée |

## Pipeline offline
1. Récupérer le fichier officiel complet depuis OHADA, contrôler son origine et les droits d'utilisation.
2. Calculer son empreinte avec `node scripts/accounting/verify-sycebnl-source.mjs fichier.pdf` ; comparer à la preuve approuvée.
3. Identifier les pages PDF exactes de la liste des comptes, vérifier la pagination imprimée. Exécuter `node scripts/accounting/extract-sycebnl-candidates.mjs fichier.pdf SHA256 DEBUT FIN candidats.json` avec Poppler installé.
4. Revoir chaque page, chaque doublon et chaque ligne non reconnue. Les candidats ne sont ni une liste exhaustive ni un plan comptable : la disposition multicolonne et les libellés sur plusieurs lignes peuvent nécessiter une correction manuelle.
5. Constituer un dataset versionné avec libellés, classifications, hiérarchie, mappings sémantiques et états par régime ; traiter la classe 9 sans l'assimiler à des charges et produits courants. Revue indépendante, tests de cohérence et d'écritures, rapport de contrôle. Ne pas publier sur la seule base d'une empreinte ou d'un test vert.
6. La gate de publication existante reste fermée. Aucun changement de manifest d'autorisation, de plan historique ou de posting. Aucun merge ni déploiement sans recette propriétaire.

## Livraison de la source (tranches 134–137)
- PDF reçu, empreinte réelle enregistrée. La couche texte des pages 77–105 ne contient pas les comptes; extraction automatique Poppler impossible pour ces tableaux.
- Relevé visuel candidat : 1134 codes sur 29 pages du plan détaillé, 197 libellés français renseignés. Les autres restent explicitement nuls. Les codes et libellés doivent être rapprochés ligne à ligne du PDF, y compris les éventuelles incohérences d'impression; aucune exhaustivité certifiée. Classes 1–9, classe 9 jamais assimilée au résultat ordinaire. Index consultable, distinct du registre des modèles adoptables. Pas de PDF redistribué dans le dépôt.
- Le plan détaillé commence p.77; p.105 contient les contributions volontaires et les comptes analytiques. Le SMT a son propre bilan p.434. Le fichier ne suffit pas à prouver la conformité d'une implémentation; il faut terminer la transcription, la traduction, la classification, les états, les règles, et la recette comptable indépendante.
- La publication reste fermée : dataset=null, legalUseStatus=REVIEW_REQUIRED, reviewStatus=PENDING. Aucun fallback commercial ni posting autorisé.

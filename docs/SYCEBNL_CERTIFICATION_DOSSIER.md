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

## Tranches 138–141 — révision de transcription 2
Le rapprochement visuel des pages 77–78, 85–86, 92–93, 100–105 complète les libellés des classes 1, 3, 5, 7, 8 et 9 dans l'index actuel. Les deux erreurs de code 5021/5031 de la première transcription sont remplacées par 5023/5033 (p.92). Le relevé conserve 1 134 codes, 414 libellés renseignés (217 nouveaux) et 720 manquants. La page 104 imprime 8411, 8412 et 8415 sous le titre 842 : anomalie signalée sans renumérotation ni hiérarchie inventée. Les classes 2, 4 et 6 sont encore partielles. Couverture des libellés des lignes déjà indexées, non garantie d'exhaustivité des lignes de la source. Le filtre des libellés manquants et les compteurs par classe aident la revue. Dataset adoptable, traduction, classification et mappings restent non validés ; gate inchangée.

## Tranche 142 — transcription de référence (révision 3)
PDF fourni à nouveau, SHA-256 concordant. Pages 79–80 : 80 libellés candidats supplémentaires, 494/1134 renseignés, 640 manquants. Aucun changement de code comptable, de schéma ou de gate de publication. Revue indépendante toujours requise. QA mise à jour, CI du nouveau SHA à exécuter; aucun test local déclaré.

## Tranche 143 — classe 2 et cohérence de provenance
CI 49060692921 : échec de la QA provenance, index 494 contre manifeste 414. Synchronisation du manifeste avec la révision 4, compteurs et couverture par classe, sans affaiblir les assertions. Pages 81–84 : 189 libellés candidats supplémentaires, 683/1134 renseignés, 451 manquants. Classe 2 complète pour les codes recensés, sans garantie d'exhaustivité ni revue indépendante. Aucun posting, migration ou autorisation de publication. Nouvelle CI requise.

## Tranche 144 — transcription classe 4
Pages 87–91 : 202 libellés candidats supplémentaires, 885/1134 renseignés, 249 manquants. Les codes 482 et 4881 restent à rapprocher visuellement avant validation; aucune imputation déduite. Le manifeste est synchronisé avec la révision 5, les compteurs et la couverture par classe. Aucun posting, migration ou autorisation de publication. Nouvelle CI requise, revue indépendante maintenue.

## Tranche 145A — charges ordinaires, pages 94–96
130 libellés candidats supplémentaires; 1015/1134 renseignés, 119 manquants. Révision 6, manifeste et QA synchronisés. Les pages 97–99 et les anomalies de nomenclature restent à rapprocher. Aucun posting, migration ou autorisation de publication. CI à qualifier.

## Tranche 145B — charges ordinaires, pages 97–99
117 libellés candidats supplémentaires; 1132/1134 renseignés, 2 manquants. Révision 7, manifeste et QA synchronisés. Corrections des codes candidats selon les pages imprimées : 6417→6416, 666→665, 6743→6744, 6744→6745. Classe 6 renseignée pour les lignes recensées; exhaustivité non certifiée. Aucun posting, migration ou autorisation de publication. CI à qualifier.

## Tranche 146A — résolution des lignes restantes et contrôle page 91
PDF propriétaire SHA-256 recalculé et concordant. Lecture visuelle à 220 dpi : 482 absent de la page 91 (ligne candidate retirée), 4853 corrigé en 4856, ancien 4856 corrigé en 4857 et libellé de retenues de garantie rétabli; 4881 transcrit; 499 complété. 1133/1133 libellés candidats renseignés, aucune valeur nulle, codes uniques, manifeste synchronisé (révision 8). Couverture des lignes recensées uniquement, audit exhaustif des autres pages et anomalie imprimée 842/841x encore à traiter. Aucun posting ni publication autorisée. CI à qualifier.

## Tranche 147A — hiérarchie documentaire
Structure décimale candidate et cinq familles de comptes dérivées des pages 71–75. Les trois codes imprimés 8411/8412/8415 sous 842 restent sans parent déduit et filtrables. Aucun compte imputable, aucun changement du registre adoptable ni de la gate. Audit 146B, classification débit/crédit, interface de revue, mappings, revue indépendante et CI restent à compléter.

## Tranche 147B — interface de revue et correction QA
Le run 49062496516 échoue sur une recherche partielle paginée utilisée comme recherche exacte du compte 92. Ajout d'un accès exact par code, conservation de la recherche textuelle paginée et adaptation de l'assertion sans réduire la couverture. Le panneau documentaire expose les parents candidats et le filtre des anomalies en FR/EN. Aucun posting, changement de gate ou adoption. CI du nouveau SHA requise.

## Tranche 148A — diagnostic SMT (art. 6, p.17)
Calcul exact en centimes CFA avec BigInt, cinq catégories de ressources, seuil annuel strictement supérieur à 30 millions et cumul sur deux exercices consécutifs. Option du système normal, absence d'historique et absence de preuve de conversion traitées explicitement. Le cumul est interprété comme total des cinq catégories sur les deux exercices; revue comptable indépendante requise. Aucun taux de change inventé, aucune adoption automatique. Diagnostic backend seulement, tests de limites ajoutés, CI à vérifier. Ce diagnostic n'est pas un état financier SMT.

## Tranche 148B — interface du diagnostic SMT
Panneau FR/EN intégré à la consultation documentaire, réutilise Input/Button et les tokens DTSC. Saisie manuelle sans préremplir les montants à zéro, exercice précédent facultatif mais diagnostic incomplet si nécessaire, équivalence monétaire à confirmer, résultat et raisons localisés, réinitialisation et invalidation du résultat à chaque modification. Calcul partagé avec assessSycebnlSmt. Pas de sauvegarde, appel réseau, écritures, données tenant ou choix automatique du régime. Contrats D2-01/02/03 appliqués; D2-04/05/06 non concernés par ce simulateur local. Recette responsive et CI non exécutées localement; qualification indépendante toujours requise.

## Tranche 149A — rapprochement des simulations avec la nomenclature candidate
Les six scénarios existants du guide sont désormais rapprochés de l'index exact des comptes; chaque ligne comporte le libellé français candidat, la page du JO et la famille documentaire. Contrôles bloquants pour une référence inconnue, un parent à revoir, une ligne non exclusivement débit/crédit, un déséquilibre ou un mélange de classe 9 et des opérations ordinaires. Totaux de phase calculés en arithmétique entière et exposés dans le panneau pédagogique. QA étendue aux six scénarios et au montant secondaire nul. Réutilisation Input/Button et tokens Design 2.0; aucun accès tenant, sauvegarde, posting, export réglementaire, adoption ou changement de gate. Les codes du guide restent des exemples, y compris les comptes collectifs; les règles d'imputation détaillées ne sont pas validées. CI et recette navigateur à vérifier.

## Lot groupé 149B–152A — mappings de revue et états SMT
- Le SHA précédent a été relu : gouvernance et migration réussies dans Quality gates 49063210893, Quality en cours. Aucun E2E final.
- Pages PDF 16, 17, 434 et 435 relues; SHA-256 local concordant. Catalogue des jeux d'états du système normal (article 4), modèles SMT avec leurs codes de lignes, deux exercices et liste des cinq notes.
- Registre documentaire des correspondances des six simulations, dérivé du moteur de simulation (pas de deuxième source de règles). Déduplication par sémantique/code, références du guide et JO, indicateur des comptes nécessitant une subdivision, contributions volontaires isolées. Aucun mapping actif ni compte d'entreprise résolu.
- Feuille de travail SMT : rubriques GA à HZ, KA à KZC, calculs exacts en centimes, contrôle d'équilibre N/N-1, signe de la banque et du résultat, VC soustraite, HB dérivé de KZC. Données saisies manuellement et déjà classées; variations non déduites d'un poste agrégé. Aucune génération des notes ni déclaration de conformité. Les libellés EN sont des traductions de travail.
- Panneau FR/EN utilisant Input/Button et tokens DTSC, montants obligatoires non initialisés à zéro, validation stricte et absence de sauvegarde. D2-01/02/03 : structure, feedback, exactitude. D2-04 : totaux des rubriques explicites; D2-05 : références JO, D2-06 : aucun export réglementaire. QA de calcul, limites, comparaison, déséquilibre et correspondances ajoutée au runner existant. Recette navigateur et CI à vérifier.
- Pas de migration, d'écriture, de changement de registre publié ni d'activation. Livraison opérationnelle partielle L1–L6 et certification L7 restent à qualifier séparément. Aucun pourcentage nouveau non mesuré.

## Lot groupé 152B–154A — correspondances ERP communes et dossier de revue
- 32 propositions explicites sur des comptes terminaux du référentiel candidat, avec types, sous-types lorsque requis, sens normal proposé et libellé EN de travail. Les contextes (nature, devise, fiscalité, commerce accessoire, subdivisions) restent à valider. Contrôle de compatibilité avec le registre sémantique ERP canonique, sans modification de ce registre ni fallback. Les dons, cotisations et fonds ne sont pas assimilés au chiffre d'affaires. Les classes et comptes non qualifiés restent sans type inventé.
- Couverture des clés requises calculée à partir du registre réel; distinction stricte entre proposition et approbation. Les six cas du guide sont présentés à part. Recherche, pagination et contexte de revue FR/EN.
- Export UTF-8 CSV de l'ensemble des 1 133 lignes candidates, références et empreinte source, révision, hiérarchie, correspondances proposées, champs de revue et statut non imputable. Neutralisation des formules, aucun montant ni donnée tenant. Export documentaire complet volontairement distinct du filtre d'affichage; pas d'import en plan actif.
- QA de compatibilité, absence de fallback commercial, couverture, CSV et non-postabilité. Contrats D2-01/02/05/06 : primitives existantes, provenance visible, export statique documenté. Aucun changement de schéma, publication du plan, posting ou états réglementaires. Revue indépendante, classification exhaustive, génération réelle depuis grand livre et CI restent requises.

## Lot groupé 154B — intégrité des financements opérationnels et mappings contextuels
- L3/L6 : contrôle des crédits bancaires rattachés à une convention. Les agrégats ne mélangent plus les devises ni les lignes devenues débitrices/non positives. En cas de source incohérente, les totaux et le reste à attribuer sont indisponibles (null), le nombre d'anomalies est exposé en UI et CSV, les nouveaux rattachements sont bloqués et la libération autorisée reste disponible. La devise de la ligne est affichée, jamais remplacée par celle de la convention. Le filtre des montants respecte le même périmètre. Aucun encaissement ni écriture créé. QA PostgreSQL de divergence historique et récupération ajoutée; CI nécessaire.
- L7 : trois propositions contextualisées (311, 6055, 4286), pas de compte universel. 35 propositions et 15/21 clés obligatoires représentées. Les six clés non couvertes nécessitent une politique d'imputation explicite; pas d'assimilation des distributions gratuites à un coût des ventes, ni de compte de passage arbitraire. Aucune approbation ni activation. Les travaux D2-04/05/06 concernent totaux filtrés, devise et export. Recette navigateur et CI à vérifier.

## Lot groupé — plafonds des financements et dépendances de comptabilisation (L3/L6/L7)
- L3/L6 : les crédits déjà attribués ne peuvent plus produire un reste contractuel négatif après modification historique de la source; le dépassement est signalé, les totaux suspendus, la libération conservée. Le sélecteur ne propose que les lignes entières compatibles avec le montant restant, les droits de gestion et le statut de convention. Contrôle métier existant maintenu à la mutation, protection UI renforcée. Signalement FR/EN et CSV. QA PostgreSQL de dérive du crédit, isolement des montants et plafond ajoutée.
- L7 : matrice de dépendances par événement tirée du registre sémantique canonique, clés présentes/manquantes, aucun événement qualifié. Consultation et export CSV distincts, pas de faux taux de couverture du moteur. Les branches conditionnelles et clés résolues directement par les builders restent à auditer. Aucune nouvelle proposition non justifiée. Pas de changement du registre adoptable, d'écritures, migration, activation ou certification. Tests ajoutés, CI et recette à confirmer.

## Révision 9 — contrôle partiel effectivement effectué sur le PDF fourni
Empreinte SHA-256 recalculée sur SYSCEBNL (1).pdf : ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a ; 438 pages, 33 732 462 octets. Rendu visuel des pages 90–91 et 94–99, comparaison avec l'index GitHub. Deux corrections de codes (6182→6183 p.95 et 6314→6315 p.96), cinq corrections de libellés (4733, 49, 6061, 6248, 6952). La page 91 confirme notamment 4856, 4857 et 4881; l'article 6 p.17 a également été relu. La révision conserve 1 133 lignes candidates. Cette preuve partielle ne confirme pas toutes les affirmations historiques de transcription, ni l'exhaustivité des autres pages, ni la conformité des règles comptables. Les tests vérifient la transcription candidate, pas une approbation indépendante. Manifest de publication inchangé (dataset nul, revue et droits en attente).

## Livraison groupée — capacités d’admission, sécurité du registre et politiques d'imputation
- L1 : raisons des accès lecture seule conservées lorsqu'elles sont explicites. L2/L4 : prévisualisation des places restantes des candidats projet/programme, requêtes groupées sur les identifiants de la page autorisée, bouton désactivé à capacité nulle, contrôle de mutation inchangé. L3 : vérification supplémentaire du type de projet dans les candidats budgétaires. L5 : motif et révision du retrait statutaire dans l'audit. L6 : export distingue explicitement données de distribution non accessibles et absence de distribution. L7 : six clés restantes documentées avec comptes de référence et conditions de qualification, aucune correspondance universelle inventée. Le compte 6032 n'est pas confondu avec 6035/6541/6545; séparation des écarts de caisse à qualifier. Le gate interdit un modèle SYCEBNL pour les autres secteurs et exige NON_PROFIT, publication et preuves. Vérification locale de l'empreinte du PDF fourni et consultation des pages 17, 90, 94, 97, 101. Les propositions ne constituent pas une approbation. QA ajoutée, non exécutée ici. Aucun posting ni migration ni déploiement.

## Revue réelle du grand livre avant migration SYCEBNL
- Nouvelle consultation réservée aux gestionnaires comptables ONG/ASBL actifs, sur l'endpoint authentifié existant. Requête SQL paramétrée, jointures tenant-scoped, log d'accès sans montants, réponse no-store. Aucun changement de plan, de mapping, de journal ni de donnée.
- Rapprochement documentaire par code exact, non approuvé, incluant les comptes historiques et les contrepassations. Soldes d'ouverture avant la période et mouvements de la période en Decimal, regroupés par devise fonctionnelle des écritures (jamais agrégés entre devises). Résultats en six décimales, écart de mouvements affiché. Période limitée à 366 jours et 2 000 couples compte/devise; dépassement rejeté. Pas d'assimilation à un état réglementaire ni de mapping automatique. Les soldes antérieurs n'établissent pas à eux seuls la conformité du bilan d'ouverture.
- Interface FR/EN, recherche, pagination locale, filtre sans code identique, CSV complet indépendant des filtres, protection des cellules texte. D2-01/02/04/05/06 : composants existants, dates obligatoires, montants traçables et export. QA PostgreSQL ajoutée avec écritures synthétiques et rollback, preuve de séparation des devises/tenants, exclusion des brouillons, ouverture et mouvements. Tests non exécutés ici; aucune activation ni déploiement.

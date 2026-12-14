# SYCEBNL — dossier de qualification technique
Situation du 14 décembre 2026. Le plan de base RDC 1.0.0 est qualifié pour les six imputations sur pièces décrites ci-dessous. Les autres volets de la matrice restent en qualification.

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

## Correction du premier échec CI du pont grand livre
Sur f854f99, Quality gates 49065937689, jobs Quality 150928294327 et Migration 150928294260 : la nouvelle fixture a échoué avec PrismaClientValidationError, Unknown argument organizationId dans la création imbriquée des lignes. La relation composite fournit déjà organizationId; correction de la fixture selon le moteur réel. Le test reste transactionnel, sans suppression d'assertion; il comprend désormais une vraie paire original REVERSED/contrepassation POSTED, deux devises, exclusion des brouillons, contrôle des périodes et rejet d'un secteur non ONG. L'interface expose aussi l'équilibre ouverture/mouvements/clôture et le nombre de codes identiques ou sans identique, toujours zéro mapping approuvé. Aucun changement d'imputation, ni publication du référentiel. La CI doit être exécutée sur le SHA corrigé; aucun résultat vert n'est inféré. Les preuves de lecture des sources historiques demeurent partielles et ne constituent pas une vérification exhaustive des 1 133 lignes.

## Préparation du reclassement historique (lot L7)
- Feuille de travail locale fondée sur les lignes réelles de la consultation du grand livre. Saisie explicite du code cible et justification, pas de préaffectation par numéro identique. Comptes terminaux candidats des classes 1–8 seulement, rejet des anomalies de hiérarchie, comptes parents et classes 9. Une proposition ne constitue ni une validation de type comptable ni une approbation réglementaire.
- Révision du référentiel contrôlée, identifiants source/devise uniques, arithmétique BigInt à six décimales, vérification ouverture + débit - crédit = clôture et conservation des montants proposés/non classés par devise. Regroupement des comptes cibles, sans conversion ni compensation entre devises. Les montants non classés restent visibles.
- Interface FR/EN avec recherche, pagination, filtre des lignes à examiner, compteurs, export CSV complet neutralisant les formules et mention non imputable. Données uniquement en mémoire de l'interface, perdues au rechargement; export documentaire, non importable. Pas de sauvegarde, aucune écriture, aucune migration ni activation. Tests unitaires ajoutés au runner existant : montants, deux devises, regroupement, refus de compte parent/anomalie/classe 9, motifs, doublons, source incohérente et révision périmée. CI et recette nécessaires.

## Compte de résultat associations — correspondances de source (p.347 et p.396)
Le PDF exact fourni (SHA-256 ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a) a été rouvert. Le modèle p.347 et le tableau de correspondance p.396 ont été lus visuellement. Les 22 rubriques RA–RH, TA–TL, TM–TN sont transcrites avec leurs préfixes de comptes. Les mouvements réels du grand livre, par devise, après reclassement manuel, alimentent le calcul en BigInt à six décimales. Les mouvements des événements YEAR_END_CLOSED et OPENING_BALANCE_POSTED identifiés ainsi que leurs contrepassations directes sont exclus du calcul d'activité mais conservés dans la balance historique. Une clôture manuelle non identifiée peut encore affecter les chiffres. Les mouvements non attribués ou sans rubrique sont signalés. Les deux pages impriment XA = somme RA à RG alors que RH figure immédiatement avant le total : aucune correction silencieuse. Le calcul imprimé et une variante incluant RH sont exposés, y compris XC et XE. Le résultat reste un document de travail, sans qualification réglementaire, ni génération automatique d'écriture. Interface FR/EN et export CSV. Tests de correspondance, calcul, devises, précision et exclusion des événements ajoutés; CI nécessaire. Bilan, flux, notes, comparatif N/N-1 et états des projets restent à développer et qualifier.

## Bilan des associations — revue des soldes (JO pp.346,395)
PDF fourni rouvert, SHA-256 recalculé ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a. Lecture visuelle du modèle p.346 et du tableau p.395, y compris agrandissement de la colonne des dépréciations. Moteur de travail : soldes du grand livre reclassés, brut, déductions et net; totaux d'actif/passif et sous-totaux, distinction des soldes débiteurs/créditeurs des comptes 42–47 (hors 478/479) et 52–53, séparation par devise. Les postes de dépréciations partagés 2919/2939/2949 et la référence illisible AG (2951 candidat de nomenclature) restent non imputés; revue par tiers et affectation détaillée nécessaires. Résultat non clôturé des classes 6–8 affiché séparément du compte 13; pas d'intégration automatique ni de double comptabilisation du résultat. Vérification de conservation, liste des soldes non rapprochés, ouverture/clôture et export CSV FR/EN. L'ouverture n'est pas le comparatif N-1. Les tests de correspondance et d'équilibre sont ajoutés mais non exécutés ici. Aucun bilan réglementaire, mapping approuvé, migration ni écriture.

## Dossiers de préparation persistants
Les feuilles complètes et équilibrées peuvent être soumises, figées, exportées et examinées par un autre gestionnaire comptable. Empreinte du grand livre agrégé et de la version de référence, rejet du visa si modification, motif obligatoire, révision et audit. Aucun mapping de production approuvé : REVIEWED est un visa de préparation, pas une certification ni une migration. Les détails justificatifs à soldes identiques et la qualification indépendante du référentiel restent requis.

## Tableau des flux des associations — revue (JO p.348)
Lecture visuelle du PDF fourni, p.348. Rubriques FA–FQ, ZA à ZG, flux opérationnels, investissement, fonds propres et fonds étrangers. À partir d'un dossier de reclassement complet non obsolète, sélection des comptes proposés 50/51/52/53/55/56/57 et extraction des débits/crédits réels du grand livre par écriture et devise. Qualification explicite sur pièces, sens contrôlé, transferts internes proposés uniquement si les deux sens sont égaux et justifiés, écritures mixtes non ventilables laissées ouvertes, écritures d'ouverture/clôture identifiées et contrepassations séparées. Calcul exact, réconciliation avec mouvements et solde du périmètre, anomalies et écarts explicites. Export JSON et pagination. Les dépréciations, critères d'équivalents de trésorerie, ventilation des écritures mixtes, comparatif N-1 et qualification indépendante restent à traiter. Les choix sont locaux, non postables et non réglementaires. Aucun mouvement de trésorerie ni écriture créé.

## Notes annexes et feuilles versionnées
Fiche p.349 (45 rubriques), note 2 p.351 (A–D). Préparation des informations et justificatifs; aucune déclaration de conformité générée et aucun tableau de note chiffré complet. Les feuilles NOTES et CASH_FLOW sont sauvegardées dans des versions distinctes et non modifiables via l'API, avec empreinte, audit et reprise contrôlée. La qualification des flux est liée au détail des mouvements, pas seulement aux totaux. Le dossier de migration reste inchangé. Aucun état réglementaire ou posting.

## Provenance vérifiée et recette authentifiée — PR #1274

Le fichier SYSCEBNL lié depuis [la page de l’OHADA](https://www.ohada.org/acte-uniforme-relatif-au-systeme-comptable-des-entites-a-but-non-lucratif/) a été identifié par son URL officielle et par les métadonnées de son fichier Drive. Sa taille (33 732 462 octets) et son SHA-256 (ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a) concordent avec le PDF de travail. Cette preuve qualifie la provenance du fichier. La revue des comptes, des correspondances, des états, des règles d’écriture et des droits d’usage reste requise.

Le scénario Chromium exerce les routes HTTP réelles sur les organisations et comptes de test isolés. Il lit un grand livre historique de synthèse, soumet un dossier de préparation, vérifie le refus d’auto-visa, obtient le visa d’un second compte autorisé et relit le dossier immuable. Il contrôle les refus d’adoption, l’empreinte du grand livre après le visa et le statut du plan. Les conventions et les montants du jeu de données servent à la recette technique. Le visa porte sur le dossier de préparation.

## Recommandation sectorielle et correspondances ERP

L’assistant comptable recommande le SYCEBNL à toutes les organisations du secteur ONG/ASBL, quel que soit le sous-secteur. Le choix du référentiel a été validé par le propriétaire. Le champ d’application à l’organisation reste à confirmer. Le sélecteur d’adoption propose les modèles publiés admissibles et affiche un sélecteur vide pour ONG/ASBL tant que le modèle sectoriel reste en qualification.

Les 56 clés du registre comptable ERP ont désormais une ligne de revue. 39 incluent un compte candidat et 17 explicitent une décision à prendre selon l’opération. Six clés obligatoires restent dans ce dernier groupe, dont les comptes transitoires et les écarts de caisse. Le CSV des correspondances reprend toutes les clés, les pages du Journal officiel et les motifs bilingues. Le dossier JSON reprend les mêmes pistes avec les champs de décision et de preuve à renseigner.

Les critères de publication restent ceux du manifeste. La transcription, la qualification des comptes et des règles d’écriture, ainsi que les droits d’usage du référentiel et la revue comptable, doivent être documentés avant la mise à disposition d’un modèle adoptable. La validation « E2E final bon » est consignée pour le candidat `e6340df`. La nouvelle version nécessite une exécution distincte des contrôles de livraison.

## Qualification du 14 décembre 2026

Le propriétaire a confirmé une relecture par un comptable et demandé la qualification de la version à publier. Le référentiel source retenu est l’Acte uniforme du 22 décembre 2022 et son annexe normative, publiés le 22 février 2023 et applicables depuis le 1er janvier 2024. La référence documentaire `OHADA_SYCEBNL_REFERENCE@0.1.0`, révision 9, est liée au SHA-256 `ea818231ba98d81785f33966176c15d43934f5a2697a196b38456ec737a0457a`. `OHADA_SYCEBNL@0.1.0` désigne la version applicative envisagée pour l’adoption. Le manifeste attend encore le fichier de cette version et son empreinte. [Acte et dates officielles](https://www.ohada.org/acte-uniforme-relatif-au-systeme-comptable-des-entites-a-but-non-lucratif/)

### Conditions d’utilisation documentées pour la RDC

L’article 7 de l’ordonnance-loi congolaise n° 86-033 exclut les actes officiels de l’autorité de la protection par le droit d’auteur. L’OHADA identifie le système comptable comme l’annexe normative de l’Acte uniforme. L’article 10 du Traité rend les actes uniformes directement applicables dans les États parties. Ces éléments fondent la réutilisation en RDC des codes et intitulés normatifs du plan dans DTSC. [Article 7](https://www.wipo.int/wipolex/fr/legislation/details/7511) · [Article 10 du Traité](https://www.ohada.org/traite-relatif-a-lharmonisation-du-droit-des-affaires-en-afrique/) · [Avis OHADA sur l’annexe](https://www.ohada.org/disponibilite-de-lacte-uniforme-relatif-au-systeme-comptable-des-entites-a-but-non-lucratif/)

Dans DTSC, chaque ligne reprise doit permettre de retrouver l’acte, la page et la version. Les libellés de travail en anglais et les règles de correspondance créées par DTSC doivent être identifiés comme tels. Le guide d’application constitue une publication distincte. Les fac-similés, illustrations, traductions de tiers et contenus éditoriaux du guide demandent leur propre base de réutilisation. L’article 2.4 de la Convention de Berne renvoie aux règles applicables dans chaque pays pour les textes officiels. La note couvre la RDC. [Convention de Berne, article 2.4](https://www.wipo.int/edocs/pubdocs/fr/wipo_pub_223.pdf#page=89)

### Écarts à rapprocher du Journal officiel

La transcription du dépôt contient **1 133 lignes**. La transcription comparative annonce **1 130 comptes**. Le contrôle ci-dessous compare les codes visibles des classes 1, 3, 4 et 8. Le Journal officiel sert à trancher les écarts. [Transcription comparative](https://plan-comptable-ohada.com/sycebnl/)

| Pages du Journal officiel à revoir | Codes de la révision 9 absents de la comparaison | Codes de la comparaison absents de la révision 9 |
| --- | --- | --- |
| 78 | `192` | — |
| 85 | `3773` | `3771` |
| 88, 89 | `4421`, `4513`, `4523`, `4533`, `4543`, `4553` | `4515`, `4535`, `4545`, `4555` |
| 103 | `8321`, `8325` | `8311`, `8315` |

### Cas d’imputation préparés pour la recette du plan

Les numéros et pages renvoient à la transcription de travail. Les écritures ci-dessous décrivent les résultats attendus pour des cas de test qualifiés. Le plan doit produire des écritures équilibrées dans la devise de l’opération et conserver le lien aux justificatifs.

| Clé commune | Cas de recette et écriture attendue | Contrôle à démontrer sur le moteur |
| --- | --- | --- |
| `COST_OF_SALES` | Marchandise vendue et valorisée. Débit 6032 et crédit du compte de stock de marchandises qualifié, par exemple 321. Pages 85 et 94. | Séparer la vente du don en nature et de la distribution. Vérifier la contrepassation au coût historique en cas de retour. |
| `GOODS_RECEIVED_CLEARING` | Marchandise reçue avec dette fournisseur et facture absente. Débit du stock et crédit 4081 pour un fournisseur ordinaire. À la facture, apurement de 4081 et constatation de la dette facturée en 4011. Page 87. | Rapprocher le même fournisseur et la même réception. Tester factures partielles, devises et retours. Contrôler le solde après apurement et ventiler la taxe selon la pièce. |
| `ASSET_CLEARING` | Acquisition auprès d’un fournisseur qualifié. Débit de l’immobilisation et crédit 4811 pour l’incorporel ou 4812 pour le corporel défini dans le cas de test. Page 90. | Prouver l’unicité de la constatation quand le dossier contient une facture et une capitalisation. Vérifier les biens reçus en don dans leur propre circuit. |
| `EXPENSE_CLEARING` | Charge engagée avec dette identifiée. Débit du compte de charge qualifié et crédit du compte de dette justifié. Tester fournisseur, remboursement à un salarié et créditeur divers si sa nature est établie. Pages 87, 88 et 90. | Utiliser au règlement le compte de dette de l’écriture d’origine. Vérifier l’exclusion des projections déjà imputées et le lien entre la pièce et le règlement. |
| `CASH_VARIANCE_EXPENSE` | Manquant définitif qualifié en charge ordinaire. Débit 658 et crédit de la caisse concernée. Pages 93 et 97. | Tester séparément l’écart en enquête, l’erreur d’enregistrement et la créance recouvrable. Tracer la décision avant l’écriture. |
| `CASH_VARIANCE_INCOME` | Excédent définitif acquis à l’entité et qualifié en produit ordinaire. Débit de la caisse concernée et crédit 7588. Pages 93 et 101. | Tester séparément l’encaissement non identifié et la dette envers un tiers. Tracer la décision avant l’écriture. |

Le moteur commun utilise une correspondance unique par clé. Les traitements d’achat, d’immobilisation et de dépense doivent résoudre la pièce et le compte de contrepartie selon le cas. Le générateur de brouillon attend les classifications par compte et les preuves par événement. La qualification des états réglementaires doit couvrir les comptes de bilan et de résultat, les soldes d’ouverture, les flux, les notes et les états spécifiques aux projets. La publication attend une version du modèle assortie de ces preuves.

## Révision 10 du 14 décembre 2026 — rapprochement de la nomenclature

Le Journal officiel a été relu dans le PDF de 438 pages dont l’empreinte correspond au fichier lié par l’OHADA. Les pages 77 à 105 ont été comparées au catalogue existant. Les codes non reconnus par la lecture automatique ainsi que les écarts listés dans la révision précédente ont été contrôlés visuellement. La version réconciliée conserve 1 133 lignes.

| Élément vérifié | Décision | Pages du Journal officiel |
| --- | --- | --- |
| Comptes `192` et `4421` | Codes confirmés dans l’annexe. | 78, 88 |
| Stocks chez les tiers | `3771` correspond à la consignation et `3772` au dépôt. | 85 |
| Comptes courants des apporteurs | Codes retenus `4515`, `4525`, `4535`, `4545` et `4555`. Les subdivisions détaillées lèvent la répétition de `4555` dans la liste générale. | 89, 203 |
| Dons hors activités ordinaires | Les codes imprimés `8311` et `8315` relèvent de la rubrique `832`. Les codes `8411`, `8412` et `8415` relèvent de la rubrique `842`. Le catalogue conserve le code imprimé et sa rubrique explicite. | 103, 104, 292, 295 |

La version du catalogue est révisée à 10 et les preuves rattachées à la révision précédente doivent être recalculées avant toute nouvelle décision de reclassement. Un import depuis un code de la ventilation HAO doit garder la rubrique du Journal officiel, y compris lorsque les chiffres suggèrent un autre parent.

Les pages 170–171 et 238 précisent les variations des stocks de marchandises. Les pages 189–191 et 210–211 servent aux tests d’apurement des factures à recevoir et des fournisseurs d’immobilisations. La page 208 réserve `4712` aux dettes envers des créditeurs divers et exclut les comptes d’attente. DTSC propose donc `4081` dans le cas d’une réception fournisseur à rapprocher. Les rubriques `4811` et `4812` exigent la preuve du type d’immobilisation et du circuit de facture.

La nomenclature est réconciliée pour contrôle. Le modèle d’adoption attend encore ses classifications de comptes, les règles contextuelles validées par des écritures de bout en bout, et les états du SYCEBNL à partir d’un grand livre au format réglementaire.

La recette PostgreSQL vérifie la référence et l’empreinte communes au visa historique et à la révision courante, en préservant le numéro de la révision visée. La recette navigateur attend que le sélecteur d’espace soit activé après le chargement pour tester le changement de contexte dans les deux sens.

## Plan importable RDC 1.0.0 et preuve au journal

Le [modèle SYCEBNL RDC 1.0.0](../lib/enterprise/accounting/templates/sycebnl/sycebnl.rdc.v1.0.0.json) contient 43 comptes et rubriques des classes 2 à 7 ainsi que les règles et le journal des cas ci-dessous. Le catalogue de 1 133 lignes conserve son rôle de référence documentaire. Dans Finance → Comptabilité → Plans comptables, sélectionner un plan brouillon vide, adopter **SYCEBNL RDC — plan de base pour les imputations sur pièces** puis l’activer après la configuration de la devise et de l’exercice. Le modèle est proposé aux ONG et ASBL de RDC qui relèvent de l’Acte uniforme. L’adoption est explicite et refuse un historique comptabilisé ou un plan déjà renseigné. Le modèle n’inclut pas de rubriques d’états réglementaires et les écritures métier automatiques restent bloquées pour cette version.

### Justificatif des conditions d’utilisation dans DTSC

Les numéros, libellés français sélectionnés et règles de fonctionnement proviennent de l’annexe normative à l’Acte uniforme publiée au Journal officiel. La base de réutilisation retenue pour la RDC est l’article 7 de l’ordonnance-loi nº 86-033, qui exclut de la protection les actes officiels de l’autorité publique, avec le statut des Actes uniformes établi à l’article 10 du traité OHADA. L’intégration porte sur cette annexe et des traductions et règles de logiciel rédigées pour DTSC. Elle ne redistribue ni le PDF ni le guide d’application. L’empreinte du fichier officiel et celle du modèle sont consignées dans le [manifeste des sources](../lib/enterprise/accounting/templates/sycebnl/source-manifest.json). [Instrument OHADA](https://www.ohada.org/acte-uniforme-relatif-au-systeme-comptable-des-entites-a-but-non-lucratif/) · [Ordonnance-loi, OMPI](https://www.wipo.int/wipolex/fr/legislation/details/7511).

### Écritures vérifiées par la recette PostgreSQL

| Cas | Débit | Crédit |
| --- | --- | --- |
| Coût d’une marchandise vendue | 6032 | 321 |
| Réception nationale sans facture ni TVA | 6021 et 321 | 4081 et 6032 |
| Facture couvrant la réception intégrale | 4081 | 4011 |
| Achat d’immobilisation | 2131 ou 2441/2442 | 4811 ou 4812 |
| Charge téléphonique avec dette identifiée | 6281 | 4011, 4286 ou 4712 selon le créancier |
| Règlement intégral de la charge | Compte de dette de l’écriture d’origine | Caisse ou banque éligible |
| Manquant définitif non recouvrable | 658 | Caisse concernée |
| Excédent définitivement acquis | Caisse concernée | 7588 |

La [recette PostgreSQL](../scripts/qa-sycebnl-qualified-posting-postgres.mjs) importe le modèle puis vérifie les écritures réellement mises au journal après validation par un deuxième acteur. Elle relit les comptes, le sens, la devise, les montants à six décimales, les références et la contrepassation au coût d’origine. Elle vérifie aussi les refus de rejouer une pièce, de rapprocher une facture partielle ou d’un autre fournisseur, d’utiliser une caisse hors périmètre et de traiter un écart en enquête comme un manquant ou un excédent définitif. Le résultat détaillé de la recette figure dans les journaux de CI.

Pour préparer une écriture sur pièce, envoyer au point de création normal `POST /api/enterprise/{organizationId}/journal-entries` un objet `sycebnlQualified` conforme au [schéma des six cas](../lib/enterprise/accounting/sycebnl-qualified-posting.ts). Renseigner la référence du justificatif, la date, la période, le montant, la devise fonctionnelle et les identifiants requis par le cas. Les écritures sont créées en brouillon dans le journal SYC-P puis suivent le circuit de soumission, de visa indépendant et de mise au journal. Ces cas couvrent le montant documenté dans la devise fonctionnelle. Les factures partielles ou taxées et les écarts de change requièrent une qualification distincte. Les écritures sur pièces enregistrent les imputations au grand livre. Les mouvements et pièces opérationnels restent gérés dans leurs modules respectifs.

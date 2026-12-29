# CX1 — première tranche du hotfix #1239 (candidate, non livrée)

Base main : `c85eb97935cbc3ecf89ca1afd6bb1a68630c9c28`, version 1.24.8. Candidate PATCH 1.24.9 uniquement pour cette tranche corrective; recalculer le bump si le périmètre devient feat ou si main avance.

## Correctif
La formulation « Quelles sont les actualités politiques de la République Démocratique du Congo ? » ne satisfaisait pas le détecteur étroit #1102. Le nouveau cas reconnaît les questions publiques FR portant sur les actualités politiques, économiques, sociales ou sanitaires de la RDC. La requête est reconstruite à partir d'une catégorie bornée et d'un pays constant. Aucun nouvel envoi de contexte RAG/CAG/ERP, aucune extension de droits, aucune modification du Tool Gateway, aucune certification MCP présumée. Les règles de confidentialité et de quota existantes restent applicables. La généralisation des intentions et des langues reste dans #1239.

## Contrats et preuves
- Test de régression ajouté au script existant `qa:hotfix-1102`, déjà inclus dans `qa:regression`.
- Vérification comportementale isolée de huit cas effectuée sur la logique JS équivalente; elle ne remplace pas la compilation TS, le script complet, CI, ni l'appel Brave authentifié.
- D2-01 à D2-06 : aucune modification de surface, de chiffre métier, de formulaire ou d'export dans cette tranche. D2-07 : preuves et exclusions explicites.
- Pas de migration ni changement de dépendance.
- Quality Gates et OWNER_E2E : NON EXÉCUTÉS à la préparation. Le clone local est inaccessible dans l'environnement d'intervention; CI requise. La PR doit rester draft et ne pas être fusionnée.
- Recette : question exacte, sources Brave réelles si outil autorisé, refus privé, Time Kinshasa, panne/limite correctement signalée.
- Rollback : revert de la PR après validation si nécessaire; aucune migration.

## Programme
- #1239 CX1 : runtime, MCP/ERP, messagerie riche et socle commun (25 % d'effort cible).
- #1240 CX2 : harnais IA Design 2.0, flux événementiel, multimodal et réponses interactives (55 % cumul cible).
- #1241 CX3 : Studio, recherche approfondie, preuves et collaboration (80 %).
- #1242 CX4 : intelligence métier, simulations, radar, agents, gouvernance et certification (100 %).
Ces pourcentages ne sont pas des mesures d'avancement. Les quatre issues portent les critères détaillés. Les fonctionnalités restantes de CX1, notamment Rich Messenger, ne sont pas livrées par cette tranche. Aucune nouvelle surface UI ne peut contourner le Design System 2.0 ou les règles locales.


## Réconciliation du 28/12/2026
Main `3654d07f` v1.81.0 reconnaît déjà les questions directes FR/EN. Candidat v1.81.1 : contrat borné RDC, catégories publiques FR/EN et arguments reconstruits ; suffixes refusés, demande implicite privée refusée. Aucune donnée RAG/ERP ajoutée, aucun appel externe réalisé durant la QA locale. Mécanismes de temps, recherche explicite, opt-out et Gateway conservés. Le chantier CX1 demeure ouvert jusqu'aux preuves complètes.

## Incrément du 29/12/2026 — intentions Time FR/EN

Candidat PATCH v1.81.4, base main `792b5df3`. Correction de la sélection de fuseau : question actuelle explicite et complète, alias de lieu exact ; les demandes avec lieu inconnu, plusieurs lieux, question historique ou consigne ajoutée ne prennent plus automatiquement une heure arbitraire. Le défaut existant Kinshasa demeure seulement sans lieu précisé. Les demandes non reconnues gardent le flux conversationnel ; aucune nouvelle capacité déclarée. Pas de changement UI, API, RBAC, quota, dépendance ni migration. Le script complet `qa:hotfix-1102` est passé localement sur les fichiers exacts nécessaires (Node 24, sans appel externe) ; CI complète, recette authentifiée Time/Brave, lectures ERP, messagerie riche et OWNER_E2E de CX1 restent à obtenir.

## Incrément du 29/12/2026 — preuve des lectures de risques

Base inchangée `792b5df3`, candidat PATCH v1.81.4. Le bilan de couverture métier ne dépend plus du modèle : il est généré depuis les reçus des lectures autorisées et auditables de ce diagnostic, rendu via i18n FR/EN et persisté exactement comme transmis. Les statuts AVAILABLE/EMPTY sont qualifiés uniquement pour le résultat ERP/Finance correspondant ; les réponses non qualifiées, refus, échecs et lectures non effectuées sont explicites. Aucune donnée brute ni aucun identifiant technique dans le bilan, aucune nouvelle permission et aucun changement de migration ou dépendance. La recette isolée #1243 vérifie le bilan même sans fournisseur IA configuré, l’égalité avec le message persisté, l’absence de source sur outils désactivés et la protection multi-tenant.

QA locale : script complet `qa-conversational-foundations-1243.mjs` PASS sur les sources exactes nécessaires (Node 24), analyse syntaxique TS et E2E PASS ; non équivalents à type-check, build, CI PostgreSQL ni recette fournisseur. La CI et OWNER_E2E restent requis. Les autres lots CX1 (messagerie avancée, certification des lectures et limites fournisseur réelles) ne sont pas déclarés achevés.

## Incrément du 29/12/2026 — intégrité des tableaux de messagerie

Candidat PATCH v1.81.4 sur main `792b5df3`. Réutilisation du parseur, compositeur et éditeur riche canoniques : conversion commune HTML/TSV/Markdown, séparateurs littéraux et antislashs préservés, édition sans perte du texte adjacent, limite 4 000 caractères sans troncature en zone texte. Les libellés FR/EN reflètent la prise en charge des barres verticales ; structures fusionnées et multilignes, copie HTML enrichie sortante et autres fonctions avancées restent à qualifier. Aucun changement RBAC, modèle, migration ou dépendance. D2-01/02/05 : primitives et disposition existantes, feedback localisé ; D2-03/04/06 : les valeurs des cellules restent littérales, aucun agrégat, chiffre métier calculé ni export nouveau. D2-07 : script complet `qa-conversational-foundations-1243.mjs` PASS localement, syntaxe E2E PASS, nouvelle recette navigateur #1243 écrite mais non exécutée localement (binaire Chromium absent), CI complète et OWNER_E2E requis.

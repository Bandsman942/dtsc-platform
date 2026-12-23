# DTSC Frontend Design System — Design 2.0

## Objectif

Le design system DTSC fournit un socle commun à Public, Account, App, Console et Support. Il ne remplace pas les composants métiers : il stabilise leur langage visuel, leur contraste et leur comportement responsive.

## Tokens sémantiques

Les tokens sont définis dans `app/design-system.css`. Les composants doivent utiliser les rôles `brand`, `background`, `surface`, `text`, `border`, `focus`, `success`, `warning`, `danger` et `info`, plutôt que de répéter des valeurs hexadécimales.

Une action principale utilise `bg-dtsc-action`, `hover:bg-dtsc-action-hover` et `text-dtsc-action-text`. Ces trois tokens changent ensemble avec le thème : contraste d’au moins 3 avec la surface et 4,5 avec le texte.

Chaque couleur est déclarée une seule fois dans `@theme inline` de `app/globals.css`, sous la forme `--color-dtsc-*`. Tailwind produit alors ses formes de survol, de focus, de transparence et de largeur d’écran. Une classe écrite à la main dans la feuille de styles n’en produit aucune, sans erreur visible. `bg-dtsc-blue` sert aux barres et aux repères, jamais de fond à un texte blanc. Un texte posé sur un accent cyan, émeraude ou ambre vif utilise `text-dtsc-on-accent`.

Un texte coloré suit le thème avec `text-<teinte>-700 dark:text-<teinte>-300`. Sur un fond clair fixe ou un fond ambre teinté, il prend la teinte 800. Sur un fond sombre fixe, il prend la teinte 200 ou 300 sans variante. Les teintes 400 à 600 restent réservées aux icônes et aux traits.

Les accents produits restent légers : Public bleu, Account cyan, App bleu, Console indigo, Support vert. La marque mère conserve DTSC Navy, DTSC Blue et DTSC Cyan.

## Hiérarchie des modules RH

Les conteneurs et sous-sections utilisent d'abord les surfaces et traits DTSC neutres avec titres et icônes bleu de marque. Les variations cyan, violet, orange, rose et vert ne servent pas à classifier les panneaux. Elles sont limitées aux badges d'état et aux encadrés exceptionnels (alerte, confirmation, erreur, archivage), en restant compatibles avec le contraste sombre et clair. Une information ne dépend jamais de la couleur seule ; l'état est nommé.

## Typographie

L’échelle canonique comprend Display, H1, H2, H3, Body large, Body, Body small, Label et Caption. Les titres n’utilisent plus systématiquement le poids maximal ; la hiérarchie dépend aussi de la taille, de l’espacement et du contraste.

## Espacement, rayons et ombres

Les rayons sont limités aux rôles control, card, panel, modal, hero et pill. Les ombres `sm`, `md`, `lg`, `focus` et `floating` restent sobres et ne doivent pas remplacer une hiérarchie de contenu claire.

## Motion

Les durées `fast`, `normal` et `slow` utilisent les courbes `standard` ou `emphasized`. `prefers-reduced-motion` désactive les animations et transitions non essentielles. Aucun contenu ne dépend d’une animation pour devenir visible.

## Accessibilité

Tout contrôle interactif possède un nom accessible, un focus visible et une cible mobile suffisante. Le système doit rester utilisable à 320 px, au zoom 200 % et sans souris.

## Contrat normatif Design 2.0 (version 2.0)

**Lecture obligatoire avant toute contribution**, humaine ou automatisée, y compris avant un correctif. Ce document est le point d'entrée canonique du Design 2.0 pour Public, Account, App, Console et Support. Il complète [AGENTS.md](../AGENTS.md), [CONTRIBUTING](CONTRIBUTING.md), [contrat responsive](RESPONSIVE_UI_CONTRACT.md), [formulaires](FORM_UX_CONTRACT.md), [densité UX](UX_DENSITY_CONTRACT.md) et les contrats métiers. Les règles de sécurité, d'intégrité et de domaine plus strictes prévalent. Ne pas créer de primitives, dictionnaires ou sources de vérité parallèles.

### D2-01 — Structure et densité
- Réutiliser les primitives de `components/workspace/*` et tokens existants : ModuleWorkspace, ModuleHeader, ModuleToolbar, ModuleMetrics, ModuleContent, ModuleSection, BusinessList, BusinessListItem, BusinessDetail, ContextActions, StatusBadge, EmptyState.
- Header métier compact avec titre, contexte, action principale autorisée ; ensuite KPI utiles, barre de recherche et filtres, contenu, pagination et actions contextuelles. Éviter cartes imbriquées, zones vides et répétitions. Hiérarchie de titres, alignement des chiffres, unités et devises explicites.
- Filtres recherchables, dates précises et intervalles via calendrier, statuts par rail accessible, filtres actifs visibles et réinitialisables ; recherche sur noms/références métier. Tri stable, pagination serveur, conservation du contexte au retour. Préférences par utilisateur et contexte lorsque pertinentes.
- Couleurs sémantiques pour états, alertes, succès, erreurs et anomalies ; jamais la couleur seule. Icônes cohérentes et menus « … » discrets, fonctionnels, permissionnés, positionnés sans découpe mobile.
- KPI contextualisés : définition, périmètre, période, devise, source, aide à l'interprétation ; navigation vers les données justificatives autorisées lorsque disponible. Pas de métriques fictives ni placeholders.

### D2-02 — Parcours, formulaires, feedback et accessibilité
- Mobile : liste → détail plein écran → formulaire plein écran → retour ; desktop : panneau ou page adaptée à la complexité. Safe areas, scroll local des longues listes/tableaux, aucune largeur globale parasite, contrôles accessibles au clavier, focus visible et restauration du focus.
- Tester 320, 360, 375, 390, 414, 768, 1024 et 1440 px, zoom 200 %, FR/EN, clair/sombre, clavier et tactile. Animations légères et respect de prefers-reduced-motion.
- Formulaires groupés selon le métier, champs obligatoires identifiés, aides contextuelles, combobox de référence canonique, validation immédiate et serveur. Préserver les saisies en cas d'erreur, prévenir double soumission, confirmation des actions destructives. Aucune action décorative.
- Skeleton ou chargement explicite, états vide/aucun résultat/erreur distincts, réessai contrôlé. Toast contextualisé succès/erreur, ne pas confondre mutation réussie et relecture échouée ; fermer le formulaire après succès confirmé lorsque adapté. Pas d'erreur brute, enum, clé technique ou ID interne comme libellé métier.

### D2-03 — Contrat quantités et précision
- L'unité de mesure effective du catalogue (achat, vente, stockage ou reporting après conversion) est la source canonique du nombre de décimales autorisées et du symbole. Respecter sa précision dans Stock, Valorisation, Clôture magasin, POS, achats, ventes, inventaires, secteurs et exports. Ne jamais imposer trois décimales indépendamment du référentiel.
- Séparer précision de stockage, précision de calcul et précision d'affichage. Quantités et montants de comptabilisation utilisent une arithmétique décimale exacte adaptée ; ne pas introduire de calcul financier en flottants binaires. Formater selon locale et précision applicable. Ne pas arrondir les quantités historiques incompatibles silencieusement : présenter anomalie et valeur exacte dans le contexte autorisé.
- Validation client et serveur de l'échelle autorisée ; fractions non autorisées refusées explicitement ; conversions cohérentes sans perte, unité cible identifiée, validation des facteurs et des références tenant-scoped. Préserver la traçabilité historique des unités et facteurs. Pas de mutation rétroactive par changement de configuration.
- Montants : précision monétaire configurée et code devise (CDF n'est pas USD) ; coûts unitaires et taux de change conservent leur précision de calcul propre ; pourcentages selon indicateur ; comptages entiers. Aucune règle globale de décimales pour tous les nombres. Valeur manquante distincte de zéro.

### D2-04 — Contrat agrégations et tableaux analytiques
- Sur toute liste chiffrée où pertinent, afficher un sous-total filtré couvrant **toutes les pages** selon exactement les mêmes filtres, recherche, période, statut, permissions, boutique et contexte que la liste. Total général du périmètre autorisé (définition visible), et total page explicitement distingué lorsqu'utile. Indiquer nombre de résultats et état sans résultats.
- Agréger côté serveur via les sources canoniques, indépendamment de la pagination. Liste, KPI, sous-totaux et exports partagent le même contrat de filtres et de calcul ; changements rapides de filtres ne doivent pas afficher des résultats obsolètes. Pas de chargement intégral des données dans le navigateur ni de requêtes N+1.
- Déclarer par colonne les agrégations autorisées : somme des flux/quantités compatibles, moyenne et minimum/maximum pertinents, moyenne pondérée des coûts, comptage ou distinct, ratios recalculés (ex. marge = marge totale / ventes totales) ; ne pas additionner taux, prix unitaires, snapshots successifs de soldes ou stocks. Solde et stock à date, ouverture/entrées/sorties/clôture distingués.
- Grouper les quantités par unité compatible (et produit lorsque la conversion n'a de sens qu'au niveau article), les montants par devise ; consolidation uniquement via taux historiques applicables et traçables dans la devise de référence. Aucun double comptage de projections sectorielles ou écritures/flux déjà inclus.
- Pied de tableau lisible et responsive, cartes KPI actualisées par filtre avec sémantique explicite, menu de colonne proposant uniquement fonctions pertinentes : tri, filtre, agrégations, regroupement, visibilité si applicable. Les contrôles sont fonctionnels et accessibles ; si une agrégation est interdite ou indisponible, ne pas présenter un total trompeur.
- Mesurer les requêtes et la performance avec jeux volumineux, index adaptés, bornes et contrôle des courses entre réponses.

### D2-05 — Contrat libellés métiers et intégrité
- Afficher noms de produits/services, références commerciales, tiers, sites, entrepôts, boutiques, collaborateurs autorisés, numéros/intitulés de comptes, factures, paiements et mouvements plutôt que des IDs techniques. Préciser l'opération et sa référence métier ; quantité/unité et source si pertinentes.
- Générer les libellés automatiquement à partir des sources autorisées via le service métier partagé. Capturer la désignation au moment de la comptabilisation dans le contrat de posting/snapshot existant ou extension additive. Conserver les références techniques dans la piste d'audit protégée, pas en libellé principal.
- Les écritures POSTED restent immuables : anciens libellés enrichis par projection de lecture à partir de références historiques fiables, clairement distinguer une désignation actuelle d'un snapshot historique ; référence introuvable signalée sans inventer de nom. Ne pas modifier comptes, dates, montants, statut, devise, taux ni écritures validées pour embellir l'affichage.
- Vérifier séparément les imputations de stock selon méthode et référentiel comptable applicables ; corriger une erreur avérée par le processus métier autorisé de contrepassation puis nouvelle écriture, jamais par édition directe. Toute nouvelle comptabilisation équilibrée, idempotente et versionnée.
- Navigation source et recherche par libellé respectent mêmes droits que données sous-jacentes, sans fuite inter-tenant, inter-boutique ni clinique. Finance n'accède pas aux détails cliniques inutiles.

### D2-06 — Contrat documents, rapports et exports
- Rapports et PDF/XLSX/CSV reproduisent le périmètre filtré et les mêmes calculs, libellés, unités, devises et précisions que l'interface ; distinguer total filtré, total général et page. Indiquer période, filtres, date de génération, identité entreprise et devise.
- XLSX : cellules numériques réelles, formats numériques adaptés et formules fiables lorsque pertinentes. CSV : schéma stable, encodage et séparateur documentés, neutralisation des injections de formule pour champs texte ; préserver précision. PDF : en-têtes, pagination, titres et totaux lisibles, marque de l'entreprise et confidentialité.
- Templates d'import téléchargeables et upload avec validation, erreurs par ligne, prévention doublons et feedback si applicable. Exports volumineux bornés ou traités selon contrat existant, autorisés côté serveur ; éviter de charger toutes les lignes côté client.

### D2-07 — Contrôle de contribution
Toute évolution concernée doit documenter les primitives/sources réutilisées, l'impact sur D2-01 à D2-06, les exclusions motivées, les tests et preuves. Tests unitaires, intégration API/DB, UI, exports, RBAC/entitlements, isolation, performance, non-régression et OWNER_E2E selon le scope ; jamais déclarer une preuve sans exécution. Toute évolution de ce standard se fait par PR revue et changelog, sans duplication de contrat. Pour une anomalie financière, intégrité avant présentation.

### Navigation par icônes (#1264)
Le lanceur des modules autorisés peut utiliser des accents chromatiques décoratifs stables sur les icônes uniquement, avec libellé explicite et contraste clair/sombre. Ces accents ne représentent ni statut, ni permission, ni priorité; les surfaces de sections restent neutres. Les panneaux métier RH gardent leurs règles propres. Les sous-groupes du hub sont toujours visibles, séparés par des lignes; aucune case vide ni accordéon. Les sections plein écran disposent d'une action Retour locale accessible dans un dock inférieur mobile avec safe area, sans modifier l'autorité de la navigation ni les actions métier.

### Libellés de navigation et catalogue ERP (#1266)
La variante launcher s'applique aux deux hubs et conserve les mots entiers : retour à la ligne entre mots uniquement, largeur adaptative au conteneur et au mot le plus long, sans troncature ni réduction automatique du texte. Le catalogue ERP garde les groupes du registre et les sous-groupes Finance; le libre-service RH conserve son unique destination réelle. Les autres cartes métier, accès rapide, permissions et états BETA restent inchangés. La QA rendue contrôle la géométrie des mots, les liens et l'absence de débordement.

### D2-08 — Impeccable : qualité visuelle et interaction (normatif)
Adopter les orientations éprouvées par Annonces 2.0 comme méthode de conception permanente, pas comme dépendance runtime. Référence officielle : https://github.com/pbakaus/impeccable (skill 4.13.16, précédemment consultée à 9e3373e38ace4169a5c1f32fea6f0978a1dc2555). D2-01 à D2-07 et les contrats métier priment.
- **Shape / critique / layout** : identifier la tâche dominante, mettre en avant une surface de travail unique, placer les actions fréquentes au plus près du contenu ; supprimer les cartes décoratives imbriquées, les répétitions et la densité artificielle. Les surfaces secondaires se révèlent sur demande. Utiliser les modèles métiers éprouvés (grille temporelle, fil, tableau, détail, éditeur) plutôt qu'un dashboard générique.
- **Typeset / colorize** : hiérarchie par corps, poids modéré, rythme, alignement et contraste ; bleu action, cyan information, émeraude succès, ambre attention, danger pour destruction. Violet éditorial lorsque pertinent. Ne pas détourner la couleur pour simuler un état ou un droit, ni multiplier les accents arbitraires. Tokens DTSC, clair/sombre et exceptions RH inchangés.
- **Adapt / clarify / harden** : mobile d'abord (320 px), libellés accessibles, navigation clavier, focus restauré, états chargement/vide/partiel/erreur distincts, concurrence et données périmées gérées, i18n canonique FR/EN. Pas de bouton décoratif ni de donnée inventée. Respect de la confidentialité et des permissions serveur.
- **Optimize / animate** : préférer Tailwind/CSS et transitions de tokens, Lucide pour les icônes, primitives Button/Input/Dialog/ModuleWorkspace, Radix via les primitives partagées, cva/clsx/tailwind-merge via cn. Framer Motion seulement pour des transitions utiles, avec réduction de mouvement ; Tiptap pour l'édition riche qui le nécessite, chargé à la demande. Bundle Analyzer en développement; aucune dépendance pour reproduire une apparence. Ne pas importer toutes les bibliothèques systématiquement.
- **Polish / audit** : revue visuelle rendue aux huit largeurs D2-02, zoom 200 %, FR/EN, deux thèmes, clavier/tactile, Axe, budgets de bundle, états réseau et données denses. Documenter les écarts, la preuve et le statut par contrôle (PASSED/FAILED/NOT_EXECUTED). Ne pas déclarer l'exécution d'une commande Impeccable lorsque le skill n'est pas installé; l'application manuelle de la méthode ne remplace pas l'audit rendu.
- **Calendrier** : une grille/agenda centrale, en-tête compact de période, aujourd'hui/précédent/suivant, choix de vue, fuseau explicite ; couleurs d'événement sémantiques et libellés lisibles, pas de faux créneau ni de total exhaustif sur résultat borné. Toute projection ERP demeure en lecture depuis sa source autorisée ; aucune duplication d'événement ou droit implicite.

### D2-09 — Retour flottant canonique (#1302, normatif)
Sur tous les modules standards, y compris Notifications, Relations, Abonnement et Annonces, le retour de route unique est flottant en bas à gauche hors rail des actions du header, quelle que soit la densité. Sur desktop, il suit le bord gauche du contenu après la sidebar (déployée/repliée) ; sur mobile, il surplombe la barre de groupes selon sa hauteur mesurée, avec marge et safe areas. Le bouton reste opaque, nommé FR/EN, cible 44px minimum, focus visible ; réserve de scroll en bas. Les hubs racines qui n'ont pas de parent, les retours internes de fiches/assistants/modales et les parcours immersifs/POS explicitement propriétaires de leur navigation restent des exceptions ; masquer le retour de route pendant clavier mobile ou dialogue. Réutiliser ContextualBackButton et ses garanties historiques (sessionStorage local, returnTo sûr, restauration scroll, garde saisies), sans nouveau registre ni droit. Contrôler géométrie, hit-test, unicité et absence d'interception des modales aux huit largeurs et zoom 200%. Cette décision remplace le retour inline des headers compacts de v1.38.1.

### Déclencheurs d’actions secondaires « … » (DTSC #1304)

Déclencheurs horizontaux et verticaux : style partagé `dtsc-overflow-trigger` sans contour permanent, cible tactile de 44 px au minimum et focus clavier visible. Une surface flottante peut conserver son fond lisible ; le panneau ouvert conserve son propre fond. Dans un en-tête compact, ouvrir le panneau hors du flux de la rangée et le borner à l’en-tête pour qu’aucun libellé ni contrôle ne soit rogné.

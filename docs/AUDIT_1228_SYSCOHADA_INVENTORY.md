# #1228 — Audit de l’imputation des stocks

Statut de l’audit au 27 novembre 2026. L’imputation et la configuration de la pièce signalée ont été vérifiées en lecture. La correction comptable versionnée reste à certifier.

## Source vérifiée

Le 26 novembre 2026, l’édition signée complète a été obtenue auprès de la [bibliothèque numérique de l’OHADA, notice 4847](https://biblio.ohada.org/index.php?id=4847&lvl=notice_display). Le PDF compte 1 246 pages et 81 369 223 octets. Le script `verify-syscohada-source.mjs` a confirmé l’empreinte `d5ecb380984b792c4d586b0efa77931249a4c0c25daf39d3c50b27648dd05300`. Les pages PDF 354–355, 436 et 439–440 documentent le stock, les achats de marchandises et les variations à l’entrée et à la sortie en inventaire permanent. Le manifeste enregistre la source vérifiée. Le PDF complet reste chez son éditeur.

[Guide d’application du SYSCOHADA, hébergé sur ohada.com](https://www.ohada.com/uploads/actualite/3504/Guide-d-application-du-SYSCOHADA.pdf), téléchargé le 25 novembre 2026. SHA-256 du PDF : `25c24c8b00be0eb53d7bdd7dce53c18ef9d46adbe2dbf16619996c0a75d4df0b`. Pages imprimées/PDF 23–24 et 76–77, extraction locale avec Poppler 26.09.0. Le document complet n’est pas redistribué dans le dépôt.

Le guide distingue achats, stocks et ventes : les marchandises relèvent respectivement de 601, 31 et 701. Il présente 6031 pour leurs variations de stock. En inventaire permanent, les mouvements de stock restent séparés des achats/ventes ; les entrées et sorties utilisent les variations en contrepartie de la classe 3. Les produits finis ont une autre famille de variation (736/36). Il faut donc qualifier l’article et l’événement avant de choisir un compte. Ces conclusions sont limitées au schéma décrit par ce guide ; elles ne prouvent pas la configuration d’une entreprise particulière.

## Méthodes effectivement présentes dans le moteur

- Valorisation : `inventory-accounting-service.ts` exige `EnterpriseFinanceConfiguration.inventoryValuationMethod = WEIGHTED_AVERAGE` à la réception et à la sortie. Les transferts vérifient également la méthode et la devise fonctionnelle. La configuration autorise syntaxiquement FIFO, mais ce moteur de valorisation la refuse : ne pas présenter FIFO comme effectivement pris en charge.
- Quantités résiduelles des couches : répartition proportionnelle entière des micro-unités, avec restes déterministes. C’est indépendant du choix physique des lots.
- Sortie physique : FEFO pour les articles tracés, avec exclusion des lots périmés, bloqués, archivés et des quantités promises. FEFO n’est pas la méthode de valorisation comptable.
- Organisation de la comptabilité : les mouvements valorisés sont comptabilisés au fil de l’eau ; ce comportement correspond à un inventaire permanent. La méthode de l’entreprise de la capture ne peut pas être confirmée sans sa configuration et les pièces de l’écriture.

## Comparaison avec les chemins réels

| Événement | Comportement du code inspecté | Conclusion et contrôle requis |
|---|---|---|
| Réception valorisée | `INVENTORY` au débit / `GOODS_RECEIVED_CLEARING` au crédit ; baseline 311/471 | Le clearing technique doit être rapproché avec la facture et le schéma de variation ; une correction isolée de la sortie est insuffisante. |
| Facture fournisseur liée à réception | Débit du clearing / crédit fournisseur, TVA selon preuve historique | Qualifier le passage par les comptes d’achat et de variation dans une politique versionnée coordonnée avec la réception. |
| Vente / sortie ordinaire | Débit `COST_OF_SALES`, crédit `INVENTORY` ; baseline 601/311 | Pour une marchandise en inventaire permanent, ce mapping de sortie confond achat et variation. La désignation améliorée ne corrige pas cette anomalie. |
| Retour client | Retour physique et annulation du coût via les événements canoniques | Préserver la règle et les comptes historiques de la vente d’origine ; tester avant/après changement de version. |
| Retour fournisseur | Débit clearing / crédit stock ; avoir lié séparé, historique HT/TVA/TTC vérifié | Correction à coordonner avec réception, facture et avoir ; conserver les preuves de coût et les réserves de dette. |
| Transfert | Débit/crédit stock, dimensions de site, preuve de conservation de quantité et valeur | Pas d’achat, vente ni coût des ventes ajouté au transfert. |
| Perte / ajustement / récupération | Perte dédiée vers charge ; récupération plafonnée, approuvée et liée à la sortie initiale | Qualifier motif, nature d’article et traitement de variation ; ne pas appliquer universellement 6031 à toutes les pertes ou productions. |

Sources de code : `domain-posting-builders.ts`, `core-posting-builders.ts`, `inventory-transfer-posting.ts`, `sector-adapters/retail.ts`, `sector-adapters/pharmacy.ts`, `semantic-account-registry.ts` et `templates/syscohada/syscohada.bootstrap.v0.1.0.json`.

## Correction à préparer, sans activation silencieuse

La baseline `OHADA_SYSCOHADA@0.1.0` est publiée et immuable par décision propriétaire. Elle n’est pas réécrite par #1228. Une nouvelle politique doit qualifier les classes d’articles, dériver un dataset fingerprinté de sources vérifiées, passer le builder canonique, le diff et la prévisualisation comptable (distincte d’un Preview Vercel), puis une migration contrôlée choisie par l’entreprise. Réception, facture, sortie, retours, variation et états doivent être testés ensemble avec versions de posting/idempotence conservées. Les tenants déjà actifs ne changent pas automatiquement de référentiel.

Pour `ST-MWW9CKWQ-A56124`, aucune devise, désignation historique, catégorie de marchandise, quantité, configuration effective ni source originale ne sont inventées depuis la capture. Le rapprochement de cette pièce reste à effectuer en lecture autorisée. Si l’imputation historique est erronée, la correction passe par contrepassation liée et nouvelle comptabilisation dans une période autorisée, jamais par mise à jour d’une écriture POSTED.

Le 27 novembre, la lecture ciblée de la pièce a confirmé une sortie valorisée, liée par son événement comptable au mouvement de livraison d’une facture client. La configuration de l’entreprise utilise le coût moyen pondéré et le plan SYSCOHADA 0.1.0. Le journal est comptabilisé avec un débit en 601 et un crédit en 311. Les deux libellés enregistrés contiennent l’identifiant de l’article de stock, alors que la liaison au catalogue est disponible. L’historique d’entrées comprend des réceptions d’achat et un ajustement. Le type générique du catalogue et cet historique ne suffisent pas à attribuer automatiquement une classe comptable à tous les mouvements de l’article.

La clôture du lot comptable dépend de la politique versionnée coordonnée, de la qualification explicite des articles et des tests d’intégration correspondants. La pièce a été inspectée sans mouvement, changement de compte ou modification du journal.

## Candidat isolé — 26 novembre

Un candidat de comparaison du référentiel (version envisagée 1.0.0, DRAFT non enregistré) ajoute 6031 et deux mappings sémantiques optionnels. La baseline 0.1.0 et ses mappings restent inchangés. La simulation marchandise à coût de réception égal au HT fournisseur, en une devise sans écarts de taxe, fret ou change, teste réception, facture, sortie, retour client, retour fournisseur et avoir. Elle conserve les comptes historiques en refusant les retours d’une autre politique plutôt qu’en les remappant. Il s’agit d’un prototype de simulation, sans lien au posting runtime, sans mutation, sans qualification de produits finis/matières/consommables, et sans affirmation de conformité réglementaire complète. À ce stade de la simulation, la vérification du dataset complet, la comparaison avec le plan de l’entreprise, les règles de reprise historique, la qualification des articles, les états et l’activation contrôlée restaient à réaliser. La QA `qa-data-intelligence-syscohada-draft-1228.mjs` est incluse dans #1228 ; exécution CI requise.

Après la validation propriétaire du SYSCOHADA pour ce développement, la comparaison utilise le plan de l’entreprise dans Comptabilité → Configurer → Mise en service. Elle propose le compte de variation, signale les codes déjà utilisés dans l’entreprise et compte les écritures comptabilisées ou contrepassées. La lecture est réservée aux utilisateurs du module et la liste de référentiels sélectionnables contient les versions publiées. La recette en base isolée vérifie également le refus d’appliquer le candidat. Le dataset complet, la qualification des articles, les règles de posting et l’activation contrôlée restent à terminer.

## Politique v2 — raccordement à une pièce réelle en simulation

Le moteur de projection transforme un document canonique équilibré (réception, facture, sortie et retours) selon le schéma marchandise, sans écrire de journal. L’API de configuration autorisée accepte une pièce de réception/vente valorisée historique et une qualification explicite pour la simulation ; elle vérifie le tenant, le journal non contrepassé, le compte, la devise, le mouvement et l’article. Elle retourne l’écriture existante et le candidat séparément. La version 2 reste non activable : la revue du dataset complet, l’activation contrôlée et les tests de toutes les preuves historiques restent des conditions obligatoires. Les autres classes ne sont pas déduites du type PRODUCT. Aucun changement du référentiel 0.1.0 ni du posting actif.

## Activation isolée de la politique de posting v2 — 29 novembre

La recette PostgreSQL #1228 ajoute un pilote opt-in, borné au chargeur de test de la fixture rollback. Le service de posting canonique enregistre six journaux version 2, avec mappings explicites 311/471/601/6031/401 et vérification des soldes et du rejeu. Réception, facture, sortie et retour client utilisent les builders réels sur des données de recette ; retour fournisseur et avoir utilisent des documents synthétiques pour isoler la validation des lignes. Pas de bascule runtime ni de publication du dataset 1.0.0. La CI doit encore produire le résultat ; le pilote ne certifie pas les workflows opérationnels complets ni une migration d'entreprise existante.

### Préflight de bascule par entreprise
Le comparateur expose désormais un diagnostic read-only des opérations pendantes et des pools de coûts à réconcilier par devise, ainsi que des versions historiques d'écriture. Une entreprise avec des pools mixtes ou résiduels/capitalisés n'est pas automatiquement migrée. La qualification et les allocations opérationnelles restent à certifier. Le dataset officiel reste non publié ; aucune validation n'est déduite de la seule présence d'un fichier ou d'une empreinte. Correctif de la fixture Prisma : la relation imbriquée propage organizationId et ne permet pas de le fournir explicitement.

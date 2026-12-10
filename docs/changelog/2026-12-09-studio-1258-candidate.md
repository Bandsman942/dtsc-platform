# 2026-12-09 — v1.28.0 — #1258, incrément 1 (candidat)

Base main v1.27.4, SHA 4d794b6fe4f9e31f6f011964b28937035abaddb7, release officielle publiée. Ne pas assimiler ce candidat à une version livrée.

## L2 — édition visuelle et présentations
- Déplacement et duplication bornés des blocs simples, avec retour source exact. Les documents complexes restent en source ; pas de WYSIWYG complet ni de transformation de tableaux/images.
- Signature textuelle privée facultative (80 caractères), intégrée aux aperçus, diaporama et pied de page éditable PPTX natif. Anciens documents sans signature compatibles. Aucun lien externe, injection XML ni logo distant.

## L5 — formulaires privés
- Adresse e-mail, heure civile locale HH:mm (bornes inclusives facultatives sans intervalle traversant minuit), choix multiples (2 à 8 options, sélection JSON canonique, ordre des options, aucun doublon ni choix inconnu).
- Aide contextuelle par champ, réorganisation au clavier via boutons, état valide/invalide et progression. Les réponses facultatives absentes restent vides ; les brouillons incomplets restent possibles. L'export des choix multiples expose les sélections et options, sans changer le contrat historique answer.
- Les e-mails sont des réponses privées, sans envoi ni vérification de délivrabilité ; l'heure n'est ni un instant UTC ni une programmation.
- Les types, limites et signatures sont validés par les mêmes contrats à la lecture et à l'écriture du document ; aucune nouvelle route, permission ou migration.

## L7 — recette
- FR/EN, icônes sémantiques compactes, progression textuelle et accessible, contrôles de mouvement, messages métier. Tests unitaires intégrés au QA Studio existant, et parcours Playwright étendu.
- Le cahier des charges #1258 reste ouvert. Aucune modification des lecteurs financiers, permissions de site, adaptateurs d'action, projections, Radar, BI ou Console IA dans cet incrément. Les vérifications complètes des thèmes/accessibilité et OWNER_E2E restent obligatoires.

## Preuves exécutées sur le candidat
- Base main vérifiée : `4d794b6fe4f9e31f6f011964b28937035abaddb7`, v1.27.4.
- TypeScript, lint global, régression globale, génération Prisma/SemVer, build 218/218 pages, contrôles routage/traces : exit 0.
- Chromium authentifié sur application compilée et PostgreSQL/Redis synthétiques : QA1244, QA1245 (nouveaux contrôles document, signature et formulaire), QA1255 et QA1252 : 4/4 PASS. Aucun appel IA live ni modification Production.
- La recette ne couvre pas tout #1258 : seuls les changements ci-dessus et les régressions ciblées sont certifiés localement. CI distante et OWNER_E2E non exécutés pour ce nouveau candidat. Aucun merge avant certification et validation.

## Incrément 2 — L1/L3/L5 : sessions de caisse dans la BI privée
- Filtre siteId uniquement pour FINANCE_CASH_READ, validé par contrat d'outil et dans la transaction de lecture (entreprise, site actif, droit CLOSE_CASH). Le filtre explicite d'un site exclut les comptes globaux même pour le propriétaire.
- Agrégats canoniques cashSessionSummaries sur toutes les sessions ouvertes pendant la période glissante (pas seulement la page). Mouvements attachés aux sessions sélectionnées, manques et excédents des clôtures séparés par devise ; ni balances de compte ni écritures comptables ni chiffre d'affaires.
- Projection privée strictement agrégée, sans numéros de session, soldes ou flux globaux ; lecture fraîche uniquement, vérification de périmètre avant/après ; aucune sauvegarde de checkpoint pour cette source. Les contrôles de module et d'autorisation existants restent en vigueur.
- UI FR/EN : source Sessions de caisse, filtre boutique, période et aide de lecture, période des résultats visible ; CSV enrichi de site, dates et périmètre, données manquantes distinctes de zéro.
- QA ciblée et PostgreSQL réels en base synthétique : exactitude CDF/USD, totalité malgré pagination, refus site voisin/étranger/inconnu et révocation, absence de détail privé, schémas et exports. La recette navigateur est étendue à un site réel de fixture, un mouvement et un écart, un refus d'accès après désactivation du module et les contrôles d'isolation.
- Pas de nouvelle migration ni route. Les autres lecteurs financiers sans attribution canonique et les nouveaux adaptateurs d'action restent à développer/certifier.
- Quatre lecteurs Retail certifiés sur HTTP authentifié propriétaire avec deux boutiques réelles de fixture, choix de boutique, CDF/USD séparés, montants exacts et exclusion des opérations annulées ; refus site étranger/révocation de droits déjà testés au niveau PostgreSQL. La certification HTTP exhaustive des profils boutique restreints reste ouverte.
- Preuves incrément 2 : TypeScript, lint, régression globale, Prisma/SemVer, build 218 pages, routage/traces et QA PostgreSQL portée #1246 / atomicité #1252 : exit 0. Playwright QA1252 et QA1258 Retail : 2/2 PASS après correction du sélecteur de provenance imbriqué et des références uniques de fixture. Aucun test affaibli. Données uniquement synthétiques.
- CI distante du nouveau SHA et OWNER_E2E intégral : non encore certifiés.
- Régression navigateur sur ce même build : QA1244, QA1245, QA1255 3/3 PASS. Total recettes authentifiées incrément 2 : 5/5 scénarios réussis. La nouvelle recette Retail a été ajoutée au fichier déjà exécuté en CI ; aucune étape de test supprimée.

## Alignement SemVer
La PR feat exige un incrément mineur depuis v1.27.4 : candidat v1.28.0. Le code métier et les cinq recettes locales précédemment prouvées sur 0e871d04df81f13c34561c77f08887ede52b76c6 sont inchangés ; la CI du nouveau SHA doit revalider la version et le build. Aucune publication ni tag candidat.

## Incrément 3 — L4 : adaptateurs CRM et budget prévisionnel

- Deux nouveaux adaptateurs Studio : ERP_CRM_PROSPECT_CREATE (nouveau tiers PROSPECT + lead NEW, à soi-même, nom normalisé, notes, sans contacts ni conversion) et ERP_BUDGET_DRAFT_CREATE (budget BASE DRAFT, une ligne prévisionnelle positive à deux décimales, une devise, dates civiles, à soi-même). Réutilisation des services canoniques dans la transaction sérialisable existante.
- Les deux actions sont réservées aux propriétaires/administrateurs autorisés avec périmètre entreprise non cloisonné. CRM exige le droit write du module ; budget exige submit/create. Revérification transactionnelle du rôle, abonnement, module, restrictions, message source et conversation générale ; exécution seulement via confirmation PENDING du Studio. Aucun accès direct ni exécution agent.
- Interface compacte FR/EN, icônes sémantiques, aides et aperçu exact, confirmation humaine, reçu (incluant l'ID du tiers créé), réutilisation du reçu au rejeu. Pas d'engagement, dépense, paiement, soumission ou notification directe par ces actions. Les événements métier canoniques peuvent déclencher des workflows préexistants ; ce risque est indiqué avant confirmation.
- Anomalie détectée en PostgreSQL : la création canonique d'un budget émettait deux événements de workflow (trigger et application). La création de budget privilégie désormais l'outbox transactionnelle du trigger si le lien organisation/entité/type correspond ; fallback existant si absente. L'événement unique conserve le payload minimal du trigger, les métadonnées restent dans l'événement opérationnel. Les autres types d'événements ne sont pas modifiés ; audit de leurs éventuels doublons et des workflows qui consommeraient les anciennes métadonnées à poursuivre. Aucun changement des événements historiques.
- QA PostgreSQL réelle : validation stricte, confirmation liée au message, rollback du prospect/tiers/budget/lignes/événements/outbox si le reçu échoue, refus du doublon CRM, rejeu, rôle/module révoqués, aucune consommation budgétaire et une seule publication budget. Autorisation externe simulée pour ce test ; droits transactionnels, Prisma et trigger réels.
- Correction du test statique caisse #1246 : vérifie le filtre de site sélectionné et sa provenance autorisée (ne supprime aucune assertion métier). Script exact de régression CI : 243 commandes réussies.
- Scope restant : génération de rapports canoniques, réapprovisionnement, demande budgétaire soumise distincte du brouillon (pas d'activation), enrichissement réunions/groupe, profils restreints et autres critères L1-L7. Pas de nouvelle route, migration, déploiement ni tag de release.
- Preuves finales locales incrément 3 : TypeScript, lint, Prisma/SemVer, régression CI 243/243 commandes, build 218/218, routage/traces : exit 0. PostgreSQL : atomicité CRM/budget, portée finance/Retail et récupération des brouillons PASS. Chromium authentifié réel QA1252/1258 (2/2 dont les deux nouveaux formulaires et leurs confirmations), QA1244/1245/1255 (3/3), total 5/5 scénarios sur le build v1.28.0. Aucune donnée de production ; CI distante du nouveau HEAD et OWNER_E2E intégral restent requis.

## Incrément 4 — L4 : rapport des achats canonique
- Nouvel adaptateur ERP_PROCUREMENT_REPORT_GENERATE du Studio : synthèse des achats (PROCUREMENT_SUMMARY), période UTC inclusive de 366 jours au maximum, devise unique, titre et description normalisés, sans publication. Agrégats par statut exhaustifs sur les données autorisées ; détails fournisseurs limités à 200 groupes par le service existant. Le montant des commandes n'est pas un paiement ni une dépense comptabilisée.
- Propriétaire/admin d'entreprise non cloisonné, droit submit/create sur REPORTS, lecture SUPPLIERS_PURCHASES et entitlement IA. Revérification des sources dans la transaction sérialisable qui lie confirmation, effet et reçu. Le service canonique de rapports est réutilisé, sans seconde table ni route ni exécution agent. Les rapports sont des objets ERP et suivent les droits existants du module Rapports, non des artefacts strictement privés.
- Aperçu exact FR/EN, icône indigo, aide sur la période et la limite fournisseur ; création uniquement après confirmation. Le rapport reste GENERATED, pas PUBLISHED. Les workflows configurés peuvent réagir à l'événement.
- Création canonique du rapport : préférence pour l'outbox transactionnelle existante (même correction que budget) afin d'éviter le doublon trigger/application ; métadonnées dans l'événement opérationnel. Audit des consommateurs de l'ancien payload et des autres types d'événements toujours ouvert.
- QA PostgreSQL isolée : période inclusive et filtre devise exacts, absence de données refusée, révocation source, rollback rapport/événements/reçu, rejeu, aucun achat supplémentaire, événement unique. Régression CI exacte 243/243, lint, Prisma/SemVer réussis. La frontière d'autorisation IA externe est simulée dans ce test ; les droits de module et les écritures PostgreSQL sont réels.
- Reste : réapprovisionnement, demandes budgétaires distinctes et rapports des autres domaines, réunions liées aux groupes, certification exhaustive L1–L7. Aucun déploiement ni fusion.
- Preuves finales de l’incrément 4 : TypeScript, lint global, Prisma/SemVer, régression exacte 243/243, build 218/218, routage/traces : exit 0. Chromium authentifié sur build et PostgreSQL/Redis synthétiques : QA1252 + rapport + QA1258 Retail 2/2 PASS, QA1244/1245/1255 3/3 PASS (5/5 scénarios). Pas de test IA fournisseur live, de CI distante du nouveau SHA ni d’OWNER_E2E intégral à ce stade.

### Incrément 5 — Mode Agent mobile (L6/L7)
- Dialogue canonique plein écran mobile, visualViewport, safe areas et focus ; configuration et outils dans la zone défilable, composition et action dans le pied permanent. Panneau aligné à droite sur desktop.
- Les profils exposent les clés de traduction des outils canoniques ; aucun nouveau droit. Pas de nouvelle exécution pendant la récupération initiale ou un run actif connu non résolu.
- Préserve les confirmations, le refus, la reprise et le moteur canonique. QA dédiée à exécuter ; aucun OWNER_E2E revendiqué.

### Incrément 6 — preuves Retail cloisonnées et réouverture Agent (L1/L3/L7)
- Sur le code métier bafab6a0 compilé intégralement (218 pages, machine QA 16 Gio), le scénario HTTP Retail étendu a passé : quatre lecteurs pour un membre non administrateur affecté à A, accès à A, refus de B et du site inconnu, révocation affectation et droit POS. CDF/USD et agrégats propriétaire conservés ; aucune donnée privée de fixture divulguée. Scénario ajouté dans la recette authentifiée existante.
- Mesure Chromium réelle des huit largeurs : CTA intégralement dans le viewport, corps défilable positif, aucun débordement du panneau. Échec du test complet à la réouverture après redimensionnement : le hub était masqué par le scroll arrière-plan. Correction du hub partagé : mise à jour de la référence de défilement, mais aucun masquage pendant un dialogue modal. Aucun changement de la règle de défilement normal. Nouveau contrôle statique et assertion navigateur de visibilité ; recettes thèmes réels et deux assistants ajoutées, restant à exécuter sur le nouveau SHA. Aucun OWNER_E2E.

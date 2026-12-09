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

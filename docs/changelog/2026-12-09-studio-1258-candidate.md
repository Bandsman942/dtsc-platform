# 2026-12-09 — v1.27.5 — #1258, incrément 1 (candidat)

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

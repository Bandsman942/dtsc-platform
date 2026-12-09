# #1252 — Guide / acceptance (candidat)

## Parcours utilisateur
- Dans une conversation entreprise générale, ouvrir le Studio d'un message assistant. Vérifier la barre compacte, sélectionner plusieurs paragraphes, modifier puis sauvegarder une version. La reprise est distincte de la version publiée.
- Recherche ERP privée : choisir jusqu'à trois sources, renseigner les filtres applicables, puis exécuter. Lire la source, la devise, le périmètre et la date. Les paiements, flux de trésorerie, immobilisations et valorisation de stock restent des lectures actuelles non checkpointables. Une donnée absente n'est jamais zéro.
- Radar : actualiser le statut, activer seulement en tant qu'administrateur autorisé après confirmation, exécuter une règle ; aucun suivi planifié.
- Préparation d'action ERP : saisir une tâche personnelle ou une demande interne, contrôler l'aperçu, préparer la validation, confirmer explicitement. Annuler si nécessaire. Le reçu contient l'identifiant métier et l'audit. Après une réponse réseau incertaine, contrôler le reçu avec la même validation ; ne pas changer les arguments pour contourner l'idempotence. Une demande reste au statut DRAFT, sans soumission.
- Assistant spécialisé : créer une nouvelle conversation, choisir un profil éligible, lire les outils autorisés et les limites. Aucun droit de mutation.

## Acceptance (synthetic environment only)
- [ ] Clean single build, static checks, route parity and migration checks.
- [ ] Authenticated Studio and mobile geometry: 320 to 1440 px, keyboard, light/dark, zoom; version conflict, autosave recovery, native import/export.
- [ ] Private research: permissions, current-only checkpoint rejection, exact decimals, isolation and scope revocation.
- [ ] Radar: disabled/opt-in/opt-out, tenant isolation, five rules.
- [ ] Action gateway: preview, no effect before confirmation, changed arguments, cross-user, revocation, expiry, cancel, concurrent execute, receipt recovery, no duplicate, specialist denial, two supported adapters.
- [ ] Eight specialist profiles, module eligibility, no implicit permission grant.
- [ ] Remaining #1252 advanced capabilities independently assessed; do not equate these targeted tests with complete scope closure.
- [ ] Remote Quality / Delivery Governance / Migration, owner E2E before merge, Vercel Production from main only.

## Verified local evidence v17
- PASS: Prisma generate, type-check, lint, regression, clean build 218/218, source routing and Next traces.
- PASS: QA1252 authenticated safety + mobile action approval, QA1244 rich responses, QA1245 Studio, QA1255 mobile geometry. Four scenarios, isolated synthetic accounts only.
- NOT_EXECUTED: full remote CI, live provider, production measurements and OWNER_E2E. The full checklist above remains open where only partial coverage exists.

### Extension v18 — recette complémentaire
- Action « Réunion physique sans invités » : saisir titre, description, dates/heures locales et lieu ; contrôler l'aperçu, annuler ou confirmer. La réunion est planifiée par le service ERP Core v2, avec l'organisateur courant et aucun invité. Aucun groupe/appel/lien externe ni invitation automatique ; ces fonctions restent hors de cet adaptateur limité. Vérifier dans Réunions, puis contrôler le reçu et le rejeu.
- BI : sélectionner une devise ou les effectifs dans le résultat. Le filtre ne change pas la requête ni les agrégats serveur ; le CSV reprend les lignes affichées, le JSON complet conserve les preuves validées. Les sources indisponibles restent signalées, les montants absents ne deviennent pas zéro.
- Formulaires : configurer les minimum/maximum pour nombre ou date, ou longueur maximale pour texte/paragraphe ; vérifier les réponses hors limites puis sauvegarder la version. Bornes numériques exactes jusqu'à 16 chiffres entiers et 6 décimales, dates civiles valides. Les contraintes sont privées et exportées avec les réponses.
- EN: choose a physical meeting with no invitees; inspect, cancel or explicitly confirm the exact time/place. Filter visible BI result rows by currency/count (CSV matches; full JSON is separate). Set optional numeric/date bounds or maximum text length in form design, then validate and save the version.
- v18 local evidence: Prisma generation, final type-check, lint and regression (see correction boundary in changelog), clean build result 218/218, routing checks, QA1252/1244/1245/1255 pass. Neither this targeted acceptance nor the v17 remote CI substitutes for all original issue criteria.

### v19 — recette Design 2.0 et filtre Boutique (candidat)
Les en-têtes et le rail Studio utilisent les mêmes accents par fonction : document bleu, versions ardoise, présentation orange, tableur vert, formulaires cyan, visualisations violettes, recherche indigo, Radar ambre, actions rose et preuves vertes. Les icônes sont décoratives (libellés visibles), les commandes restent utilisables au clavier. Ne pas confondre couleurs avec états métier.

1. Ouvrir le Studio d'une réponse assistant (personnelle puis entreprise). Vérifier le rail, la barre de formatage, les sections présentation/tableur/tableaux/visuels/formulaires/recherche/preuves/partage et exports. Les boutons de formatage restent 44 px, les icônes du rail 24 px. Vérifier aucune grande tuile carrée à 320–414 px ; défiler localement.
2. Dans Recherche ERP privée, cocher Ventes POS puis charger les sites actifs (nom/code, pages de 25). Choisir un site. La sélection s'applique exclusivement aux quatre sources Retail ; les sources Finance/RH gardent leur propre périmètre. Réexécuter après révocation de l'affectation : refus attendu, sans repli vers le périmètre global. Les sites non attribués, étrangers, inconnus ou inactifs sont refusés côté serveur.
3. Vérifier l'affichage de la provenance, la séparation CDF/USD, le filtre de devise et les exports. Vérifier le formulaire avec bornes et l'Action Engine (tâche personnelle, demande brouillon, réunion physique sans invités). Une validation utilisateur explicite est obligatoire avant chaque effet.
4. Recette propriétaire : tester sur son vrai mobile et desktop, en français/anglais, thème clair/sombre réel, zoom et clavier. Relever la version, le navigateur, la largeur, les résultats et les captures. Ne pas créer d'action métier sur production pour valider un code non fusionné ; utiliser un environnement d'acceptation isolé autorisé.
- v19 automated acceptance: 4/4 local Chromium scenarios PASS; 6 screenshots in test-results, measured nav colors and geometry at eight widths, site selector real API, transaction and versioning regression. Full owner/device acceptance and original #1252 scope closure remain outstanding.

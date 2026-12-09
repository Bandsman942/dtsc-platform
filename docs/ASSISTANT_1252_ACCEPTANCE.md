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

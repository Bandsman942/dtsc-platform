# 2026-12-10 — v1.29.0 — #1262 candidat, incrément 1

Base v1.28.0 officiellement publiée, main 2db57585d4f0b7d3083fdcb9cf5f3ccdffa6d10f. Aucun déploiement candidat.

## L1/L3 — Créances ouvertes par boutique

- FINANCE_RECEIVABLES_READ accepte un site explicite : site actif de l'entreprise et droit VIEW_SALES vérifiés dans la transaction de lecture. Les créances ouvertes positives sont attribuées uniquement par la facture et son checkout du même tenant ; exclut les créances sans site, étrangères ou du site voisin. L'administrateur peut sélectionner chaque site sans inclure les créances globales. Agrégats exhaustifs par devise indépendants de la limite de détail ; instant actuel, aucune période historique inférée.
- Contrat BI privé : filtre de site, preuve agrégée et CSV avec provenance ; sélection existante réutilisée, aide FR/EN. Les autres sources gardent leur périmètre. La sélection explicite est fresh-only (pas de checkpoint historique), rapports anciens non filtrés compatibles. Aucun nouveau droit, route, migration ni secret.
- D2-01/02 : filtre canonique et aide accessible, sans nouvelle primitive. D2-03/04 : décimales exactes, devises séparées, agrégats toutes lignes. D2-05/06 : attribution canonique et provenance/exports agrégés ; aucune référence facture dans la preuve privée. D2-07 : QA contractuelle et PostgreSQL isolée PASS, recette HTTP étendue à exécuter sur build candidat, aucun OWNER_E2E revendiqué.
- Risques : attribution historique et autres lecteurs non certifiés restent fermés ; aucune ouverture de droits ni agrégation historique. Rollback par revert depuis main sans SQL. Autres lots de #1262 restent ouverts.

### Validation locale complémentaire
- Build 218/218, type-check, lint, Prisma, régression globale et contrôles ciblés : PASS.
- PostgreSQL réel et recette HTTP authentifiée : PASS. Playwright : 3/3 (16,6 s).
- Le premier essai HTTP a rencontré le quota ; les comptes synthétiques ont été séparés sans modifier la politique de limitation. Seuls les tests et cette note ont changé après le build.
- CI distante et validation propriétaire de #1262 restent à effectuer.


## 2026-12-28 — Réconciliation v1.82.0 candidate

Base main `3654d07f98cc7042a4c220df39a0d7fc2edf8fd4` (v1.81.0). Portage ciblé des neuf fichiers métier/tests en conservant les évolutions courantes de l’interface, contrat, exécuteurs et traductions. Vérification de l’empreinte de périmètre et du service actuels : site actif dans l’organisation, droit VIEW_SALES, recontrôles avant/après lecture et restitution. JSON FR/EN valide ; trois scripts MJS passent `node --check`. Les anciens résultats de recette ne valent pas preuve de ce nouveau SHA. CI complète, PostgreSQL, contrat et E2E propriétaire non exécutés localement faute de dépendances ; déclenchés à la publication. L2 et les autres travaux du programme non couverts par cet incrément restent ouverts. Pas de fusion ou déploiement automatique de branche.


### 2026-12-28 — Régression historique #1246

Le contrôle de lecture des créances vérifie maintenant le site explicitement sélectionné, l'appartenance à l'organisation active et le filtre de même organisation sur la facture et le checkout. Contrôle local des quatre assertions et des autres assertions directes sur `finance.ts` : réussi. CI complète et preuve PostgreSQL sur le nouveau SHA : à exécuter. Aucun changement de logique de production dans ce commit ; aucune validation E2E utilisateur.


### 28/12/2026 — Isolation des recettes authentifiées

SHA `f54cbd1ddab99afcb3c54debab5d589d645f57c1` : neuf workflows réussis sur dix. Le job 161961568012 du run 52354571595 réussit les trois scénarios #1252 (y compris nouveaux acteurs synthétiques des créances), puis échoue au premier contrôle de connexion de #1270, sans statut HTTP dans l’ancien diagnostic. Le code du test #1252 effectue sept connexions avec le même réseau de test, puis #1270 en demande deux, alors que le quota sign-in est huit par 15 min. Le compteur hérité est l’hypothèse causale vérifiable ; l’ancien log ne donne pas le code HTTP. La CI effectue désormais le même reset isolé de Redis avant #1270, avec garde CI=true et URL localhost exacte, et le test affiche le statut HTTP de l’acteur synthétique en cas de refus. Aucune modification d’authentification, quota, assertion, session, données métier ou déploiement ; nouvelle CI exacte requise.

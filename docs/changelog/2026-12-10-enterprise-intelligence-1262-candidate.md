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

# NGO/ASBL 2.0 — hotfix #1277 / PR #1279

Baseline: main dfaff4a18d34b602c168d8f9fa7a120a48e1f495, after #1274. Scope and twenty acceptance scenarios: issue #1277. Owner authorized development, not merge of this new candidate. One draft PR; no production or preview deployments from the branch.

## Execution

Reuse ERP Core and existing sector adapters. Start with accounting qualification, privacy boundaries and canonical finance contracts; develop UI and integration tests alongside each backend slice. Work in coherent increments. Continue with L4/L5 financial journeys, L3/L7/L6 controls, then L8–L11. L12 throughout.

## Evidence ledger (initial)

| Lot | Weight | Status | Evidence / next gate |
|---|---:|---|---|
| L1 Reference and semantic mappings | 12 | In progress | Published-baseline reconciliation in review JSON, bilingual coverage cards, assertions in existing reference QA. Full qualified chart, contextual policy, journals, migration and proof pending. |
| L2 ERP postings | 16 | In progress | Published-chart dependency coverage by event, missing mapped dependencies reject a reviewed decision, evidence retained. Runtime builder qualification and automatic entries still pending. |
| L3 Regulatory reporting | 12 | In progress | Draft review rejects overlapping accounts within simple additive statement lines and records unmapped direct accounts; statutory generation still blocked and incomplete. |
| L4 Funding and treasury | 12 | In progress | Canonical bank proof batched across authorized funding agreements, separated from documentary credits, exposed in portfolio and CSV; actual funding ledger, disbursements, restrictions and close pending. |
| L5 Members and dues | 10 | In progress | Shared canonical bank reconciliation proof for authorized dues; read-only verified credit amounts in administration and member space; PostgreSQL regression assertions added, not yet proven. Adhesion, receipts and rights still pending. |
| L6 Confidentiality | 10 | In progress | Admission attachment digest revalidation before download, payment verification and paid approval; negative PostgreSQL assertions added. Field access, antivirus, confidential cases, retention/offline pending. |
| L7 Stock and distribution | 6 | In progress | Distribution finalization requires exact movement coordinates, actor, quantity and idempotency; per-row physical proof exposed. Valuation and other movements pending. |
| L8 MEAL | 6 | In progress | Target quality checks for framework and baseline completeness, shared project/program summary and live/frozen CSV. Forms, evaluation and learning pending. |
| L9 Donor portal | 5 | In progress | Current internal single-agreement financial CSV, server-side scope, permission check, audit and two-language UI; external sharing, portal authorization, versioning and remaining reports pending. |
| L10 Governance | 4 | Pending | Statutory workflows, meetings, elections and records. |
| L11 Design 2.0 and dashboard | 4 | Pending | Scoped real KPIs, UX, accessibility and AI. |
| L12 Certification | 3 | Pending | Exact SHA CI, PostgreSQL, authenticated E2E, documentation, OWNER_E2E. |

No complete lot certified at initialization: 0/100 weighted completion by lot. Partial source changes are recorded above but not credited as completed functionality. Do not reuse the historical #1274 completion score as the #1277 score. CI evidence for initial candidate not yet available at writing.

## Delivery governance repair
Original draft #1278 failed the governance gate because its branch prefix and PR metadata did not comply. It was superseded by #1279 on `feat/1277-ngo-asbl-2-0`, preserving the original code history and same issue. Structured labels and milestone applied. No deployment or merge.

## L1 guardrails
The currently published OHADA_SYCEBNL@1.0.0 remains unchanged. The new dossier contains a separate baseline per account and mapping; all new review decisions remain PENDING. No postability, automatic posting, regulatory certification, or legal approval is inferred from coverage. Class 9 separate. The source catalogue and manifest remain unchanged. Published baseline reconciliation must pass reference QA and type-check on the final SHA.

## Final acceptance
Record actual evidence per scenario from #1277, including negative paths, permissions, organization isolation, accounting balancing/idempotency, concurrency and persistence. Preserve existing test coverage; do not weaken historical guards. No new provider or scanner declared live without integration evidence. Verify scope, approved accounting decisions, source provenance, SemVer and changelog, run all required CI and authenticated E2E. Do not merge before a new OWNER_E2E final BON; deploy only from main and verify Vercel afterward.

## L5 reconciliation increment
Reuse the convention reconciliation proof engine with bounded tenant-scoped due IDs. Preserve documentary attribution separately from qualified credits. The result does not mark dues paid, create receipts or entries, or activate membership. Test evidence pending CI; no complete lot claimed.

## L9 reporting increment
The internal single-agreement extract returns only the selected agreement within an authorized project/program. Bank evidence stays documentary and whole-agreement scoped. No multi-donor CSV is sent externally, no donor portal permission is granted. QA assertions pending CI. L1 worksheet proposes next version 1.1.0 and rejects a version already in the registry; no new publication.

## L6 and release governance increment
The #1279 Quality gates run 49375056445 stopped at SemVer: the feature PR retained 1.31.0. Set candidate 1.32.0 and prepend a candid changelog without altering historical notes. Receipt integrity is rechecked against its persisted SHA-256 before download and paid transitions; a reset remains available for erroneous verification. This is an integrity check, not malware scanning or proof of external payment. Tests added for tampering and rollback; execution pending. No new lot certified.

## L4 portfolio proof increment
Reuse the canonical reconciliation engine in a bounded batch (200 distinct agreements) for the current authorized project/program portfolio. The same proof is exposed in the internal single-agreement export and frozen report inputs. Bank entitlement is required; anomalies and ceiling violations suppress the proof. The net is not a fund balance. Added PostgreSQL assertions for same proof, cross-tenant exclusion and no bank rights. Final CI pending. The prior candidate 6dba31f passed Delivery governance including SemVer (run 49375815234), not a full CI or final E2E.

## L1–L3 draft qualification increment
Published chart dependency coverage enumerates all canonical events, including those without declared keys. Reviewed event decisions reject missing declared mappings; review evidence survives in the generated draft. Duplicate accounts in additive statement rows of the same type are rejected and direct-account coverage is reported without asserting regulatory completeness. No automatic event, regulatory statement or new published chart is enabled. CI pending.

## Incremental coding score — 15 December 2026
Owner requested per-lot percentages. To avoid counting commits, each lot is split into ten equally weighted **coding milestones** for this follow-up (not inherited scope #1274). Each listed coded milestone earns 10 percentage points of its own lot when the relevant source exists; passing final CI and business acceptance remain separate. No partial credit within a milestone, no accounting review inferred. Scope and weights of #1277 remain unchanged. This engineering rubric is provisional, not an independent certification.

| Lot | Coded milestones | Remaining milestones | Coding % | Weight | Contribution |
|---|---|---|---:|---:|---:|
| L1 | Published baseline comparison; candidate version/history guard | Complete source classification; semantic/context decisions; journals; country/regime eligibility; chart import/export; migration/opening balances; independently reviewed reference; publication and tests | 20 | 12 | 2.4 |
| L2 | Declared event dependency diagnostics and review guard | Donations/grants; dues/adhesion; purchases/expenses; treasury/cash/bank; payroll/assets; stock/in-kind/distribution; accessory commerce/FX; reversals/closing; persisted posting proof | 10 | 16 | 1.6 |
| L3 | Structural additive mapping overlap guard and coverage report | Balance; result; cash flow; notes; project statements; SMT; N/N-1; close/reopen; reconciled regulatory exports | 10 | 12 | 1.2 |
| L4 | Portfolio canonical reconciliation projection | Donations; grant receipts; restricted/free funds; cofinancing; budget/commitments; eligible spend; actual returns; financial closure; finance workflow proofs | 10 | 12 | 1.2 |
| L5 | Verified due credit projection in both interfaces; bounded atomic dues schedules | Adhesion; actual payments; receipts; card; rights; exemptions; reminders; end-to-end membership lifecycle | 20 | 10 | 2.0 |
| L6 | Persisted receipt integrity guard | Deduplication; eligibility; consent lifecycle; field scoping; private storage/antivirus; confidential complaints; retention; access audit; offline | 10 | 10 | 1.0 |
| L7 | Exact canonical movement proof at individual distribution completion | In-kind valuation; reservations; transfers; collective distribution; recipient/delivery proofs; returns; losses/inventory; accounting; integration tests | 10 | 6 | 0.6 |
| L8 | Target documentary quality checks (framework/baseline completeness) | Logical framework; theory of change; indicators; baselines/targets; forms; disaggregation; evaluation; learning; reports | 10 | 6 | 0.6 |
| L9 | Internal single-agreement financial CSV | External identity and authorization; donor-specific operational reports; secure supporting documents; report versioning; review/submission; correction workflow; PDF; Excel; portal tests | 10 | 5 | 0.5 |
| L10 | None | Statutory configuration; AG; invitations; proxies; quorum; voting; elections; minutes/mandates; volunteer time; common workflow integration/tests | 0 | 4 | 0 |
| L11 | FR/EN scoped UI increments for review, dues and funding | Executive dashboard; search; filters; pagination; remaining design consistency; mobile; accessibility; theme; permission-aware AI and tests | 10 | 4 | 0.4 |
| L12 | PR governance repaired; evidence ledger and candidate version/changelog | Exact-candidate full CI; persisted PostgreSQL proofs; authenticated browser; multi-tenant/RBAC; subscription; cross-sector regression; final documentation/qualification; OWNER_E2E | 20 | 3 | 0.6 |

Weighted coding score = **12.1/100** (A 6.4/52, B 3.6/26, C 1.5/19, D 0.6/3), up from 9.9. Complete-lot certified score remains **0/100**. All 14 workflows reported for SHA 0fb45057 succeeded, including Quality and Migration PostgreSQL, Type check, Lint and Build (run 49376846857). Authenticated browser was skipped. New head requires fresh CI. This rubric credits the coding milestones above, not full acceptance. Target 50% has not been reached.

## L5/L7 increment — 15 December 2026
Atomic bounded monthly schedules via the canonical dues planner; same per-period idempotency, overlap checks, serializable transaction and FR/EN UI. Exact stock issue matching is required before distribution finalization; a per-row consistency diagnostic is visible. New PostgreSQL assertions cover replay, overlap rollback, tenant scoping and disputed movement. No payments, posting or valuation activated.

## L8 quality increment — 15 December 2026
Completeness of the framework and baseline for included active targets is calculated from persisted data, exposed in the shared target panel and report CSV, and kept separate from impact or validation. Added positive and negative PostgreSQL assertions. Fixed a duplicate fixture variable in the preceding distribution proof test.

## L1 reviewer usability increment — 15 December 2026
A completed JSON review packet can be structurally checked locally in the browser and exported as a non-activatable draft, bounded to 4 MiB. No new chart publication or tenant import. This partial improvement does not complete the import/export milestone, so L1 score remains unchanged. The historical 1.0.0 chart and qualified posting rules remain unchanged.

## L1–L4 consolidation — 15 December 2026
Preserve every reviewed account decision including class 9 evidence, not only counts. Strengthen linked-debt verification in the existing qualified posting path; no new automatic posting authorized. Add bilingual comparative working CSV with exact signed decimals and blank missing data, distinct from certified regulatory exports. Agreement coverage compares the verified net to the contractual envelope and planned total only when comparable; never marks a tranche paid. Correct the civil calendar computation that blocked QA #670 (run 49478930545), without changing the historical gate. No additional complete milestone claimed until remaining requirements are delivered. The previously documented 12.1% remains the provisional coding score.

## L2 documented fractional expense settlements
Added partial settlement of existing documented debt cases, same qualified accounts and currency. Active drafts reserve capacity and final posting rechecks the limit. Added persisted QA assertions for two fractional payments, exact balance, replay and overpayment. No automatic event enabled; no full milestone credit yet.

## Cross-lot integrity increment — 15 December 2026
L6: registration replay is bound to the originating user, with a negative tenant-scoped fixture. This is not identity deduplication. L5: incomplete bank proof or conflicting totals now fail closed. L10: declared vote tally has explicit accounted/unaccounted voting units and cannot display a positive threshold result while votes are unexplained; historical figures are preserved, no legal certification. L9: successful integrity-checked snapshot download is audited, without recording CSV content. L1: test all class 9 decisions, rather than a single assumed code. Full milestone acceptance remains pending; no additional complete milestone credited. CI on prior SHA 42f1b009 passed governance and migration; Quality and other workflows still pending at inspection.

## Comparative completeness and consistency follow-up
L3: compare the union of both periods' statement codes and all statement currencies, preserving missing versus actual zero; reject ambiguous duplicate lines. L4: verify exact net arithmetic and full coverage of documentary credit amounts before displaying agreement-level coverage. L9: test the download audit. Prior SHA 42f1b009: governance, migration, NGO PostgreSQL checks and Type check passed in 49479724373; Quality and authenticated browser were cancelled, so full acceptance remains outstanding. L10 is now engaged, without completing the statutory quorum/voting milestone. The score is still 12.1/100, 12/12 lots engaged, 0/12 complete. No production change or regulatory publication.


### Réconciliation du 28 décembre 2026

Socle main `3654d07f98cc7042a4c220df39a0d7fc2edf8fd4` ; reprise stricte des hunks serveur et tests. Dix conflits UI résolus : neuf différences de contraste et un panneau de compte associatif recevant les champs de preuve sans perdre les améliorations d’accessibilité actuelles. Les actions de cotisation exigent une adhésion sélectionnée et une devise explicite. Preuves CI et PostgreSQL sur le nouveau SHA à exécuter ; recette visuelle et validation propriétaire non acquises. Ce portage n’équivaut pas à la clôture des 12 lots de #1277.

Contrôle syntaxique local Node 24 : 23 fichiers TS/MJS analysés sans exécution ; pas de typecheck TSX, build, navigateur ou PostgreSQL local.

Le premier run du nouveau candidat a bloqué sur le garde-fou Design 3.0 (`nativeSelects: 530, limit 529`). L’échéancier mensuel utilise désormais deux choix radio natifs explicites CDF/USD, avec validation avant mutation et cibles de 44 px ; aucune modification des seuils ni des règles QA. Le nombre de sélecteurs natifs du fichier correspond à celui de main. Recette navigateur à rejouer.

Après la fusion #990 (main v1.81.1), la CI `52351680489` a rejeté le radio natif via le contrat des références contrôlées. Les deux formulaires utilisent donc le composant Select partagé et le référentiel canonique `currencyChoices` limité aux deux devises déjà supportées CDF/USD, sans défaut, libellés FR/EN et validation avant mutation. Le nombre de sélecteurs natifs de ce fichier diminue par rapport à main ; aucun seuil ou contrôle QA modifié. Recette réelle à rejouer.

QA contrôlée locale sur un sous-ensemble de 5 fichiers TSX/JSX et les documents/sources normatifs réels : PASS (aucune exécution navigateur ni régression globale locale).

La gate #670 du run `52354558919` a ensuite interprété `|| choice.id === "USD"` comme un fallback, bien que la sélection fût explicite. Les options et les deux contrôles avant mutation utilisent désormais la même allowlist `MEMBERSHIP_CURRENCIES` et `Set.has`, sans valeur par défaut. Le contrôle lexical officiel est satisfait pour le delta local, aucun seuil/test modifié. CI complète à rejouer.


### 28/12/2026 — L10, obsolescence du décompte statutaire

Sur le SHA précédent `8d113c1d2972e7d5408016a102da0b62eb87d24f`, 14/14 workflows GitHub Actions réussis. Ces preuves ne sont pas transférables au candidat modifié. Les décomptes devenus périmés après retrait, changement de classement, réunion non terminée ou modification de décision ne renvoient plus un seuil positif comme résultat actuel : `REVIEW_REQUIRED` sépare le résultat historique et les motifs de réexamen. Les nombres et pièces déclarés restent inchangés, les droits et révisions existants gouvernent la rectification ; aucune certification légale, aucun scrutin électronique, aucune mutation du PV. Assertions PostgreSQL ajoutées aux fixtures existantes : état courant, décision modifiée, correction de classement annulée, retrait et restauration du résultat après rectification autorisée. Le nouveau SHA doit repasser la CI et la recette rendue FR/EN. Aucun lot complet ni jalon supplémentaire comptabilisé.

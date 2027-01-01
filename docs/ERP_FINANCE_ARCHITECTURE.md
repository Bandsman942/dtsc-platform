# Enterprise Finance Architecture

## Boundary

The common finance domain belongs only to CLIENT organizations. DTSC internal finance (`Hrcfo*`, internal `FinancialAccount`) remains isolated. Pharmacy and Health may project approved sector events into the common finance domain, but they do not create a second receivable, payable, payment, allocation, treasury or posting engine.

Iterations 4 and 5 expose the common finance and accounting engines through dedicated professional workspaces. UI state is never a source of financial truth.

## Canonical chains

- Order-to-Cash: sales order → sales invoice → receivable → payment allocation → treasury → journal entry.
- Purchase-to-Pay: purchase → receipt → supplier invoice → payable → payment allocation → treasury → journal entry.
- Payroll-to-Payment: approved client payroll run → payroll liability posting → payment → treasury posting.
- Expense-to-Payment: approved expense classification → direct posting, supplier invoice projection or employee reimbursement; never double charged.
- Inventory-to-Cost: common stock movement → cost layer/event → inventory or cost-of-sales posting.
- Asset-to-Depreciation: enterprise asset → accounting profile → schedule → idempotent depreciation entry.
- Cash-to-Reconciliation: cash/bank/mobile-money transaction → statement/session → controlled reconciliation.
- Period-to-Close: open period → blocker checklist → independent approval → close/lock.
- Posting-to-Statement: validated business event → idempotent posting batch → balanced journal entry → ledger/trial balance → dynamic statement → immutable published snapshot.

## Sources of truth

| Domain | Source of truth |
| --- | --- |
| Sales order | `EnterpriseSalesOrder` |
| Customer invoice | `EnterpriseSalesInvoice` |
| Receivable balance | `EnterpriseReceivable` plus confirmed allocations |
| Supplier invoice | `EnterpriseSupplierInvoice` |
| Payable balance | `EnterprisePayable` plus confirmed allocations |
| Payment | `EnterprisePayment` |
| Payment allocation | `EnterprisePaymentAllocation` |
| Financial account | `EnterpriseFinancialAccount` |
| Operational treasury balance | confirmed `EnterpriseTreasuryTransaction` rows |
| Cash session | `EnterpriseCashSession` and its movements/counts/discrepancies |
| Bank statement | `EnterpriseBankStatement` and `EnterpriseBankStatementLine` |
| Reconciliation | `EnterpriseReconciliationSession` and confirmed matches |
| Chart of accounts | `EnterpriseChartOfAccounts` and `EnterpriseLedgerAccount` |
| Fiscal calendar | `EnterpriseFiscalYear` and `EnterpriseFiscalPeriod` |
| Journal configuration | `EnterpriseJournal` |
| Accounting balance | posted `EnterpriseJournalLine` rows |
| Posting idempotence | `EnterprisePostingBatch` plus source/version/idempotency key |
| Tax configuration | `EnterpriseTaxCode`, effective-dated rates and tax lines |
| Financial close | `EnterpriseFinancialClose` and fiscal period status |
| Published statement | immutable `EnterpriseFinancialStatementSnapshot` |
| Physical stock | common stock movements and balances |
| Inventory book value | cost layers and inventory accounting events |
| Operational asset | `EnterpriseAsset` |
| Asset book value | accounting profile, schedules and depreciation entries |
| Budget | existing `EnterpriseBudget` |
| Budget consumption | existing `EnterpriseExpense` and commitments |

## Professional workspace layer

### Iteration 4 — Operational Finance

- `FINANCE_OVERVIEW` — configuration assistant, readiness checklist and actionable alerts;
- `FINANCE_RECEIVABLES` — customer invoices, receivables, credit notes and ageing;
- `FINANCE_PAYABLES` — supplier invoices, payables, credit notes and three-way control;
- `FINANCE_PAYMENTS` — payments, approvals, confirmations and bounded allocations;
- `FINANCE_TREASURY` — financial accounts, external funding and controlled internal transfers;
- `FINANCE_CASH` — cash opening, operations, physical count and independent close;
- `FINANCE_BANK` — bounded statement import and line detail;
- `FINANCE_RECONCILIATION` — explainable matching and controlled completion.

### Iteration 5 — Accounting and advanced Finance

- `FINANCE_ACCOUNTING` — chart of accounts, accounts, fiscal years, periods, journals, journal entries, general ledger, trial balance, posting rules and anomalies;
- `FINANCE_TAX` — tax codes, effective-dated rates and tax account mappings;
- `FINANCE_CLOSE` — close checklist, blockers, approval, close and controlled reopening;
- `FINANCE_STATEMENTS` — dynamic previews and immutable published statements;
- `FINANCE_ASSETS` — controlled capitalization, fixed asset register and idempotent straight-line depreciation;
- `FINANCE_INVENTORY` — weighted-average cost layers, accounting valuation and immutable published valuation versions.

The workspace layer may format labels, dates and amounts, but never recalculates a canonical financial balance or bypasses a service transition. Large lists and ledger views are paginated server-side.

### Server-derived action readiness

For sensitive Finance actions, the UI consumes server-derived capabilities and guidance rather than recreating business rules client-side. For payment confirmation, the API derives the current actor separation and Cash-session readiness from the canonical Finance policy and returns a bounded `confirmation` view state (`ready`, `blockerCode`, `noticeCode`). The client translates those codes into human FR/EN guidance and hides actions that are already known to be impossible.

This preview never replaces mutation-time validation: confirmation services re-lock the payment and revalidate status, revision, actor independence, financial account and Cash-session binding inside the transaction. Historical pre-cutover Cash recovery remains a server compatibility path and is shown only as a non-blocking notice when applicable.

## Posting and immutability

A business event is posted through the single common posting engine. The stable identity includes tenant, source type, source id, posting event and posting version. Network retries and duplicate user actions reuse the existing posting batch.

A `POSTED` or `REVERSED` journal entry is immutable. Correction uses a linked reversal or a new corrective entry. The original is never rewritten or deleted.

## Published statements

A dynamic report is not a published financial statement. Publication creates an identifiable, timestamped, checksum-protected snapshot bound to its parameters. Later postings can change a new preview but never mutate the previously published version.

## Documents and comments

Financial evidence uses the common private document system with structural entity links. `EnterpriseFinanceComment` adds tenant-scoped, author-controlled, logically archived collaboration. Comments do not replace approvals, rejections, postings, reversals, close decisions or reconciliation decisions.

## Safety invariants

1. Server-side `Prisma.Decimal` is authoritative for every amount.
2. Posted entries are immutable; corrections use reversal plus a new entry.
3. Posting is blocked outside an open or explicitly authorized period.
4. Every source event has a stable tenant-aware idempotency key.
5. Payment, allocation, treasury and posting are separate durable objects.
6. Workflow adapters call dedicated services and cannot mutate financial statuses directly.
7. Reports read posted lines only and never sum different currencies as one amount.
8. A customer invoice produces at most one common receivable; a supplier invoice produces at most one common payable.
9. A cash account has at most one compatible active session.
10. A bank statement line cannot be reconciled more than once beyond its available amount.
11. A tax rate change never rewrites historical tax lines.
12. An operational asset is not automatically a fixed asset.
13. Physical stock is not changed by an accounting valuation query.
14. A depreciation or inventory accounting event cannot be posted twice for the same source and version.
15. A company relationship, a global DTSC role or an unqualified manager role does not grant Finance access.
16. A workflow payment uses three independent duties when approval is required: initiator, approver and confirmer are distinct actors.
17. A new Cash payment is never confirmed without a durable `EnterpriseCashSession` binding created from an `OPEN` session.
18. Automatic Cash-session recovery/rebinding is a compatibility path reserved to payments created before migration `20260929083000_payment_cash_session_binding`; post-cutover rows fail closed instead of borrowing another cashier's session.
19. Multiple compatible Cash sessions remain ambiguous and fail closed; tenant, account or currency mismatches are never repaired heuristically.

## Commercial maturity

The six iteration 5 modules are `PROFESSIONAL_READY` and remain `commercializable: false` until explicit owner-confirmed authenticated manual E2E validation, stable Production from `main`, and commercial acceptance.

**Tests E2E manuels préparés — validation du propriétaire en attente.**

## Jour de l’entreprise (#1527)

- `accountingDate` est un jour, celui que vit l’entreprise dans `Organization.timezone`. `onCompanyDayTx()` (`company-day.ts`) est la seule règle.
- Une date sans heure ne change pas. Elle est écrite à l’un des deux bords du jour UTC : `00:00:00` pour une date choisie par une personne, `23:59:59` pour la fin d’un mois de paie ou d’une période.
- Un instant garde son heure si UTC lit le même jour. Sinon il prend le bord le plus proche du jour de l’entreprise : 00:30 à Kinshasa le 1er février donne `2027-02-01T00:00:00.000Z`.
- La règle s’applique une fois à chaque entrée : `postBusinessEventTx()`, `reverseJournalEntryTx()`, `assertPostingDateCovered()`, l’état de préparation de Finance, la lecture d’un taux, et la création d’une facture, d’un paiement ou d’un avoir de comptoir. Un constructeur d’écriture transmet le moment de sa source, sans le convertir.
- Un lecteur qui s’arrête à « maintenant » passe par la même règle : juste après minuit, le jour de l’entreprise n’a pas encore commencé en UTC.
- Une écriture comptabilisée avant la version 1.98.1 garde sa date. Elle se corrige par contre-passation.

Preuves : `scripts/qa-accounting-company-day-1527.mjs` et `scripts/qa-accounting-company-day-1527-postgres.mjs`.

## Changement d’exercice (#1521)

- **Calendrier géré par DTSC.** Plan actif `DTSC-SYSTEM-OHADA` : `ensureSystemFiscalCalendarForDateTx()` crée l’exercice civil et ses douze périodes à la première écriture datée hors de tout exercice.
- **Calendrier de l’entreprise.** Tout autre plan, ou tout exercice déjà présent à cette date, même en brouillon : rien n’est créé ni ouvert à sa place.
- **Écriture.** Un service qui écrit sans passer par `postBusinessEventTx()` appelle `getPostingPeriod()` avec `provisionForActor`.
- **Contrôle ou aperçu.** `assertPostingDateCovered()` rend le verdict de l’écriture à venir et n’écrit rien.
- **Dernier jour.** Une date de fin saisie vaut minuit au début du jour. Comparer avec `coversFiscalDate()` ou `endOfFiscalDay()`, jamais avec l’heure.

Preuves : `scripts/qa-fiscal-rollover-1521.mjs` et `scripts/qa-fiscal-rollover-1521-postgres.mjs`.

## Exercice suivant (#1524)

- **Lecture.** `planFiscalContinuity()` dit où s’arrête le calendrier de l’entreprise et propose l’exercice suivant : il commence le lendemain, dure douze mois et ses périodes se suivent sans trou. Seuls comptent les exercices ouverts avec au moins une période.
- **Annonce.** Dans Comptabilité, 30 jours avant la fin, puis en rouge quand l’exercice manque. Calendrier géré par DTSC : aucune annonce, l’exercice se poursuit seul.
- **Ouverture.** `POST /api/enterprise/{organizationId}/fiscal-years/next`, réservé à la gestion de `FINANCE_ACCOUNTING`. Transaction sérialisable et auditée. Un brouillon existant est complété, jamais doublé. Une confirmation devenue ancienne répond `409 FISCAL_YEAR_NEXT_CHANGED`. L’exercice précédent reste ouvert.
- **Rappel.** Date `FISCAL_YEAR` du service commun `lib/enterprise/reminders` (#1513) : une fois avant, une fois quand l’exercice manque, aux personnes qui gèrent la comptabilité. Mêmes heures, réglages et activation que les autres dates. [Service](STANDARD_WORK_COORDINATION_NOTIFICATION_MODEL.md#service-de-rappels)

Preuves : `scripts/qa-fiscal-continuity-1524.mjs` et `tests/e2e/issue-1524-next-fiscal-year.spec.mjs`.

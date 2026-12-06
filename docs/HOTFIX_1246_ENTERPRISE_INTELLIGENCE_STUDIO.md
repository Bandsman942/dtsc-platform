# Hotfix #1246 — Enterprise Intelligence & AI Studio Premium (DRAFT)

Baseline: main `8db3b61b3f0394aee5f343d1696fd5eb89425299` (#1250 merged). Scope: issue #1246, seven lots. This initial delta is not a completed Context Bridge or delivery.

## First security tranche
Existing AI Retail readers used organization-wide predicates even though canonical Retail APIs apply site-level grants. Reuse `retailSitesForCapability` for POS (VIEW_SALES), `mobileMoneyOperationReadScope` for Mobile Money (cash account authority), and `retailFinanceReadSiteScope` for Telco (VIEW_SALES, tender account scope matching current Telco route) and daily closure (CLOSE_CASH). An empty permitted set remains empty, not unrestricted. No new user-supplied organization or site authority. Module access and existing gateway checks remain required. Apply the same predicate to detail and aggregates before pagination. Mobile Money totals count CONFIRMED only, Telco SUCCESS only, POS COMPLETED only, separated by currency; details retain all authorized statuses. These are existing legacy readers, not certified consolidated turnover across invoice/direct checkout. No schema change or data mutation.

## Remaining acceptance
Explicit site selector and canonical multi-store consolidated metrics, shared Telco query extraction, broader Finance/Inventory/RH/Health read audit, all remaining Studio/BI/decision/action/research/governance work remain in #1246; no claim of full isolation. Verify active/revoked/empty grants, owner, foreign tenant, period and CDF/USD split with seeded DB and browser. Static QA is added to CI; status NOT_EXECUTED pending run. Rollback by revert PR; no migration. Production only from main after required validation.

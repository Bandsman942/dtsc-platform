# Hotfix #1246 — Enterprise Intelligence & AI Studio Premium (DRAFT)

Baseline: main `8db3b61b3f0394aee5f343d1696fd5eb89425299` (#1250 merged). Scope: issue #1246, seven lots. This initial delta is not a completed Context Bridge or delivery.

## First security tranche
Existing AI Retail readers used organization-wide predicates even though canonical Retail APIs apply site-level grants. Reuse `retailSitesForCapability` for POS (VIEW_SALES), `mobileMoneyOperationReadScope` for Mobile Money (cash account authority), and `retailFinanceReadSiteScope` for Telco (VIEW_SALES, tender account scope matching current Telco route) and daily closure (CLOSE_CASH). An empty permitted set remains empty, not unrestricted. No new user-supplied organization or site authority. Module access and existing gateway checks remain required. Apply the same predicate to detail and aggregates before pagination. Mobile Money totals count CONFIRMED only, Telco SUCCESS only, POS COMPLETED only, separated by currency; details retain all authorized statuses. These are existing legacy readers, not certified consolidated turnover across invoice/direct checkout. No schema change or data mutation.

## Remaining acceptance
Explicit site selector and canonical multi-store consolidated metrics, shared Telco query extraction, broader Finance/Inventory/RH/Health read audit, all remaining Studio/BI/decision/action/research/governance work remain in #1246; no claim of full isolation. Verify active/revoked/empty grants, owner, foreign tenant, period and CDF/USD split with seeded DB and browser. Static QA is added to CI; status NOT_EXECUTED pending run. Rollback by revert PR; no migration. Production only from main after required validation.

## Second security tranche: inventory and finance
- Site and warehouse reads use the existing inventory site resolver; inventory items, balances, counts and movements apply the same authorized warehouse scope before results and aggregation. Quantities use exact decimal arithmetic and are serialized as strings. Per-item totals cover all authorized balances, while balance details are bounded to 25 and explicitly marked if truncated. Low-stock count covers returned items only; a company-wide threshold is not applied to a scoped shop (null).
- Receivables for shop-scoped staff are limited to invoices with an attributable authorized Retail checkout, excluding unassigned receivables. This is intentionally stricter than the current list route, which also includes non-checkout invoices. Payments follow the existing canonical account and checkout scope; aggregates count CONFIRMED/RECONCILED only, detail remains all authorized statuses. Data indicates the scope.
- Other organization-wide financial readers (including both accounting implementations) fail closed with FINANCE_SITE_SCOPED_READ_NOT_AVAILABLE when the canonical resolver returns a restricted scope, even empty. This is a temporary safety restriction, not an empty or zero business result; replace it with certified site-specific projections in #1246 before final acceptance. Existing unrestricted context/module rights remain necessary. No change to ordinary ERP routes.
- Added static QA in existing #1246 script. Full type-check, seeded multi-tenant database tests, tests of receipt freshness/revocation, CI, and owner E2E still NOT_EXECUTED. No schema change.

## Third tranche — Studio navigation and CI remediation
- Initial Quality gates run 47711540057 failed on an extra blank line at EOF in the new changelog; Delivery governance and Migration succeeded, nine other workflows passed. Fixed EOF; compilation had not started.
- Studio reuses the existing accessible Dialog editor, with an opt-in mobile fullscreen mode and safe areas. Adds a sticky, local horizontally scrollable FR/EN navigation rail to existing document, versions, presentations, tables (when present), widgets, forms, research, evidence and saved exports. All original sections remain mounted and existing edits are preserved; navigation does not auto-save or mutate content. Icon toolbar retains localized labels and exact Markdown source semantics.
- This is a navigation/UX tranche only, not WYSIWYG, autosave, a new spreadsheet engine or independent workspaces. Browser, iOS keyboard, 320px layout, and non-regression tests remain required. No migration.

## Fourth tranche — shared dialog regression and authenticated browser CI

- GitHub run [47715030760](https://github.com/Bandsman942/dtsc-platform/actions/runs/47715030760) on `87c53d7`: diff, Prisma generation, clean migrations, governance, type-check and the targeted #1246 static assertions passed. The common responsive regression still expected the old inline height literal; it stopped the shared regression and left lint/build unexecuted.
- Default editors retain the visual viewport minus one rem. Studio's opt-in mobile mode reserves each safe-area inset and uses the same calculated height for the editor's height and maximum. The common regression asserts both paths. Playwright checks that the 320 px panel fits after the available height shrinks and still verifies draft retention across sections.
- The authenticated browser job also runs on PRs labeled `area:ai`, using disposable services in GitHub Actions. Its result is separate from `OWNER_E2E` and requires no Vercel preview.

- On run [47847976660](https://github.com/Bandsman942/dtsc-platform/actions/runs/47847976660), #1246 targeted QA passed. The existing Finance owner-acceptance guard expects the manual dispatch condition on the same line as the YAML `if` key. The workflow now keeps that condition and the existing collaboration trigger alongside the AI trigger. Owner sign-off remains a separate delivery requirement.

## Fifth tranche — Cash, HR and payroll read scopes

- `FINANCE_CASH_READ` resolves `CLOSE_CASH` inside the read transaction. Session details and canonical cash analytics share the tenant, shop set and opening-date interval. Shortages, surpluses and flows are grouped by currency across the complete filtered set. Account balances and ledger flows require unrestricted scope because shared accounts may carry activity outside the selected shops.
- HR and contract compensation requires HR administration in the AI reader. Attendance is limited to the linked employee or a time administrator. Timesheets and leave use the linked employee, designated approver or time administrator. Payroll details and counts share an identical scope for the administrator, designated approver and assigned preparer. The attendance, timesheets and payroll routes reuse the same predicates.
- No Prisma change. Targeted QA covers missing grants and combinations of actor roles. Seeded database confirmation of two shops, revoked access, mixed currencies and foreign tenant records remains required for certification.

## Sixth tranche — Studio presentations

- Existing deck fences now remain editable and exportable when other Studio objects or notes follow them. The top-level Markdown fence parser ignores deck-like snippets inside ordinary code blocks and preserves source before and after the deck. New forms and widgets append directly without moving the presentation.
- Slides can be duplicated and reordered. The private slideshow supports previous/next and Escape in the accessible Dialog. The selected Classic, Briefing or High contrast template is saved with the deck and applied to native PowerPoint slides. Earlier decks use the original Classic template.
- This tranche uses the existing artifact and revision storage. The Playwright scenario checks ordering and slideshow navigation. Presentation PDF and image/table/chart slides remain in #1246.

## Seventh tranche — private form inputs and answer export

- Private artifact forms accept exact decimal input, civil calendar dates and ratings from one to five. Required fields and the existing text, choice and yes/no fields retain their behavior.
- The Studio exports answers from the selected saved revision as JSON. Decimals remain strings, dates remain civil dates, and missing answers are null. The export runs locally in the authorized Studio and uses the existing immutable revision.
- Targeted tests cover leap days, numeric precision, invalid values, empty optional answers and forms that coexist with a presentation. No migration.

## Eighth tranche — Retail POS conversational analytics

- The existing POS AI reader accepts a shop reference, currency and paired business dates. Explicit dates use the organization timezone, and both date and currency predicates apply before details or aggregates. The site choice intersects the current actor's canonical shop grants.
- POS detail and complete aggregates by currency and shop share the same database snapshot. The response identifies its source as classic POS sales and counts completed sales only in metrics. Totals carry their source and cover all filtered rows, independent of the detail limit.
- Finance invoice checkout has a separate lifecycle and source. Cross-channel reconciliation and acceptance across other modules remain tracked in #1246.
- The isolated PostgreSQL fixture exercises the actual Cash reader against two shops, a foreign tenant, an unassigned session, dates, a one-row page, CDF/USD balances and revoked access. Its CI result is recorded in the PR evidence matrix when available.

## Ninth tranche — restore an immutable version to the draft

- Studio can load a prior version into the editable draft after reloading the current version and checking editability. Restoring does not make a server write. Saving explicitly creates a new revision through the existing optimistic concurrency guard. Earlier revisions remain immutable.
- Enterprise Studio read responses expose editability only when the current actor can chat in that enterprise. The existing save operation still enforces server-side authorization.

## Tenth tranche — deterministic enterprise simulations

- Enterprise agent tool `ERP_DECISION_SIMULATE` calculates cashflow, profitability, budget, sales, expenses and stock using explicit assumptions and one currency or stock unit at a time.
- The normal tool gateway requires the enterprise AI entitlement and read-tool grants. The executor additionally resolves permission for the chosen ERP module. It returns the input values, formula, precise decimal result and stated provenance. The simulator has no business mutations, external calls or implied ERP baseline.
- A targeted automated test exercises all scenarios, decimal precision, malformed inputs, mismatched tenants and module denial. Radar, confirmed actions and end-to-end demonstration remain tracked separately in #1246.

## Eleventh tranche — presentation PDF

- Saved presentations export as landscape PDFs with one page per slide in the saved order, using the selected template. The document PDF stays available for the source document.
- The existing PDF writer refuses text outside its supported font encoding. PowerPoint continues to preserve such text. Tests check page count, geometry, order and explicit failure on unsupported characters.
- The authenticated run on `39a54fe` passed setup, build and the Rich Messenger browser suite. The Studio test timed out opening its slideshow. The trace identifies the hidden slideshow button directly after Apply. The presentation editor keeps its native disclosure state when the draft is applied, and Playwright asserts that the slideshow action stays visible. The temporary trace-reading workflow was removed.
- The Quality #1042 Retail gate on `3d2cecb` detected a runtime import from the generic PDF renderer to the Studio contract. The renderer now receives slides and palette from the Studio caller, preserving the standalone Retail PDF paths. The regression suite and a fresh authenticated browser run verify the correction.

## Twelfth tranche — CRM and commercial-document BI

- CRM opportunities retain their updated-at rolling window; quotes and orders retain their created-at rolling window. Each now uses bounded dates, stable ordering and a repeatable-read snapshot for details and all-filtered-row aggregates. Existing module access and tenant/non-archived predicates remain mandatory. Global legacy counts are explicitly labelled all dates, while filtered counts use the same predicate as the details.
- CRM estimated amounts are grouped by currency and status with counts of valued and total opportunities; null stays null. Quote and order totals reuse the canonical commercial analytics helper and remain separate by document type, currency and status. These are indicative commercial values, not recognized revenue, invoices or payments. Never add converted quotes to their orders as turnover.
- No schema, permission, UI or mutation change. No new shop filter for domains lacking a certified canonical shop coordinate. Static QA added to the existing #1246 script; PostgreSQL fixtures for these readers, CI and owner acceptance remain NOT_EXECUTED. The local checkout is unavailable; GitHub CI is the evidence path under CONTRIBUTING section 8. The separate shared-UI toast correction remains pending its mandatory local checks.

## Thirteenth tranche — commercial BI filters and identity binding

- CRM and sales tools now accept paired civil dates (up to 366 days) or the existing rolling period and optional ISO-style uppercase currency filter. Date boundaries are resolved using the organization's configured timezone and the existing civil-date helpers inside the repeatable-read transaction. The CRM date field remains updatedAt, quotes/orders use createdAt. All filtered aggregates and details share their predicate. Global legacy counts remain all dates and currencies; no invented shop coordinate.
- CRM opportunity groups without a currency retain their counts but report no usable monetary total. The ERP read executor rejects disagreement between the runtime user and session user before module lookup.
- Input schema regression cases cover paired dates, range, invalid civil dates, mixed rolling/explicit windows, currency and rejected shop filters; source assertions cover reader wiring. Local tests unavailable; CI and seeded commercial reader proof remain NOT_EXECUTED. No UI, migration or new permission.

## Fourteenth tranche — scoped financial snapshots and reference privacy

- Receivable and payment AI readers resolve the existing canonical site scope inside the same repeatable-read transaction as their details and complete currency aggregates. Existing site/account/checkout predicates and payment status rules are preserved; stable detail ordering and explicit provenance are added. No change to ordinary ERP routes, permissions or schema.
- Both Finance and canonical Accounting AI executors reject mismatched runtime/session identities before reads. Account references use the existing display-only financial masking helper, including legacy raw values; no modification of stored data.
- Static assertions cover the transaction and access wiring. The disposable PostgreSQL cash fixture adds mismatched identity rejection and legacy reference masking checks. These new assertions are NOT_EXECUTED until CI proves the SHA; seeded receivable/payment tests still required. No UI changes. Shared toast correction remains pending mandatory UI checks.

## Fifteenth tranche — Mobile Money and Telco BI filters

- Mobile Money and Telco use the existing civil-date and currency schema with optional shop selection. The selected shop is intersected with the existing authorized cash/tender account predicate, never a substitute for it. Account lookup, detailed rows and full aggregates share a repeatable-read snapshot. The Mobile Money resolver retains historical cash accounts; Telco preserves its existing scoped archived-account restriction. No changes to ordinary ERP routes.
- Mobile Money keeps legacy totals by currency and adds confirmed operation-type/currency aggregates, explicit provenance and counts. Principal is not revenue; inter-currency float transfers are a separate source not included. Telco groups successful operations by currency; these are not a posted ledger revenue total. Details remain all authorized statuses and bounded.
- Schema and static assertions updated to check the actual new filters, transaction and intersection. Local execution unavailable; CI and seeded Mobile Money/Telco runtime proof remain NOT_EXECUTED. No UI or migration.

## Sixteenth tranche — UX-06 authentication fixture correction

- CI on 5045ff4: 12/13 workflows succeeded; Delivery governance, Migration and Quality succeeded, including the PostgreSQL cash proof, type-check, regression, lint and build. Rich Messenger, Studio, rich response and authenticated ERP browser acceptance succeeded. UX-06 failed before the visual checks: all nine tests failed at sign-in. See [browser job](https://github.com/Bandsman942/dtsc-platform/actions/runs/47904320683/job/146931462422).
- The synthetic seed gives the admin an active OWNER membership, but the personal fixture intentionally has none. UX-06 now signs in with the authorized admin, verifies the real registered session and rejects MFA challenge-only responses. A separate negative scenario preserves the personal fixture and expects its organization login to be denied. The existing eight viewport checks, WCAG rules, navigation and overflow thresholds remain unchanged.
- Reuse the same guarded, disposable CI Redis reset pattern already used by authenticated ERP tests, only with local runner, disposable DB, exact fixture and matching CI token. The real authentication throttle and application code remain unchanged. No UI changes. New QA assertions added; the fresh browser run is still NOT_EXECUTED. The previous intermittent toast failure did not recur on 5045ff4, but the proposed UI hardening remains uncertified.

## Seventeenth tranche — Retail store-close BI

- Add optional site, currency and explicit paired date filters to the store-close AI reader. Explicit dates follow the existing daily-close register UTC boundaries; rolling periods retain the original timestamp window. No reinterpretation of stored business dates or migration. The selected site intersects the existing CLOSE_CASH authority; currency filters constrain both the parent records and returned line projections.
- Site resolution, bounded details, full status counts and approved line variance aggregates share a repeatable-read transaction. Separate shortage magnitudes and surplus amounts per currency/account type, with line counts; no cancellation between signs, no rejected/pending variance as validated evidence, no sum of repeated closing balance snapshots, no claim of accounting posting or realized loss. A missing group is not a zero or evidence of completeness.
- Schema and static QA added; dedicated seeded close runtime proof still required. No change to ERP routes, UI, write permissions or schema. New CI not certified; previous UX-06 fix still under CI at start of tranche.

## Eighteenth tranche — canonical financial trace AI adapter

- Register ERP_RETAIL_FINANCIAL_TRACE_READ for one allowlisted metric per call: classic POS sales, Retail issued invoices net of credits, confirmed customer allocations, posted sales revenue, Mobile Money commissions or Telco margin. Preserve the existing executive trace's tenant-admin membership boundary, source-module read permissions and tenant site check; ordinary shop staff must use their individual scoped tools. No cross-module permission inheritance.
- Reuse readRetailFinancialTrace with an optional read-only transaction client; existing route callers retain their default client. Membership and site lookup, date resolution, buckets, count and bounded details share a repeatable-read snapshot. No new monetary formula, no combined total, no FX conversion. Ledger revenue covers the organization ledger (optionally filtered by site), not automatically Retail-only postings. Source-specific date basis and provisional evidence retained.
- Static wiring and strict metric/filter schema assertions added; dedicated seeded PostgreSQL and authenticated AI runtime proof still required. No UI, migration or writes. New CI is not yet certified.

## Nineteenth tranche — Enterprise Radar internal candidate

- Two read-only deterministic rules: closed cash-session discrepancies pending qualification, and overdue positive OPEN receivables. Explicitly separate cash variances from posted losses and preserve native currencies. Counts and bounded evidence (and receivable currency totals) share a repeatable-read snapshot, use canonical CLOSE_CASH or VIEW_SALES scope, require current organization identity and source-module access, and reject SECRET classifications.
- The engine is intentionally NOT registered or exposed to AI, UI, scheduling, notifications or mutations. A trusted server caller and persisted opt-in plus Enterprise AI entitlement enforcement must still be implemented; a model-supplied boolean cannot certify human consent. No claim of a completed Radar feature.
- Extend the existing disposable PostgreSQL fixture with exact currency totals, bounded details, nonmember/revocation, module-denial, missing opt-in, foreign tenant, no-due/future/zero receivables. The fixture mocks the module-access decision only and uses actual DB predicates. Static guards and documentation updated. New tests not yet executed.

## Twentieth tranche — operational Radar and Core V2 visibility candidate

- Add deterministic overdue-task rule matching the canonical route visibility (own/assigned versus approve/manage) and open statuses, due date, bounded evidence and full count. Also repair the existing tasks, requests, approvals and meetings AI readers to use the exact canonical Core V2 visibility helpers for lists and counters; no broader manager inference or approval exceptions omitted.
- Add active-current-budget negative-available rule using the canonical getBudgetRegisterPositions calculation over all eligible budgets in batches, preserving currency/scenario/version separately. No summed versions, no alerts inferred from draft/expired budgets. Fail closed for shop-scoped users until certified budget projection exists. No mutation or scheduler; candidate remains internal until server opt-in is persisted and authorized.
- Extend the disposable PostgreSQL fixture with ownership/assignment, archived/future/closed/foreign tasks, budget commitments and realized/released amounts, negative/zero/draft/expired/foreign budgets, scoped denial and owner results. Module-access entitlement decision is substituted, canonical visibility helpers and real DB queries are used. Tests NOT_EXECUTED. UI unchanged.

## Twenty-first tranche — physical stock threshold Radar

- Fifth internal rule STOCK_PHYSICAL_LOW uses the physical replenishment threshold of the Inventory register, not sellable availability or a forecast. Read all company item balances in one tenant-bound SQL aggregate, include items with no receipt as zero and skip unconfigured thresholds. Exact quantities and unit, count before limit; no mix of units. Canonical VIEW_STOCK authorization resolved in the same snapshot; shop-scoped requests fail closed because the threshold is global.
- PostgreSQL fixture adds no-stock/equality/decimal/reserved/unknown/archived cases and both scoped-denial paths. Existing candidates 327ea6b and 08d5efb included for backend CI. Persisted consent and public integration remain outstanding. The previous HEAD 19b52f0 ended with 15/16 workflows successful; authenticated ERP browser acceptance failed again because the shared toast intercepted the return button. UI changes are not included: components/AGENTS.md requires pre-commit/push UI gates, unavailable in this environment. No test bypass. New candidate tests not yet executed.

## Twenty-second tranche — persisted Radar opt-in and authenticated on-demand API

- Reuse EnterpriseAiSetting.settingsJson.enterpriseRadarEnabled, strict boolean true only, absent/malformed means off. GET/PATCH/POST /api/enterprise/ai/settings?feature=radar: status, explicit organization-admin activation/revocation, on-demand analysis respectively. PATCH uses canonical settings access, active-admin recheck, serializable JSON merge preserving other keys, same-origin, rate limit and audit. No new schema/migration. POST uses session identity and explicit rule, strict schema, same-origin, rate limit, audit and private/no-store; reader checks AI entitlement, module permission, and stored opt-in in the same snapshot as data. Disabling revokes subsequent reads. No agent registration, scheduler, notification or UI switch yet. Organization-wide administrative opt-in is not personal notification consent.
- Test fixture covers absent opt-in, strict boolean, preservation of unrelated settings, denied AI entitlement, disabled read tools and persisted revocation. Canonical business queries remain real; AI entitlement decision is substituted. Static route assertions added. Candidate tests NOT_EXECUTED. Real API route acceptance, personal notification preferences and UI integration remain outstanding.

## Twenty-fourth tranche — fix canonical ERP error contract regression

The new Radar route triggered QA #667 on dcc6c1c (raw exception-message branch). Replace generic Error with EnterpriseDomainError for stable denied/conflict codes and allowlist the canonical Retail site denial; unexpected exceptions return generic stable codes only. Preserve 403/409/500 semantics, never leak raw messages, no test suppression. Static regression assertions updated, four documents updated. New proof pending. The action adapter candidate 46dc096 is not included; reconcile it onto the corrected HEAD after CI.

## Twenty-fifth tranche — reconcile Action Engine and prepare canonical confirmation proof

- Rebase the two unregistered adapters from 46dc096 onto e53eefb, retaining the typed Radar error fix. Self-assigned task and unassigned internal-request draft, exact strict preview, canonical Core V2 services, entitlement and create checks. No agent/route registration or UI changes. No notification, money movement, procurement or automatic approval.
- Disposable PostgreSQL fixture exercises real executeAiTool, confirmAiToolConfirmation, stored AiToolConfirmation and AiToolExecution. Only candidate registration/schema routing and entitlement/module decisions are substituted. Assertions cover no write before confirmation, cross-user/tenant, changed turn/arguments, unconfirmed, revoked permission, expiry/cancellation terminal states, actual canonical task/request IDs, status and due date, receipt and idempotent replay. Cancellation HTTP route and browser UI remain untested; seeded terminal state is not a route acceptance. Tests NOT_EXECUTED. The preview UI and uncertain commit/audit reconciliation must be certified before exposure.

## Twenty-sixth tranche — consolidated delivery and routing budget correction

- Quality on e53eefb failed ROUTES-01: 39 freed source files, minimum 40. Move Radar GET/PATCH/POST handlers to lib/enterprise-ai/radar-http.ts and dispatch through existing /api/enterprise/ai/settings?feature=radar. Delete the unreleased standalone route. Preserve existing GET/PATCH settings contracts and deny POST without feature=radar (405). No threshold change or gate bypass; the new source-route count decreases by one, actual Vercel route rules remain unverified. All permissions, typed error mappings, same-origin and rate limits remain in the extracted handlers.
- Include the reconciled Action Engine candidate and its isolated PostgreSQL gateway proof in the same delivery. The adapters remain unregistered pending complete confirmation preview and certification. New CI required. Avoid successive intermediate pushes; consolidate independent remaining work into larger batches. Do not merge before owner E2E approval. UI gates remain blocked by the available execution environment.

## Twenty-seventh tranche — specialist intelligence profiles and server ceilings (candidate)

- Eight profile presets over the existing Agent and tool registry: Finance, Accounting, HR, Retail, Supply Chain, Projects, Health and Executive. Explicit selection via existing enterprise agent POST field intelligenceProfile, only for a new conversation with tools explicitly enabled; no new route. Intersect read-only allowlist with accessible module codes, sector, entitlement and role, then canonical agent authorization. No public search, broad RAG or mutation for specialist runs. HR stays unavailable until aggregate-only reader is certified; Health offers non-clinical logistics only. No clinical records or named payroll. Profile context is a per-run preset, not persistent conversation policy; do not expose in UI before continuation/history and isolation acceptance.
- Correct agent policy to intersect actual runtime ceiling modes and tool codes with requested and commercial limits, preserving explicit empty allowlists. Fixture checks role/sector/module/READ-only filtering, empty HR and ceiling intersection. Tests NOT_EXECUTED on candidate. UI, Console integration, true HR aggregates and authenticated profile tests remain outstanding. Preserve all legacy profile behavior when no preset is requested. No new engine or migration.

## Twenty-eighth tranche — HR aggregate reader and profile consolidation

- Add ERP_HR_AGGREGATES_READ to the canonical READ registry and HR preset, strict empty input: no employee, site, department, period or arbitrary filters. Require active organization context, IA read entitlement, HR manage permission, active company administrator and enabled IA/read settings rechecked inside a RepeatableRead transaction. Two canonical register counts only (active/unarchived employees and absence of active/unarchived contract); no personal rows, compensation or clinical data. Suppress nonzero cells below five and complementary cells, null means privacy-suppressed and not zero. No historical/differential privacy guarantee; keep scope current and organization-wide. Existing individual HR readers remain unchanged; specialist HR uses only the aggregate reader.
- Extend disposable PostgreSQL fixture with empty, four-person suppression, ten-person 5/5 split, complement suppression, archived/inactive/foreign exclusion, missing role, wrong organization, strict inputs and no identity or salary disclosure. Update registry inventory from 26 to 27. Profile scope, server ceilings and aggregate reader integrated together, new CI required. Browser acceptance still incomplete: 9ddc07b CI 15/16 successful; Quality, Migration, Governance, route budget and PostgreSQL passed, UX-06 nine failures (button-name, contrast, target-size and navigation). No UI changes or gate suppression. No deployment.

## Twenty-ninth tranche — persist specialist boundary and repair MCP regression

- CI a7c161d: PostgreSQL aggregate/confirmation and profile/ceiling fixture passed. Ten workflows failed the same #1102 assertion expecting the previous literal public-search input. Assert the new specialist-disabled branch and existing authenticated raw input, including read-only specialist tool budget. No relaxation of the privacy gate.
- Add nullable intelligenceProfileCode to EnterpriseAiConversation (additive migration, eight allowed values). New specialist runs persist the selection with conversation creation; subsequent turns derive it from the tenant/actor-scoped conversation, reject conflicting/unknown requests, re-evaluate current entitlements/role/module allowlist, and do not inject previous messages that could contain stale results. Regular chat and confirmation resume refuse specialist conversations rather than widen scope. This deliberately supports fresh, independent specialist analysis each turn, not full contextual recall. No UI or route additions. Pure resolution tests and static routing tests added; full new CI/HTTP/browser proof pending. Existing null-profile conversations unchanged.

## Thirtieth tranche — private ERP evidence research candidate

- Existing public research, human review and quote-checked synthesis remain separate. Add POST operation research-private on existing chat/v2: explicit private-only enterprise request anchored to an editable owned assistant message; one to three distinct allowlisted canonical READ steps (open receivables, classic POS, Mobile Money, Telco, daily close, aggregate HR). No caller-supplied organization/actor, free text, LLM, MCP, write or public transmission. Gateway input schemas and current module/sector/tenant/site/RBAC checks apply; persisted specialist preset rechecked before and after reads. Bounded per-user request/read budgets, private/no-store response, no raw exception detail. Return aggregate-only schema-projected evidence, exact decimal strings/currency, actual audit receipt and asOf, explicit independent-read/non-atomic, no sum across metrics/currencies and null-not-zero caveats. Raw rows excluded. No invented source links. Gateway audit durable; report itself transient, not yet saved or exposed in UI. Existing document citations remain separate from ERP evidence.
- Tests cover invalid scopes, unknown tools, arbitrary filters, wrong result type and actual PostgreSQL HR aggregate projection with nested field stripping and suppression. HTTP, concurrency, other five actual reader projections, UI and durable research report workflow remain to certify. Candidate NOT_EXECUTED. Do not interrupt useful CI on c4efe9b.

## Thirty-first tranche — private research boundary revalidation (candidate)

- Compare server-only current role, IA settings, canonical POS/Finance capability scope and selected account set before, after and at delivery of each private ERP read. HR revalidates manage permission and active administrator. Changed or unavailable authorization fails closed; the result remains independent current reads, not a single atomic snapshot, and the stamp cannot prove historical authorization or exclude an ABA change during a read. Existing readers continue enforcing their own transaction-local predicates. No new route or UI.
- Public research, persisted run and synthesis reject a specialist conversation via tenant/actor-scoped query requiring intelligenceProfileCode null, including the transaction source guard and actual external step. QA checks and disposable PostgreSQL revocation stamp proof added. Candidate tests not executed. Durable private reports, actual HTTP revocation and full reader acceptance remain open.

## Thirty-second tranche — private ERP evidence acceptance fixtures (candidate)

- Extend disposable PostgreSQL proof to all six aggregate projections. Actual Finance receivable and ERP Retail POS, Mobile Money, Telco and close readers; two assigned/unassigned shops and foreign tenant, CDF 0.1+0.2 and USD 2, excluded reversed/rejected operations, one-row detail cap, selected shop/currency and revocation. Verify that no operational reference, phone, offer or raw row crosses the evidence projection. HR aggregate proof retained. Fixture uses direct synthetic read-side records (same cash account identifier in the otherwise unused float field), not posting or transaction creation acceptance. Canonical access decisions still substituted by existing fixture; actual site predicates and PostgreSQL queries are used. No production data, no UI change. New CI not executed on this candidate.

## Thirty-third tranche — repair foreign-tenant fixture

- CI on `dcf96cb` stopped in PostgreSQL QA #1246 at `enterpriseWarehouse.create`: missing mandatory site relation. Seed a foreign shop inside the foreign organization, attach the foreign cash account/session and warehouse to that shop, assert the shared site relationship before exercising the existing isolation and aggregate checks. No changes to production readers, permissions, schema or assertions of expected totals. CI proof: https://github.com/Bandsman942/dtsc-platform/actions/runs/47938991811/job/147047289052. New HEAD requires full CI; no local execution, no UI certification or release.

## Tranche 34 — export Word et fixture de références

- QA PostgreSQL #1246 : la CI de 4446306 a franchi la relation site, puis échoué sur l'unicité (organisation, fournisseur, référence externe). Chaque opération synthétique reçoit sa propre référence, le préfixe confidentiel reste testé. Aucune contrainte modifiée. Log : https://github.com/Bandsman942/dtsc-platform/actions/runs/47940154672/job/147051377028.
- Studio : export DOCX natif des titres Markdown simples et emphases gras/italique simples du brouillon enregistré, via paragraphes/runs Word. Les blocs clôturés ou non, les lignes avec code inline ou échappements restent littéraux ; pas de HTML, de relations externes ni de champs actifs. Pas de WYSIWYG, listes natives, styles imbriqués ni tables dans cette tranche. Tests d'assertion XML ajoutés, certification Office/navigateur et CI encore requises.

## Tranche 36 — socle tableur privé et export XLSX (candidat)

- CI ecd08dd : Quality, Migration et Delivery Governance PASS, 15/16 workflows réussis. Browser UX-06 reste en échec sur neuf tests (huit largeurs et navigation). https://github.com/Bandsman942/dtsc-platform/actions/runs/47941755632.
- Contrat workbook version 1 intégré à l'artefact versionné existant : 1–8 feuilles, 100 lignes et 26 colonnes maximum par feuille, 2 000 cellules maximum, texte/nombre/formule explicites, conservation des autres blocs. XLSX natif multifeuille, cellules texte inertes, références locales antérieures seulement, arithmétique simple et SUM/AVERAGE/MIN/MAX/IF bornés. Recalcul Office à l'ouverture, aucun résultat calculé côté DTSC ni garantie de précision financière Excel ; pas de lien externe, formule volatile ou cycle. Tests du contrat et de l'XML ajoutés. Aucun nouvel endpoint, aucun changement UI ni migration. Ce socle n'est pas encore raccordé au Studio : import, grille, édition, calcul interactif, chart, export via l'interface et certification Office restent à faire. CI nouvelle à certifier.

## Tranche 37 — exports Office et garde Action Engine

- DOCX : listes simples `- ` exportées en numérotation native Word (puces), relations internes uniquement, préservation littérale des blocs de code. PPTX : lignes de corps préfixées `- ` deviennent des puces natives, titres inchangés. Correction round-trip du workbook autonome. Assertions XML ajoutées ; aucune UI, pas de certification Office.
- Action Engine candidat : revérifier membre actif/utilisateur/organisation cliente active dans la transaction de création, en plus des autorisations module/IA existantes. Tests de révocation ajoutés, pas de garantie atomique des ACL globales ni enregistrement de l'adaptateur. Toujours sans route mutante ni confirmation UI activée. Pas de migration, pas de nouvelle capacité publique. CI à certifier.

## Tranche 38–39 — inventaire Console et consolidation des exports

- Console AI : projection des huit profils spécialisés dans le dataset de configuration déjà protégé, dérivée du registre canonique et des définitions profils. Distingue lecteurs enregistrés et codes non disponibles dans le registre, secteurs/admin, limites, coût inconnu et autorisation tenant obligatoire. Aucune télémétrie inventée, aucun accès client nouveau ; affichage Console à raccorder. QA de projection ajoutée.
- Bornes strictes des expressions et nombres workbook, ordre OOXML des propriétés de numérotation Word corrigé ; cas de test supplémentaires. Pas de changement UI/migration. Nouvelle CI et certification Office à exécuter.

## Correction UX-06, classeur Studio et profils Console

- Sur `31caeed`, [Quality gates](https://github.com/Bandsman942/dtsc-platform/actions/runs/47948584951) a validé la gouvernance, les migrations et Quality. Le job navigateur a validé les six tests ERP authentifiés et a échoué sur UX-06 aux huit largeurs et sur la navigation par section.
- Le hub ERP rend un nom localisé au bouton de thème, améliore le contraste des liens actifs et du libellé produit et donne une largeur stable au bouton de favori. Les deux variantes de toast laissent passer les clics hors de leur bouton de fermeture. Playwright vérifie un retour au module pendant l’affichage du toast, sa fermeture au clavier et la navigation depuis une section ERP ouverte. Les seuils d’accessibilité et de performance sont conservés.
- Le Studio affiche les feuilles et les cellules du classeur privé. Le brouillon accepte ajout de feuilles, lignes et colonnes, édition explicite de cellules texte, nombre et formule, et validation via le contrat versionné existant. XLSX exporte uniquement la version enregistrée. Le scénario Playwright vérifie deux feuilles à 320 px, une valeur numérique, une formule locale et un texte commençant par `=` conservé comme texte. L’import, le tri, les graphiques du classeur et le calcul interactif restent à livrer.
- La Console protégée affiche les huit profils du registre, leurs limitations, les outils de lecture répertoriés et les outils absents du registre. Les droits de chaque entreprise sont évalués à l’exécution. Le coût du profil reste inconnu.
- L’E2E navigateur du candidat doit repasser en CI. La recette propriétaire reste à exécuter après la clôture des sept lots.

## Dégagement de la navigation mobile à 320 px

Sur `263cebf`, [le job navigateur](https://github.com/Bandsman942/dtsc-platform/actions/runs/47956879831/job/147113561986) a validé Studio, Messenger, réponses enrichies et ERP authentifié. UX-06 a réussi neuf scénarios sur dix. À 320 px, le bouton flottant recouvre partiellement le lien Compte & assistance et réduit sa largeur cliquable à 15,5 px. Le shell mobile positionne désormais le hub au-dessus de la navigation privée, en tenant compte de la zone sûre. Playwright mesure l’espace entre les deux et conserve l’audit WCAG ainsi que le contrôle de navigation. Les preuves du nouveau commit restent à établir en CI.

## Recette Finance #574 sur les sections mobiles

Sur `cd45fb7`, UX-06 réussit les dix scénarios, dont les huit largeurs. La suite #574 bloque ensuite dans le parcours mobile de création budget/dépense. Dans le workspace courant, les actions se trouvent dans des sections plein écran fermées par défaut et la nature de la dépense utilise une valeur de référentiel. Le scénario ouvre et ferme les sections Budgets, Dépenses et Rapports, sélectionne `OPERATING` et conserve les mutations réelles, les assertions PostgreSQL et la génération durable du rapport. Un délai d’action borné signale directement les contrôles ou requêtes manquants. Sans ordonnanceur Vercel sur le runner, la recette déclenche le worker canonique uniquement sur le serveur et la base de test isolés, avec leur identifiant et leur secret de cron. Elle attend ensuite le snapshot réel. Preuve du parent [dans les logs du job navigateur](https://github.com/Bandsman942/dtsc-platform/actions/runs/47959535557/job/147123052314).

## Budget Finance sans méthode de prévision

La [recette sur `1978b5d`](https://github.com/Bandsman942/dtsc-platform/actions/runs/47962746389/job/147132767028) atteint la soumission de budget, puis reçoit une erreur parce que le formulaire envoie une chaîne vide pour la méthode de prévision facultative. La validation de création assimile cette valeur exacte à une omission. Les codes de méthodes restent contrôlés et la recette vérifie la création réelle en laissant le contrôle vide.

## Recette du registre des rapports Finance

Sur `e48ee6b`, la création du budget sans méthode de prévision et celle de la dépense fonctionnent et sont vérifiées sur PostgreSQL. La recette du snapshot cible désormais la section dont le nom accessible est exactement Rapports ou Reports. L’action de génération ainsi que les assertions sur le worker et le snapshot restent couvertes. [Exécution précédente](https://github.com/Bandsman942/dtsc-platform/actions/runs/47965026346/job/147139640620).

## Recette des créances, dettes et paiements Finance

Sur `c120fb2`, la gouvernance, les migrations et Quality réussissent. Le navigateur authentifié valide le Studio, l’ERP, UX-06 et Finance #574, y compris le rapport et son snapshot PostgreSQL. Finance #576 confirme le filtre serveur des créances échues, puis s’arrête sur l’ancien titre de l’écran. La recette utilise désormais les intitulés accessibles FR/EN des modules et ouvre les registres plein écran pour contrôler les lignes et les dossiers liés. Les assertions sur les réponses réelles, la file assignée, les montants en USD et les références restent en place. Nouvelle exécution requise sur la branche. [Exécution sur c120fb2](https://github.com/Bandsman942/dtsc-platform/actions/runs/48083370531/job/147542156017).

## Studio CSV et Radar sur demande

- Dans le Studio, importer un CSV UTF-8 ajoute une feuille au brouillon. Le classeur conserve ses autres feuilles, le document, les diapositives et les formulaires. Le lecteur accepte virgules ou points-virgules, champs entre guillemets et retours à la ligne. Les cellules importées restent du texte, y compris les zéros initiaux et les chaînes ressemblant à des formules. Les limites du classeur restent applicables. L’export CSV se fait par feuille à partir d’une version enregistrée. Les cellules contenant une formule ou un texte assimilable à une formule sont protégées lors de l’export. XLSX conserve les types natifs déjà pris en charge. L’import XLSX ajoute les feuilles au brouillon et vérifie la taille réellement décompressée avant lecture. Les cellules prises en charge conservent leur type, les liens deviennent du texte et les formules passent par la validation du classeur. Le tri et les graphiques restent à livrer.
- Dans IA Assistant Entreprise, ouvrir Paramètres puis Radar Entreprise. Un administrateur peut confirmer l’activation ou la désactivation. Les lecteurs autorisés déclenchent manuellement une des cinq vérifications. Les résultats affichent l’heure de lecture, le périmètre, le nombre de résultats et les montants par devise lorsqu’ils sont disponibles. Le service réévalue les droits et le consentement à chaque vérification.
- La recette Studio authentifiée vérifie les imports et exports CSV et XLSX de la version enregistrée à 320 px, puis le refus hors entreprise, l’annulation, l’activation, la lecture autorisée et la révocation du Radar. Les preuves du candidat doivent être établies en CI. La recette propriétaire reste requise.

### Parcours de recette Studio et Radar

| Parcours sur données de recette | Résultat attendu |
| --- | --- |
| Studio à 320 px | Importer un CSV puis un XLSX multifeuille, contrôler les valeurs, la formule locale et le texte à zéros initiaux. Fermer et rouvrir après enregistrement, puis télécharger le CSV de la feuille et le XLSX de la version. Les autres objets du document restent disponibles. |
| Radar Entreprise | Dans Paramètres, contrôler l’état initial. Annuler l’activation, puis l’activer et vérifier une tâche en retard autorisée. Désactiver et vérifier le refus d’une nouvelle lecture. |
| Périmètre | Vérifier le refus des requêtes depuis une session hors entreprise et conserver un contrôle de non-régression sur la recette ERP authentifiée. |

Ces scénarios couvrent les changements de cette tranche. La recette finale porte sur les sept lots de #1246 et la validation du propriétaire.

### Reçu d’exécution IA

Après la persistance du reçu canonique, une erreur de projection dans l’historique de conversation est journalisée avec l’identifiant d’exécution. Le rejeu réutilise la preuve déjà enregistrée. La fixture PostgreSQL exerce une écriture confirmée, une projection indisponible et le rejeu sans nouvelle tâche. La certification de la transaction entre l’effet métier et le reçu ainsi que l’activation des adaptateurs ERP restent à terminer.

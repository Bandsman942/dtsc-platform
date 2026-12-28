import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(process.env.CI === "true" && ["localhost", "127.0.0.1"].includes(url.hostname)
  && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "Requires disposable CI PostgreSQL");
const prisma = new PrismaClient();
const load = workflowTestLoader({ "@/lib/prisma": { prisma } });
const { adoptDraftChartTemplate } = load("@/lib/enterprise/accounting/chart-template-application-service");
const { activateAccountingChart } = load("@/lib/enterprise/accounting/chart-lifecycle-service");
const { getRegulatoryStatementSupport } = load("@/lib/enterprise/accounting/regulatory-statements-service");
const { assertFinanceReady } = load("@/lib/enterprise/accounting/configuration-service");
const { createSycebnlQualifiedJournalDraft, transitionJournalEntry } = load("@/lib/enterprise/accounting/journal-service");
const { reverseJournalEntryTx } = load("@/lib/enterprise/accounting/reversal-service");
const { sycebnlQualifiedPostingSchema } = load("@/lib/enterprise/accounting/sycebnl-qualified-posting");
const { getChartTemplate } = load("@/lib/enterprise/accounting/chart-template-registry");

const organizationId = "qa-sycebnl-" + randomUUID();
const foreignId = organizationId + "-foreign";
const reference = "OHADA_SYCEBNL@1.0.0";
const date = "2026-12-14";
const interval = { startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") };
const errorCode = code => error => error?.code === code;
const userIds = [];
const evidence = [];

try {
  for (const role of ["prepare", "review", "reverse"]) {
    const actor = await prisma.user.create({
      data: { name: role, email: role + "-" + organizationId + "@example.test", passwordHash: "disabled-fixture" },
    });
    userIds.push(actor.id);
  }
  const [actor, reviewer, reverser] = userIds;
  const createdByUserId = actor;
  for (const [id, country] of [[organizationId, "République démocratique du Congo"], [foreignId, "CG"]]) {
    await prisma.organization.create({
      data: { id, country, name: id, sectorCode: "NGO_ASBL", organizationType: "CLIENT", status: "ACTIVE" },
    });
  }
  const chartData = { code: "SYC", nameFr: "Plan SYCEBNL", nameEn: "SYCEBNL chart", createdByUserId };
  const draft = await prisma.enterpriseChartOfAccounts.create({ data: { organizationId, ...chartData } });
  const foreign = await prisma.enterpriseChartOfAccounts.create({ data: { organizationId: foreignId, ...chartData } });
  await assert.rejects(adoptDraftChartTemplate(foreignId, actor, foreign.id, reference), errorCode("SYCEBNL_RDC_JURISDICTION_REQUIRED"));
  const imported = await adoptDraftChartTemplate(organizationId, actor, draft.id, reference);
  assert.equal(imported.status, "DRAFT");
  assert.equal(imported.templateCode, reference);
  const accounts = await prisma.enterpriseLedgerAccount.findMany({ where: { organizationId, chartId: draft.id } });
  assert.equal(accounts.length, getChartTemplate(reference).accounts.length);
  assert.ok(accounts.every(row => !row.code.startsWith("9")));

  await prisma.enterpriseFinanceConfiguration.create({ data: { organizationId, functionalCurrencyCode: "CDF", createdByUserId } });
  const year = await prisma.enterpriseFiscalYear.create({
    data: { organizationId, code: "2026", status: "OPEN", createdByUserId, ...interval },
  });
  const period = await prisma.enterpriseFiscalPeriod.create({
    data: { organizationId, fiscalYearId: year.id, code: "2026", createdByUserId, ...interval },
  });
  const chart = await activateAccountingChart(organizationId, draft.id, actor, imported.revision);
  assert.equal(chart.status, "ACTIVE");
  assert.equal((await getRegulatoryStatementSupport(organizationId)).supported, false);
  await assert.rejects(prisma.$transaction(tx => assertFinanceReady(tx, organizationId)), errorCode("FINANCE_CONFIGURATION_NOT_READY"));

  const makeParty = code => prisma.enterpriseBusinessParty.create({
    data: { organizationId, code, legalName: code, normalizedName: code.toLowerCase(), partyType: "ORGANIZATION", createdByUserId },
  });
  const supplier = await makeParty("SUPP");
  const other = await makeParty("OTHER");
  const unit = await prisma.enterpriseUnitOfMeasure.create({ data: { organizationId, code: "UNIT", name: "Unité" } });
  const item = await prisma.enterpriseCatalogItem.create({
    data: { organizationId, code: "ITEM", name: "Marchandise", normalizedName: "marchandise", itemType: "PRODUCT", unitOfMeasureId: unit.id, createdByUserId },
  });
  const inventory = await prisma.enterpriseInventoryItem.create({ data: { organizationId, catalogItemId: item.id, createdByUserId } });
  const asset = await prisma.enterpriseAsset.create({ data: { organizationId, code: "ASSET", name: "Bureau", status: "ACTIVE", createdByUserId } });
  const software = await prisma.enterpriseAsset.create({ data: { organizationId, code: "SOFT", name: "Logiciel", status: "ACTIVE", createdByUserId } });
  const cash = await prisma.enterpriseFinancialAccount.create({
    data: { organizationId, accountType: "CASH", code: "CASH", name: "Caisse", currencyCode: "CDF", ledgerAccountId: accounts.find(row => row.code === "571").id },
  });

  const payload = (kind, basis, doc, fields = {}) => ({
    kind, basis, reference: doc, description: "Justificatif de test " + doc, fiscalPeriodId: period.id, accountingDate: date,
    currencyCode: "CDF", amount: "125.125001", ...fields,
  });
  const draftCase = input => createSycebnlQualifiedJournalDraft(organizationId, actor, sycebnlQualifiedPostingSchema.parse(input));
  const act = (entry, action, user) => transitionJournalEntry(organizationId, entry.id, user, { action, revision: entry.revision });
  const read = id => prisma.enterpriseJournalEntry.findUniqueOrThrow({
    where: { id }, include: { lines: { include: { ledgerAccount: true } } },
  });
  function accountingLines(entry) {
    return entry.lines.map(line => [line.ledgerAccount.code, line.debit.gt(0) ? "D" : "C", line.transactionCurrencyCode,
      line.debit.plus(line.credit).toFixed(6)]).sort((a, b) => a[0].localeCompare(b[0]));
  }
  async function expectPosted(input, expected) {
    const entry = await draftCase(input);
    assert.equal(entry.status, "DRAFT");
    const submitted = await act(entry, "SUBMIT", actor);
    await assert.rejects(act(submitted, "APPROVE", actor), errorCode("JOURNAL_ENTRY_SELF_APPROVAL_FORBIDDEN"));
    const approved = await act(submitted, "APPROVE", reviewer);
    await act(approved, "POST", reviewer);
    const posted = await read(entry.id);
    const actual = accountingLines(posted);
    assert.equal(posted.status, "POSTED");
    assert.equal(posted.reference, input.reference);
    assert.equal(posted.approvedByUserId, reviewer);
    assert.equal(posted.functionalCurrencyCode, "CDF");
    assert.ok(posted.totalDebit.eq(posted.totalCredit));
    assert.ok(posted.lines.every(line => line.analyticReference === input.basis));
    assert.deepEqual(actual, expected.map(([code, side]) => [code, side, "CDF", "125.125001"]).sort((a, b) => a[0].localeCompare(b[0])));
    evidence.push({ kind: input.kind, reference: input.reference, lines: actual });
    return posted;
  }

  const sold = payload("COST_OF_SALES", "SOLD_MERCHANDISE", "SALE-01", { inventoryItemId: inventory.id });
  assert.equal(sycebnlQualifiedPostingSchema.safeParse({ ...sold, basis: "DONATION" }).success, false);
  const sale = await expectPosted(sold, [["6032", "D"], ["321", "C"]]);
  await assert.rejects(draftCase(sold), errorCode("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED"));
  const inverse = await prisma.$transaction(tx => reverseJournalEntryTx(tx, organizationId, sale.id, reverser, {
    reason: "Retour documenté à son coût d'origine", accountingDate: new Date(date),
  }));
  assert.deepEqual(accountingLines(await read(inverse.id)), [["321", "D", "CDF", "125.125001"], ["6032", "C", "CDF", "125.125001"]]);

  const receipt = await expectPosted(payload("GOODS_RECEIVED_CLEARING", "DOMESTIC_RECEIPT_WITHOUT_VAT_OR_INVOICE", "RECEIPT-01", {
    businessPartyId: supplier.id, inventoryItemId: inventory.id,
  }), [["6021", "D"], ["4081", "C"], ["321", "D"], ["6032", "C"]]);
  const bill = payload("GOODS_RECEIVED_INVOICED", "FULL_MATCH_WITHOUT_VAT", "INVOICE-01", { originalEntryId: receipt.id, businessPartyId: supplier.id });
  for (const variant of [{ businessPartyId: other.id }, { amount: "125.00" }, { originalEntryId: sale.id }]) {
    await assert.rejects(draftCase({ ...bill, ...variant }), errorCode("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH"));
  }
  await assert.rejects(draftCase({ ...bill, currencyCode: "USD" }), errorCode("SYCEBNL_QUALIFIED_CURRENCY_REQUIRED"));
  const invoice = await expectPosted(bill, [["4081", "D"], ["4011", "C"]]);
  assert.equal(invoice.sourceEntityId, receipt.id);
  await assert.rejects(draftCase({ ...bill, reference: "INVOICE-DUP" }), errorCode("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED"));

  const capital = payload("ASSET_CLEARING", "PURCHASE_NOT_YET_CAPITALIZED", "ASSET-01", {
    assetId: asset.id, businessPartyId: supplier.id, accountCode: "2441",
  });
  await expectPosted(capital, [["2441", "D"], ["4812", "C"]]);
  await expectPosted({ ...capital, assetId: software.id, accountCode: "2131", reference: "SOFTWARE-01" }, [["2131", "D"], ["4811", "C"]]);
  await assert.rejects(draftCase({ ...capital, reference: "ASSET-INVOICE-01" }), errorCode("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED"));

  for (const [creditorType, debtCode] of [["SUPPLIER", "4011"], ["EMPLOYEE", "4286"], ["OTHER", "4712"]]) {
    const charge = await expectPosted(payload("EXPENSE_CLEARING", "IDENTIFIED_DEBT_NOT_YET_RECORDED", "CHARGE-" + creditorType, {
      businessPartyId: other.id, creditorType, accountCode: "6281",
    }), [["6281", "D"], [debtCode, "C"]]);
    const settlement = await expectPosted(payload("EXPENSE_SETTLEMENT", "FULL_PAYMENT", "PAY-" + creditorType, {
      originalEntryId: charge.id, businessPartyId: other.id, financialAccountId: cash.id,
    }), [[debtCode, "D"], ["571", "C"]]);
    assert.equal(settlement.sourceEntityId, charge.id);
    await assert.rejects(prisma.$transaction(tx => reverseJournalEntryTx(tx, organizationId, charge.id, reverser, {
      reason: "Tentative avant annulation du règlement", accountingDate: new Date(date),
    })), errorCode("SYCEBNL_QUALIFIED_DEPENDENT_ENTRY_EXISTS"));
  }

  const fractionalCharge=await expectPosted(payload("EXPENSE_CLEARING","IDENTIFIED_DEBT_NOT_YET_RECORDED","CHARGE-FRACTIONAL",{businessPartyId:supplier.id,creditorType:"SUPPLIER",accountCode:"6281"}),[["6281","D"],["4011","C"]]);
  const fractional=payload("EXPENSE_SETTLEMENT","PARTIAL_PAYMENT","PART-01",{originalEntryId:fractionalCharge.id,businessPartyId:supplier.id,financialAccountId:cash.id,amount:"50.000001"});
  const first=await draftCase(fractional);
  await assert.rejects(draftCase(fractional),errorCode("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED"));
  await assert.rejects(draftCase({...fractional,reference:"OVER",amount:"80"}),errorCode("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH"));
  await assert.rejects(draftCase({...fractional,reference:"FULL",basis:"FULL_PAYMENT",amount:"125.125001"}),errorCode("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH"));
  const remainder=await draftCase({...fractional,reference:"PART-02",amount:"75.125000"});
  await assert.rejects(draftCase({...fractional,reference:"OVER-2",amount:"0.000001"}),errorCode("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH"));
  for(const [entry,amount] of [[first,"50.000001"],[remainder,"75.125000"]]){
    const submitted=await act(entry,"SUBMIT",actor),approved=await act(submitted,"APPROVE",reviewer);
    await act(approved,"POST",reviewer);
    const posted=await read(entry.id);
    assert.deepEqual(accountingLines(posted),[["4011","D","CDF",amount],["571","C","CDF",amount]]);
  }
  await assert.rejects(draftCase({...fractional,reference:"OVER-3",amount:"1"}),errorCode("SYCEBNL_QUALIFIED_ORIGINAL_MISMATCH"));
  const shortage = payload("CASH_VARIANCE_EXPENSE", "FINAL_NON_RECOVERABLE_SHORTAGE", "CASH-01", { financialAccountId: cash.id });
  const surplus = payload("CASH_VARIANCE_INCOME", "FINAL_SURPLUS_BELONGING_TO_ENTITY", "CASH-02", { financialAccountId: cash.id });
  for (const basis of ["UNDER_INVESTIGATION", "RECORDING_ERROR", "RECOVERABLE", "UNIDENTIFIED_RECEIPT", "OWED_TO_THIRD_PARTY"]) {
    assert.equal(sycebnlQualifiedPostingSchema.safeParse({ ...shortage, basis }).success, false);
    assert.equal(sycebnlQualifiedPostingSchema.safeParse({ ...surplus, basis }).success, false);
  }
  assert.equal(sycebnlQualifiedPostingSchema.safeParse({ ...shortage, accountingDate: "2026-02-31" }).success, false);
  await assert.rejects(draftCase({ ...shortage, financialAccountId: foreign.id }), errorCode("SYCEBNL_QUALIFIED_FINANCIAL_ACCOUNT_INVALID"));
  await expectPosted(shortage, [["658", "D"], ["571", "C"]]);
  await expectPosted(surplus, [["571", "D"], ["7588", "C"]]);
  await assert.rejects(draftCase({ ...surplus, reference: shortage.reference }), errorCode("SYCEBNL_QUALIFIED_DOCUMENT_ALREADY_RECORDED"));
  console.log(JSON.stringify({ template: reference, result: "PASS", evidence }, null, 2));
} finally {
  const where = { organizationId: { in: [organizationId, foreignId] } };
  try {
    await prisma.enterpriseJournalReversal.deleteMany({ where });
    await prisma.enterpriseJournalEntry.deleteMany({ where });
    await prisma.enterpriseFinancialAccount.deleteMany({ where });
    await prisma.enterpriseAccountMapping.deleteMany({ where });
    await prisma.enterpriseLedgerAccount.deleteMany({ where });
    await prisma.enterpriseJournal.deleteMany({ where });
    await prisma.enterpriseChartOfAccounts.deleteMany({ where });
    await prisma.enterpriseFiscalPeriod.deleteMany({ where });
    await prisma.enterpriseFiscalYear.deleteMany({ where });
    await prisma.enterpriseFinanceConfiguration.deleteMany({ where });
    await prisma.enterpriseInventoryItem.deleteMany({ where });
    await prisma.enterpriseCatalogItem.deleteMany({ where });
    await prisma.enterpriseUnitOfMeasure.deleteMany({ where });
    await prisma.enterpriseAsset.deleteMany({ where });
    await prisma.enterpriseBusinessParty.deleteMany({ where });
    await prisma.enterpriseDomainEvent.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: [organizationId, foreignId] } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  } finally {
    await prisma.$disconnect();
  }
}

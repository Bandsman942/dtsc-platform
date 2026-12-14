// Article 6, Journal officiel OHADA du 22 février 2023, p.17.
// Diagnostic only. No automatic selection of an accounting regime or currency conversion.
export const SYCEBNL_SMT_RESOURCE_CATEGORIES = [
 "GRANTS", "MEMBERSHIP_AND_OTHER_INCOME", "DONATIONS_AND_LEGACIES",
 "DEVELOPMENT_PROJECT_RESOURCES", "OTHER_RESOURCES",
] as const;
type Category = typeof SYCEBNL_SMT_RESOURCE_CATEGORIES[number];
type Resources = Readonly<Record<Category, string>>;
type Period = { fiscalYear: number; resourcesCfaEquivalent: Resources };
type AssessmentInput = {
 current: Period;
 previous: Period | null;
 // Caller must document the local-currency equivalent before providing converted amounts.
 currencyEvidenceConfirmed: boolean;
 normalSystemOption: boolean;
};
const LIMIT = BigInt("3000000000"); // centimes of CFA, 30 million CFA
function parseAmount(amount: unknown): bigint | null {
 if (typeof amount !== "string" || !/^(0|[1-9][0-9]{0,17})(\.[0-9]{1,2})?$/.test(amount)) return null;
 const [whole, fraction = ""] = amount.split(".");
 return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2,"0"));
}
function readPeriod(period: Period) {
 if (!Number.isSafeInteger(period.fiscalYear) || period.fiscalYear < 1 || period.fiscalYear > 9999) return null;
 const amounts = SYCEBNL_SMT_RESOURCE_CATEGORIES.map(key => parseAmount(period.resourcesCfaEquivalent?.[key]));
 if (amounts.some(amount => amount === null)) return null;
 return amounts as bigint[];
}
export function assessSycebnlSmt(input: AssessmentInput) {
 const evidence = {article:6, pdfPage:17, thresholdCfa:"30000000", advisoryOnly:true as const, activationAllowed:false as const};
 if (!input.currencyEvidenceConfirmed) return {...evidence,status:"REVIEW_REQUIRED" as const,reason:"CURRENCY_EVIDENCE_REQUIRED" as const};
 const current = readPeriod(input.current);
 const previous = input.previous ? readPeriod(input.previous) : null;
 if (!current || (input.previous && (!previous || input.previous.fiscalYear !== input.current.fiscalYear - 1))) {
  return {...evidence,status:"REVIEW_REQUIRED" as const,reason:"INVALID_OR_NONCONSECUTIVE_PERIOD" as const};
 }
 if (input.normalSystemOption) return {...evidence,status:"NORMAL_SYSTEM_OPTION" as const,reason:"ENTITY_OPTION" as const};
 const exceededCategories = SYCEBNL_SMT_RESOURCE_CATEGORIES.filter((_,i) => current[i] > LIMIT);
 if (exceededCategories.length) return {...evidence,status:"NORMAL_SYSTEM_INDICATED" as const,reason:"ANNUAL_CATEGORY_THRESHOLD" as const,exceededCategories};
 if (!previous) return {...evidence,status:"REVIEW_REQUIRED" as const,reason:"PREVIOUS_PERIOD_REQUIRED" as const};
 const cumulative = [...current,...previous].reduce((sum, amount) => sum + amount, BigInt(0));
 if (cumulative > LIMIT) return {...evidence,status:"NORMAL_SYSTEM_INDICATED" as const,reason:"TWO_PERIOD_CUMULATIVE_THRESHOLD" as const};
 return {...evidence,status:"SMT_ELIGIBILITY_INDICATED" as const,reason:"THRESHOLDS_NOT_EXCEEDED" as const};
}

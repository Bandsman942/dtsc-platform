import { contractDeadline, CONTRACT_RENEWAL_WINDOW_DAYS } from "@/lib/enterprise/crm-sales/deadlines";

/** How long before its last day an employment contract asks for a decision. The list of the server and the badge of the screen share it. */
export const EMPLOYMENT_CONTRACT_END_WINDOW_DAYS = CONTRACT_RENEWAL_WINDOW_DAYS;
export const employmentContractDeadline = contractDeadline;

/** The statuses an employment contract can take. A refused contract goes back to its author as a draft. */
export const EMPLOYMENT_CONTRACT_LIFE = ["DRAFT", "PENDING_APPROVAL", "ACTIVE", "ENDED"] as const;

/**
 * What a person is to the company, as opposed to the kind of contract that was signed. Approving a contract used to
 * write the second in the place of the first (#1416): a value of the other list is read back as what it means.
 */
export function employmentRelationFor(contractType: string | null | undefined, current?: string | null) {
  if (contractType === "CONSULTING" || contractType === "CONTRACTOR") return "CONTRACTOR";
  if (contractType === "INTERNSHIP" || contractType === "INTERN") return "INTERN";
  return current === "TEMPORARY" || contractType === "TEMPORARY" ? "TEMPORARY" : "EMPLOYEE";
}

/** A last day is a calendar day, kept at midnight UTC. It is compared with the day of the company, not of the server. */
export function lastDayIsReached(lastDay: Date, companyToday: string) {
  return lastDay.getTime() < Date.parse(`${companyToday}T00:00:00.000Z`) + 24 * 60 * 60 * 1000;
}

/**
 * The contract that was in force during a period, for its payroll. An ended contract still pays the period it was
 * worked in: the month of a departure, or the one before a new contract starts.
 */
export function contractInForce(period: { periodStart: Date; periodEnd: Date }) {
  return {
    archivedAt: null,
    startDate: { lte: period.periodEnd },
    AND: [
      { OR: [{ endDate: null }, { endDate: { gte: period.periodStart } }] },
      { OR: [{ status: "ACTIVE" }, { status: "ENDED", endedAt: { gte: period.periodStart } }] },
    ],
  };
}

/** To decide on: an active contract that ends within the window, or whose last day is over. */
export function contractEnding(now = new Date()) {
  return { status: "ACTIVE", endDate: { lte: new Date(now.getTime() + EMPLOYMENT_CONTRACT_END_WINDOW_DAYS * 24 * 60 * 60 * 1000) } };
}

/** People a payroll can hold: those who work here, and those who left during its period. */
export function paidDuring(periodStart: Date) {
  return { archivedAt: null, OR: [{ employmentStatus: "ACTIVE" }, { employmentStatus: "TERMINATED", terminationDate: { gte: periodStart } }] };
}

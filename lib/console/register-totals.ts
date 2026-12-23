// Pure contract shared by the server aggregation and the register header.
export type RegisterCount = { total: number; active: number; attention: number };
export type StatusCount = { status: string; count: number };

/** Amounts are already grouped by currency and formatted by the server. */
export type RegisterFinance = {
  receipts: string; accounts: string; inflows: string; outflows: string; capital: string;
  budgets: string; spent: string; remaining: string; payrollPaid: string; unresolvedAccounts: number;
};

export type RegisterTotals = {
  registers: Record<string, RegisterCount>;
  taskExecution: number | null;
  finance: RegisterFinance | null;
};

const closedStatus = /ARCHIVED|CANCELED|CANCELLED|CLOSED|COMPLETED|RESOLVED|DELIVERED|RECEIVED|SIGNED|PAID|VALIDATED|APPROVED|TERMINATED|DONE/i;
const attentionStatus = /BLOCKED|LATE|OVERDUE|CRITICAL|URGENT|LOW_STOCK|OUT_OF_STOCK|MISSING|EXPIRED|REJECTED|TO_CORRECT|WAITING|PENDING|SUBMITTED|OPEN|ESCALATED|INSUFFICIENT/i;

export function summarizeRegister(rows: StatusCount[]): RegisterCount {
  return rows.reduce((sum, row) => ({
    total: sum.total + row.count,
    active: sum.active + (closedStatus.test(row.status) ? 0 : row.count),
    attention: sum.attention + (attentionStatus.test(row.status) ? row.count : 0),
  }), { total: 0, active: 0, attention: 0 });
}

/** Null means there is no task register or no task yet, which differs from 0 %. */
export function taskExecution(rows?: StatusCount[]) {
  const total = rows?.reduce((sum, row) => sum + row.count, 0) || 0;
  if (!rows || !total) return null;
  const done = rows.filter(row => row.status === "COMPLETED" || row.status === "VALIDATED").reduce((sum, row) => sum + row.count, 0);
  return Math.round((done / total) * 100);
}

export function sumRegisters(registers: Record<string, RegisterCount>, ids: string[]): RegisterCount {
  return ids.reduce((sum, id) => {
    const row = registers[id];
    return row ? { total: sum.total + row.total, active: sum.active + row.active, attention: sum.attention + row.attention } : sum;
  }, { total: 0, active: 0, attention: 0 });
}

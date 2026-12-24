import { RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";

export const dashboardPeriods = ["today", "yesterday", "week", "month", "quarter", "year", "date", "custom"] as const;
export type DashboardPeriod = (typeof dashboardPeriods)[number];

export const dashboardZones = ["actions", "performance", "applications", "agenda", "account"] as const;
export type DashboardZone = (typeof dashboardZones)[number];

export const dashboardWidgets = {
  tasks: { code: "TASKS_OPERATIONS", domain: "operations", order: 10, period: true },
  approvals: { code: "VALIDATIONS", domain: "operations", order: 11, period: false },
  requests: { code: "INTERNAL_REQUESTS", domain: "operations", order: 12, period: true },
  meetings: { code: "MEETINGS", domain: "collaboration", order: 13, period: true },
  workflows: { code: "WORKFLOWS", domain: "operations", order: 14, period: true },
  finance: { code: "FINANCE_OVERVIEW", domain: "finance", order: 20, period: false },
  income: { code: "FINANCE_STATEMENTS", domain: "finance", order: 21, period: true },
  receivables: { code: "FINANCE_RECEIVABLES", domain: "finance", order: 22, period: false },
  payables: { code: "FINANCE_PAYABLES", domain: "finance", order: 23, period: false },
  payments: { code: "FINANCE_PAYMENTS", domain: "finance", order: 24, period: false },
  treasury: { code: "FINANCE_TREASURY", domain: "finance", order: 25, period: false },
  budgets: { code: "FINANCE_BUDGETS", domain: "finance", order: 26, period: true },
  cashFlows: { code: "FINANCE_TREASURY", domain: "finance", order: 27, period: true },
  retailLedger: { code: "FINANCE_STATEMENTS", domain: "finance", order: 28, period: true },
  reconciliations: { code: "FINANCE_RECONCILIATION", domain: "finance", order: 29, period: true },
  financialClose: { code: "FINANCE_CLOSE", domain: "finance", order: 30, period: true },
  workforce: { code: "HUMAN_RESOURCES", domain: "people", order: 30, period: false },
  timesheets: { code: "TIME_ATTENDANCE", domain: "people", order: 31, period: true },
  payroll: { code: "PAYROLL_OPERATIONS", domain: "people", order: 32, period: true },
  attendance: { code: "TIME_ATTENDANCE", domain: "people", order: 33, period: true },
  leave: { code: "TIME_ATTENDANCE", domain: "people", order: 34, period: true },
  employmentContracts: { code: "HUMAN_RESOURCES", domain: "people", order: 35, period: true },
  pipeline: { code: "CRM_PIPELINE", domain: "commerce", order: 35, period: false },
  salesOrders: { code: "SALES_QUOTES_ORDERS", domain: "commerce", order: 36, period: true },
  procurement: { code: "SUPPLIERS_PURCHASES", domain: "commerce", order: 37, period: true },
  customers: { code: "CRM_CUSTOMERS", domain: "commerce", order: 38, period: false },
  salesQuotes: { code: "SALES_QUOTES_ORDERS", domain: "commerce", order: 39, period: true },
  businessContracts: { code: "CONTRACTS", domain: "commerce", order: 41, period: true },
  suppliers: { code: "SUPPLIERS_PURCHASES", domain: "commerce", order: 42, period: false },
  reports: { code: "REPORTS", domain: "operations", order: 55, period: true },
  stock: { code: "INVENTORY_LOGISTICS", domain: "stock", order: 40, period: false },
  stockMovements: { code: "INVENTORY_LOGISTICS", domain: "stock", order: 43, period: true },
  projects: { code: "PROJECTS_SERVICES", domain: "projects", order: 50, period: false },
  maintenance: { code: "ASSETS_MAINTENANCE", domain: "projects", order: 51, period: true },
  deliverables: { code: "TIME_DELIVERABLES", domain: "projects", order: 52, period: true },
  assets: { code: "ASSETS_MAINTENANCE", domain: "projects", order: 53, period: false },
  pos: { code: "RETAIL_POS", domain: "commerce", order: 1, period: true },
  mobileMoney: { code: "MOBILE_MONEY_AGENCY", domain: "finance", order: 2, period: true },
  telco: { code: "TELCO_TOPUPS", domain: "commerce", order: 3, period: true },
  shopClose: { code: "RETAIL_DAILY_CLOSE", domain: "commerce", order: 4, period: true },
  appointments: { code: "APPOINTMENTS", domain: "health", order: 1, period: true },
  clinical: { code: "CONSULTATIONS", domain: "health", order: 2, period: true },
  patients: { code: "PATIENTS", domain: "health", order: 3, period: false },
  laboratory: { code: "LABORATORY", domain: "health", order: 4, period: true },
  medicalBilling: { code: "MEDICAL_BILLING", domain: "health", order: 5, period: true },
  insurance: { code: "INSURANCE_COVERAGE", domain: "health", order: 6, period: true },
  healthQuality: { code: "QUALITY_INCIDENTS", domain: "health", order: 7, period: false },
  hospitalDispensing: { code: "INTERNAL_PHARMACY", domain: "health", order: 8, period: true },
  pharmacy: { code: "BATCH_EXPIRY", domain: "health", order: 2, period: false },
  dispensing: { code: "SALES_DISPENSATION", domain: "health", order: 3, period: true },
  pharmacyStock: { code: "STOCK_INVENTORY", domain: "stock", order: 4, period: false },
  prescriptions: { code: "PRESCRIPTIONS", domain: "health", order: 5, period: true },
  pharmacyQuality: { code: "QUALITY_PHARMACOVIGILANCE", domain: "health", order: 6, period: false },
  pharmacyReplenishment: { code: "SUPPLIERS_ORDERS", domain: "stock", order: 7, period: false },
  pharmacyReceipts: { code: "CASH_INVOICES_PAYMENTS", domain: "finance", order: 8, period: true },
  production: { code: "PRODUCTION_ORDERS", domain: "stock", order: 1, period: true },
  quality: { code: "QUALITY_CONTROL", domain: "stock", order: 2, period: true },
  workCenters: { code: "WORK_CENTERS", domain: "stock", order: 3, period: false },
  productionScrap: { code: "SCRAP_WASTE", domain: "stock", order: 4, period: true },
  materialsPlanning: { code: "MATERIAL_REQUIREMENTS", domain: "stock", order: 5, period: false },
  billOfMaterials: { code: "BILL_OF_MATERIALS", domain: "stock", order: 6, period: false },
  tailoring: { code: "TAILORING_GARMENT_TRACKING", domain: "stock", order: 2, period: true },
  fittings: { code: "TAILORING_FITTINGS", domain: "stock", order: 3, period: true },
  cutting: { code: "TAILORING_CUTTING_PLANS", domain: "stock", order: 4, period: false },
  alterations: { code: "TAILORING_ALTERATIONS", domain: "stock", order: 5, period: false },
  finishing: { code: "TAILORING_FINISHING", domain: "stock", order: 6, period: false },
  measurements: { code: "TAILORING_MEASUREMENTS", domain: "stock", order: 7, period: false },
  patterns: { code: "TAILORING_STYLES_PATTERNS", domain: "stock", order: 8, period: false },
  fabrics: { code: "TAILORING_MATERIAL_PROFILES", domain: "stock", order: 9, period: false },
  gaming: { code: "GAMING_DASHBOARD", domain: "commerce", order: 1, period: false },
  gamingBookings: { code: "GAMING_BOOKINGS", domain: "commerce", order: 2, period: true },
  gamingSessions: { code: "GAMING_SESSIONS", domain: "commerce", order: 3, period: true },
  gamingPackages: { code: "GAMING_PRICING_PACKAGES", domain: "commerce", order: 4, period: false },
  gamingClose: { code: "GAMING_DAILY_CLOSE", domain: "finance", order: 5, period: true },
  education: { code: "ADMISSIONS", domain: "people", order: 1, period: true },
  students: { code: "STUDENTS", domain: "people", order: 2, period: false },
  guardians: { code: "GUARDIANS", domain: "people", order: 3, period: false },
  academicCalendar: { code: "ACADEMIC_CALENDAR", domain: "collaboration", order: 4, period: true },
  academicStructure: { code: "ACADEMIC_STRUCTURE", domain: "people", order: 5, period: false },
} as const;

export type DashboardWidgetId = keyof typeof dashboardWidgets;
export type DashboardDomain = (typeof dashboardWidgets)[DashboardWidgetId]["domain"];
export const dashboardWidgetIds = Object.keys(dashboardWidgets) as DashboardWidgetId[];
export const organizationWideRetailWidgets = new Set<DashboardWidgetId>([
  "finance", "income", "receivables", "payables", "payments", "budgets", "retailLedger", "financialClose",
  "pipeline", "customers", "salesOrders", "salesQuotes", "businessContracts",
]);
const tailoringWidgets = new Set<DashboardWidgetId>(["tailoring", "fittings", "cutting", "alterations", "finishing", "measurements", "patterns", "fabrics"]);
const gamingWidgets = new Set<DashboardWidgetId>(["gaming", "gamingBookings", "gamingSessions", "gamingClose", "gamingPackages"]);
export const dashboardModuleDependencies: Partial<Record<DashboardWidgetId, readonly string[]>> = {
  retailLedger: ["FINANCE_ACCOUNTING"],
  gamingClose: ["FINANCE_PAYMENTS", "FINANCE_TREASURY", "FINANCE_CASH"],
};

export function dashboardWidgetPriority(id: DashboardWidgetId, positionCode?: string | null, role?: string | null) {
  const position = positionCode ?? "";
  const domain = dashboardWidgets[id].domain;
  if (/FINANC|COMPTAB|ACCOUNT|HR_CFO/.test(position)) return Number(domain === "finance");
  if (/HR|HUMAN_RESOURCES|PERSONNEL/.test(position)) return Number(domain === "people");
  if (/LAB_TECHNICIAN|LAB_MANAGER/.test(position)) return Number(id === "laboratory");
  if (/PHARMACIST/.test(position)) return Number(
    id === "hospitalDispensing" || id === "dispensing" || id === "pharmacy" || id === "prescriptions" || id === "pharmacyStock",
  );
  if (/DOCTOR|NURSE|MEDICAL_DIRECTOR/.test(position)) return Number(id === "clinical" || id === "appointments" || id === "patients");
  if (/RECEPTION/.test(position)) return Number(id === "appointments" || id === "education");
  if (/COO|OPERATION/.test(position) || role === "MEMBER") {
    return Number(domain === "operations" || id === "meetings");
  }
  return 0;
}

export type DashboardWidget = {
  id: DashboardWidgetId;
  href: string;
};

export type DashboardApplication = {
  code: string;
  href: string;
  label: string;
  navigationGroupLabel: string;
};

export type DashboardPreferences = {
  version: 1;
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
  wide: DashboardWidgetId[];
  zones: DashboardZone[];
  favorites: string[];
  density: "comfortable" | "compact";
  period: DashboardPeriod;
  site?: string;
  warehouse?: string;
  department?: string;
};

export const defaultDashboardPreferences: DashboardPreferences = {
  version: 1,
  order: [],
  hidden: [],
  wide: [],
  zones: [...dashboardZones],
  favorites: [],
  density: "comfortable",
  period: "today",
};

export function dashboardDefaultsForScope(scope: string): DashboardPreferences {
  return scope === "community"
    ? { ...defaultDashboardPreferences, zones: ["agenda", "applications", "actions", "performance", "account"] }
    : defaultDashboardPreferences;
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

export function reconcileDashboardPreferences(
  preferences: DashboardPreferences,
  widgetIds: DashboardWidgetId[],
  moduleCodes: string[],
  siteIds: string[] = [],
  departmentIds: string[] = [],
  warehouseIds: string[] = [],
): DashboardPreferences {
  const allowed = new Set(widgetIds);
  const modules = new Set(moduleCodes);
  return {
    ...preferences,
    order: unique([...preferences.order.filter((id) => allowed.has(id)), ...widgetIds]),
    hidden: unique(preferences.hidden.filter((id) => allowed.has(id))),
    wide: unique(preferences.wide.filter((id) => allowed.has(id))),
    zones: unique([...preferences.zones, ...dashboardZones]),
    favorites: unique(preferences.favorites.filter((code) => modules.has(code))),
    period: preferences.period === "date" || preferences.period === "custom" ? "today" : preferences.period,
    site: preferences.site && siteIds.includes(preferences.site) ? preferences.site : undefined,
    warehouse: preferences.warehouse && warehouseIds.includes(preferences.warehouse) ? preferences.warehouse : undefined,
    department: preferences.department && departmentIds.includes(preferences.department) ? preferences.department : undefined,
  };
}

export function listDashboardWidgets(
  modules: ReadonlyArray<{ code: string; href: string }>,
  subtype: string | null,
  sector?: string | null,
): DashboardWidget[] {
  const accessible = new Map(modules.map((entry) => [entry.code, entry.href]));
  return dashboardWidgetIds
    .slice()
    .sort((left, right) => dashboardWidgets[left].order - dashboardWidgets[right].order)
    .flatMap((id) => {
      if ((id === "mobileMoney" || id === "telco") && subtype !== "SHOP") return [];
      if (tailoringWidgets.has(id) && subtype !== "TAILORING_APPAREL") return [];
      if (gamingWidgets.has(id) && subtype !== "GAMING_LOUNGE") return [];
      if (id === "retailLedger" && sector !== RETAIL_SECTOR_CODE) return [];
      if (dashboardModuleDependencies[id]?.some((code) => !accessible.has(code))) return [];
      const href = accessible.get(dashboardWidgets[id].code);
      return href ? [{ id, href }] : [];
    });
}

export type DashboardMetrics = {
  state: "ready" | "empty" | "unconfigured" | "forbidden" | "unavailable";
  updatedAt: string;
  metrics: Array<{
    key: string;
    value: string | number;
    currency?: string;
    dimension?: string;
    previous?: string | number;
    daily?: Array<{ day: string; value: number }>;
  }>;
};

/** Metrics that call for attention as soon as they exceed zero. Every other figure keeps the text colour. */
export const dashboardMetricAttention: Readonly<Record<string, "danger" | "warning">> = {
  blockedFinancialCloses: "danger", blockedTasks: "danger", blockedWorkflowRuns: "danger", criticalPharmacyIncidents: "danger",
  deliverablesOverdue: "danger", emptyStockPositions: "danger", expiredBatches: "danger", failedWorkflowRuns: "danger",
  lateAlterations: "danger", latePayables: "danger", lateReceivables: "danger", overdueHealthCorrectiveActions: "danger",
  overdueProjects: "danger", overdueTasks: "danger", pharmacyLateDeliveries: "danger", pharmacyOutOfStock: "danger", shortagesInProduction: "danger",
  businessContractsEnding: "warning", contractsEndingInPeriod: "warning", itemsAtStockMinimum: "warning", myApprovals: "warning",
  openAssetIncidents: "warning", openHealthIncidents: "warning", openPharmacyIncidents: "warning", pendingPayments: "warning",
  pharmacistReviews: "warning", pharmacyLowStock: "warning", prescriptionsToReview: "warning", soonExpiredBatches: "warning",
};

import { ASSET_CONDITIONS, ASSET_INCIDENT_TYPES, ASSET_RETIRE_REASONS } from "@/lib/enterprise/projects-assets/asset-rules";
import { NONPROFIT_PROJECT_TYPES } from "@/lib/enterprise/sector-experience";
import { z } from "zod";

const projectFields = {
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(8000).optional().nullable(),
  projectType: z.enum(["CLIENT", "INTERNAL", "SERVICE", "IMPLEMENTATION", ...NONPROFIT_PROJECT_TYPES]).default("CLIENT"),
  businessPartyId: z.string().trim().min(1).optional().nullable(),
  contractId: z.string().trim().min(1).optional().nullable(),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  departmentId: z.string().trim().min(1).optional().nullable(),
  siteId: z.string().trim().min(1).optional().nullable(),
  budgetId: z.string().trim().min(1).optional().nullable(),
  currency: z.string().trim().toUpperCase().length(3).optional().nullable(),
  indicativeBudget: z.coerce.number().nonnegative().max(1_000_000_000_000).optional().nullable(),
  startDate: z.coerce.date().optional().nullable(),
  targetEndDate: z.coerce.date().optional().nullable(),
};
const clientNamed = (value: { projectType: string; businessPartyId?: string | null; contractId?: string | null }, ctx: z.RefinementCtx) => {
  if (value.projectType === "CLIENT" && !value.businessPartyId && !value.contractId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["businessPartyId"],
      message: "Un projet client doit référencer un client ou un contrat client.",
    });
  }
};

export const enterpriseProjectCreateSchema = z.object({
  ...projectFields,
  programId: z.string().trim().min(1).max(191).optional().nullable(),
  members: z.array(z.object({
    employeeId: z.string().trim().min(1),
    role: z.string().trim().min(2).max(120).default("MEMBER"),
    allocationPercent: z.coerce.number().int().min(1).max(100).default(100),
  })).max(500).default([]),
}).superRefine(clientNamed);

/** The whole record as it should read: a field left empty is emptied. The program of an NGO has its own operation. */
export const enterpriseProjectUpdateSchema = z.object({
  ...projectFields,
  revision: z.coerce.number().int().positive(),
}).superRefine((value, ctx) => {
  clientNamed(value, ctx);
  if (value.indicativeBudget != null && !value.currency) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["currency"], message: "Choisissez la devise du budget indicatif." });
});

export const projectMemberSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ADD"), employeeId: z.string().trim().min(1), role: z.string().trim().min(2).max(120), allocationPercent: z.coerce.number().int().min(1).max(100).default(100) }),
  z.object({ action: z.literal("REMOVE"), employeeId: z.string().trim().min(1) }),
]);

export const projectTransitionSchema = z.object({
  action: z.enum(["PLAN", "START", "MARK_AT_RISK", "BLOCK", "RESUME", "COMPLETE", "REOPEN", "CLOSE", "CANCEL"]),
  revision: z.coerce.number().int().positive(),
  comment: z.string().trim().max(4000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (["MARK_AT_RISK", "BLOCK", "REOPEN", "CANCEL"].includes(value.action) && (!value.comment || value.comment.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["comment"], message: "Un motif est requis pour cette transition." });
  }
});

export const projectMilestoneCreateSchema = z.object({
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  approvalRequired: z.boolean().default(false),
});

export const projectMilestoneTransitionSchema = z.object({
  action: z.enum(["COMPLETE", "SUBMIT_APPROVAL", "WITHDRAW", "CANCEL", "REOPEN"]),
  revision: z.coerce.number().int().positive(),
  approverUserId: z.string().trim().min(1).optional().nullable(),
  comment: z.string().trim().max(4000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (value.action === "SUBMIT_APPROVAL" && !value.approverUserId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["approverUserId"], message: "Un validateur est requis pour ce jalon." });
  }
  if (["CANCEL", "REOPEN"].includes(value.action) && (!value.comment || value.comment.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["comment"], message: "Un motif est requis pour cette action." });
  }
});

export const projectDeliverableCreateSchema = z.object({
  milestoneId: z.string().trim().min(1).optional().nullable(),
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional().nullable(),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
  documentId: z.string().trim().min(1).optional().nullable(),
});

export const projectDeliverableTransitionSchema = z.object({
  action: z.enum(["SUBMIT", "ACCEPT", "REQUEST_CHANGES", "REJECT", "WITHDRAW", "CANCEL", "REOPEN"]),
  revision: z.coerce.number().int().positive(),
  comment: z.string().trim().max(4000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (["REQUEST_CHANGES", "REJECT", "CANCEL", "REOPEN"].includes(value.action) && (!value.comment || value.comment.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["comment"], message: "Un motif de revue est requis." });
  }
});

export const projectRiskCreateSchema = z.object({
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().min(2).max(6000),
  category: z.string().trim().max(120).optional().nullable(),
  probability: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  impact: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  mitigationPlan: z.string().trim().max(6000).optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
});

export const projectRiskTransitionSchema = z.object({
  action: z.enum(["CLOSE", "REOPEN"]),
  revision: z.coerce.number().int().positive(),
  comment: z.string().trim().max(4000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (value.action === "CLOSE" && (!value.comment || value.comment.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["comment"], message: "Un motif de clôture est requis." });
  }
});

export const projectIssueCreateSchema = z.object({
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().min(2).max(6000),
  issueType: z.string().trim().max(120).optional().nullable(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
});

const itemRevision = { revision: z.coerce.number().int().positive() };
/** Each kind of record of a project is corrected with the fields it was created with. */
export const projectItemUpdateSchema = z.discriminatedUnion("kind", [
  projectMilestoneCreateSchema.extend({ kind: z.literal("MILESTONE"), itemId: z.string().trim().min(1).max(191), ...itemRevision }),
  projectDeliverableCreateSchema.extend({ kind: z.literal("DELIVERABLE"), itemId: z.string().trim().min(1).max(191), ...itemRevision }),
  projectRiskCreateSchema.extend({ kind: z.literal("RISK"), itemId: z.string().trim().min(1).max(191), ...itemRevision }),
  projectIssueCreateSchema.extend({ kind: z.literal("ISSUE"), itemId: z.string().trim().min(1).max(191), ...itemRevision }),
]);

export const projectIssueTransitionSchema = z.object({
  action: z.enum(["RESOLVE", "CLOSE", "REOPEN"]),
  revision: z.coerce.number().int().positive(),
  resolution: z.string().trim().max(6000).optional().nullable(),
}).superRefine((value, ctx) => {
  if (value.action === "RESOLVE" && (!value.resolution || value.resolution.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["resolution"], message: "Une résolution est requise." });
  }
});

export const assetCategoryCreateSchema = z.object({
  code: z.string().trim().min(2).max(80).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional().nullable(),
});

export const assetCategoryUpdateSchema = z.object({
  id: z.string().trim().min(1).max(191),
  revision: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const assetCreateSchema = z.object({
  code: z.string().trim().min(2).max(100).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional().nullable(),
  categoryId: z.string().trim().min(1).optional().nullable(),
  serialNumber: z.string().trim().max(240).optional().nullable(),
  siteId: z.string().trim().min(1).optional().nullable(),
  storageLocationId: z.string().trim().min(1).optional().nullable(),
  responsibleEmployeeId: z.string().trim().min(1).optional().nullable(),
  supplierId: z.string().trim().min(1).optional().nullable(),
  purchaseId: z.string().trim().min(1).optional().nullable(),
  acquisitionDate: z.coerce.date().optional().nullable(),
  indicativeValue: z.coerce.number().nonnegative().max(1_000_000_000_000).optional().nullable(),
  currency: z.string().trim().toUpperCase().length(3).optional().nullable(),
  condition: z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"]).default("GOOD"),
  warrantyEndsAt: z.coerce.date().optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

/** The record of an asset, corrected. Who holds it and where it stands follow from their own steps. */
export const assetUpdateSchema = assetCreateSchema.omit({ responsibleEmployeeId: true }).extend({ revision: z.coerce.number().int().positive() });

/** Taken out of the assets with its reason, or put back. */
export const assetLifecycleSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("RETIRE"), revision: z.coerce.number().int().positive(), reason: z.enum(ASSET_RETIRE_REASONS), comment: z.string().trim().max(4000).optional().nullable() }),
  z.object({ action: z.literal("RESTORE"), revision: z.coerce.number().int().positive(), comment: z.string().trim().min(3).max(4000) }),
]);

export const assetAssignmentCreateSchema = z.object({
  employeeId: z.string().trim().min(1).optional().nullable(),
  departmentId: z.string().trim().min(1).optional().nullable(),
  assignedAt: z.coerce.date().default(() => new Date()),
  expectedReturnAt: z.coerce.date().optional().nullable(),
  initialCondition: z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"]),
  notes: z.string().trim().max(4000).optional().nullable(),
}).refine((value) => Boolean(value.employeeId) !== Boolean(value.departmentId), {
  message: "Choisissez soit un collaborateur, soit un département.",
  path: ["employeeId"],
});

export const assetReturnSchema = z.object({
  revision: z.coerce.number().int().positive(),
  returnedAt: z.coerce.date().default(() => new Date()),
  returnCondition: z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"]),
  notes: z.string().trim().max(4000).optional().nullable(),
});

const maintenanceFields = z.object({
  maintenanceType: z.enum(["PREVENTIVE", "CORRECTIVE"]),
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().max(6000).optional().nullable(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"),
  responsibleUserId: z.string().trim().min(1).optional().nullable(),
  supplierId: z.string().trim().min(1).optional().nullable(),
  plannedAt: z.coerce.date().optional().nullable(),
  dueAt: z.coerce.date().optional().nullable(),
  indicativeCost: z.coerce.number().nonnegative().max(1_000_000_000_000).optional().nullable(),
  currency: z.string().trim().toUpperCase().length(3).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

/** `incidentId`: the issue this work repairs. */
export const assetMaintenanceCreateSchema = maintenanceFields.extend({ incidentId: z.string().trim().min(1).max(191).optional().nullable() });
export const assetMaintenanceUpdateSchema = maintenanceFields.extend({ revision: z.coerce.number().int().positive() });

export const assetMaintenanceTransitionSchema = z.object({
  action: z.enum(["START", "COMPLETE", "CANCEL"]),
  revision: z.coerce.number().int().positive(),
  comment: z.string().trim().max(4000).optional().nullable(),
  // What is known once the work is done.
  finalCost: z.coerce.number().nonnegative().max(1_000_000_000_000).optional().nullable(),
  currency: z.string().trim().toUpperCase().length(3).optional().nullable(),
  condition: z.enum(ASSET_CONDITIONS).optional().nullable(),
  nextDueAt: z.coerce.date().optional().nullable(),
  resolveIncident: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.action === "CANCEL" && (!value.comment || value.comment.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["comment"], message: "Un motif d’annulation est requis." });
  }
});

export const assetIncidentCreateSchema = z.object({
  incidentType: z.enum(ASSET_INCIDENT_TYPES).default("DAMAGE"),
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().min(2).max(6000),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  responsibleUserId: z.string().trim().min(1).optional().nullable(),
  occurredAt: z.coerce.date().optional().nullable(),
});

export const assetIncidentResolveSchema = z.object({
  revision: z.coerce.number().int().positive(),
  resolution: z.string().trim().min(3).max(6000),
});

export const assetIncidentUpdateSchema = assetIncidentCreateSchema.extend({ revision: z.coerce.number().int().positive() });
export const assetIncidentReopenSchema = z.object({ revision: z.coerce.number().int().positive(), comment: z.string().trim().min(3).max(4000) });

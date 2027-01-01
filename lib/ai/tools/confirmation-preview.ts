import { prisma } from "@/lib/prisma";
import { getCertifiedFormImportTarget } from "@/lib/ai/forms/import-registry";
import { tailoringAlterationAreaChoices, tailoringAlterationTypeChoices } from "@/lib/enterprise/tailoring/options";
import {
  buildConfirmationPreview,
  isPreviewedConfirmationTool,
  type ConfirmationPreview,
  type ConfirmationResolution,
} from "@/lib/ai/tools/confirmation-preview-contract";

const id = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function choiceLabel(choices: { id: string; label: string }[], code: string | null) {
  return code ? choices.find((choice) => choice.id === code)?.label || null : null;
}

async function orderReference(organizationId: string, orderId: string | null) {
  if (!orderId) return null;
  const order = await prisma.enterpriseProductionOrder.findFirst({
    where: { id: orderId, organizationId },
    select: { reference: true, title: true, status: true, plannedQuantity: true },
  });
  return order ? { reference: order.reference, title: order.title, status: order.status, plannedQuantity: order.plannedQuantity.toString() } : null;
}

/**
 * Resolves the identifiers of a stored confirmation inside the active organization, then
 * builds its preview. A personal confirmation never reads organization data. Anything that
 * does not resolve leaves the preview null, which keeps « Valider » disabled.
 */
export async function resolveConfirmationPreview(input: {
  toolCode: string;
  args: unknown;
  organizationId: string | null;
  locale?: string | null;
}): Promise<ConfirmationPreview | null> {
  if (!isPreviewedConfirmationTool(input.toolCode)) return null;
  const args = input.args && typeof input.args === "object" && !Array.isArray(input.args) ? input.args as Record<string, unknown> : null;
  if (!args) return null;
  const locale = input.locale === "en" ? "en" : "fr";
  const organizationId = input.organizationId;
  const resolved: ConfirmationResolution = {};

  if (input.toolCode !== "SUPPORT_TICKET_CREATE" && input.toolCode !== "DTSC_CONTACT_EMAIL_SEND" && !organizationId) return null;

  try {
    switch (input.toolCode) {
      case "ERP_MANUFACTURING_ORDER_SUBMIT": {
        const approverUserId = id(args.approverUserId);
        const [order, approver] = await Promise.all([
          orderReference(organizationId!, id(args.orderId)),
          approverUserId
            ? prisma.organizationMember.findFirst({
                where: { organizationId: organizationId!, userId: approverUserId, status: "ACTIVE", removedAt: null },
                select: { user: { select: { name: true } } },
              })
            : null,
        ]);
        resolved.order = order;
        resolved.approverName = approver?.user.name?.trim() || null;
        break;
      }
      case "ERP_TAILORING_FITTING_COMPLETE": {
        const fittingId = id(args.fittingId);
        const fitting = fittingId
          ? await prisma.enterpriseTailoringFitting.findFirst({ where: { id: fittingId, organizationId: organizationId! }, select: { reference: true, productionOrderId: true } })
          : null;
        resolved.fitting = fitting ? { reference: fitting.reference } : null;
        resolved.order = fitting ? await orderReference(organizationId!, fitting.productionOrderId) : null;
        break;
      }
      case "ERP_TAILORING_ALTERATION_UPDATE": {
        const alterationId = id(args.alterationId);
        const alteration = alterationId
          ? await prisma.enterpriseTailoringAlteration.findFirst({
              where: { id: alterationId, organizationId: organizationId! },
              select: { alterationType: true, areaCode: true, status: true, productionOrderId: true, fitting: { select: { reference: true } } },
            })
          : null;
        const typeLabel = alteration ? choiceLabel(tailoringAlterationTypeChoices(locale), alteration.alterationType) : null;
        resolved.alteration = alteration && typeLabel
          ? { typeLabel, areaLabel: choiceLabel(tailoringAlterationAreaChoices(locale), alteration.areaCode), status: alteration.status, fittingReference: alteration.fitting.reference }
          : null;
        resolved.order = alteration ? await orderReference(organizationId!, alteration.productionOrderId) : null;
        break;
      }
      case "ERP_TAILORING_FINISHING_UPDATE": {
        const productionOrderId = id(args.productionOrderId);
        const bundleId = id(args.garmentBundleId);
        const qualityCheckId = id(args.qualityCheckId);
        const [order, bundle, check] = await Promise.all([
          orderReference(organizationId!, productionOrderId),
          bundleId && productionOrderId
            ? prisma.enterpriseTailoringGarmentBundle.findFirst({ where: { id: bundleId, organizationId: organizationId!, productionOrderId }, select: { bundleCode: true } })
            : null,
          qualityCheckId && productionOrderId
            ? prisma.enterpriseProductionQualityCheck.findFirst({ where: { id: qualityCheckId, organizationId: organizationId!, productionOrderId }, select: { checkType: true, result: true } })
            : null,
        ]);
        resolved.order = order;
        resolved.bundleCode = bundle?.bundleCode || null;
        resolved.qualityCheck = check;
        break;
      }
      case "ENTERPRISE_FORM_BATCH_IMPORT":
        resolved.importTargetLabel = typeof args.formCode === "string" ? getCertifiedFormImportTarget(args.formCode)?.label || null : null;
        break;
      default:
        break;
    }
  } catch {
    return null;
  }
  return buildConfirmationPreview({ toolCode: input.toolCode, args, locale, resolved });
}

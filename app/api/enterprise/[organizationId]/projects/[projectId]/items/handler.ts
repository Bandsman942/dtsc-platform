import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { canAccessEnterpriseDocument, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { updateEnterpriseProjectItem } from "@/lib/enterprise/projects-assets/project-editing";
import { projectEntity } from "@/lib/enterprise/projects-assets/project-notices";
import { projectItemUpdateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };

/** A milestone, a deliverable, a risk or an incident of this project, corrected. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-project-item-update:${session.userId}`), 200, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, projectId } = await params;
  const parsed = projectItemUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PROJECT_ITEM_INPUT_INVALID", req);
  const deliverable = parsed.data.kind === "DELIVERABLE";
  // The same doors as at creation: a deliverable is also written from its own module.
  const [projects, deliverables, manage] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "write" }),
    deliverable ? getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_DELIVERABLES", action: "write" }) : null,
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "manage" }),
  ]);
  if (!projects && !deliverables) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let input = parsed.data;
  try {
    if (input.kind === "DELIVERABLE") {
      const { itemId } = input;
      const documentId = input.documentId ?? null;
      const current = await prisma.enterpriseProjectDeliverable.findFirst({ where: { id: itemId, organizationId, projectId }, select: { documentId: true } });
      const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "read" });
      const canRead = (id: string) => access ? canAccessEnterpriseDocument({ organizationId, userId: session.userId, canManage: access.canManage, documentId: id }) : null;
      if (current?.documentId && current.documentId !== documentId && !(await canRead(current.documentId))) input = { ...input, documentId: undefined };
      else if (documentId && documentId !== current?.documentId && !(await canRead(documentId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const item = await updateEnterpriseProjectItem(organizationId, projectId, session.userId, input, { canManage: Boolean(manage) });
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_PROJECT_${input.kind}_UPDATED`, entity: projectEntity(input.kind), entityId: item.id, request: req, metadata: { organizationId, projectId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, projectId, domain: "project-items", kind: input.kind } });
    return NextResponse.json({ ok: true, item });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PROJECT_ITEM_UPDATE_FAILED", req);
  }
}

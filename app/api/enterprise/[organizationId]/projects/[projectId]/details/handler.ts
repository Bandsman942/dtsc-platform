import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { updateEnterpriseProject } from "@/lib/enterprise/projects-assets/project-editing";
import { enterpriseProjectUpdateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };

/** The record of a project, corrected. Its state has its own address. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-project-update:${session.userId}`), 120, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, projectId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseProjectUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PROJECT_INPUT_INVALID", req);
  try {
    // Without the right to read budgets, the link to one is neither seen nor changed.
    const budgets = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" });
    const project = await updateEnterpriseProject(organizationId, projectId, session.userId, budgets ? parsed.data : { ...parsed.data, budgetId: undefined });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_PROJECT_UPDATED", entity: "EnterpriseProject", entityId: project.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "projects", action: "UPDATE" } });
    return NextResponse.json({ ok: true, project });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PROJECT_UPDATE_FAILED", req);
  }
}

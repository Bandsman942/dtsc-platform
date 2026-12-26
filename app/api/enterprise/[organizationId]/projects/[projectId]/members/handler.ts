import { NextResponse } from "next/server";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { changeEnterpriseProjectMember } from "@/lib/enterprise/projects-assets/project-editing";
import { projectMemberSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-project-member:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, projectId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = projectMemberSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PROJECT_MEMBER_INPUT_INVALID", req);
  try {
    const member = await changeEnterpriseProjectMember(organizationId, projectId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: parsed.data.action === "ADD" ? "ENTERPRISE_PROJECT_MEMBER_ADDED" : "ENTERPRISE_PROJECT_MEMBER_REMOVED", entity: "EnterpriseProjectMember", entityId: member.id, request: req, metadata: { organizationId, projectId, employeeId: member.employeeId } });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PROJECT_MEMBER_UPDATE_FAILED", req);
  }
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, projectId, action: parsed.data.action } });
  return NextResponse.json({ ok: true });
}

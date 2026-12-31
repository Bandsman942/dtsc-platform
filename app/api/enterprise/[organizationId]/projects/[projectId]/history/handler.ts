import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { readProjectHistory } from "@/lib/enterprise/projects-assets/project-record";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, projectId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const project = await prisma.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { id: true } });
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const items = await readProjectHistory(organizationId, projectId);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "project-history", projectId } });
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}

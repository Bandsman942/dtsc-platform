import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { isDocumentLinkType, readLinkTargets } from "@/lib/enterprise/procurement/document-links";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { organizationId } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const type = new URL(req.url).searchParams.get("type") || "";
  if (!isDocumentLinkType(type)) return NextResponse.json({ error: "Invalid target type" }, { status: 400 });
  // Each kind is read with the rights of its own module: the title of a contract is for whoever opens contracts.
  const targets = (await readLinkTargets(organizationId, session.userId, type)) || [];

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { organizationId, domain: "documents-link-targets", targetType: type, count: targets.length },
  });
  return NextResponse.json({ targets });
}

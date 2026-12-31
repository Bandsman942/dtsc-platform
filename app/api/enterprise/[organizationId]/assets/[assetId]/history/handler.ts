import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { assetAccess, readAssetHistory } from "@/lib/enterprise/projects-assets/asset-record";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string; assetId: string }> };

/** What happened to an asset, the latest first. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, assetId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.read) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!await prisma.enterpriseAsset.count({ where: { id: assetId, organizationId, archivedAt: null } })) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const events = await readAssetHistory(organizationId, assetId);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "asset-history", assetId } });
  return NextResponse.json({ events }, { headers: { "Cache-Control": "private, no-store" } });
}

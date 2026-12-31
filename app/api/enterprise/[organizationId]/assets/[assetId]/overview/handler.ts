import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { assetAccess, readAssetRecord } from "@/lib/enterprise/projects-assets/asset-record";

type Params = { params: Promise<{ organizationId: string; assetId: string }> };

/** One asset, with who has it, where it is and what is expected on it. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, assetId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.read) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // The assignments, maintenanceRecords and incidents come with the names and the rights the screen needs.
  const asset = await readAssetRecord(session, organizationId, assetId, access);
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "asset-overview", assetId } });
  return NextResponse.json({ asset, canManage: access.manage }, { headers: { "Cache-Control": "private, no-store" } });
}

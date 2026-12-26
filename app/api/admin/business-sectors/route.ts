import { NextResponse } from "next/server";
import { requireConsoleCapability } from "@/lib/admin-api";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { listBusinessSectors } from "@/lib/enterprise-sector-templates";

export async function GET(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const capability = await requireConsoleCapability(CONSOLE_CAPABILITIES.ORGANIZATIONS_READ);
  if (capability.response) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return capability.response;
  }

  const sectors = await listBusinessSectors();
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ sectors });
}

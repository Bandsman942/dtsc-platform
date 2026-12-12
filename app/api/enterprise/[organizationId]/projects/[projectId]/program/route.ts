import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assignNgoProgram, ngoProgramAssignmentSchema } from "@/lib/enterprise/ngo/programs";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };
const headers = { "Cache-Control": "private, no-store" };
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const { organizationId, projectId } = await params;
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const limited = await rateLimit(getRateLimitKey(req, `ngo-program-assign:${session.userId}:${organizationId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
  const parsed = ngoProgramAssignmentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "NGO_PROGRAM_INPUT_INVALID", req);
  try {
    const result = await prisma.$transaction(tx => assignNgoProgram(tx, organizationId, session.userId, projectId, parsed.data), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await Promise.allSettled([writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, projectId, domain: "ngo-programs" } })]);
    return NextResponse.json(result, { headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return NextResponse.json({ error: "REVISION_CONFLICT" }, { status: 409, headers });
    return enterpriseDomainErrorResponse(error, "NGO_PROGRAM_ASSIGN_FAILED", req);
  }
}

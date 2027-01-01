import { writeApiLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { handlePartnerMe, partnerNotFound, type PartnerRequestDeps } from "@/lib/partner-api/request";

// Partner API v1 (#1537, lot 2). A key in `Authorization: Bearer`, never a session cookie.
export const dynamic = "force-dynamic";

const deps: PartnerRequestDeps = {
  db: prisma,
  // Closed when the shared limiter is unreachable: the partner gets a 503, never an unlimited key.
  rateLimit: (key, limit, windowMs) => rateLimit(key, limit, windowMs, { failureMode: "closed" }),
  log: (entry) => writeApiLog(entry),
};

export async function GET(request: Request) {
  return handlePartnerMe(request, deps);
}

const notAllowed = () => partnerNotFound("GET");
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteVisitSchema } from "@/lib/validators";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  // Public and unauthenticated: cap writes per address. Generous because
  // mobile carriers share one address between many visitors. Over the cap the
  // visit is simply not counted; the page never sees an error.
  const limiter = await rateLimit(getRateLimitKey(req, "public:analytics-visit"), 300, 10 * 60 * 1000);
  if (!limiter.ok) return NextResponse.json({ ok: true, counted: false }, { status: 202 });

  const body = siteVisitSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  await prisma.siteVisit.create({
    data: {
      path: body.data.path,
      referrer: body.data.referrer || null,
      userAgent: req.headers.get("user-agent"),
    },
  });

  return NextResponse.json({ ok: true });
}

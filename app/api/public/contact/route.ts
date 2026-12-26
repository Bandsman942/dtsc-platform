import { after, NextResponse } from "next/server";
import { deliverContactMessage } from "@/lib/contact-messages/deliver";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { prisma } from "@/lib/prisma";
import { publicContactSchema } from "@/lib/validators";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Contacts for the offline page of the installed app. Everything here is already on the public site. */
export async function GET() {
  const { fullName, sloganFr, email, whatsapp, website } = await getDtscIdentity();
  return NextResponse.json({ fullName, slogan: sloganFr, email, whatsapp, website }, { headers: { "Cache-Control": "public, max-age=300" } });
}

export async function POST(req: Request) {
  const limiter = await rateLimit(getRateLimitKey(req, "public:contact"), 6, 60 * 60 * 1000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: "Too many contact requests", resetAt: new Date(limiter.resetAt).toISOString() },
      { status: 429 }
    );
  }

  const body = publicContactSchema.safeParse(await req.json());
  if (!body.success) {
    return NextResponse.json({ error: "Invalid contact request" }, { status: 400 });
  }

  const contactMessage = await prisma.contactMessage.create({
    data: {
      name: body.data.name,
      email: body.data.email || null,
      phone: body.data.phone || null,
      companyName: body.data.companyName || null,
      subject: body.data.subject,
      message: body.data.message,
      source: body.data.source || "landing",
      emailStatus: "PENDING",
      emailAttempts: 1,
      emailTriedAt: new Date(),
    },
  });

  // The message is saved: the visitor does not wait for the email, nor learn how it went. The Console does.
  after(() => deliverContactMessage(contactMessage).catch((error) => console.error("Contact message delivery failed", error)));

  return NextResponse.json({ ok: true });
}

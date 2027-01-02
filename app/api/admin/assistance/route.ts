import { UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireConsoleWrite } from "@/lib/admin-api";
import { closeAssistance, requestAssistance } from "@/lib/assistance/access";
import { ASSISTANCE_SUBJECT_CODES, type AssistanceSubject } from "@/lib/assistance/catalog";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

const subjects = z.array(z.enum(ASSISTANCE_SUBJECT_CODES as [AssistanceSubject, ...AssistanceSubject[]])).min(1).max(ASSISTANCE_SUBJECT_CODES.length);
const requestSchema = z.object({ organizationId: z.string().min(1).max(80), ticketId: z.string().min(1).max(80).nullish(), reason: z.string().trim().min(10).max(500), subjects }).strict();
const closeSchema = z.object({ id: z.string().min(1).max(80) }).strict();
const failed = (reasonCode: string, status: number) => NextResponse.json({ error: reasonCode, reasonCode }, { status });

/** DTSC asks. Nothing opens here: only an administrator of the company can accept. */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return failed("ORIGIN_FORBIDDEN", 403);
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.SUPPORT_MANAGE, { identity: "ASSISTANCE_REQUEST", perHour: 20 });
  if (access.response) return access.response;
  const body = requestSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return failed("VALIDATION_ERROR", 400);
  const outcome = await requestAssistance({ ...body.data, userId: access.session.userId, request: req });
  return outcome.ok ? NextResponse.json({ ok: true, id: outcome.access.id }, { status: 201 }) : failed(outcome.reasonCode, 409);
}

/** The person who asked withdraws the request or ends the access. An administrator of DTSC can end any of them. */
export async function PATCH(req: Request) {
  if (!isSameOriginRequest(req)) return failed("ORIGIN_FORBIDDEN", 403);
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.SUPPORT_MANAGE);
  if (access.response) return access.response;
  const body = closeSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return failed("VALIDATION_ERROR", 400);
  if (access.session.role !== UserRole.ADMIN && !(await prisma.assistanceAccess.count({ where: { id: body.data.id, requestedById: access.session.userId } }))) return failed("NOT_FOUND", 404);
  const outcome = await closeAssistance({ id: body.data.id, userId: access.session.userId, side: "dtsc", request: req });
  return outcome.ok ? NextResponse.json({ ok: true }) : failed(outcome.reasonCode, outcome.reasonCode === "NOT_FOUND" ? 404 : 409);
}

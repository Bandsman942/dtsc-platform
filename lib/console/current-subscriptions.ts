import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildConsolePagination } from "./console-pagination";

type Summary = { total: number; active: number; expiring: number; trial: number; attention: number; missing: number; mrr: string; ids: string[] };

// The ID page and the all-pages summary use the very same contract snapshot.
export async function currentSubscriptions(input: {
  page: number; pageSize: number; search?: string | null; status?: string | null; planId?: string | null;
  prices?: Record<string, number>; date?: Date;
}): Promise<Summary & { pagination: ReturnType<typeof buildConsolePagination> }> {
  const date = input.date ?? new Date();
  const deadline = new Date(date.getTime() + 30 * 86400000);
  const search = input.search?.trim() || "";
  const status = input.status || "";
  const plan = input.planId || "";
  const [summary] = await prisma.$queryRaw<Summary[]>(Prisma.sql`
    WITH current_contract AS (
      SELECT o.id, o.name, s.status, s."planId",
        coalesce((${JSON.stringify(input.prices ?? {})}::jsonb ->> s."planId")::numeric, p."priceUsd") price,
        s.status='ACTIVE' AND (s."expiresAt" IS NULL OR s."expiresAt" > ${date}) active,
        s.status='ACTIVE' AND s."expiresAt" > ${date} AND s."expiresAt" <= ${deadline} expiring,
        s.status IN ('PAST_DUE','PENDING_PAYMENT','SUSPENDED') attention
      FROM "Organization" o
      LEFT JOIN LATERAL (
        SELECT status, "planId", "expiresAt" FROM "OrganizationSubscription"
        WHERE "organizationId"=o.id ORDER BY "updatedAt" DESC, "createdAt" DESC, id DESC LIMIT 1
      ) s ON true
      LEFT JOIN "BillingPlan" p ON p.id=s."planId"
      WHERE o."organizationType"='CLIENT' AND o."deletedAt" IS NULL
        AND (${search}='' OR position(lower(${search}) in lower(concat_ws(' ',o.name,o.slug,o.email,p.name)))>0)
        AND (${plan}='' OR s."planId"=${plan})
    ), filtered AS (
      SELECT * FROM current_contract WHERE CASE ${status}::text WHEN '' THEN true WHEN 'ATTENTION' THEN attention
        WHEN 'ACTIVE' THEN active WHEN 'EXPIRING' THEN expiring WHEN 'NONE' THEN status IS NULL ELSE status=${status} END
    )
    SELECT count(*)::int total, count(*) FILTER (WHERE active)::int active,
      count(*) FILTER (WHERE status='TRIAL')::int trial,
      count(*) FILTER (WHERE attention)::int attention,
      count(*) FILTER (WHERE expiring)::int expiring,
      count(*) FILTER (WHERE status IS NULL)::int missing,
      coalesce(sum(price) FILTER (WHERE active),0)::text mrr,
      ARRAY(SELECT id FROM filtered ORDER BY name,id LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}) ids
    FROM filtered
  `);
  const pagination = buildConsolePagination(summary.total, input.page, input.pageSize);
  if (pagination.page !== input.page) return currentSubscriptions({ ...input, page: pagination.page, date });
  return { ...summary, pagination };
}

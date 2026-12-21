import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "./console-pagination";

export async function decisionPage(kind: "work" | "payroll", actorId: string, role: "CEO" | "COO", query: URLSearchParams) {
  const page = parseConsolePagination({ page: query.get("page"), pageSize: 12 });
  const search = normalizeConsoleSearch(query.get("search"));
  const selected = query.get("status") || "ALL";
  const date = (key: string) => {
    const raw = query.get(key) || "";
    return /^\d{4}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw)) ? new Date(raw) : undefined;
  };
  const from = date("start"), to = date("end");
  if (to) to.setUTCDate(to.getUTCDate() + 1);
  const table = kind === "work" ? Prisma.sql`"DtscWorkSubmission"` : Prisma.sql`"HrcfoPayroll"`;
  const scope = kind === "payroll"
    ? Prisma.sql`d."workflowVersion"=1 AND d."requiredApproverCode"=${role}`
    : Prisma.sql`e.status <> 'EXITED' AND d.status IN ('SUBMITTED','CHANGES_REQUESTED','APPROVED','REJECTED')
        AND (trim(both '_' from regexp_replace(upper(trim(coalesce(nullif(p.code,''),nullif(e."positionCode",''),e."jobTitle",''))),'[^A-Z0-9]+','_','g')) = 'COO') = ${role === "CEO"}`;
  const [summary] = await prisma.$queryRaw<{ counts: Record<string, number> | null; total: number; ids: string[] }[]>(Prisma.sql`
    WITH allowed AS (
      SELECT d.id, d.status, d."submittedAt", d."updatedAt"
      FROM ${table} d JOIN "HrcfoEmployee" e ON d."employeeId"=e.id
      LEFT JOIN "DtscPosition" p ON p.id=e."positionId"
      WHERE e.id <> ${actorId} AND ${scope}
        ${from ? Prisma.sql`AND d."periodStart" >= ${from}` : Prisma.empty}
        ${to ? Prisma.sql`AND d."periodEnd" < ${to}` : Prisma.empty}
        AND (${search}='' OR position(lower(${search}) in lower(concat_ws(' ',e."fullName",p.title,e."jobTitle",e.department,d."periodStart"::date,d."periodEnd"::date))) > 0)
    ), matches AS (
      SELECT * FROM allowed WHERE ${selected}='ALL' OR status=${selected}
    )
    SELECT (SELECT jsonb_object_agg(status,n) FROM (SELECT status,count(*) n FROM allowed GROUP BY status) groups) counts,
      count(*)::int total,
      ARRAY(SELECT id FROM matches ORDER BY "submittedAt" DESC NULLS LAST, "updatedAt" DESC, id DESC
        LIMIT 12 OFFSET least(${page.skip},greatest(0,((SELECT count(*) FROM matches)-1)/12*12))) ids
    FROM matches
  `);
  return { ids: summary.ids, counts: summary.counts ?? {}, pagination: buildConsolePagination(summary.total,page.page,12) };
}

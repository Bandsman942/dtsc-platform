export const CONSOLE_EXPORT_MAX_ROWS = 5000;

export function csvEscape(value: unknown) {
  const raw = value instanceof Date ? value.toISOString() : String(value ?? "");
  const text = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(raw) ? String.fromCharCode(39) + raw : raw;
  return `"${text.replace(/"/g, '""')}"`;
}

export function createCsvResponse(input: { filename: string; headers: string[]; rows: unknown[][] }) {
  if (input.rows.length > CONSOLE_EXPORT_MAX_ROWS) return Response.json({ error: "Affinez vos filtres pour exporter au maximum 5 000 lignes." }, { status: 422 });
  const csv = [input.headers, ...input.rows].map((row) => row.map(csvEscape).join(",")).join("\n");
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${input.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function parseExportPeriod(url: URL, defaultDays = 30) {
  const endRaw = url.searchParams.get("end");
  const startRaw = url.searchParams.get("start");
  const end = endRaw ? new Date(`${endRaw}T23:59:59.999Z`) : new Date();
  const start = startRaw ? new Date(`${startRaw}T00:00:00.000Z`) : new Date(end.getTime() - defaultDays * 86_400_000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return null;
  const maxRangeMs = 366 * 86_400_000;
  if (end.getTime() - start.getTime() > maxRangeMs) return null;
  return { start, end };
}

export function exportHref(kind: "organizations" | "users" | "audit" | "payments", values: Record<string, string | undefined>) {
  const params = new URLSearchParams({ version: "2" });
  for (const key of ["search","status","sectorId","planId","role","organizationId","userId","source","topic","result","provider","requestId","statusCode","from","until","modules"]) {
    if (values[key]) params.set(key, values[key]);
  }
  return `/api/admin/exports/${kind}?${params}`;
}

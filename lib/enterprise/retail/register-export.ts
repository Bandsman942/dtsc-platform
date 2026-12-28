// Bounded, fail-closed pagination for the three authenticated Retail commercial registers.
// Offset pagination cannot promise a point-in-time snapshot; refuse detectable changes
// rather than silently deduplicating or reporting a partial export as complete.
export class RetailRegisterExportError extends Error {
  readonly code: "LIMIT" | "INCONSISTENT";
  constructor(code: "LIMIT" | "INCONSISTENT") {
    super(`RETAIL_REGISTER_EXPORT_${code}`);
    this.code = code;
  }
}

export async function collectRetailRegisterPages(
  fetchPage: (page: number) => Promise<unknown>,
  signal: AbortSignal,
): Promise<Array<Record<string, unknown>>> {
  const limit = 5000;
  const records: Array<Record<string, unknown>> = [];
  const ids = new Set<string>();
  let expected: { total: number; pageSize: number; pageCount: number } | undefined;
  for (let page = 1; page <= (expected?.pageCount ?? 1); page++) {
    signal.throwIfAborted();
    const result = await fetchPage(page) as {
      items?: unknown;
      pagination?: { page?: unknown; pageSize?: unknown; total?: unknown; pageCount?: unknown };
    } | null;
    signal.throwIfAborted();
    const p = result?.pagination;
    if (!p || !Array.isArray(result?.items) || typeof p.total !== "number" ||
      typeof p.pageSize !== "number" || typeof p.pageCount !== "number" ||
      !Number.isSafeInteger(p.total) || p.total < 0 || !Number.isSafeInteger(p.pageSize) ||
      p.pageSize < 1 || p.pageSize > 100 || p.page !== page ||
      p.pageCount !== Math.max(1, Math.ceil(p.total / p.pageSize))) {
      throw new RetailRegisterExportError("INCONSISTENT");
    }
    if (p.total > limit) throw new RetailRegisterExportError("LIMIT");
    if (!expected) expected = { total: p.total, pageSize: p.pageSize, pageCount: p.pageCount };
    if (p.total !== expected.total || p.pageSize !== expected.pageSize || p.pageCount !== expected.pageCount ||
      result.items.length !== Math.min(p.pageSize, Math.max(0, p.total - (page - 1) * p.pageSize))) {
      throw new RetailRegisterExportError("INCONSISTENT");
    }
    for (const item of result.items) {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || ids.has(item.id)) {
        throw new RetailRegisterExportError("INCONSISTENT");
      }
      ids.add(item.id);
      records.push(item as Record<string, unknown>);
    }
    if (records.length > limit) throw new RetailRegisterExportError("LIMIT");
  }
  if (!expected || records.length !== expected.total) throw new RetailRegisterExportError("INCONSISTENT");
  signal.throwIfAborted();
  return records;
}

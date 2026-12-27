// Classifies Prisma migration SQL before `prisma migrate deploy` runs on Production (#1408).
// Pure functions only: scripts/neon-pre-migration-guard.mjs and the QA script import them.

const DESTRUCTIVE_PATTERNS = [
  { code: "DROP_TABLE", label: "supprime une table", pattern: /\bDROP\s+TABLE\b/i },
  { code: "DROP_COLUMN", label: "supprime une colonne", pattern: /\bDROP\s+COLUMN\b/i },
  { code: "ALTER_COLUMN_TYPE", label: "change le type d'une colonne", pattern: /\bALTER\s+COLUMN\s+("[^"]+"|\w+)\s+(SET\s+DATA\s+)?TYPE\b/i },
  { code: "TRUNCATE", label: "vide une table", pattern: /\bTRUNCATE\b/i },
  { code: "DELETE_ROWS", label: "supprime des lignes", pattern: /\bDELETE\s+FROM\b/i },
  { code: "DROP_SCHEMA", label: "supprime un schéma", pattern: /\bDROP\s+SCHEMA\b/i },
  { code: "DROP_DATABASE", label: "supprime une base", pattern: /\bDROP\s+DATABASE\b/i },
];

/** Removes `--` line comments, block comments and quoted string literals so that
 * a comment or a text value mentioning DROP TABLE is not flagged. Quoted
 * identifiers ("Table") are kept: they never contain keywords on their own. */
export function stripSqlNoise(sql) {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === "--") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      continue;
    }
    if (two === "/*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
      out += " ";
      continue;
    }
    if (sql[i] === "'") {
      i += 1;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i += 1; break; }
        i += 1;
      }
      out += "''";
      continue;
    }
    const dollar = sql.slice(i).match(/^\$([A-Za-z_]*)\$/);
    if (dollar) {
      // Dollar-quoted bodies (DO $$ ... $$) are code, not data: keep them so a
      // DELETE inside a DO block is still seen.
      out += dollar[0];
      i += dollar[0].length;
      continue;
    }
    out += sql[i];
    i += 1;
  }
  return out;
}

export function findDestructiveOperations(sql) {
  const cleaned = stripSqlNoise(sql);
  return DESTRUCTIVE_PATTERNS.filter(({ pattern }) => pattern.test(cleaned)).map(({ code, label }) => ({ code, label }));
}

export function parseAllowList(value) {
  return new Set(String(value || "").split(",").map((item) => item.trim()).filter(Boolean));
}

/** Returns the pending migrations that are destructive and not explicitly allowed by name. */
export function blockedMigrations(pending, allowList) {
  return pending
    .map(({ name, sql }) => ({ name, operations: findDestructiveOperations(sql) }))
    .filter(({ name, operations }) => operations.length > 0 && !allowList.has(name));
}

export function snapshotName(commitSha, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  const sha = String(commitSha || "local").slice(0, 7).replace(/[^0-9a-zA-Z]/g, "") || "local";
  return `pre-migrate-${stamp}-${sha}`;
}

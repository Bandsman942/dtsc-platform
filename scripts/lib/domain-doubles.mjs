import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
/** The real modules, one inside the other: only the database, the notices' delivery and the events are doubles. */
export function loader(doubles) {
  const cache = new Map();
  const load = (name) => {
    if (name in doubles) return doubles[name];
    if (!name.startsWith("@/")) return require(name);
    if (cache.has(name)) return cache.get(name);
    if (name.endsWith(".json")) return JSON.parse(read(name.slice(2)));
    const exports = {}; cache.set(name, exports);
    const { outputText } = ts.transpileModule(read(`${name.slice(2)}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    new Function("require", "exports", outputText)(load, exports);
    return exports;
  };
  return load;
}
export class Decimal { constructor(value) { this.value = Number(value); } toFixed(size) { return this.value.toFixed(size); } }
const plain = (value) => value instanceof Date ? +value : value instanceof Decimal ? value.value : value;
export const day = (value) => new Date(`${value}T00:00:00.000Z`);

/** Just enough of the database for the writes under test. `names`: the table of each model. `states`: the state each one starts in. `joined`: what a read brings with it. */
export function database(seed, { names, states = {}, joined = (_name, row) => row }) {
  const db = Object.fromEntries(Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
  const same = (value, rule) => {
    if (rule === undefined) return true;
    if (rule === null || typeof rule !== "object" || rule instanceof Date) return plain(value ?? null) === plain(rule);
    return Object.entries(rule).every(([name, bound]) => name === "in" ? bound.includes(value) : name === "notIn" ? !bound.includes(value) : name === "not" ? !same(value, bound)
      : value != null && (name === "lt" ? plain(value) < plain(bound) : name === "gt" ? plain(value) > plain(bound) : name === "gte" ? plain(value) >= plain(bound) : name === "lte" ? plain(value) <= plain(bound) : assert.fail(`rule ${name}`)));
  };
  const matches = (row, where = {}) => Object.entries(where).every(([key, rule]) => key === "OR" ? rule.some((entry) => matches(row, entry)) : key.includes("_") ? matches(row, rule) : same(row[key], rule));
  const write = (row, data) => { for (const [key, value] of Object.entries(data)) if (value !== undefined) row[key] = value && typeof value === "object" && "increment" in value ? row[key] + value.increment : value; return row; };
  const shown = (name, row) => row ? joined(name, { ...row }, db) : null;
  const table = (name) => {
    const rows = (where) => (db[name] ??= []).filter((row) => matches(row, where));
    const first = async ({ where } = {}) => shown(name, rows(where)[0]);
    return {
      findFirst: first, findUnique: first, findUniqueOrThrow: first, findFirstOrThrow: first, findMany: async ({ where } = {}) => rows(where).map((row) => shown(name, row)), count: async ({ where }) => rows(where).length,
      updateMany: async ({ where, data }) => { const found = rows(where); found.forEach((row) => write(row, data)); return { count: found.length }; },
      update: async ({ where, data }) => write(rows(where)[0], data),
      create: async ({ data }) => { const row = write({ id: `${name}-${(db[name] ??= []).length + 1}`, revision: 1, archivedAt: null, status: states[name] || "OPEN" }, data); db[name].push(row); return row; },
      createMany: async ({ data, skipDuplicates }) => {
        const key = (row) => row.idempotencyKey ?? row.id; const held = (db[name] ??= []); let count = 0;
        for (const row of data) { if (key(row) && held.some((other) => key(other) === key(row))) { assert.ok(skipDuplicates, `${name}: ${key(row)} is written twice`); continue; } held.push({ ...row }); count++; }
        return { count };
      },
      deleteMany: async ({ where }) => { const gone = rows(where); db[name] = db[name].filter((row) => !gone.includes(row)); return { count: gone.length }; },
      upsert: async ({ where, update, create }) => { const row = rows(where)[0]; if (row) return write(row, update); const made = { id: `${name}-${(db[name] ??= []).length + 1}`, status: "ACTIVE", ...create }; db[name].push(made); return made; },
    };
  };
  const tx = Object.fromEntries(Object.entries(names).map(([model, name]) => [model, table(name)]));
  tx.$queryRaw = async () => [];
  tx.$transaction = async (run) => { const before = Object.fromEntries(Object.entries(db).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))])); try { return await run(tx); } catch (error) { for (const name of Object.keys(db)) db[name] = before[name] ?? []; throw error; } };
  return { db, tx };
}

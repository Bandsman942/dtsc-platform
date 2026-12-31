import { Prisma } from "@prisma/client";
import {
  HEALTH_ENCRYPTED_FIELDS,
  HealthDataEncryptionError,
  isHealthEncryptedField,
  openHealthField,
  sealHealthField,
} from "@/lib/health-field-crypto";

/**
 * Prisma client extension that seals clinical fields on write and opens them on
 * read (#1455, audit E4). Services keep reading and writing plain strings; Neon
 * only stores envelopes. Relations returned with `include` or `select` are
 * opened too, from any model that can reach an encrypted model.
 *
 * A filter, sort or grouping on an encrypted field cannot match ciphertext, so it
 * is refused with HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE instead of silently
 * returning nothing. Checking a field against null stays allowed.
 */

type Row = Record<string, unknown>;
type RelationMap = Map<string, Map<string, string>>;

function buildRelationMap(models: ReadonlyArray<{ name: string; fields: ReadonlyArray<{ name: string; kind: string; type: string }> }>): RelationMap {
  const map: RelationMap = new Map();
  for (const model of models) {
    const relations = new Map<string, string>();
    for (const field of model.fields) if (field.kind === "object") relations.set(field.name, field.type);
    map.set(model.name, relations);
  }
  return map;
}

/** Models from which an encrypted model can be reached through relations. */
export function modelsReachingEncryptedFields(relations: RelationMap, encrypted: Iterable<string> = Object.keys(HEALTH_ENCRYPTED_FIELDS)) {
  const reach = new Set<string>(encrypted);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [model, fields] of relations) {
      if (reach.has(model)) continue;
      for (const target of fields.values()) {
        if (reach.has(target)) {
          reach.add(model);
          grew = true;
          break;
        }
      }
    }
  }
  return reach;
}

const relations = buildRelationMap(Prisma.dmmf.datamodel.models as never);
const reach = modelsReachingEncryptedFields(relations);

const isPlainObject = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date) && !Buffer.isBuffer(value);

export function openHealthResult(model: string, value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => openHealthResult(model, entry));
  if (!isPlainObject(value) || !reach.has(model)) return value;
  const fields = relations.get(model);
  for (const key of Object.keys(value)) {
    if (isHealthEncryptedField(model, key)) {
      value[key] = openHealthField(model, key, value[key]);
      continue;
    }
    const target = fields?.get(key);
    if (target && reach.has(target) && value[key] !== null && typeof value[key] === "object") value[key] = openHealthResult(target, value[key]);
  }
  return value;
}

function sealScalar(model: string, field: string, value: unknown): unknown {
  if (isPlainObject(value) && "set" in value) return { ...value, set: sealHealthField(model, field, value.set) };
  return sealHealthField(model, field, value);
}

function sealNested(model: string, operation: string, value: unknown): unknown {
  const each = (entry: unknown, fn: (item: Row) => Row) => (Array.isArray(entry) ? entry.map((item) => (isPlainObject(item) ? fn(item) : item)) : isPlainObject(entry) ? fn(entry) : entry);
  switch (operation) {
    case "create":
      return each(value, (item) => sealHealthData(model, item));
    case "createMany":
      return isPlainObject(value) ? { ...value, data: each(value.data, (item) => sealHealthData(model, item)) } : value;
    case "connectOrCreate":
      return each(value, (item) => ({ ...item, create: isPlainObject(item.create) ? sealHealthData(model, item.create) : item.create }));
    case "update":
    case "updateMany":
      return each(value, (item) => ("data" in item && isPlainObject(item.data) ? { ...item, data: sealHealthData(model, item.data) } : sealHealthData(model, item)));
    case "upsert":
      return each(value, (item) => ({
        ...item,
        ...(isPlainObject(item.create) ? { create: sealHealthData(model, item.create) } : {}),
        ...(isPlainObject(item.update) ? { update: sealHealthData(model, item.update) } : {}),
      }));
    default:
      return value;
  }
}

export function sealHealthData(model: string, data: unknown): Row {
  if (!isPlainObject(data) || !reach.has(model)) return data as Row;
  const fields = relations.get(model);
  const sealed: Row = { ...data };
  for (const key of Object.keys(sealed)) {
    if (isHealthEncryptedField(model, key)) {
      sealed[key] = sealScalar(model, key, sealed[key]);
      continue;
    }
    const target = fields?.get(key);
    if (target && reach.has(target) && isPlainObject(sealed[key])) {
      const nested: Row = { ...(sealed[key] as Row) };
      for (const operation of Object.keys(nested)) nested[operation] = sealNested(target, operation, nested[operation]);
      sealed[key] = nested;
    }
  }
  return sealed;
}

function nullCheckOnly(value: unknown) {
  if (value === null) return true;
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && (keys[0] === "equals" || keys[0] === "not") && value[keys[0]] === null;
}

export function assertHealthQueryable(model: string, args: Row | undefined) {
  if (!args || !HEALTH_ENCRYPTED_FIELDS[model]) return;
  const refuse = () => {
    throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");
  };
  const checkWhere = (where: unknown) => {
    if (Array.isArray(where)) return where.forEach(checkWhere);
    if (!isPlainObject(where)) return;
    for (const [key, value] of Object.entries(where)) {
      if (key === "AND" || key === "OR" || key === "NOT") checkWhere(value);
      else if (isHealthEncryptedField(model, key) && !nullCheckOnly(value)) refuse();
    }
  };
  checkWhere(args.where);
  const orderBy = Array.isArray(args.orderBy) ? args.orderBy : args.orderBy ? [args.orderBy] : [];
  for (const entry of orderBy) if (isPlainObject(entry) && Object.keys(entry).some((key) => isHealthEncryptedField(model, key))) refuse();
  const listed = (value: unknown) => (Array.isArray(value) ? value : value ? [value] : []);
  if (listed(args.distinct).some((key) => typeof key === "string" && isHealthEncryptedField(model, key))) refuse();
  if (listed(args.by).some((key) => typeof key === "string" && isHealthEncryptedField(model, key))) refuse();
}

const ROW_RESULTS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany",
  "create", "createManyAndReturn", "update", "updateManyAndReturn", "upsert", "delete",
]);

export function sealHealthArgs(model: string, operation: string, args: Row | undefined): Row | undefined {
  if (!args || !reach.has(model)) return args;
  const next: Row = { ...args };
  if ("data" in next) next.data = Array.isArray(next.data) ? next.data.map((row) => sealHealthData(model, row)) : sealHealthData(model, next.data);
  if (operation === "upsert") {
    if (isPlainObject(next.create)) next.create = sealHealthData(model, next.create);
    if (isPlainObject(next.update)) next.update = sealHealthData(model, next.update);
  }
  return next;
}

export const healthFieldEncryption = Prisma.defineExtension({
  name: "health-field-encryption",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!reach.has(model)) return query(args);
        assertHealthQueryable(model, args as Row);
        const result = await query(sealHealthArgs(model, operation, args as Row) as typeof args);
        return ROW_RESULTS.has(operation) ? openHealthResult(model, result) : result;
      },
    },
  },
});

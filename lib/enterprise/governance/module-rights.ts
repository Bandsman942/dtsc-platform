import { ENTERPRISE_MODULE_REGISTRY, normalizeEnterpriseModuleCode, type EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

/**
 * What a position or a role opens. One box opens one module, and never the administration of the company.
 * Every reader of `permissionsJson` goes through this file: the same right gives the same answer everywhere.
 * No database here: the screens and the server share these rules.
 */
export type EnterpriseRightsAction = "read" | "submit" | "write" | "approve" | "manage";
/** What one position or one role gives. `modules` names the modules it was made for; null when that was never written down. */
export type EnterpriseRightsGrant = { permissions: string[]; modules: ReadonlySet<string> | null };

export const ENTERPRISE_RIGHTS_ACTIONS: EnterpriseRightsAction[] = ["read", "submit", "write", "approve", "manage"];
export const COMPANY_ADMINISTRATION_RIGHT = "enterprise.admin.manage";
export const COMPANY_PEOPLE_RIGHT = "enterprise.admin.members.manage";
/** What anyone in the company has, without a position or a role: these modules are added to, never taken away. */
export const COMMON_BASE_MODULES: ReadonlySet<string> = new Set(["TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS", "MEETINGS", "DOCUMENTS"]);

const ADMINISTRATION_PREFIX = "enterprise.admin.";
const MODULE_PREFIX = "enterprise.module.";
/** Positions delivered with the administration of the company: theirs was chosen, not the effect of a box. */
const ADMINISTRATION_POSITIONS = new Set(["STORE_MANAGER"]);
const SUFFIX: Record<EnterpriseRightsAction, string> = { read: "view", submit: "create", write: "update", approve: "approve", manage: "manage" };

export function permissionList(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value && typeof value === "object" ? (value as Record<string, unknown>).permissions : null;
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
}

export function permissionMatchesAction(permission: string, action: EnterpriseRightsAction) {
  if (action === "read") return permission.endsWith(".view") || permission.endsWith(".read") || permission.endsWith(".chat") || permission.includes(".view_");
  if (action === "submit") return permission.endsWith(".create") || permission.endsWith(".submit") || permission.endsWith(".chat") || permission.endsWith(".dispense");
  if (action === "write") return permission.endsWith(".create") || permission.endsWith(".update") || permission.endsWith(".validate") || permission.endsWith(".manage") || permission.endsWith(".dispense");
  if (action === "approve") return permission.endsWith(".approve") || permission.endsWith(".validate") || permission.endsWith(".manage");
  return permission.endsWith(".manage") || permission.endsWith(".admin");
}

const isAdministrationRight = (permission: string) => permission.startsWith(ADMINISTRATION_PREFIX);
const businessPrefixes = (definition: EnterpriseModuleDefinition) => definition.permissionPrefixes.filter((prefix) => !isAdministrationRight(prefix));
const MODULES_WITH_RIGHTS = ENTERPRISE_MODULE_REGISTRY.filter((definition) => businessPrefixes(definition).length);

/**
 * The modules a right opens. The most precise name decides: a right on the cash desk is not a right on the budgets.
 * Only a family that the named module belongs to itself (production, tailoring, education) opens with it, as its positions expect.
 */
const opened = new Map<string, ReadonlySet<string>>();
function modulesOpenedBy(permission: string) {
  const known = opened.get(permission);
  if (known) return known;
  const candidates = MODULES_WITH_RIGHTS
    .map((definition) => ({ definition, prefixes: businessPrefixes(definition).filter((prefix) => permission.startsWith(prefix)) }))
    .filter(({ prefixes }) => prefixes.length);
  const longest = Math.max(0, ...candidates.flatMap(({ prefixes }) => prefixes.map((prefix) => prefix.length)));
  const named = new Set(candidates.filter(({ prefixes }) => prefixes.some((prefix) => prefix.length === longest)).flatMap(({ prefixes }) => prefixes));
  const codes: ReadonlySet<string> = new Set(candidates.filter(({ prefixes }) => prefixes.some((prefix) => named.has(prefix))).map(({ definition }) => definition.code));
  // The names come from saved positions: this memory must not grow without end.
  if (opened.size > 4_000) opened.clear();
  opened.set(permission, codes);
  return codes;
}

const moduleRight = (code: string, suffix: string) => `${MODULE_PREFIX}${code.toLowerCase()}.${suffix}`;

function rightOpensModule(definition: EnterpriseModuleDefinition, permission: string) {
  if (permission.startsWith(MODULE_PREFIX)) return permission.startsWith(moduleRight(definition.code, ""));
  return modulesOpenedBy(permission).has(definition.code);
}

/** The module named by a right written with a module's own name, for the screens that list saved rights. */
export function moduleNamedByRight(permission: string) {
  return permission.startsWith(MODULE_PREFIX) ? MODULES_WITH_RIGHTS.find((definition) => rightOpensModule(definition, permission)) ?? null : null;
}

/** Whether this module can be given by a box of a position or a role. The administration of the company never is. */
export function isDelegableModule(definition: EnterpriseModuleDefinition | null | undefined): definition is EnterpriseModuleDefinition {
  return Boolean(definition && definition.routeKind !== "ADMIN_SECTION" && definition.accessPolicy !== "ADMIN_ONLY" && definition.accessPolicy !== "EXPLICIT_DENY" && businessPrefixes(definition).length);
}

/** The rights one box writes. A name shared with a neighbouring module would open both: the module's own name is written instead. */
export function moduleBoxPermissions(definition: EnterpriseModuleDefinition, action: EnterpriseRightsAction) {
  const own = businessPrefixes(definition).map((prefix) => `${prefix}${SUFFIX[action]}`).filter((permission) => {
    const codes = modulesOpenedBy(permission);
    return codes.size === 1 && codes.has(definition.code);
  });
  return own.length ? own : [moduleRight(definition.code, SUFFIX[action])];
}

export function grantsAllow(definition: EnterpriseModuleDefinition, grants: readonly EnterpriseRightsGrant[], action: EnterpriseRightsAction) {
  return grants.some((grant) => (!grant.modules || grant.modules.has(definition.code))
    && grant.permissions.some((permission) => permissionMatchesAction(permission, action) && rightOpensModule(definition, permission)));
}

/** What a saved position or role gives in one module, for the boxes of its form. */
export function grantedActions(definition: EnterpriseModuleDefinition, grant: EnterpriseRightsGrant) {
  return ENTERPRISE_RIGHTS_ACTIONS.filter((action) => grantsAllow(definition, [grant], action));
}

/** The administration of the company belongs to a position made for it. Written beside the same right of a module, it is not read. */
function withoutBoxAdministration(permissions: string[], positionCode?: string | null) {
  if (positionCode && ADMINISTRATION_POSITIONS.has(positionCode)) return permissions;
  const all = new Set(permissions);
  const people = `${ADMINISTRATION_PREFIX}members.`;
  return permissions.filter((permission) => !isAdministrationRight(permission) || !all.has(permission.startsWith(people)
    ? `health.staff.${permission.slice(people.length)}`
    : `enterprise.identity.${permission.slice(ADMINISTRATION_PREFIX.length)}`));
}

export function positionGrant(position: { permissionsJson?: unknown; positionCode?: string | null } | null | undefined): EnterpriseRightsGrant {
  return { permissions: position ? withoutBoxAdministration(permissionList(position.permissionsJson), position.positionCode) : [], modules: null };
}

/** A role never carries the administration of the company, and opens only the modules it was made for. */
export function roleGrant(role: { permissionsJson: unknown; modulesJson?: unknown }): EnterpriseRightsGrant {
  const modules = Array.isArray(role.modulesJson) ? role.modulesJson.filter((code): code is string => typeof code === "string").map(normalizeEnterpriseModuleCode) : [];
  return {
    permissions: permissionList(role.permissionsJson).filter((permission) => !isAdministrationRight(permission)),
    modules: modules.length ? new Set(modules) : null,
  };
}

/** Everything a person holds, from the position and from each role. The right names alone are for the readers that look for an exact one. */
export function memberRights({ position, roles }: {
  position: { permissionsJson?: unknown; positionCode?: string | null } | null | undefined;
  roles: ReadonlyArray<{ permissionsJson: unknown; modulesJson?: unknown }>;
}) {
  const grants = [positionGrant(position), ...roles.map(roleGrant)].filter((grant) => grant.permissions.length);
  const permissions = new Set(grants.flatMap((grant) => grant.permissions));
  return { grants, permissions, administersCompany: permissions.has(COMPANY_ADMINISTRATION_RIGHT), managesPeople: permissions.has(COMPANY_PEOPLE_RIGHT) };
}

/** The administration a position carries, which no box gives: it is kept until someone takes it away on purpose. */
export function administrationRightsOf(position: { permissionsJson?: unknown; positionCode?: string | null }) {
  return positionGrant(position).permissions.filter(isAdministrationRight);
}

/**
 * What a saved position keeps when its form is saved again: the finer rights the boxes do not show, in the modules whose boxes
 * did not move. In a module whose boxes changed, the boxes alone decide.
 */
export function rightsKeptOnSave(position: { permissionsJson?: unknown; positionCode?: string | null }, boxes: ReadonlyArray<{ moduleCode: string; actions: readonly EnterpriseRightsAction[] }>, shownModules: ReadonlySet<string>) {
  const grant = positionGrant(position);
  const wanted = new Map(boxes.map((box) => [normalizeEnterpriseModuleCode(box.moduleCode), new Set(box.actions)]));
  const moved = new Set(MODULES_WITH_RIGHTS.filter((definition) => isDelegableModule(definition) && shownModules.has(definition.code)).filter((definition) => {
    const now = wanted.get(definition.code) ?? new Set<EnterpriseRightsAction>();
    const before = grantedActions(definition, grant);
    return before.length !== now.size || before.some((action) => !now.has(action));
  }).map((definition) => definition.code));
  return grant.permissions.filter((permission) => !isAdministrationRight(permission) && !permission.startsWith("enterprise.identity.")
    && !MODULES_WITH_RIGHTS.some((definition) => moved.has(definition.code) && rightOpensModule(definition, permission)));
}

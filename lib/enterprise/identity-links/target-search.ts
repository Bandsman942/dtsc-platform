import { prisma } from "@/lib/prisma";

export const IDENTITY_TARGET_KINDS = ["businessPartyId", "businessPartyContactId", "employeeId", "supplierId", "supplierContactId"] as const;

/** Administrative business-record search, scoped to the verified organization. No account directory. */
export async function searchOrganizationIdentityTargets(organizationId: string, input: { query: string; kind: string; page: number }) {
  const { query, kind, page } = input;
  const pageSize = 25;
  const match = { contains: query.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const [parties, contacts, employees, suppliers, supplierContacts] = await Promise.all([
    (!kind || kind === "businessPartyId") ? prisma.enterpriseBusinessParty.findMany({
      where: { organizationId, status: "ACTIVE", archivedAt: null, ...(query ? { OR: [{ id: query }, { legalName: match }, { displayName: match }, { primaryEmail: match }] } : {}) },
      select: {
        id: true,
        partyType: true,
        legalName: true,
        displayName: true,
        primaryEmail: true,
        roles: { where: { status: "ACTIVE", archivedAt: null }, select: { roleCode: true } },
      },
      orderBy: [{ legalName: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    }) : Promise.resolve([]),
    (!kind || kind === "businessPartyContactId") ? prisma.enterpriseBusinessPartyContact.findMany({
      where: { status: "ACTIVE", archivedAt: null, businessParty: { organizationId, archivedAt: null }, ...(query ? { OR: [{ id: query }, { label: match }, { value: match }, { businessParty: { OR: [{ legalName: match }, { displayName: match }] } }] } : {}) },
      select: {
        id: true,
        label: true,
        value: true,
        contactType: true,
        businessParty: { select: { legalName: true, displayName: true, roles: { where: { status: "ACTIVE", archivedAt: null }, select: { roleCode: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    }) : Promise.resolve([]),
    (!kind || kind === "employeeId") ? prisma.enterpriseEmployee.findMany({
      where: { organizationId, archivedAt: null, ...(query ? { OR: [{ id: query }, { displayName: match }, { workEmail: match }, { employeeNumber: match }] } : {}) },
      select: { id: true, displayName: true, workEmail: true, employeeNumber: true },
      orderBy: [{ displayName: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    }) : Promise.resolve([]),
    (!kind || kind === "supplierId") ? prisma.enterpriseSupplier.findMany({
      where: { organizationId, archivedAt: null, supplierType: "PERSON", ...(query ? { OR: [{ id: query }, { legalName: match }, { displayName: match }, { email: match }] } : {}) },
      select: { id: true, legalName: true, displayName: true, email: true },
      orderBy: [{ legalName: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    }) : Promise.resolve([]),
    (!kind || kind === "supplierContactId") ? prisma.enterpriseSupplierContact.findMany({
      where: { organizationId, supplier: { organizationId, archivedAt: null }, ...(query ? { OR: [{ id: query }, { name: match }, { email: match }, { supplier: { OR: [{ legalName: match }, { displayName: match }] } }] } : {}) },
      select: { id: true, name: true, email: true, supplier: { select: { legalName: true, displayName: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    }) : Promise.resolve([]),
  ]);
  const targets = [
    ...parties.slice(0, pageSize).map((party) => ({
      value: party.id,
      kind: "businessPartyId" as const,
      label: `${party.displayName || party.legalName} · ${party.partyType === "PERSON" ? "Personne" : "Organisation"}`,
      suggestedName: party.displayName || party.legalName,
      suggestedEmail: party.primaryEmail || "",
      partyType: party.partyType === "PERSON" ? "PERSON" as const : "ORGANIZATION" as const,
      roleCodes: party.roles.map((role) => role.roleCode),
    })),
    ...contacts.slice(0, pageSize).map((contact) => ({
      value: contact.id,
      kind: "businessPartyContactId" as const,
      label: `${contact.label || contact.value} · Contact de ${contact.businessParty.displayName || contact.businessParty.legalName}`,
      suggestedName: contact.label || contact.businessParty.displayName || contact.businessParty.legalName,
      suggestedEmail: contact.contactType === "EMAIL" ? contact.value : "",
      roleCodes: contact.businessParty.roles.map((role) => role.roleCode),
    })),
    ...suppliers.slice(0, pageSize).map((supplier) => ({
      value: supplier.id,
      kind: "supplierId" as const,
      label: `${supplier.displayName || supplier.legalName} · Fournisseur personne`,
      suggestedName: supplier.displayName || supplier.legalName,
      suggestedEmail: supplier.email || "",
    })),
    ...supplierContacts.slice(0, pageSize).map((contact) => ({
      value: contact.id,
      kind: "supplierContactId" as const,
      label: `${contact.name} · Contact de ${contact.supplier.displayName || contact.supplier.legalName}`,
      suggestedName: contact.name,
      suggestedEmail: contact.email || "",
    })),
    ...employees.slice(0, pageSize).map((employee) => ({
      value: employee.id,
      kind: "employeeId" as const,
      label: `${employee.displayName} · Employé ${employee.employeeNumber}`,
      suggestedName: employee.displayName,
      suggestedEmail: employee.workEmail || "",
    })),
  ];
  return { targets, page, hasMore: [parties, contacts, employees, suppliers, supplierContacts].some(rows => rows.length > pageSize) };
}

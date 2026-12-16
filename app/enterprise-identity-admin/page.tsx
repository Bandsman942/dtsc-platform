import { redirect } from "next/navigation";
import { EnterpriseIdentityAdminPanel } from "@/components/enterprise/identity-links/enterprise-identity-admin-panel";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import { getDashboardUrl } from "@/lib/domains";
import { listOrganizationIdentityLinksPage } from "@/lib/enterprise/identity-links/service";
import {
  canAccessOrganizationAdministration,
  requireActiveOrganizationMembership,
} from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

export default async function EnterpriseIdentityAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ link?: string; createdParty?: string; q?: string; status?: string; page?: string }>;
}) {
  const user = await requireUser();
  const session = await getSession();
  const { link: rawLinkId, createdParty: rawPartyId, q, status, page } = await searchParams;
  const focusedLinkId = typeof rawLinkId === "string" && rawLinkId.length <= 191 ? rawLinkId : undefined;
  const createdPartyId = typeof rawPartyId === "string" && rawPartyId.length <= 191 ? rawPartyId : undefined;
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) redirect(getDashboardUrl());

  const membership = await requireActiveOrganizationMembership(session, organizationId);
  if (!membership || !canAccessOrganizationAdministration(membership.role)) redirect(getDashboardUrl());

  const [listing, parties, contacts, employees, suppliers, supplierContacts] = await Promise.all([
    listOrganizationIdentityLinksPage(organizationId, { query: q, status, page, focusedId: focusedLinkId }),
    prisma.enterpriseBusinessParty.findMany({
      where: { organizationId, status: "ACTIVE", archivedAt: null },
      select: {
        id: true,
        partyType: true,
        legalName: true,
        displayName: true,
        primaryEmail: true,
        roles: { where: { status: "ACTIVE", archivedAt: null }, select: { roleCode: true } },
      },
      orderBy: { legalName: "asc" },
      take: 100,
    }),
    prisma.enterpriseBusinessPartyContact.findMany({
      where: { status: "ACTIVE", archivedAt: null, businessParty: { organizationId, archivedAt: null } },
      select: {
        id: true,
        label: true,
        value: true,
        contactType: true,
        businessParty: { select: { legalName: true, displayName: true, roles: { where: { status: "ACTIVE", archivedAt: null }, select: { roleCode: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.enterpriseEmployee.findMany({
      where: { organizationId, archivedAt: null },
      select: { id: true, displayName: true, workEmail: true, employeeNumber: true },
      orderBy: { displayName: "asc" },
      take: 100,
    }),
    prisma.enterpriseSupplier.findMany({
      where: { organizationId, archivedAt: null, supplierType: "PERSON" },
      select: { id: true, legalName: true, displayName: true, email: true },
      orderBy: { legalName: "asc" },
      take: 100,
    }),
    prisma.enterpriseSupplierContact.findMany({
      where: { organizationId },
      select: { id: true, name: true, email: true, supplier: { select: { legalName: true, displayName: true } } },
      orderBy: { name: "asc" },
      take: 100,
    }),
  ]);

  const createdParty = createdPartyId
    ? await prisma.enterpriseBusinessParty.findFirst({
      where: { id: createdPartyId, organizationId, status: "ACTIVE", archivedAt: null },
      select: {
        id: true, partyType: true, legalName: true, displayName: true, primaryEmail: true,
        roles: { where: { status: "ACTIVE", archivedAt: null }, select: { roleCode: true } },
      },
    })
    : null;
  const extraParty = createdParty && !parties.some((item) => item.id === createdParty.id) ? [createdParty] : [];

  const targets = [
    ...[...extraParty, ...parties].map((party) => ({
      value: party.id,
      kind: "businessPartyId" as const,
      label: `${party.displayName || party.legalName} · ${party.partyType === "PERSON" ? "Personne" : "Organisation"}`,
      suggestedName: party.displayName || party.legalName,
      suggestedEmail: party.primaryEmail || "",
      partyType: party.partyType === "PERSON" ? "PERSON" as const : "ORGANIZATION" as const,
      roleCodes: party.roles.map((role) => role.roleCode),
    })),
    ...contacts.map((contact) => ({
      value: contact.id,
      kind: "businessPartyContactId" as const,
      label: `${contact.label || contact.value} · Contact de ${contact.businessParty.displayName || contact.businessParty.legalName}`,
      suggestedName: contact.label || contact.businessParty.displayName || contact.businessParty.legalName,
      suggestedEmail: contact.contactType === "EMAIL" ? contact.value : "",
      roleCodes: contact.businessParty.roles.map((role) => role.roleCode),
    })),
    ...suppliers.map((supplier) => ({
      value: supplier.id,
      kind: "supplierId" as const,
      label: `${supplier.displayName || supplier.legalName} · Fournisseur personne`,
      suggestedName: supplier.displayName || supplier.legalName,
      suggestedEmail: supplier.email || "",
    })),
    ...supplierContacts.map((contact) => ({
      value: contact.id,
      kind: "supplierContactId" as const,
      label: `${contact.name} · Contact de ${contact.supplier.displayName || contact.supplier.legalName}`,
      suggestedName: contact.name,
      suggestedEmail: contact.email || "",
    })),
    ...employees.map((employee) => ({
      value: employee.id,
      kind: "employeeId" as const,
      label: `${employee.displayName} · Employé ${employee.employeeNumber}`,
      suggestedName: employee.displayName,
      suggestedEmail: employee.workEmail || "",
    })),
  ];

  const project = (link: (typeof listing.links)[number]) => ({
          id: link.id,
          requestedRelationType: link.requestedRelationType,
          requestedRoleCode: link.requestedRoleCode,
          status: link.status,
          purpose: link.purpose,
          revision: link.revision,
          createdAt: link.createdAt.toISOString(),
          person: link.person,
          references: link.references,
  });

  return (
    <AppShell user={user}>
      <EnterpriseIdentityAdminPanel
        organizationId={organizationId}
        organizationName={membership.organization.name}
        targets={targets}
        focusedLinkId={focusedLinkId}
        focusedTargetKey={createdParty ? `businessPartyId:${createdParty.id}` : undefined}
        links={listing.links.map(project)}
        focusedLink={listing.focused ? project(listing.focused) : null}
        pagination={{ total: listing.total, page: listing.page, pageCount: listing.pageCount, query: listing.query, status: listing.status }}

      />
    </AppShell>
  );
}

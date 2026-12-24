"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { EnterprisePurchasesWorkspace } from "@/components/enterprise/core-v2/enterprise-purchases-workspace";
import { EnterpriseSuppliersWorkspace } from "@/components/enterprise/core-v2/enterprise-suppliers-workspace";
import { ProfessionalError, ProfessionalHelp, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { replaceAddress } from "@/components/enterprise/professional/register-parts";
import { ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type ProcurementTab = "PURCHASES" | "SUPPLIERS";
type Choice = { id: string; label: string };
type Lookups = {
  members?: Array<{ id: string; membershipId: string; label: string; role: string; positionTitle: string | null }>;
  departments?: Array<{ id: string; labelFr?: string; name?: string; departmentCode?: string }>;
};

export type ProcurementUiCapabilities = {
  canCreate: boolean;
  canSubmit: boolean;
  canWrite: boolean;
  canApprove: boolean;
  canManage: boolean;
};

export function EnterpriseProcurementOperationsWorkspace({
  organizationId,
  organizationName,
  definition,
  capabilities,
  locale,
}: {
  organizationId: string;
  organizationName: string;
  definition: EnterpriseModuleDefinition;
  capabilities: ProcurementUiCapabilities;
  locale?: string | null;
}) {
  const [members, setMembers] = useState<Choice[]>([]);
  const [departments, setDepartments] = useState<Choice[]>([]);
  const [error, setError] = useState("");
  // The address holds the view: a link leads to a supplier or to a purchase, and a reload keeps the view.
  const address = useSearchParams();
  const tab: ProcurementTab = address.get("purchase") ? "PURCHASES" : address.get("tab") === "SUPPLIERS" || address.get("supplier") || address.get("entityType") === "EnterpriseSupplier" ? "SUPPLIERS" : "PURCHASES";
  const openTab = (next: ProcurementTab) => replaceAddress((params) => {
    ["purchase", "returnMovement", "supplier", "recordId", "entityType"].forEach((name) => params.delete(name));
    if (next === "PURCHASES") params.delete("tab"); else params.set("tab", next);
  });
  const en = locale === "en";

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/professional-lookups?module=SUPPLIERS_PURCHASES`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as Lookups & { message?: string } | null;
        if (!response.ok || !body) throw new Error(body?.message || "Les sélecteurs achats sont indisponibles.");
        if (!active) return;
        setMembers((body.members || []).map((member) => ({ id: member.id, label: `${member.label} · ${member.positionTitle || member.role}` })));
        setDepartments((body.departments || []).map((department) => ({ id: department.id, label: department.labelFr || department.name || department.departmentCode || "Département" })));
      })
      .catch((requestError) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Les sélecteurs achats sont indisponibles.");
      });
    return () => { active = false; };
  }, [organizationId]);

  const tabs = <ProfessionalTabs value={tab} onChange={openTab} label={en ? "Procurement navigation" : "Navigation des achats"}
    items={[{ id: "PURCHASES", label: en ? "Orders" : "Commandes" }, { id: "SUPPLIERS", label: en ? "Suppliers" : "Fournisseurs" }]} />;
  const links = [["CATALOG", en ? "Catalog" : "Catalogue"], ["INVENTORY_LOGISTICS", en ? "Inventory" : "Stock"], ["FINANCE_PAYABLES", en ? "Supplier invoices" : "Factures fournisseurs"]];

  return (
    <ModuleWorkspace density="compact">
      {tab === "SUPPLIERS"
        ? <EnterpriseSuppliersWorkspace organizationId={organizationId} organizationName={organizationName} canWrite={capabilities.canWrite} canManage={capabilities.canManage} locale={locale} tabs={tabs} />
        : <EnterprisePurchasesWorkspace organizationId={organizationId} organizationName={organizationName} members={members} departments={departments} capabilities={capabilities} locale={locale} tabs={tabs} />}
      {error ? <ProfessionalError message={error} /> : null}
      <p className="text-meta text-dtsc-muted">{`${en ? definition.descriptionEn : definition.descriptionFr} ${en ? "A receipt stays linked to its order for the order-receipt-invoice match. No payment is made automatically." : "Une réception reste liée à sa commande pour le rapprochement commande-réception-facture. Aucun paiement n’est automatique."}`}</p>
      <nav aria-label={en ? "Related modules" : "Modules liés"} className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1">
        {links.map(([code, label]) => <Link key={code} href={`/enterprise-modules/${code}`} className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{label}</Link>)}
      </nav>
      <ProfessionalHelp moduleCode="SUPPLIERS_PURCHASES" />
    </ModuleWorkspace>
  );
}

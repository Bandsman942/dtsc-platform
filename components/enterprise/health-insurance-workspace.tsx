"use client";
import Link from "next/link";
import { useAppLocale } from "@/components/i18n/locale-provider";
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { CircleHelp, Eye, Plus, ShieldCheck } from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { useToastMessage } from "@/components/ui/use-toast-message";
const LABEL: Record<string, string> = {
  ACTIVE: "Actif",
  INACTIVE: "Inactif",
  SUSPENDED: "Suspendu",
  ARCHIVED: "Archivé",
  PENDING_VALIDATION: "En attente validation",
  EXPIRED: "Expirée",
  CANCELLED: "Annulée",
  DRAFT: "Brouillon",
  SUBMITTED: "Soumise",
  INTERNAL_REVIEW: "Vérification interne",
  MISSING_DOCUMENTS: "Document manquant",
  WAITING_INSURER: "En attente assureur",
  APPROVED: "Approuvée",
  PARTIAL_APPROVED: "Approuvée partiellement",
  REJECTED: "Refusée",
  USED: "Utilisée",
  CLOSED: "Clôturée",
  NORMAL: "Normale",
  HIGH: "Élevée",
  URGENT: "Urgente",
  CRITICAL: "Critique",
  HEALTH_INSURANCE: "Assurance santé",
  MUTUAL: "Mutuelle",
  PARTNER_COMPANY: "Entreprise conventionnée",
  NGO_PROJECT: "ONG / projet",
  PUBLIC_INSTITUTION: "Institution publique",
  SOCIAL_PROGRAM: "Programme social",
  MEDICAL_PARTNER: "Partenaire médical",
  PRIVATE_PATIENT: "Patient privé",
  OTHER: "Autre",
  CONSULTATION: "Consultation",
  LABORATORY: "Laboratoire",
  PHARMACY: "Pharmacie",
  HOSPITALIZATION: "Hospitalisation",
  EMERGENCY: "Urgence",
  MEDICAL_ACT: "Acte médical",
  NURSING: "Soins infirmiers",
  GLOBAL_INVOICE: "Facture globale",
};

const provider = () => ({
    name: "",
    providerCode: "",
    providerType: "HEALTH_INSURANCE",
    phone: "",
    email: "",
    contactName: "",
    defaultCoverageRate: "",
    defaultCeilingAmount: "",
    directBilling: false,
    preauthorizationRequired: false,
    status: "ACTIVE",
  }),
  coverage = () => ({
    patientId: "",
    insuranceProviderId: "",
    coverageNumber: "",
    cardNumber: "",
    mainPolicyHolder: "",
    coverageRate: "",
    ceilingAmount: "",
    startDate: "",
    endDate: "",
    status: "ACTIVE",
    isPrimary: false,
  }),
  request = (businessDate = "") => ({
    patientId: "",
    patientCoverageId: "",
    insuranceProviderId: "",
    consultationId: "",
    appointmentId: "",
    labRequestId: "",
    pharmacyDispensationId: "",
    invoiceId: "",
    departmentId: "",
    requestType: "CONSULTATION",
    description: "",
    administrativeReason: "",
    priority: "NORMAL",
    requestDate: businessDate,
    desiredResponseDate: "",
    preauthorization: false,
    requestedAmount: "",
    requestedPercentage: "",
    currency: "CDF",
    financialComment: "",
    status: "DRAFT",
    confidentialityLevel: "ADMINISTRATIVE",
  });
export function HealthInsuranceWorkspace({
  organizationId,
}: {
  organizationId: string;
}) {
  const locale = useAppLocale();
  const [d, setD] = useState<any>(null),
    [tab, setTab] = useState("requests"),
    [open, setOpen] = useState(""),
    [form, setForm] = useState<any>(request()),
    [detail, setDetail] = useState<any>(null),
    [action, setAction] = useState<any>(null),
    [amount, setAmount] = useState(""),
    [reason, setReason] = useState(""),
    [message, setMessage] = useState("");
  useToastMessage(message);
  const load = useCallback(async () => {
    const r = await fetch(
        `/api/enterprise/${organizationId}/healthcare/insurance`,
        { cache: "no-store" },
      ),
      b = await r.json().catch(() => null);
    if (r.ok) setD(b);
    else setMessage(b?.message || "Chargement impossible.");
  }, [organizationId]);
  useEffect(() => {
    void load();
  }, [load]);
  const rows =
      tab === "providers"
        ? d?.providers || []
        : tab === "coverages"
          ? d?.coverages || []
          : d?.requests || [],
    list = useSmartList({
      items: rows,
      pageSize: 12,
      getSearchText: useCallback(
        (x: any) => `${x.coverageRequestNumber || ""} ${x.coverageNumber || ""} ${x.name || ""} ${x.patient?.fullName || ""} ${x.insuranceProvider?.name || ""} ${x.status || ""}`,
        [],
      ),
    }),
    metrics = useMemo(
      () => ({
        providers: (d?.providers || []).filter(
          (x: any) => x.status === "ACTIVE",
        ).length,
        covered: (d?.coverages || []).filter((x: any) => x.status === "ACTIVE")
          .length,
        pending: (d?.requests || []).filter((x: any) =>
          [
            "SUBMITTED",
            "INTERNAL_REVIEW",
            "WAITING_INSURER",
            "MISSING_DOCUMENTS",
          ].includes(x.status),
        ).length,
        approved: (d?.requests || []).filter((x: any) =>
          ["APPROVED", "PARTIAL_APPROVED", "USED"].includes(x.status),
        ).length,
        requested: (d?.requests || []).reduce(
          (s: number, x: any) => s + x.requestedAmount,
          0,
        ),
        responsibility: (d?.requests || []).reduce(
          (s: number, x: any) => s + x.patientResponsibilityAmount,
          0,
        ),
      }),
      [d],
    );
  function start(kind: string) {
    setOpen(kind);
    setForm(
      kind === "provider"
        ? provider()
        : kind === "coverage"
          ? coverage()
          : request(typeof d?.businessDate === "string" ? d.businessDate : ""),
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    const path =
        open === "provider"
          ? "providers"
          : open === "coverage"
            ? "coverages"
            : "",
      r = await fetch(
        `/api/enterprise/${organizationId}/healthcare/insurance/${path}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      ),
      b = await r.json().catch(() => null);
    setMessage(b?.message || "Enregistrement terminé.");
    if (r.ok) {
      setOpen("");
      await load();
    }
  }
  async function run() {
    if (!action) return;
    const body =
      action.kind === "approve"
        ? { action: "approve", approvedAmount: amount, comment: reason }
        : action.kind === "missing_documents"
          ? {
              action: "missing_documents",
              documents: ["Document justificatif"],
              reason,
            }
          : { action: action.kind, reason };
    const r = await fetch(
        `/api/enterprise/${organizationId}/healthcare/insurance/${action.record.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      ),
      b = await r.json().catch(() => null);
    setMessage(b?.message || "Action terminée.");
    if (r.ok) {
      setAction(null);
      setDetail(null);
      await load();
    }
  }
  return (
    <section className="min-w-0 space-y-4 overflow-x-hidden rounded-2xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-5">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h3 className="text-xl font-black">Assurances & prises en charge</h3>
          <p className="text-sm text-dtsc-muted">
            Organismes payeurs, couvertures patient, décisions et application
            aux factures.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {d?.permissions?.canCreate && (
            <Link href="/enterprise-insurance/verify" className="inline-flex min-h-10 items-center rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 text-sm font-bold text-dtsc-ink hover:bg-cyan-500/15">
              {locale === "en" ? "Verify an MSO card" : "Vérifier une carte MSO"}
            </Link>
          )}
          {d?.permissions?.canSubmit && (
            <Link href="/enterprise-insurance/invoices" className="inline-flex min-h-10 items-center rounded-xl border border-dtsc-border px-3 text-sm font-bold text-dtsc-ink hover:bg-dtsc-page">
              {locale === "en" ? "HIRMS invoice submissions" : "Transmissions HIRMS"}
            </Link>
          )}
          {d?.permissions?.canManageProviders && (
            <Button onClick={() => start("provider")} variant="outline">
              <Plus />
              Organisme
            </Button>
          )}
          {d?.permissions?.canManageCoverages && (
            <Button onClick={() => start("coverage")} variant="outline">
              <Plus />
              Couverture
            </Button>
          )}
          {d?.permissions?.canCreate && (
            <Button
              onClick={() => start("request")}
              className="bg-[#002b5b] text-white"
            >
              <Plus />
              Prise en charge
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
        {Object.entries(metrics).map(([k, v]) => (
          <article
            key={k}
            className="rounded-xl border border-dtsc-border bg-dtsc-page p-3"
          >
            <p className="text-xs font-black uppercase text-dtsc-muted">
              {
                (
                  {
                    providers: "Organismes actifs",
                    covered: "Patients couverts",
                    pending: "En attente",
                    approved: "Approuvées",
                    requested: "Montant demandé",
                    responsibility: "Reste patient",
                  } as any
                )[k]
              }
            </p>
            <p className="text-xl font-black text-cyan-700 dark:text-cyan-300">
              {Number(v).toLocaleString("fr-FR")}
            </p>
          </article>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {[
          ["requests", "Demandes"],
          ["providers", "Organismes"],
          ["coverages", "Couvertures"],
        ].map((x) => (
          <Button
            key={x[0]}
            variant={tab === x[0] ? "default" : "outline"}
            onClick={() => { setTab(x[0]); list.setPage(1); }}
          >
            {x[1]}
          </Button>
        ))}
      </div>
      <ListControls
        query={list.query}
        onQueryChange={list.setQuery}
        page={list.page}
        pageCount={list.pageCount}
        totalCount={rows.length}
        filteredCount={list.filteredCount}
        onPageChange={list.setPage}
        placeholder="Patient, organisme ou numéro..."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.paginatedItems.map((x: any) => (
          <Card
            key={x.id}
            x={x}
            tab={tab}
            permissions={d?.permissions || {}}
            detail={setDetail}
            action={(kind: string) => setAction({ record: x, kind })}
          />
        ))}
      </div>
      {list.filteredCount === 0 && (
        <p className="rounded-xl border border-dashed p-5 text-sm text-dtsc-muted">
          {rows.length ? "Aucun résultat pour cette recherche." : "Aucun enregistrement pour cette entreprise."}
        </p>
      )}
      <Dialog
        open={Boolean(open)}
        onClose={() => setOpen("")}
        title={
          open === "provider"
            ? "Nouvel organisme payeur"
            : open === "coverage"
              ? "Nouvelle couverture patient"
              : "Nouvelle demande de prise en charge"
        }
        description="Formulaire métier validé et isolé dans l’entreprise active."
        className="h-[94dvh] max-w-6xl"
      >
        <InsuranceForm
          kind={open}
          form={form}
          setForm={setForm}
          d={d}
          save={save}
        />
      </Dialog>
      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.coverageRequestNumber || detail?.name || "Détail"}
        description="Informations, montants et historique."
      >
        {detail && (
          <Detail
            x={detail}
            tab={tab}
            permissions={d?.permissions || {}}
            action={(kind: string) => setAction({ record: detail, kind })}
          />
        )}
      </Dialog>
      <Dialog
        open={Boolean(action)}
        onClose={() => setAction(null)}
        title="Décision sur la prise en charge"
        description="Cette action sensible sera historisée."
      >
        {action?.kind === "approve" && (
          <F l="Montant approuvé" h="Ne peut pas dépasser le montant demandé.">
            <Input
              type="number"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </F>
        )}{" "}
        {!["submit", "apply_invoice", "close"].includes(action?.kind) && (
          <F
            l="Motif ou commentaire"
            h="Justification conservée dans l’historique."
          >
            <textarea
              className={area}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </F>
        )}
        <Button
          className="mt-4 bg-[#002b5b] text-white"
          onClick={() => void run()}
        >
          Confirmer
        </Button>
      </Dialog>
    </section>
  );
}
function Card({
  x,
  tab,
  permissions,
  detail,
  action,
}: {
  x: any;
  tab: string;
  permissions: any;
  detail: (x: any) => void;
  action: (k: string) => void;
}) {
  const items: ActionMenuItem[] = [
    {
      key: "detail",
      label: "Voir le détail",
      icon: Eye,
      onSelect: () => detail(x),
    },
  ];
  if (tab === "requests") {
    if (permissions.canSubmit && x.status === "DRAFT")
      items.push({
        key: "submit",
        label: "Soumettre",
        icon: ShieldCheck,
        onSelect: () => action("submit"),
      });
    if (
      permissions.canApprove &&
      [
        "SUBMITTED",
        "INTERNAL_REVIEW",
        "WAITING_INSURER",
        "MISSING_DOCUMENTS",
      ].includes(x.status)
    )
      items.push({
        key: "approve",
        label: "Approuver",
        icon: ShieldCheck,
        onSelect: () => action("approve"),
      });
    if (
      permissions.canReject &&
      !["APPROVED", "USED", "CLOSED", "CANCELLED"].includes(x.status)
    )
      items.push({
        key: "reject",
        label: "Refuser",
        icon: ShieldCheck,
        onSelect: () => action("reject"),
      });
    if (
      permissions.canApply &&
      x.invoiceId &&
      ["APPROVED", "PARTIAL_APPROVED"].includes(x.status) &&
      !x.appliedToInvoice
    )
      items.push({
        key: "apply",
        label: "Appliquer à la facture",
        icon: ShieldCheck,
        onSelect: () => action("apply_invoice"),
      });
  }
  return (
    <article className="relative min-w-0 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 pr-14">
      <div className="absolute right-3 top-3">
        <ActionMenu items={items} />
      </div>
      <button className="min-w-0 text-left" onClick={() => detail(x)}>
        <p className="text-xs font-black uppercase text-cyan-700 dark:text-cyan-300">
          {x.coverageRequestNumber ||
            LABEL[x.providerType] ||
            "Couverture patient"}
        </p>
        <h4 className="truncate font-black">
          {x.patient?.fullName || x.name || x.insuranceProvider?.name}
        </h4>
        <p className="text-sm text-dtsc-muted">{LABEL[x.status] || x.status}</p>
        {tab === "requests" && (
          <p className="mt-2 font-black">
            {x.requestedAmount.toLocaleString("fr-FR")} {x.currency} · approuvé{" "}
            {x.approvedAmount.toLocaleString("fr-FR")}
          </p>
        )}
      </button>
    </article>
  );
}
function InsuranceForm({
  kind,
  form,
  setForm,
  d,
  save,
}: {
  kind: string;
  form: any;
  setForm: (v: any) => void;
  d: any;
  save: (e: FormEvent) => Promise<void>;
}) {
  const c = (k: string, v: any) => setForm((x: any) => ({ ...x, [k]: v })),
    patient = form.patientId;
  return (
    <form onSubmit={save} className="grid min-w-0 gap-4 overflow-x-hidden">
      {kind === "provider" ? (
        <>
          <Section t="Identification et contacts">
            <G>
              <F l="Nom de l’organisme" h="Nom commercial ou institutionnel.">
                <Input
                  required
                  value={form.name}
                  onChange={(e) => c("name", e.target.value)}
                />
              </F>
              <Choice
                l="Type d’organisme"
                v={form.providerType}
                set={(v) => c("providerType", v)}
                values={[
                  "HEALTH_INSURANCE",
                  "MUTUAL",
                  "PARTNER_COMPANY",
                  "NGO_PROJECT",
                  "PUBLIC_INSTITUTION",
                  "SOCIAL_PROGRAM",
                  "MEDICAL_PARTNER",
                  "PRIVATE_PATIENT",
                  "OTHER",
                ]}
              />
              <F l="Téléphone" h="Contact principal de l’organisme.">
                <Input
                  value={form.phone}
                  onChange={(e) => c("phone", e.target.value)}
                />
              </F>
              <F l="Email" h="Adresse de contact officielle.">
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => c("email", e.target.value)}
                />
              </F>
            </G>
          </Section>
          <Section t="Conditions de couverture">
            <G>
              <F
                l="Taux par défaut (%)"
                h="Taux proposé lors d’une nouvelle couverture."
              >
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={form.defaultCoverageRate}
                  onChange={(e) => c("defaultCoverageRate", e.target.value)}
                />
              </F>
              <F
                l="Plafond par défaut"
                h="Plafond indicatif de prise en charge."
              >
                <Input
                  type="number"
                  min="0"
                  value={form.defaultCeilingAmount}
                  onChange={(e) => c("defaultCeilingAmount", e.target.value)}
                />
              </F>
              <Check
                l="Facturation directe"
                checked={form.directBilling}
                set={(v) => c("directBilling", v)}
              />
              <Check
                l="Validation préalable requise"
                checked={form.preauthorizationRequired}
                set={(v) => c("preauthorizationRequired", v)}
              />
            </G>
          </Section>
        </>
      ) : kind === "coverage" ? (
        <>
          <Section t="Patient et organisme">
            <G>
              <Select
                l="Patient"
                v={form.patientId}
                set={(v) => c("patientId", v)}
                rows={d?.patients || []}
                label={(x: any) => `${x.patientNumber} · ${x.fullName}`}
              />
              <Select
                l="Organisme payeur"
                v={form.insuranceProviderId}
                set={(v) => c("insuranceProviderId", v)}
                rows={(d?.providers || []).filter(
                  (x: any) => x.status === "ACTIVE",
                )}
                label={(x: any) => x.name}
              />
            </G>
          </Section>
          <Section t="Informations d’assurance">
            <G>
              <F l="Numéro assuré" h="Référence attribuée par l’organisme.">
                <Input
                  value={form.coverageNumber}
                  onChange={(e) => c("coverageNumber", e.target.value)}
                />
              </F>
              <F l="Numéro de carte" h="Numéro visible sur la carte assurance.">
                <Input
                  value={form.cardNumber}
                  onChange={(e) => c("cardNumber", e.target.value)}
                />
              </F>
              <F l="Taux de couverture (%)" h="Taux applicable au patient.">
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={form.coverageRate}
                  onChange={(e) => c("coverageRate", e.target.value)}
                />
              </F>
              <F l="Plafond" h="Montant maximal applicable.">
                <Input
                  type="number"
                  min="0"
                  value={form.ceilingAmount}
                  onChange={(e) => c("ceilingAmount", e.target.value)}
                />
              </F>
              <F l="Date de début" h="Début de validité.">
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => c("startDate", e.target.value)}
                />
              </F>
              <F l="Date de fin" h="Fin de validité à surveiller.">
                <Input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => c("endDate", e.target.value)}
                />
              </F>
              <Check
                l="Couverture principale"
                checked={form.isPrimary}
                set={(v) => c("isPrimary", v)}
              />
            </G>
          </Section>
        </>
      ) : (
        <>
          <Section t="Patient et organisme payeur">
            <G>
              <Select
                l="Patient"
                v={patient}
                set={(v) => c("patientId", v)}
                rows={d?.patients || []}
                label={(x: any) => `${x.patientNumber} · ${x.fullName}`}
              />
              <Select
                l="Couverture active"
                v={form.patientCoverageId}
                set={(v) => {
                  const q = (d?.coverages || []).find((x: any) => x.id === v);
                  c("patientCoverageId", v);
                  if (q) c("insuranceProviderId", q.insuranceProviderId);
                }}
                rows={(d?.coverages || []).filter(
                  (x: any) => x.patientId === patient && x.status === "ACTIVE",
                )}
                label={(x: any) =>
                  `${x.insuranceProvider.name} · ${x.coverageNumber || "sans numéro"}`
                }
              />
              <Select
                l="Organisme payeur"
                v={form.insuranceProviderId}
                set={(v) => c("insuranceProviderId", v)}
                rows={(d?.providers || []).filter(
                  (x: any) => x.status === "ACTIVE",
                )}
                label={(x: any) => x.name}
              />
            </G>
          </Section>
          <Section t="Contexte médical et financier">
            <G>
              <Select
                l="Facture liée"
                v={form.invoiceId}
                set={(v) => {
                  const i = (d?.invoices || []).find((x: any) => x.id === v);
                  c("invoiceId", v);
                  if (i)
                    c(
                      "requestedAmount",
                      String(i.patientAmount || i.totalAmount),
                    );
                }}
                rows={(d?.invoices || []).filter(
                  (x: any) => !patient || x.patientId === patient,
                )}
                label={(x: any) =>
                  `${x.invoiceNumber} · ${x.patientAmount} ${x.currency}`
                }
              />
              <Select
                l="Consultation liée"
                v={form.consultationId}
                set={(v) => c("consultationId", v)}
                rows={(d?.consultations || []).filter(
                  (x: any) => !patient || x.patientId === patient,
                )}
                label={(x: any) => x.consultationNumber}
              />
              <Select
                l="Demande laboratoire"
                v={form.labRequestId}
                set={(v) => c("labRequestId", v)}
                rows={(d?.labs || []).filter(
                  (x: any) => !patient || x.patientId === patient,
                )}
                label={(x: any) => `${x.labRequestNumber} · ${x.testLabel}`}
              />
              <Choice
                l="Type de demande"
                v={form.requestType}
                set={(v) => c("requestType", v)}
                values={[
                  "CONSULTATION",
                  "LABORATORY",
                  "PHARMACY",
                  "HOSPITALIZATION",
                  "EMERGENCY",
                  "MEDICAL_ACT",
                  "NURSING",
                  "GLOBAL_INVOICE",
                  "OTHER",
                ]}
              />
              <Choice
                l="Priorité"
                v={form.priority}
                set={(v) => c("priority", v)}
                values={["NORMAL", "HIGH", "URGENT", "CRITICAL"]}
              />
              <F l="Montant demandé" h="Montant positif validé côté serveur.">
                <Input
                  required
                  type="number"
                  min="0.01"
                  value={form.requestedAmount}
                  onChange={(e) => c("requestedAmount", e.target.value)}
                />
              </F>
              <F l="Description" h="Objet administratif clair de la demande.">
                <Input
                  value={form.description}
                  onChange={(e) => c("description", e.target.value)}
                />
              </F>
            </G>
          </Section>
        </>
      )}
      <Button className="bg-[#002b5b] text-white">Enregistrer</Button>
    </form>
  );
}
function Detail({
  x,
  tab,
  permissions,
  action,
}: {
  x: any;
  tab: string;
  permissions: any;
  action: (k: string) => void;
}) {
  return (
    <div className="grid gap-4">
      {tab === "requests" && (
        <div className="flex flex-wrap gap-2">
          {permissions.canSubmit && x.status === "DRAFT" && (
            <Button onClick={() => action("submit")}>Soumettre</Button>
          )}
          {permissions.canApprove &&
            ["SUBMITTED", "MISSING_DOCUMENTS"].includes(x.status) && (
              <Button onClick={() => action("approve")}>Approuver</Button>
            )}
          {permissions.canReject &&
            !["APPROVED", "USED", "CLOSED"].includes(x.status) && (
              <Button variant="outline" onClick={() => action("reject")}>
                Refuser
              </Button>
            )}
          {permissions.canApply &&
            x.invoiceId &&
            ["APPROVED", "PARTIAL_APPROVED"].includes(x.status) &&
            !x.appliedToInvoice && (
              <Button onClick={() => action("apply_invoice")}>
                Appliquer à la facture
              </Button>
            )}
        </div>
      )}
      <Section t="Résumé">
        <G>
          {Object.entries(x)
            .filter(([, v]) =>
              ["string", "number", "boolean"].includes(typeof v),
            )
            .slice(0, 16)
            .map(([k, v]) => (
              <article key={k} className="rounded-xl bg-dtsc-surface p-3">
                <p className="text-xs font-black uppercase text-dtsc-muted">
                  {LABEL[k] || k.replaceAll(/([A-Z])/g, " $1")}
                </p>
                <p className="break-words text-sm font-bold">
                  {LABEL[String(v)] || String(v)}
                </p>
              </article>
            ))}
        </G>
      </Section>
      {x.events?.length > 0 && (
        <Section t="Historique">
          {x.events.map((e: any) => (
            <p key={e.id} className="rounded-xl bg-dtsc-surface p-3 text-sm">
              {e.summary} · {e.actor.name} ·{" "}
              {new Date(e.createdAt).toLocaleString("fr-FR")}
            </p>
          ))}
        </Section>
      )}
    </div>
  );
}
function F({ l, h, children }: { l: string; h: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="flex items-center gap-1 text-xs font-black uppercase text-dtsc-muted">
        {l}
        <span title={h} aria-label={`${l} : ${h}`}>
          <CircleHelp className="h-3.5 w-3.5" />
        </span>
      </span>
      {children}
    </label>
  );
}
function Select({
  l,
  v,
  set,
  rows,
  label,
}: {
  l: string;
  v: string;
  set: (v: string) => void;
  rows: any[];
  label: (x: any) => string;
}) {
  return (
    <F
      l={l}
      h={`Sélectionnez ${l.toLowerCase()} dans les données de cette entreprise.`}
    >
      <select
        required
        className={select}
        value={v}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">Sélectionner...</option>
        {rows.map((x) => (
          <option key={x.id} value={x.id}>
            {label(x)}
          </option>
        ))}
      </select>
    </F>
  );
}
function Choice({
  l,
  v,
  set,
  values,
}: {
  l: string;
  v: string;
  set: (v: string) => void;
  values: string[];
}) {
  return (
    <F l={l} h={`Choisissez ${l.toLowerCase()}.`}>
      <select
        className={select}
        value={v}
        onChange={(e) => set(e.target.value)}
      >
        {values.map((x) => (
          <option key={x} value={x}>
            {LABEL[x] || x}
          </option>
        ))}
      </select>
    </F>
  );
}
function Check({
  l,
  checked,
  set,
}: {
  l: string;
  checked: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded-xl border p-3 text-sm font-bold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => set(e.target.checked)}
      />
      {l}
    </label>
  );
}
function Section({ t, children }: { t: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
      <h4 className="font-black text-cyan-700 dark:text-cyan-300">{t}</h4>
      {children}
    </section>
  );
}
function G({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-3 md:grid-cols-2">{children}</div>;
}
const select =
    "h-11 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm",
  area =
    "min-h-28 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface p-3";

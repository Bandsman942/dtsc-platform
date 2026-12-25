"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye } from "lucide-react";
import { ProfessionalReportView } from "@/components/reports/professional-report-view";
import { safeFinanceError } from "@/components/enterprise/professional/finance-professional-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { buildFinancialStatementProfessionalReport } from "@/lib/reporting/finance-professional-report";

type StatementDetail = {
  id: string;
  statementType: string;
  periodStart: string;
  periodEnd: string;
  currencyCode: string;
  status: string;
  snapshotJson: unknown;
  generatedAt: string;
  publishedAt?: string | null;
};

export function FinancialStatementReportDialog({
  organizationId,
  organizationName,
  organizationLogoUrl,
  statementId,
  locale,
  open: heldOpen,
  onClose,
  action,
}: {
  organizationId: string;
  organizationName: string;
  organizationLogoUrl?: string | null;
  statementId: string;
  locale?: string | null;
  /** Opened by a list: the statement is then the record itself, and draws no button of its own. */
  open?: boolean;
  onClose?: () => void;
  action?: ReactNode;
}) {
  const [ownOpen, setOpen] = useState(false);
  const held = heldOpen !== undefined;
  const open = held ? heldOpen : ownOpen;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statement, setStatement] = useState<StatementDetail | null>(null);
  const en = String(locale || "fr").toLowerCase().startsWith("en");

  const model = useMemo(() => statement ? buildFinancialStatementProfessionalReport({ statement, organizationName, locale }) : null, [locale, organizationName, statement]);

  async function showReport() {
    setOpen(true);
    if (statement) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/financial-statements/${statementId}`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { statement?: StatementDetail; error?: string; message?: string } | null;
      if (!response.ok || !body?.statement) throw Object.assign(new Error(body?.message || body?.error || ""), { code: body?.error, status: response.status });
      setStatement(body.statement);
    } catch (loadError) {
      setError(safeFinanceError(loadError, en ? "Unable to load the financial statement." : "Chargement de l’état financier impossible.", en ? "en" : "fr"));
    } finally {
      setLoading(false);
    }
  }

  const show = useRef(showReport);
  useEffect(() => { show.current = showReport; });
  useEffect(() => { if (held && heldOpen && statementId) void show.current(); }, [held, heldOpen, statementId]);

  return (
    <>
      {held ? null : <Button size="sm" variant="outline" type="button" onClick={() => void showReport()}>
        <Eye className="h-4 w-4" />{en ? "View report" : "Voir le rapport"}
      </Button>}
      <Dialog
        open={open}
        onClose={() => { setOpen(false); onClose?.(); }}
        footer={action}
        title={en ? "Financial statement" : "État financier"}
        description={en ? "As the books stood when it was generated." : "Tel que les comptes étaient au moment où il a été généré."}
        className="h-[96dvh] max-w-6xl"
      >
        {loading ? <div className="grid min-h-64 place-items-center text-body text-dtsc-muted">{en ? "Preparing report…" : "Préparation du rapport…"}</div> : null}
        {error ? <div role="alert" className="rounded-control bg-dtsc-danger-soft px-3 py-2 text-body text-dtsc-danger">{error}</div> : null}
        {model ? <ProfessionalReportView model={model} locale={locale} logoUrl={organizationLogoUrl} /> : null}
      </Dialog>
    </>
  );
}

"use client";

import { FileImage, FileSpreadsheet, FileText, FileWarning } from "lucide-react";
import { professionalErpDate, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalApiError, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { workText, type Choice } from "@/components/enterprise/professional/work-parts";
import { statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreIntlLocale, enterpriseCoreT, type EnterpriseCoreKey } from "@/lib/enterprise-core-i18n";
import type { DocumentAction } from "@/lib/enterprise/procurement/document-rules";

export type DocumentRow = {
  id: string; revision: number; title: string; description: string | null; documentType: string; category: string | null; status: string; visibility: string;
  ownerUserId: string | null; holderIds: string[]; holderName: string | null; departmentId: string | null; department: { labelFr: string; labelEn: string } | null;
  currentVersion: number; file: { name: string; mimeType: string; size: number } | null; expiresDay: string | null; expiry: { days: number; state: "EXPIRED" | "SOON" | "LATER" } | null;
  sharedWith: number | null; createdAt: string; updatedAt: string; archived: boolean; actions: DocumentAction[];
};
export type DocumentPerson = { userId: string; name: string | null; level: string };
export type DocumentLink = { id: string; removable: boolean; type: string; label: string | null; reference: string | null; title: string | null; relatedEntityType: string | null; date: string | null; status: string | null; url: string | null };
export type DocumentRecord = DocumentRow & {
  authorName: string | null; people: DocumentPerson[] | null; links: DocumentLink[];
  versions: Array<{ id: string; number: number; name: string; mimeType: string; size: number; by: string | null; at: string; current: boolean }>;
};
export type LinkTargetChoice = { id: string; reference?: string | null; title?: string | null; status?: string | null; date?: string | null; relatedEntityType?: string | null };

export const documentTypeIds = ["GENERAL", "CONTRACT", "CERTIFICATE", "QUOTE", "PURCHASE_ORDER", "SUPPLIER_INVOICE", "DELIVERY_NOTE", "RECEIPT_PROOF", "TAX_DOCUMENT"] as const;
export const visibilityIds = ["RESTRICTED", "DEPARTMENT", "ORGANIZATION"] as const;
export const linkTypeIds = ["EnterpriseContract", "EnterpriseTask", "EnterpriseRequest", "EnterpriseApproval", "EnterpriseMeeting", "EnterpriseSupplier", "EnterprisePurchase", "EnterpriseProject", "EnterpriseAsset"] as const;
export type LinkTypeId = (typeof linkTypeIds)[number];
export const DOCUMENT_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp";

export function localizedChoice(locale: string | null | undefined, prefix: string, id: string): Choice {
  return { id, label: enterpriseCoreT(locale, `${prefix}.${id}` as EnterpriseCoreKey) };
}
export const documentTypeLabel = (locale: string | null | undefined, value: string) => enterpriseCoreT(locale, `documents.type.${value}` as EnterpriseCoreKey);
export const visibilityLabel = (locale: string | null | undefined, value: string) => enterpriseCoreT(locale, `documents.visibility.${value}` as EnterpriseCoreKey);
/** What a linked record is called: an approval has no name of its own, it says what it bears on. */
export function linkTargetLabel(locale: ProfessionalErpLocale, target: LinkTargetChoice) {
  const relatedType = target.relatedEntityType ? enterpriseCoreT(locale, `documents.target.${target.relatedEntityType}` as EnterpriseCoreKey) : "";
  return [target.reference, target.title, relatedType, target.status ? statusLabel(locale, target.status) : "", target.date ? professionalErpDate(target.date, locale) : ""].filter(Boolean).join(" · ") || enterpriseCoreT(locale, "common.notSpecified");
}

const KINDS: Record<string, string> = { "application/pdf": "PDF", "application/msword": "Word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word", "application/vnd.ms-excel": "Excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel" };
export function fileWords(locale: ProfessionalErpLocale, file: { name: string; mimeType: string; size: number }) {
  const kind = KINDS[file.mimeType] || (file.mimeType.startsWith("image/") ? "Image" : file.name.split(".").pop()?.toUpperCase() || "");
  const t = workText(locale);
  const kilo = file.size / 1024;
  const size = kilo < 1000 ? t("dc.kilo", { size: Math.max(1, Math.round(kilo)) }) : t("dc.mega", { size: new Intl.NumberFormat(enterpriseCoreIntlLocale(locale), { maximumFractionDigits: 1 }).format(kilo / 1024) });
  return [kind, size].filter(Boolean).join(", ");
}
export function DocumentIcon({ document }: { document: Pick<DocumentRow, "file"> }) {
  const Icon = !document.file ? FileWarning : KINDS[document.file.mimeType] === "Excel" ? FileSpreadsheet : document.file.mimeType.startsWith("image/") ? FileImage : FileText;
  return <span className="flex size-10 items-center justify-center rounded-control border border-dtsc-border bg-dtsc-surface text-dtsc-blue"><Icon className="size-5" aria-hidden="true" /></span>;
}

export function expiryWords(locale: ProfessionalErpLocale, expiry: DocumentRow["expiry"]) {
  const t = workText(locale);
  if (!expiry || expiry.state === "LATER") return "";
  const { days } = expiry;
  return days < -1 ? t("dc.expiredSince", { count: -days }) : days === -1 ? t("dc.expiredYesterday") : days === 0 ? t("dc.expiresToday") : days === 1 ? t("dc.expiresTomorrow") : t("dc.expiresIn", { count: days });
}
/** What asks for something first: a date that is near, or a file that was never added. */
export function DocumentStanding({ document, locale, inRecord = false }: { document: DocumentRow; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = workText(locale);
  const late = expiryWords(locale, document.expiry);
  const missing = !document.file && !document.archived;
  const quiet = !late && !missing && !document.archived;
  if (quiet && document.visibility === "ORGANIZATION") return inRecord ? <RegisterStanding inRecord><StatusBadge>{t("dc.seen.ORGANIZATION")}</StatusBadge></RegisterStanding> : null;
  return <RegisterStanding inRecord={inRecord}>
    {document.archived ? <StatusBadge>{t("dc.archivedOne")}</StatusBadge> : null}
    {missing ? <StatusBadge tone="warning">{t("dc.missing")}</StatusBadge> : null}
    {late && !document.archived ? <StatusBadge tone={document.expiry?.state === "EXPIRED" ? "danger" : "warning"}>{late}</StatusBadge> : null}
    {document.visibility !== "ORGANIZATION" && (quiet || inRecord) ? <StatusBadge>{t("dc.limited")}</StatusBadge> : null}
  </RegisterStanding>;
}

const REFUSED: Record<number, string> = { 413: "FILE_TOO_LARGE", 415: "FILE_TYPE" };
/** Sends a file with the version of the record it was read on. */
export async function sendFile(url: string, revision: number, file: File) {
  const form = new FormData();
  form.set("file", file);
  form.set("revision", String(revision));
  const response = await fetch(url, { method: "POST", body: form });
  const body = await response.json().catch(() => null) as { error?: string; message?: string } | null;
  if (!response.ok) throw new ProfessionalApiError({ code: REFUSED[response.status] || (response.status >= 500 ? "FILE_NOT_STORED" : body?.error || "FAILED"), clientMessage: body?.message || null, details: null, status: response.status });
}
export const readLinkChoices = (endpoint: string, type: LinkTypeId) => professionalRequest<{ targets: LinkTargetChoice[] }>(`${endpoint}/link-targets?type=${encodeURIComponent(type)}`).then((body) => body.targets);

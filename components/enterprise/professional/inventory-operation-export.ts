import { professionalErpDate, professionalErpEnumLabel, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { inventoryQuantityExportValue, localizeInventoryQuantity } from "@/lib/enterprise/inventory/quantity-display";

type ItemName = { code: string; name: string; unit: string };
/** The names the screen already holds: the lists of counts and adjustments only carry identifiers. */
export type InventoryExportNames = {
  locale: ProfessionalErpLocale;
  item: (id: string) => ItemName | undefined;
  warehouse: (id: string) => string;
};
type CountRow = { reference: string; status: string; countType: string; warehouseId: string; submittedAt: string | null; lines: Array<{ inventoryItemId: string; expectedQuantity: string | number; countedQuantity: string | number | null; varianceQuantity: string | number | null }> };
type AdjustmentRow = { reference: string; status: string; adjustmentType: string; lossReason?: string | null; inventoryItemId: string; warehouseId: string; quantity: string | number; reason: string; createdAt?: string | null; inventoryItem?: { catalogItem?: { code: string; name: string } } };

const column = <Row,>(key: string, labelFr: string, labelEn: string, get: (row: Row) => string | number): FinanceExportColumn => ({ key, labelFr, labelEn, get: (row) => get(row as Row) });
const day = (value: string | null | undefined, locale: ProfessionalErpLocale) => value ? professionalErpDate(value, locale) : "";

/** One line per count: what the system expected, what was counted, and the difference, each with its unit. */
export function inventoryCountExportColumns({ locale, item, warehouse }: InventoryExportNames): FinanceExportColumn[] {
  const en = locale === "en";
  const quantity = (value: string | number | null, unit = "") => value === null ? "—" : `${localizeInventoryQuantity(String(value), locale)} ${unit}`.trim();
  return [
    column<CountRow>("reference", "Référence", "Reference", (row) => row.reference),
    column<CountRow>("status", "Statut", "Status", (row) => professionalErpEnumLabel(locale, "inventoryStatus", row.status)),
    column<CountRow>("type", "Type", "Type", (row) => professionalErpEnumLabel(locale, "countType", row.countType)),
    column<CountRow>("warehouse", "Entrepôt", "Warehouse", (row) => warehouse(row.warehouseId)),
    column<CountRow>("submitted", "Date de soumission", "Submitted on", (row) => day(row.submittedAt, locale)),
    column<CountRow>("count", "Articles comptés", "Items counted", (row) => row.lines.length),
    column<CountRow>("lines", "Théorique, compté et écart", "Expected, counted and difference", (row) => row.lines.map((line) => {
      const known = item(line.inventoryItemId);
      return [known?.code, known?.name || (en ? "Item to check" : "Article à vérifier"),
        `${en ? "expected" : "théorique"} ${quantity(line.expectedQuantity, known?.unit)}`,
        `${en ? "counted" : "compté"} ${quantity(line.countedQuantity, known?.unit)}`,
        `${en ? "difference" : "écart"} ${quantity(line.varianceQuantity, known?.unit)}`].filter(Boolean).join(" · ");
    }).join(" | ")),
  ];
}

export function stockAdjustmentExportColumns({ locale, item, warehouse }: InventoryExportNames): FinanceExportColumn[] {
  const en = locale === "en";
  return [
    column<AdjustmentRow>("reference", "Référence", "Reference", (row) => row.reference),
    column<AdjustmentRow>("status", "Statut", "Status", (row) => professionalErpEnumLabel(locale, "inventoryStatus", row.status)),
    column<AdjustmentRow>("code", "Code article", "Item code", (row) => row.inventoryItem?.catalogItem?.code || item(row.inventoryItemId)?.code || ""),
    column<AdjustmentRow>("item", "Article", "Item", (row) => row.inventoryItem?.catalogItem?.name || item(row.inventoryItemId)?.name || ""),
    column<AdjustmentRow>("warehouse", "Entrepôt", "Warehouse", (row) => warehouse(row.warehouseId)),
    column<AdjustmentRow>("direction", "Sens", "Direction", (row) => row.lossReason ? (en ? "Stock loss" : "Perte de stock") : professionalErpEnumLabel(locale, "adjustmentType", row.adjustmentType)),
    column<AdjustmentRow>("quantity", "Quantité", "Quantity", (row) => inventoryQuantityExportValue(String(row.quantity))),
    column<AdjustmentRow>("unit", "Unité", "Unit", (row) => item(row.inventoryItemId)?.unit || ""),
    column<AdjustmentRow>("reason", "Motif", "Reason", (row) => row.reason),
    column<AdjustmentRow>("requested", "Date de demande", "Requested on", (row) => day(row.createdAt, locale)),
  ];
}

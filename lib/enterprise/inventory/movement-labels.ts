type Label = { fr: string; en: string };

/** Every movement the stock journal writes, in the words of the person who reads it. */
export const stockMovementLabels: Record<string, Label> = {
  ENTRY: { fr: "Entrée de stock", en: "Stock entry" },
  INITIAL_STOCK: { fr: "Stock initial", en: "Opening stock" },
  RECEIPT: { fr: "Réception", en: "Receipt" },
  PURCHASE_RECEIPT: { fr: "Réception d’achat", en: "Purchase receipt" },
  SUPPLIER_RETURN_OUT: { fr: "Retour au fournisseur", en: "Return to supplier" },
  SALE: { fr: "Vente", en: "Sale" },
  SALE_FULFILLMENT: { fr: "Sortie pour vente", en: "Sale fulfilment" },
  SALE_CANCELLATION: { fr: "Annulation de vente", en: "Sale cancellation" },
  CANCELLATION: { fr: "Annulation", en: "Cancellation" },
  RETURN_IN: { fr: "Retour de client", en: "Customer return" },
  RETURN_CUSTOMER: { fr: "Retour de client", en: "Customer return" },
  RETURN_LOSS_REVERSAL: { fr: "Annulation d’une perte sur retour", en: "Return loss reversal" },
  TRANSFER_IN: { fr: "Transfert reçu", en: "Transfer received" },
  TRANSFER_OUT: { fr: "Transfert expédié", en: "Transfer sent" },
  ADJUSTMENT: { fr: "Ajustement", en: "Adjustment" },
  ADJUSTMENT_IN: { fr: "Entrée par ajustement", en: "Adjustment in" },
  ADJUSTMENT_OUT: { fr: "Sortie par ajustement", en: "Adjustment out" },
  MANUAL_CORRECTION: { fr: "Correction manuelle", en: "Manual correction" },
  COUNT_CORRECTION: { fr: "Correction d’inventaire", en: "Count correction" },
  LOT_WRITE_OFF: { fr: "Sortie pour perte", en: "Loss write-off" },
  LOT_RECLASSIFICATION_IN: { fr: "Répartition vers un lot", en: "Allocation to a batch" },
  LOT_RECLASSIFICATION_OUT: { fr: "Répartition depuis le stock sans lot", en: "Allocation from unbatched stock" },
  INITIAL_BATCH_CREATION: { fr: "Création du lot", en: "Batch creation" },
  QUARANTINE: { fr: "Mise en quarantaine", en: "Quarantine" },
  RECALL: { fr: "Rappel de lot", en: "Batch recall" },
  CUSTODY_HANDOVER: { fr: "Remise en garde", en: "Custody handover" },
  CUSTODY_RECOVERY_IN: { fr: "Réintégration après expertise", en: "Recovery after appraisal" },
  PRODUCTION_CONSUMPTION: { fr: "Consommation de production", en: "Production consumption" },
  PRODUCTION_OUTPUT: { fr: "Produit fabriqué", en: "Production output" },
  PRODUCTION_SCRAP: { fr: "Rebut de production", en: "Production scrap" },
  NGO_DISTRIBUTION_OUT: { fr: "Distribution", en: "Distribution" },
  NGO_IN_KIND_RECEIPT: { fr: "Don en nature reçu", en: "In-kind donation received" },
};

const sourceLabels: Record<string, Label> = {
  EnterprisePurchaseReceipt: { fr: "Réception", en: "Receipt" },
  EnterprisePurchase: { fr: "Commande fournisseur", en: "Purchase order" },
  EnterpriseStockTransfer: { fr: "Transfert", en: "Transfer" },
  EnterpriseStockAdjustment: { fr: "Ajustement", en: "Adjustment" },
  EnterpriseInventoryCount: { fr: "Inventaire", en: "Inventory count" },
  EnterpriseFulfillment: { fr: "Livraison", en: "Fulfilment" },
  EnterpriseRetailSale: { fr: "Vente en caisse", en: "Till sale" },
  EnterpriseSalesInvoice: { fr: "Facture client", en: "Customer invoice" },
  EnterpriseSalesCreditNote: { fr: "Avoir client", en: "Customer credit note" },
  EnterpriseSupplierReturnRequest: { fr: "Retour fournisseur", en: "Supplier return" },
  EnterpriseProductionOrder: { fr: "Ordre de production", en: "Production order" },
  EnterpriseRetailInvoiceReturnRequest: { fr: "Retour de client", en: "Customer return" },
  EnterpriseNgoInKindReceipt: { fr: "Don en nature", en: "In-kind donation" },
  EnterpriseNgoDistribution: { fr: "Distribution", en: "Distribution" },
  EnterpriseSectorInventoryEvent: { fr: "Module sectoriel", en: "Sector module" },
};

/** An unknown type never shows its code. */
export function stockMovementLabel(type: string, locale: "fr" | "en") {
  return (stockMovementLabels[type] ?? { fr: "Mouvement de stock", en: "Stock movement" })[locale];
}

export function stockMovementSourceLabel(type: string | null, locale: "fr" | "en") {
  return ((type && sourceLabels[type]) || { fr: "Pièce d’origine", en: "Source document" })[locale];
}

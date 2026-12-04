import type { Prisma } from "@prisma/client";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

/** Return only candidate IDs whose article/batch has a recalled sister.
 * Span all tenant warehouses and archived lots, without exposing their IDs.
 * Caller must scope candidates to authorized stock before this lookup. */
export async function readRecalledLotIdsTx(
  tx:Pick<Prisma.TransactionClient,"enterpriseStockLot">,
  organizationId:string,
  candidates:ReadonlyArray<{inventoryItemId:string;stockLotId:string|null;stockLot:{lotNumber:string}|null}>,
):Promise<Set<string>>{
  const pairs=new Map<string,{inventoryItemId:string;lotNumber:string}>();
  const localByPair=new Map<string,Set<string>>();
  for(const candidate of candidates){
    if(!candidate.stockLotId||!candidate.stockLot)continue;
    const pair={inventoryItemId:candidate.inventoryItemId,lotNumber:candidate.stockLot.lotNumber};
    const key=JSON.stringify([pair.inventoryItemId,pair.lotNumber]);
    pairs.set(key,pair);
    const ids=localByPair.get(key)??new Set<string>();
    ids.add(candidate.stockLotId);localByPair.set(key,ids);
  }
  const recalled=new Set<string>(),entries=[...pairs.values()];
  for(let offset=0;offset<entries.length;offset+=200){
    const rows=await tx.enterpriseStockLot.findMany({
      where:{organizationId,recallReference:{not:null},OR:entries.slice(offset,offset+200)},
      select:{inventoryItemId:true,lotNumber:true},distinct:["inventoryItemId","lotNumber"],
    });
    for(const row of rows){
      const local=localByPair.get(JSON.stringify([row.inventoryItemId,row.lotNumber]));
      for(const id of local??[])recalled.add(id);
    }
  }
  return recalled;
}

export type LotAllocationCandidate = {
  id: string;
  status: string;
  expiryDate: Date | null;
  quantityOnHand: Prisma.Decimal;
  quantityReserved: Prisma.Decimal;
  quantityHeld?: Prisma.Decimal;
};

export function lotExpiryDateKey(expiryDate: Date): string {
  // Expiry is a date-only label stored at UTC midnight, not the current
  // business date. Decode its calendar fields without shifting time zones.
  const year = String(expiryDate.getUTCFullYear()).padStart(4, "0");
  const month = String(expiryDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(expiryDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Physical allocation, not accounting valuation. No mutation or invented lot.
 * Caller must load tenant/warehouse scoped balances and current promises within
 * the same serializable transaction as the operation applying this plan. */
export function planFefoLots(input: {
  candidates: LotAllocationCandidate[];
  quantity: Prisma.Decimal.Value;
  businessDate: string;
  expiryMode: "ALLOW" | "WARN" | "BLOCK";
  requireExpiry?: boolean;
  unallocatedReserved?: Prisma.Decimal;
}) {
  const zero = exactInventoryQuantity(0);
  const requested = exactInventoryQuantity(input.quantity);
  if (!requested.isFinite() || requested.lte(0) || requested.decimalPlaces() > 6) {
    throw new RangeError("Invalid physical allocation quantity");
  }
  const isExpired = (lot: LotAllocationCandidate) => Boolean(lot.expiryDate && lotExpiryDateKey(lot.expiryDate) < input.businessDate);
  const unique = new Set<string>();
  const candidates = input.candidates.filter((lot) => {
    if (unique.has(lot.id)) throw new RangeError("Duplicate lot candidate");
    unique.add(lot.id);
    return lot.status === "AVAILABLE" && (!input.requireExpiry || lot.expiryDate !== null) && (input.expiryMode !== "BLOCK" || !isExpired(lot));
  }).sort((a, b) => Number(isExpired(a)) - Number(isExpired(b))
    || (a.expiryDate?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.expiryDate?.getTime() ?? Number.MAX_SAFE_INTEGER)
    || a.id.localeCompare(b.id));
  let remaining = requested;
  // Existing unallocated sales-order reservations have no batch identity.
  // Keep the entire amount unavailable in each candidate, consistently with
  // existing retail checkout availability checks, until explicit assignments
  // exist. Conservative, but cannot sell the same physical units twice.
  const unallocated = input.unallocatedReserved || zero;
  const allocations: Array<{ stockLotId: string; quantity: Prisma.Decimal; expired: boolean }> = [];
  for (const lot of candidates) {
    if (remaining.lte(0)) break;
    const free = exactInventoryQuantity(lot.quantityOnHand).minus(lot.quantityReserved).minus(lot.quantityHeld || zero).minus(unallocated);
    if (free.lte(0)) continue;
    const quantity = free.lt(remaining) ? free : remaining;
    allocations.push({ stockLotId: lot.id, quantity, expired: isExpired(lot) });
    remaining = remaining.minus(quantity);
  }
  return { allocations, shortfall: remaining };
}

/** Exact per-balance allocations are stored on the canonical reservation,
 * not as a second stock ledger. A null snapshot identifies a legacy promise.
 * Corrupt snapshots fail closed rather than making more stock available. */
export type ReservationLotAllocation = {
  balanceId: string;
  stockLotId: string;
  storageLocationId: string | null;
  quantity: string;
  fulfilledQuantity: string;
};
type ReservationSnapshot = { quantity: Prisma.Decimal; fulfilledQuantity: Prisma.Decimal; lotAllocations?: Prisma.JsonValue | null; storageLocationId?: string | null };

export function readReservationLotAllocations(reservation: ReservationSnapshot): ReservationLotAllocation[] | null {
  if (reservation.lotAllocations == null) return null;
  if (!Array.isArray(reservation.lotAllocations) || !reservation.lotAllocations.length) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
  const seen = new Set<string>();
  let quantity = exactInventoryQuantity(0), fulfilled = exactInventoryQuantity(0);
  const allocations: ReservationLotAllocation[] = [];
  for (const value of reservation.lotAllocations) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
    const { balanceId, stockLotId, storageLocationId, quantity: rawQuantity, fulfilledQuantity: rawFulfilled } = value;
    if (typeof balanceId !== "string" || !balanceId || seen.has(balanceId) || typeof stockLotId !== "string" || !stockLotId || !(storageLocationId === null || typeof storageLocationId === "string") || typeof rawQuantity !== "string" || typeof rawFulfilled !== "string" || !/^\d{1,15}(\.\d{1,6})?$/.test(rawQuantity) || !/^\d{1,15}(\.\d{1,6})?$/.test(rawFulfilled)) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
    const q = exactInventoryQuantity(rawQuantity), f = exactInventoryQuantity(rawFulfilled);
    if (q.lte(0) || f.lt(0) || f.gt(q)) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
    quantity = quantity.plus(q); fulfilled = fulfilled.plus(f); seen.add(balanceId);
    allocations.push({ balanceId, stockLotId, storageLocationId, quantity: rawQuantity, fulfilledQuantity: rawFulfilled });
  }
  if (!quantity.equals(reservation.quantity) || !fulfilled.equals(reservation.fulfilledQuantity)) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
  return allocations;
}

export function reservationLegacyRemaining(reservation: ReservationSnapshot) {
  return readReservationLotAllocations(reservation) === null ? exactInventoryQuantity(reservation.quantity).minus(reservation.fulfilledQuantity) : exactInventoryQuantity(0);
}

export function reservationLotRemaining(reservation: ReservationSnapshot, stockLotId: string | null) {
  const allocations = readReservationLotAllocations(reservation);
  if (!allocations) return exactInventoryQuantity(reservation.quantity).minus(reservation.fulfilledQuantity);
  return allocations.filter((entry) => entry.stockLotId === stockLotId).reduce((sum, entry) => sum.plus(exactInventoryQuantity(entry.quantity).minus(entry.fulfilledQuantity)), exactInventoryQuantity(0));
}

export function reservationExactBalanceRemaining(reservation: ReservationSnapshot, balanceId: string) {
  return (readReservationLotAllocations(reservation) || []).filter((entry) => entry.balanceId === balanceId).reduce((sum, entry) => sum.plus(exactInventoryQuantity(entry.quantity).minus(entry.fulfilledQuantity)), exactInventoryQuantity(0));
}

/** Create one immutable coordinate per physical balance. Existing unallocated
 * promises remain conservatively protected; invoice holds are distributed once
 * per lot, not once per shelf. The caller provides all scoped warehouse rows. */
export function planReservationLotAllocations(input: {
  balances: Array<{ id: string; stockLotId: string | null; storageLocationId: string | null; quantityOnHand: Prisma.Decimal; quantityReserved: Prisma.Decimal; stockLot: { status: string; archivedAt: Date | null; expiryDate: Date | null } | null }>;
  reservations: ReservationSnapshot[];
  holds: Array<{ stockLotId: string | null; quantity: Prisma.Decimal }>;
  quantity: Prisma.Decimal.Value;
  businessDate: string;
  requireExpiry: boolean;
  storageLocationId?: string | null;
  recalledLotIds?: ReadonlySet<string>;
}) {
  const zero = () => exactInventoryQuantity(0);
  const legacy = input.reservations.reduce((sum, entry) => sum.plus(reservationLegacyRemaining(entry)), zero()).plus(input.holds.filter((hold) => !hold.stockLotId).reduce((sum, hold) => sum.plus(hold.quantity), zero()));
  const holdByLot = new Map<string, Prisma.Decimal>();
  for (const hold of input.holds) if (hold.stockLotId) holdByLot.set(hold.stockLotId, (holdByLot.get(hold.stockLotId) || zero()).plus(hold.quantity));
  const byId = new Map(input.balances.map((balance) => [balance.id, balance]));
  const candidates: LotAllocationCandidate[] = [];
  const balances = [...input.balances].sort((a, b) => Number(Boolean(input.storageLocationId && b.storageLocationId === input.storageLocationId)) - Number(Boolean(input.storageLocationId && a.storageLocationId === input.storageLocationId)) || a.id.localeCompare(b.id));
  for (const balance of balances) {
    if (!balance.stockLotId || !balance.stockLot || balance.stockLot.archivedAt || balance.stockLot.status !== "AVAILABLE" || input.recalledLotIds?.has(balance.stockLotId)) continue;
    if (input.storageLocationId && balance.storageLocationId !== input.storageLocationId) continue;
    const exact = input.reservations.reduce((sum, entry) => sum.plus(reservationExactBalanceRemaining(entry, balance.id)), zero());
    const reserved = exactInventoryQuantity(balance.quantityReserved).plus(exact).plus(legacy);
    const free = exactInventoryQuantity(balance.quantityOnHand).minus(reserved);
    const held = holdByLot.get(balance.stockLotId) || zero();
    const take = free.gt(0) ? (held.lt(free) ? held : free) : zero();
    holdByLot.set(balance.stockLotId, held.minus(take));
    candidates.push({ id: balance.id, status: balance.stockLot.status, expiryDate: balance.stockLot.expiryDate, quantityOnHand: balance.quantityOnHand, quantityReserved: reserved, quantityHeld: take });
  }
  const plan = planFefoLots({ candidates, quantity: input.quantity, businessDate: input.businessDate, expiryMode: "BLOCK", requireExpiry: input.requireExpiry });
  return { shortfall: plan.shortfall, allocations: plan.allocations.map((entry): ReservationLotAllocation => {
    const balance = byId.get(entry.stockLotId)!;
    return { balanceId: balance.id, stockLotId: balance.stockLotId!, storageLocationId: balance.storageLocationId, quantity: entry.quantity.toFixed(), fulfilledQuantity: "0" };
  }) };
}

export function consumeReservationLotAllocations(allocations: ReservationLotAllocation[], requested: Prisma.Decimal) {
  let remaining = exactInventoryQuantity(requested);
  const movements: Array<ReservationLotAllocation & { consumedQuantity: string }> = [];
  const next = allocations.map((entry) => {
    const fulfilled = exactInventoryQuantity(entry.fulfilledQuantity);
    const available = exactInventoryQuantity(entry.quantity).minus(fulfilled);
    const take = remaining.lt(available) ? remaining : available;
    if (take.lte(0)) return entry;
    remaining = remaining.minus(take);
    movements.push({ ...entry, consumedQuantity: take.toFixed() });
    return { ...entry, fulfilledQuantity: fulfilled.plus(take).toFixed() };
  });
  if (remaining.gt(0)) throw new Error("INVENTORY_RESERVATION_ALLOCATION_INVALID");
  return { next, movements };
}

/** The invoice retains a single financial line. Its physical batch promises
 * are a quantity-conserving snapshot; old single-lot lines are unchanged.
 * An undelivered credit releases the tail of the original FEFO allocation,
 * preserving earlier batches. No new physical allocation is invented. */
export type InvoiceLotAllocation = { stockLotId: string; quantity: string };
export function readInvoiceLotAllocations(line: { stockLotId: string | null; lotAllocations?: Prisma.JsonValue | null; invoiceItem: { quantity: Prisma.Decimal } }, cancelled: Prisma.Decimal = exactInventoryQuantity(0)) {
  const total = exactInventoryQuantity(line.invoiceItem.quantity);
  if (cancelled.lt(0) || cancelled.gt(total)) throw new Error("RETAIL_INVOICE_LOT_ALLOCATION_INVALID");
  let remaining = total.minus(cancelled);
  if (line.lotAllocations == null) return remaining.gt(0) ? [{ stockLotId: line.stockLotId, quantity: remaining }] : [];
  if (line.stockLotId || !Array.isArray(line.lotAllocations) || !line.lotAllocations.length) throw new Error("RETAIL_INVOICE_LOT_ALLOCATION_INVALID");
  const entries: Array<{ stockLotId: string; quantity: Prisma.Decimal }> = [];
  const seen = new Set<string>();
  for (const value of line.lotAllocations) {
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.stockLotId !== "string" || !value.stockLotId || seen.has(value.stockLotId) || typeof value.quantity !== "string" || !/^\d{1,15}(\.\d{1,6})?$/.test(value.quantity)) throw new Error("RETAIL_INVOICE_LOT_ALLOCATION_INVALID");
    const quantity = exactInventoryQuantity(value.quantity);
    if (!quantity.gt(0)) throw new Error("RETAIL_INVOICE_LOT_ALLOCATION_INVALID");
    seen.add(value.stockLotId);
    entries.push({ stockLotId: value.stockLotId, quantity });
  }
  if (!entries.reduce((sum, entry) => sum.plus(entry.quantity), exactInventoryQuantity(0)).equals(total)) throw new Error("RETAIL_INVOICE_LOT_ALLOCATION_INVALID");
  return entries.flatMap((entry) => {
    const take = entry.quantity.lt(remaining) ? entry.quantity : remaining;
    remaining = remaining.minus(take);
    return take.gt(0) ? [{ stockLotId: entry.stockLotId, quantity: take }] : [];
  });
}

/** Physical return choices refer to real lots, never the order in which
 * goods happened to leave a warehouse. Preserve a single financial credit
 * line and reject over-return per lot, including pending commitments. */
export function readPhysicalReturnLots(value: Prisma.JsonValue | undefined | null, quantity: Prisma.Decimal): InvoiceLotAllocation[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new Error("RETAIL_INVOICE_RETURN_BATCH_SELECTION_REQUIRED");
  const seen = new Set<string>();
  let total = exactInventoryQuantity(0);
  const result: InvoiceLotAllocation[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.stockLotId !== "string" || !entry.stockLotId || seen.has(entry.stockLotId) || typeof entry.quantity !== "string" || !/^\d{1,15}(\.\d{1,6})?$/.test(entry.quantity)) throw new Error("RETAIL_INVOICE_RETURN_BATCH_SELECTION_REQUIRED");
    const q = exactInventoryQuantity(entry.quantity);
    if (!q.gt(0)) throw new Error("RETAIL_INVOICE_RETURN_BATCH_SELECTION_REQUIRED");
    total = total.plus(q); seen.add(entry.stockLotId);
    result.push({ stockLotId: entry.stockLotId, quantity: q.toFixed() });
  }
  if (!total.equals(quantity)) throw new Error("RETAIL_INVOICE_RETURN_BATCH_SELECTION_REQUIRED");
  return result.sort((a,b) => a.stockLotId.localeCompare(b.stockLotId));
}

export function planPhysicalInvoiceReturnLots<T extends { id: string; stockLotId: string | null; quantity: Prisma.Decimal }>(input: {
  source: { stockLotId: string | null; lotAllocations?: Prisma.JsonValue | null; invoiceItem: { quantity: Prisma.Decimal } };
  movements: T[];
  previous: Array<{ quantity: Prisma.Decimal; stockDisposition?: string; lotAllocations?: Prisma.JsonValue | null }>;
  quantity: Prisma.Decimal;
  selected: Prisma.JsonValue | null | undefined;
}) {
  const sum = (values: Prisma.Decimal[]) => values.reduce((total, value) => total.plus(value), exactInventoryQuantity(0));
  const cancelled = sum(input.previous.filter(row => row.stockDisposition === "UNDELIVERED_CREDIT").map(row => row.quantity));
  const issued = readInvoiceLotAllocations(input.source, cancelled);
  const physical = input.previous.filter(row => row.stockDisposition !== "UNDELIVERED_CREDIT");
  const chosen = readPhysicalReturnLots(input.selected, input.quantity);
  const prior = physical.flatMap(row => readPhysicalReturnLots(row.lotAllocations, row.quantity));
  if (new Set(input.movements.map(row => row.id)).size !== input.movements.length ||
      input.movements.some(row => !row.quantity.gt(0) || !issued.some(entry => entry.stockLotId === row.stockLotId)) ||
      issued.some(entry => !sum(input.movements.filter(row => row.stockLotId === entry.stockLotId).map(row => row.quantity)).equals(entry.quantity)) ||
      prior.some(entry => !issued.some(row => row.stockLotId === entry.stockLotId))) throw new Error("RETAIL_INVOICE_RETURN_SETTLEMENT_STOCK_INVALID");
  for (const entry of issued) {
    const used = sum(prior.filter(row => row.stockLotId === entry.stockLotId).map(row => exactInventoryQuantity(row.quantity)));
    if (used.gt(entry.quantity)) throw new Error("RETAIL_INVOICE_RETURN_SETTLEMENT_STOCK_INVALID");
  }
  const plan: Array<{ movement: T; quantity: Prisma.Decimal }> = [];
  for (const entry of chosen) {
    const capacity = issued.find(row => row.stockLotId === entry.stockLotId);
    let remaining = exactInventoryQuantity(entry.quantity);
    let skip = sum(prior.filter(row => row.stockLotId === entry.stockLotId).map(row => exactInventoryQuantity(row.quantity)));
    if (!capacity || skip.plus(remaining).gt(capacity.quantity)) throw new Error("RETAIL_INVOICE_RETURN_BATCH_QUANTITY_EXCEEDED");
    for (const movement of input.movements.filter(row => row.stockLotId === entry.stockLotId)) {
      if (remaining.isZero()) break;
      if (skip.gte(movement.quantity)) { skip = skip.minus(movement.quantity); continue; }
      const available = exactInventoryQuantity(movement.quantity).minus(skip); skip = exactInventoryQuantity(0);
      const portion = remaining.lt(available) ? remaining : available;
      if (portion.gt(0)) plan.push({ movement, quantity: portion });
      remaining = remaining.minus(portion);
    }
    if (!remaining.isZero()) throw new Error("RETAIL_INVOICE_RETURN_BATCH_QUANTITY_EXCEEDED");
  }
  return plan;
}

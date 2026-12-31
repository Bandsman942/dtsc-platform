/** What an asset allows, read by its lists, its record, its writes and the dashboards: one rule, one place. */
export const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"] as const;
export const ASSET_INCIDENT_TYPES = ["DAMAGE", "BREAKDOWN", "LOSS", "THEFT", "OTHER"] as const;
export const ASSET_RETIRE_REASONS = ["SOLD", "SCRAPPED", "LOST", "STOLEN", "GIVEN", "MISTAKE", "OTHER"] as const;
/** Out of the assets for good, or until it is put back. The other states follow from the facts and are never chosen. */
export const ASSET_RETIRED = "DISPOSED";
export const ASSET_ASSIGNABLE = ["AVAILABLE", "ACTIVE", "DRAFT"];
/** An open issue this serious takes the asset out of use. */
export const BLOCKING_SEVERITIES = ["HIGH", "CRITICAL"];

/** A serious issue comes before work in progress, which comes before whoever holds the asset. */
export const assetStatusFrom = (facts: { blockingIncident: boolean; maintenanceInProgress: boolean; assigned: boolean }) =>
  facts.blockingIncident ? "OUT_OF_SERVICE" : facts.maintenanceInProgress ? "MAINTENANCE" : facts.assigned ? "ASSIGNED" : "AVAILABLE";

export const MAINTENANCE_OPEN = ["PLANNED", "IN_PROGRESS"];
export const MAINTENANCE_TRANSITIONS: Record<string, Array<"START" | "COMPLETE" | "CANCEL">> = {
  // Work noted afterwards is done without having been started here.
  PLANNED: ["START", "COMPLETE", "CANCEL"],
  IN_PROGRESS: ["COMPLETE", "CANCEL"],
};
/** Whoever leads the module, and the person named on the work or on the issue. */
export const mayHandle = (record: { responsibleUserId: string | null }, userId: string, access: { write: boolean; manage: boolean }) =>
  access.manage || (access.write && record.responsibleUserId === userId);

/** Written in place of a reason when the asset left with work or issues still open: the screens say it in words. */
export const CLOSED_WITH_ASSET = "ASSET_RETIRED";

/** The day of a date, so that something returned the day it was given is not said to be returned before. */
export const dayNumber = (date: Date) => Math.floor(date.getTime() / 86_400_000);

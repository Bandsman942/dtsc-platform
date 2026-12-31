export const BED_STATES = ["ACTIVE", "OUT_OF_SERVICE", "ARCHIVED"] as const;
export const BED_FILTERS = ["ALL", "AVAILABLE", "OCCUPIED", "OUT_OF_SERVICE", "ARCHIVED"] as const;
export const STAY_FILTERS = ["OPEN", "DISCHARGED", "CANCELLED", "ALL"] as const;
export const WARD_PAGE_SIZE = 15;

export function canAssignBed(admissionType: string, status: string) {
  return status === "OPEN" && (admissionType === "INPATIENT" || admissionType === "EMERGENCY");
}

export function bedTransitionAllowed(current: string, next: string, occupied: boolean) {
  return !occupied && current !== "ARCHIVED" && current !== next && BED_STATES.some(state => state === next);
}

export function bedCode(value: string) {
  return value.trim().toUpperCase();
}

export const WARD_PLACEMENT_SELECTION = { id: true, startedAt: true, releasedAt: true, releaseReason: true, unitLabelFr: true, unitLabelEn: true, bed: { select: { id: true, code: true } } } as const;

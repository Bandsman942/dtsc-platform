export const ADMISSION_TYPES = ["AMBULATORY", "INPATIENT", "EMERGENCY"] as const;
export const ADMISSION_TERMINAL_STATES = ["DISCHARGED", "CANCELLED"] as const;

export function admissionTransitionAllowed(status: string, currentRevision: number, expectedRevision: number) {
  return status === "OPEN" && currentRevision === expectedRevision;
}

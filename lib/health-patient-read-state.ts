/** Read-side UI safety for an already-authorized patient directory.
 * This is not a server permission grant. The API remains authoritative. */
export type HealthPatientPermissions = {
  canCreate: boolean;
  canUpdate: boolean;
  canArchive: boolean;
  canViewSensitive: boolean;
};
export const NO_PATIENT_PERMISSIONS: HealthPatientPermissions = Object.freeze({
  canCreate: false, canUpdate: false, canArchive: false, canViewSensitive: false,
});

export function normalizeHealthPatientPermissions(value: Partial<Record<keyof HealthPatientPermissions, unknown>>): HealthPatientPermissions {
  return {
    canCreate: value.canCreate === true,
    canUpdate: value.canUpdate === true,
    canArchive: value.canArchive === true,
    canViewSensitive: value.canViewSensitive === true,
  };
}

export function healthPatientPermissionDowngraded(prior: HealthPatientPermissions, next: HealthPatientPermissions): boolean {
  return (Object.keys(NO_PATIENT_PERMISSIONS) as (keyof HealthPatientPermissions)[]).some((key) => prior[key] && !next[key]);
}

/** Only the newest request may publish private data. Cancelling also invalidates
 * a response that has already finished its network transfer. */
export function createHealthPatientReadGate() {
  let active: AbortController | null = null;
  const cancel = () => {
    active?.abort();
    active = null;
  };
  return {
    begin() {
      cancel();
      active = new AbortController();
      return active;
    },
    current(request: AbortController) {
      return active === request && !request.signal.aborted;
    },
    cancel,
  };
}

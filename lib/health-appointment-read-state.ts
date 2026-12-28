import type { Prisma } from "@prisma/client";

export type HealthAppointmentPermissions = {
  canCreate: boolean; canUpdate: boolean; canTransition: boolean; canCancel: boolean; canConvert: boolean; canViewSensitive: boolean;
};
export const NO_APPOINTMENT_PERMISSIONS: HealthAppointmentPermissions = Object.freeze({ canCreate: false, canUpdate: false, canTransition: false, canCancel: false, canConvert: false, canViewSensitive: false });
export function normalizeHealthAppointmentPermissions(value: Partial<Record<keyof HealthAppointmentPermissions, unknown>>): HealthAppointmentPermissions {
  return { canCreate: value.canCreate === true, canUpdate: value.canUpdate === true, canTransition: value.canTransition === true, canCancel: value.canCancel === true, canConvert: value.canConvert === true, canViewSensitive: value.canViewSensitive === true };
}
export function healthAppointmentPermissionDowngraded(prior: HealthAppointmentPermissions, next: HealthAppointmentPermissions): boolean {
  return (Object.keys(NO_APPOINTMENT_PERMISSIONS) as (keyof HealthAppointmentPermissions)[]).some(key => prior[key] && !next[key]);
}
// A search must not reveal whether a hidden clinical reason matches the query.
export function healthAppointmentSearchFields(q: string, canViewSensitive: boolean): Prisma.HealthAppointmentWhereInput[] {
  const contains = { contains: q, mode: "insensitive" as const };
  return [
    { appointmentNumber: contains },
    ...(canViewSensitive ? [{ reason: contains }] : []),
    { patient: { OR: [{ fullName: contains }, { phonePrimary: contains }, { patientNumber: contains }] } },
  ];
}

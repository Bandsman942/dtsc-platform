export function enterpriseAttendanceReadScope(canManage: boolean, selfEmployeeId?: string) {
  return canManage ? {} : { employeeId: { in: selfEmployeeId ? [selfEmployeeId] : [] } };
}

/** An empty Prisma OR admits no rows. */
export function enterpriseEmployeeApprovalReadScope(input: {
  canManage: boolean;
  selfEmployeeId?: string;
  approverUserId?: string;
}) {
  if (input.canManage) return {};
  return {
    OR: [
      ...(input.selfEmployeeId ? [{ employeeId: input.selfEmployeeId }] : []),
      ...(input.approverUserId ? [{ approverUserId: input.approverUserId }] : []),
    ],
  };
}

export function enterprisePayrollRunReadScope(input: {
  canManage: boolean;
  preparerUserId?: string;
  approverUserId?: string;
}) {
  if (input.canManage) return {};
  return {
    OR: [
      ...(input.preparerUserId ? [{ preparedByUserId: input.preparerUserId }] : []),
      ...(input.approverUserId ? [{ approverUserId: input.approverUserId }] : []),
    ],
  };
}

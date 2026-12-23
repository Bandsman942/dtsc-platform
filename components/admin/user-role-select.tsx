"use client";

import type { UserRole } from "@prisma/client";
import { CriticalChangeSelect } from "@/components/admin/critical-change-select";
import { useConsoleCopy } from "@/components/admin/use-console-copy";

export function UserRoleSelect({ userId, role }: { userId: string; role: UserRole }) {
  const { trStatus } = useConsoleCopy();
  return (
    <CriticalChangeSelect
      currentValue={role}
      endpoint={`/api/admin/users/${userId}/role`}
      field="role"
      options={["ADMIN","MANAGER","CLIENT","SUPPORT"].map((value) => ({ value, label: trStatus(value) }))}
    />
  );
}

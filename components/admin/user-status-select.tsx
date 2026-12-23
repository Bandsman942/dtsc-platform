"use client";

import type { UserStatus } from "@prisma/client";
import { CriticalChangeSelect } from "@/components/admin/critical-change-select";
import { useConsoleCopy } from "@/components/admin/use-console-copy";

export function UserStatusSelect({ userId, status }: { userId: string; status: UserStatus }) {
  const { trStatus } = useConsoleCopy();
  return (
    <CriticalChangeSelect
      currentValue={status}
      endpoint={`/api/admin/users/${userId}/status`}
      field="status"
      options={["ACTIVE","SUSPENDED","PENDING"].map((value) => ({ value, label: trStatus(value) }))}
    />
  );
}

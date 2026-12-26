import { AdminAccessPanel } from "@/components/admin/admin-access-panel";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import type { ConsoleSectionContext } from "./context";

export default function AccessSection({ settings }: ConsoleSectionContext) {
  return <AdminAccessPanel access={parseAdminRoleAccess(settings.adminRoleAccess)} />;
}

import { SiteContentWorkspace } from "@/components/admin/site-content/site-content-workspace";
import type { ConsoleSectionContext } from "./context";

export default function PublicSiteSection({ view, user, canManage }: ConsoleSectionContext) {
  return <SiteContentWorkspace focus={view} user={user} canManage={canManage} />;
}

import { SiteMessagesWorkspace } from "@/components/admin/site-messages/site-messages-workspace";
import type { ConsoleSectionContext } from "./context";

export default function SiteMessagesSection({ user, params }: ConsoleSectionContext) {
  return <SiteMessagesWorkspace user={user} params={{ view: params.view, search: params.search, page: params.page, message: params.message || params.focusId }} />;
}

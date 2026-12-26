import type { requireUser } from "@/lib/auth";
import type { ConsoleAccessMap } from "@/lib/console/console-navigation";
import type { ConsoleCapability } from "@/lib/console/console-capabilities";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import type { getAppSettings } from "@/lib/settings";

/** What the page has already verified before it opens a section: who, which rights, which view. */
export type ConsoleSectionContext = {
  section: ConsoleSectionId;
  user: Awaited<ReturnType<typeof requireUser>>;
  settings: Awaited<ReturnType<typeof getAppSettings>>;
  locale: "fr" | "en";
  t: (key: string) => string;
  params: Record<string, string | undefined>;
  /** The open view of the section. */
  view: string | null;
  canManage: boolean;
  can: (capability: ConsoleCapability) => Promise<boolean>;
  allowedMap: ConsoleAccessMap;
  pathname: string;
  pageSize: string;
};

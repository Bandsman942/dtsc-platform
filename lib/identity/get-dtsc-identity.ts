import { cache } from "react";
import { defaultDtscIdentity, resolveDtscIdentity, type DtscIdentity } from "@/lib/identity/dtsc-identity";
import { prisma } from "@/lib/prisma";

const TIMEOUT_MS = 4000;
let lastRead: DtscIdentity | null = null;

/** Stored record, for the Console: a failure must be visible there. */
export const getDtscIdentityRecord = () => prisma.dtscPublicIdentity.findUnique({ where: { id: "global" } });

/**
 * Current identity of DTSC, read once per request. A change made in the Console shows on the next page view.
 * If the database fails, public pages keep the last identity read, then the default one.
 */
export const getDtscIdentity = cache(async (): Promise<DtscIdentity> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const record = await Promise.race([
      getDtscIdentityRecord(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); }),
    ]);
    lastRead = resolveDtscIdentity(record?.valuesJson);
    return lastRead;
  } catch (error) {
    console.error("[identity] stored identity unavailable", error instanceof Error ? error.name : "unknown");
    return lastRead ?? defaultDtscIdentity;
  } finally {
    clearTimeout(timer);
  }
});

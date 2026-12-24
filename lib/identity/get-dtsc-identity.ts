import { cache } from "react";
import { defaultDtscIdentity, resolveDtscIdentity, type DtscIdentity } from "@/lib/identity/dtsc-identity";
import { prisma } from "@/lib/prisma";
import { lastKnown } from "@/lib/public-content/last-known";

/** Stored record, for the Console: a failure must be visible there. */
export const getDtscIdentityRecord = () => prisma.dtscPublicIdentity.findUnique({ where: { id: "global" } });

/**
 * Current identity of DTSC, read once per request. A change made in the Console shows on the next page view.
 * If the database fails, public pages keep the last identity read, then the default one.
 */
export const getDtscIdentity = cache(lastKnown<DtscIdentity>("identity", async () => resolveDtscIdentity((await getDtscIdentityRecord())?.valuesJson), () => defaultDtscIdentity));

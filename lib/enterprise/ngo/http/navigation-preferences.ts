import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { NGO_ORGANIZATION_SUBTYPES, readNgoNavigationPreferences, readNgoOrganizationProfile } from "@/lib/enterprise/sector-experience";
import { prisma } from "@/lib/prisma";
import {getNgoOnboardingReadiness} from "@/lib/enterprise/ngo/onboarding-readiness";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const schema = z.object({
  version: z.string().datetime(),
  preferences: z.object({ commercialActivities: z.boolean(), memberBenefits: z.boolean() }).strict(),
  profile: z.object({subtype:z.enum(NGO_ORGANIZATION_SUBTYPES),hasEmployees:z.boolean(),managesStock:z.boolean(),hasMultipleSites:z.boolean()}).strict().optional(),
}).strict();
const noStore = { "Cache-Control": "private, no-store" };
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const whereNgo = (organizationId: string) => ({ id: organizationId, sectorCode: "NGO_ASBL", organizationType: "CLIENT", status: "ACTIVE", deletedAt: null });

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const session = await getSession();
  const finish = async (status: number, body: object) => {
    await writeApiLog({ request: req, statusCode: status, userId: session?.userId, startedAt, metadata: { organizationId, domain: "ngo-navigation" } });
    return respond(body, status);
  };
  if (!session) return finish(401, { error: "Unauthorized" });
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return finish(403, { error: "Forbidden" });
  const limited=await rateLimit(getRateLimitKey(req,`ngo-navigation-read:${session.userId}:${organizationId}`),60,60000);
  if(!limited.ok)return finish(429,{error:"Too many requests"});
  const result=await prisma.$transaction(async tx=>{
    const access=await resolveEnterpriseModuleCapabilities({db:tx,userId:session.userId,organizationId,moduleCode:"ADMIN_DASHBOARD"});
    if(!access.canManage)return {status:403,body:{error:"Forbidden"}};
    const organization=await tx.organization.findFirst({where:whereNgo(organizationId),select:{settingsJson:true,updatedAt:true}});
    if(!organization)return {status:404,body:{error:"Not found"}};
    const readiness=await getNgoOnboardingReadiness(tx,organizationId,session.userId,organization.settingsJson);
    return {status:200,body:{version:organization.updatedAt.toISOString(),preferences:readNgoNavigationPreferences(organization.settingsJson),profile:readNgoOrganizationProfile(organization.settingsJson),readiness}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  return finish(result.status,result.body);
}

export async function PUT(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const session = await getSession();
  const finish = async (status: number, body: object) => {
    await writeApiLog({ request: req, statusCode: status, userId: session?.userId, startedAt, metadata: { organizationId, domain: "ngo-navigation" } });
    return respond(body, status);
  };
  if (!isSameOriginRequest(req)) return finish(403, { error: "Forbidden" });
  if (!session) return finish(401, { error: "Unauthorized" });
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return finish(403, { error: "Forbidden" });
  const limited = await rateLimit(getRateLimitKey(req, `ngo-navigation:${session.userId}:${organizationId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) return finish(429, { error: "Too many requests" });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return finish(400, { error: "Invalid preferences" });
  try {
    const result = await prisma.$transaction(async tx => {
      const access = await resolveEnterpriseModuleCapabilities({ db: tx, userId: session.userId, organizationId, moduleCode: "ADMIN_DASHBOARD" });
      if (!access.canManage) return { status: 403, body: { error: "Forbidden" } };
      const organization = await tx.organization.findFirst({ where: whereNgo(organizationId), select: { settingsJson: true, updatedAt: true } });
      if (!organization) return { status: 404, body: { error: "Not found" } };
      if (organization.updatedAt.toISOString() !== parsed.data.version) return { status: 409, body: { error: "Conflict" } };
      const old = organization.settingsJson;
      const settings = old && typeof old === "object" && !Array.isArray(old) ? old : {};
      const previousExperience = settings.ngoExperience;
      const experience = previousExperience && typeof previousExperience === "object" && !Array.isArray(previousExperience) ? previousExperience : {};
      const nextSettings = { ...settings, ngoExperience: { ...experience, ...parsed.data.preferences, ...(parsed.data.profile ? {profile:parsed.data.profile} : {}) } };
      const nextProfile = readNgoOrganizationProfile(nextSettings);
      // An identical declaration is not a new configuration or audit event.
      if(JSON.stringify(readNgoNavigationPreferences(old))===JSON.stringify(parsed.data.preferences)&&JSON.stringify(readNgoOrganizationProfile(old))===JSON.stringify(nextProfile)){
        return {status:200,body:{version:organization.updatedAt.toISOString(),preferences:parsed.data.preferences,profile:nextProfile}};
      }
      const updated = await tx.organization.updateMany({
        where: { ...whereNgo(organizationId), updatedAt: organization.updatedAt },
        data: { settingsJson: nextSettings },
      });
      if (updated.count !== 1) return { status: 409, body: { error: "Conflict" } };
      await tx.auditLog.create({ data: {
        organizationId, userId: session.userId, action: "ENTERPRISE_NGO_NAVIGATION_UPDATED", entity: "Organization", entityId: organizationId,
        beforeJson: {preferences:readNgoNavigationPreferences(old),profile:readNgoOrganizationProfile(old)}, afterJson: {preferences:parsed.data.preferences,profile:nextProfile},
        metadata: { organizationId, presentationOnly: true },
      } });
      const saved = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { updatedAt: true } });
      return { status: 200, body: { version: saved.updatedAt.toISOString(), preferences: parsed.data.preferences, profile:nextProfile } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return finish(result.status, result.body);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return finish(409, { error: "Conflict" });
    return finish(500, { error: "Unable to save preferences" });
  }
}

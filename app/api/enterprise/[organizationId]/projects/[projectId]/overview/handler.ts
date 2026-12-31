import {handleNgoReports} from "@/lib/enterprise/ngo/http/report-snapshots";
import {GET as readNgoProjectZones,PATCH as writeNgoProjectZones} from "@/lib/enterprise/ngo/http/project-zones";
import {GET as readNgoProjectClosure} from "@/lib/enterprise/ngo/http/project-closure";
import { GET as readNgoIndicators, PATCH as writeNgoIndicators } from "@/lib/enterprise/ngo/http/project-indicators";
import { PATCH as assignNgoProgram } from "@/lib/enterprise/ngo/http/program-assignment";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { readProjectRecord } from "@/lib/enterprise/projects-assets/project-record";

type Params = { params: Promise<{ organizationId: string; projectId: string }> };

export async function GET(req: Request, { params }: Params) {
  if(new URL(req.url).searchParams.get("ngoOperation")==="report-snapshots"){const {organizationId,projectId}=await params;return handleNgoReports(req,organizationId,{scopeKind:"PROJECT",scopeId:projectId});}
  if(new URL(req.url).searchParams.get("ngoOperation")==="zones")return readNgoProjectZones(req,{params});
  if(new URL(req.url).searchParams.get("ngoOperation")==="indicators")return readNgoIndicators(req,{params});
  if(new URL(req.url).searchParams.get("ngoOperation")==="closure-readiness")return readNgoProjectClosure(req,{params});
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, projectId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const project = await readProjectRecord(session, organizationId, projectId);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "project-overview", projectId } });
  return NextResponse.json({ project, canManage: access.canManage }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: Params) {
  if(new URL(req.url).searchParams.get("ngoOperation")==="report-snapshots"){const {organizationId,projectId}=await params;return handleNgoReports(req,organizationId,{scopeKind:"PROJECT",scopeId:projectId});}
  if(new URL(req.url).searchParams.get("ngoOperation")==="zones")return writeNgoProjectZones(req,{params});
  if(new URL(req.url).searchParams.get("ngoOperation")==="indicators")return writeNgoIndicators(req,{params});
  if (new URL(req.url).searchParams.get("ngoOperation") === "program-assignment") return assignNgoProgram(req, { params });
  return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
}

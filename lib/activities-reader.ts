import { Prisma } from "@prisma/client";
import type { ActivityAttachment } from "@/components/activities/activity-types";
import type { Scope } from "@/lib/activities-context";
import { activitySources } from "@/lib/activities-sources";
import { LANE_SIZE, PAGE_SIZE, readActivityFilters, weekOf, type ActivityFilters, type ActivitySnapshot, type WorkspaceItem } from "@/lib/activities-workspace";
import { prisma } from "@/lib/prisma";

const sql=Prisma.sql;
type Result = Pick<ActivitySnapshot,"rows"|"filtered"|"total"|"counts"|"lanes"|"overdue"|"validated"|"completed"|"onTime"|"dated"|"pending"|"page">;
type Focus={kind:string;id:string};
export function focusedActivity(query: Record<string,string|string[]|undefined>): Focus | undefined {
  const id=query.task||query.request||query.itemId||query.entityId;
  const kind=query.task?"TASK":query.request?"COLLAB_REQUEST":query.entityType;
  if(typeof id==="string" && /^[\w-]{1,160}$/.test(id) && typeof kind==="string" && /^[A-Z_]{2,48}$/.test(kind)) return {id,kind};
}

function cleanRow(row:WorkspaceItem) {
  const attachments=Array.isArray(row.attachments)?row.attachments.filter((file):file is ActivityAttachment=>
    Boolean(file && typeof file.name==="string" && typeof file.url==="string" && file.url.startsWith("/api/activities/files/") &&
    !/[\\]|(^|\/)\.\.(\/|$)/.test(file.url))):[];
  const href=row.href && (/^\/api\/[^/\\]/.test(row.href) || /^https:\/\//i.test(row.href)) ? row.href : null;
  return {...row,attachments,href};
}

export async function readActivities(scope:Scope,f:ActivityFilters,today:string,focus?:Focus):Promise<ActivitySnapshot> {
  const sources=activitySources(scope,f,focus?.kind);
  const empty:ActivitySnapshot={rows:[],filtered:0,total:0,counts:{},lanes:{},page:1,overdue:0,completed:0,
    validated:0,onTime:0,dated:0,pending:0,today,minutes:0,approved:null,generated:new Date().toISOString()};
  if(!sources.length || (!focus && f.invalid)) return empty;
  const bucket={
    status:sql`status`,priority:sql`coalesce(priority,'NONE')`,entityType:sql`kind`,
    progress:sql`CASE WHEN progress IS NULL THEN 'NONE' WHEN progress>=100 THEN 'COMPLETE'
      WHEN progress>=75 THEN 'ADVANCED' WHEN progress>=25 THEN 'STARTED' ELSE 'STARTING' END`,
  }[f.group];
  const date=sql`COALESCE(scheduled,modified)`;
  const order=!focus && f.view==="calendar" ? sql`scheduled ASC NULLS LAST, kind,id` : sql`
    CASE WHEN status='BLOCKED' THEN 0 WHEN status='PENDING_VALIDATION' THEN 1
      WHEN status IN ('COMPLETED','VALIDATED','CANCELED','CANCELLED','ARCHIVED','RESOLVED') THEN 3 ELSE 2 END,
    CASE priority WHEN 'CRITICAL' THEN 0 WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'LOW' THEN 3 ELSE 2 END,
    scheduled ASC NULLS LAST, modified DESC,kind,id`;
  const filters:Prisma.Sql[]=[sql`TRUE`];
  if (focus) filters.push(sql`id=${focus.id}`);
  else {
    if(f.q) filters.push(sql`strpos(lower(concat_ws(' ',title,owner,context,kind,status,priority)),lower(${f.q}))>0`);
    if(f.owner) filters.push(sql`strpos(lower(owner),lower(${f.owner}))>0`);
    if(f.status) filters.push(sql`status=${f.status}`);
    if(f.priority) filters.push(sql`priority=${f.priority}`);
    if(f.start) filters.push(sql`${date}>=${f.start}::date`);
    if(f.end) filters.push(sql`${date}<${f.end}::date + 1`);
    if(f.lane) filters.push(sql`lane=${f.lane}`);
  }
  const board=!focus && f.mode==="kanban";
  const size=focus?1:f.view==="day"?6:PAGE_SIZE;
  const page=focus?1:f.page;
  const query=sql`WITH source AS (
    ${Prisma.join(sources," UNION ALL ")}
  ), records AS (
    SELECT *,${bucket} AS lane FROM source
    WHERE ${focus ? sql`id=${focus.id}`: f.view==="calendar"?sql`scheduled IS NOT NULL`:
      f.view==="day"?sql`status NOT IN ('VALIDATED','COMPLETED','CANCELED','CANCELLED','ARCHIVED')`: sql`TRUE`}
  ), filtered AS (
    SELECT * FROM records WHERE ${Prisma.join(filters," AND ")}
  ), totals AS (
    SELECT count(*)::int AS filtered,
      least(${page}::int,greatest(1,ceil(count(*)::numeric/${size})::int)) AS page,
      count(*) FILTER (WHERE kind='TASK' AND scheduled < ${today}::date AND status NOT IN
        ('COMPLETED','CANCELED','CANCELLED','VALIDATED','ARCHIVED'))::int AS overdue,
      count(*) FILTER (WHERE status='PENDING_VALIDATION')::int AS pending,
      count(*) FILTER (WHERE status='COMPLETED')::int AS completed,
      count(*) FILTER (WHERE status='VALIDATED')::int AS validated,
      count(*) FILTER (WHERE status='VALIDATED' AND scheduled IS NOT NULL AND extra->>'closed' IS NOT NULL)::int AS dated,
      count(*) FILTER (WHERE status='VALIDATED' AND (extra->>'closed')::date<=scheduled::date)::int AS "onTime"
    FROM filtered
  ), ranked AS (
    SELECT *, row_number() OVER (${board?sql`PARTITION BY lane`:Prisma.empty} ORDER BY ${order}) AS rank
    FROM filtered
  ), entries AS (
    SELECT r.* FROM ranked r CROSS JOIN totals t WHERE ${board ? sql`rank<=${LANE_SIZE}` :
      sql`rank > (t.page-1)*${size} AND rank<=t.page*${size}`}
  )
  SELECT totals.*, (SELECT count(*)::int FROM records) AS total,
    coalesce((SELECT jsonb_object_agg(status,n) FROM (SELECT status,count(*) AS n FROM filtered GROUP BY status) st),'{}') AS counts,
    coalesce((SELECT jsonb_object_agg(lane,n) FROM (SELECT lane,count(*) AS n FROM filtered GROUP BY lane) ln),'{}') AS lanes,
    coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',x.id,'entityType',x.kind,'title',x.title,'status',x.status,'owner',x.owner,'body',x.body,
      'detail',coalesce(x.context,''),'priority',x.priority,'progress',x.progress,'lane',x.lane,
      'date',coalesce(x.scheduled,x.modified),'scheduled',x.scheduled::date,
      'revision',to_char(x.modified,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'results',c.n,'done',c.done
    )||x.extra ORDER BY x.rank,x.kind,x.id)
    FROM entries x LEFT JOIN LATERAL (
      SELECT count(*) AS n,count(*) FILTER(WHERE completed) AS done FROM "OperationalChecklistItem" i
      WHERE i."objectType"=x.kind AND i."objectId"=x.id AND i."deletedAt" IS NULL
    ) c ON true),'[]') AS rows
  FROM totals`;
  const [result]=await prisma.$queryRaw<Result[]>(query);
  const snapshot={...empty,...result,rows:result.rows.map(cleanRow)};
  if(!focus && f.view==="day") {
    const week=weekOf(today);
    const periodStart=new Date(week.start);
    const [actual,submission]=await prisma.$transaction([
      prisma.dtscWorkEntry.aggregate({where:{employeeId:scope.id,deletedAt:null,workDate:{gte:periodStart,lt:new Date(+periodStart+7*86400000)}},_sum:{workedMinutes:true}}),
      prisma.dtscWorkSubmission.findFirst({where:{employeeId:scope.id,periodStart,status:"APPROVED"},select:{validatedMinutes:true}}),
    ]);
    snapshot.minutes=actual._sum.workedMinutes??0;
    snapshot.approved=submission?.validatedMinutes??null;
  }
  return snapshot;
}

export async function visibleActivity(scope:Scope, kind:string,id:string) {
  const sources=activitySources(scope,readActivityFilters({view:"all",scope:"team"}),kind);
  if (sources.length!==1) return false;
  const [row]=await prisma.$queryRaw<{visible:boolean}[]>`SELECT EXISTS(
    SELECT 1 FROM (${sources[0]}) visible WHERE visible.id=${id}
  ) AS visible`;
  return row.visible;
}

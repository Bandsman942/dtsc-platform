import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export type MeetingRecurrence = { frequency: "DAILY" | "WEEKLY" | "MONTHLY"; interval: number; count: number };
const DAY = 86400000;
function invalid() { return new EnterpriseCoreV2Error("La récurrence comporte une date impossible, ambiguë ou une durée non prise en charge dans le fuseau de l’entreprise.", 400, "MEETING_RECURRENCE_INVALID"); }

/** Convert civil time to the unique UTC instant. A nonexistent or repeated
 * wall-clock hour is rejected rather than silently shifted. */
export function expandMeetingRecurrence(startAt: Date, endAt: Date, timezone: string, rule: MeetingRecurrence) {
  if (!Number.isInteger(rule.count) || rule.count < 2 || rule.count > 8 || !Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 4 || !["DAILY","WEEKLY","MONTHLY"].includes(rule.frequency) || !Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt || endAt.getTime() - startAt.getTime() >= DAY) throw invalid();
  let formatter: Intl.DateTimeFormat;
  try { formatter = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23" }); } catch { throw invalid(); }
  const civil = (instant: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
    return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second),new Date(instant).getUTCMilliseconds());
  };
  function instantFor(target: number) {
    const offsets = new Set<number>();
    for(let delta=-2*DAY;delta<=2*DAY;delta+=3*3600000) { const sample=target+delta; offsets.add(civil(sample)-sample); }
    const matches=[...offsets].map(offset=>target-offset).filter(instant=>civil(instant)===target);
    if(matches.length!==1)throw invalid();
    return matches[0];
  }
  const startCivil=civil(startAt.getTime()),endCivil=civil(endAt.getTime());
  if (instantFor(startCivil)!==startAt.getTime() || instantFor(endCivil)!==endAt.getTime() || endCivil<=startCivil) throw invalid();
  const wallDuration=endCivil-startCivil;
  function targetFor(index: number) {
    if (rule.frequency!=="MONTHLY") return startCivil+index*rule.interval*(rule.frequency==="WEEKLY"?7:1)*DAY;
    const anchor=new Date(startCivil);
    const target=new Date(startCivil);
    target.setUTCMonth(anchor.getUTCMonth()+index*rule.interval);
    if (target.getUTCDate()!==anchor.getUTCDate()) throw invalid();
    return target.getTime();
  }
  const result: Array<{startAt:Date;endAt:Date}>=[];
  for(let index=0;index<rule.count;index++) {
    const target=targetFor(index);
    const start=instantFor(target),end=instantFor(target+wallDuration);
    if (end<=start || end-start>=DAY || (index>0&&start<result[index-1].endAt.getTime())) throw invalid();
    result.push({startAt:new Date(start),endAt:new Date(end)});
  }
  return result;
}

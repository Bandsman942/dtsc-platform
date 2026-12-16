import { enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";

function validDate(value:string) {
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

function nextDay(value:string) {
  const date=new Date(value+"T00:00:00Z");
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}

/** Inclusive local dates, converted to a half-open UTC interval. Invalid
 * explicit bounds must not silently widen the result set. */
export function notificationDateRange(from:unknown,to:unknown,timezone:string) {
  const first=typeof from==="string"?from:"";
  const last=typeof to==="string"?to:"";
  if((from!==undefined&&typeof from!=="string")||(to!==undefined&&typeof to!=="string")||(first&&!validDate(first))||(last&&!validDate(last))||(first&&last&&first>last))return {valid:false as const,from:first.slice(0,10),to:last.slice(0,10)};
  try{
    const gte=first?enterpriseBusinessDateStart(first,timezone):undefined;
    const lt=last?enterpriseBusinessDateStart(nextDay(last),timezone):undefined;
    return {valid:true as const,from:first,to:last,where:{...(gte?{gte}:{}),...(lt?{lt}:{})}};
  }catch{return {valid:false as const,from:first,to:last};}
}

export function notificationLocalDate(at:Date,timezone:string){
  try{return formatEnterpriseBusinessDate(at,timezone);}catch{return at.toISOString().slice(0,10);}
}

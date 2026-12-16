export type NotificationQuietHours = {
  notificationQuietStartMinute: number | null;
  notificationQuietEndMinute: number | null;
};

export const quietHoursDisabled: NotificationQuietHours = {
  notificationQuietStartMinute: null, notificationQuietEndMinute: null,
};

export function isNotificationQuietHours(preference: NotificationQuietHours | null | undefined, timezone: string, now = new Date()) {
  const start=preference?.notificationQuietStartMinute;
  const end=preference?.notificationQuietEndMinute;
  if(start==null&&end==null)return false;
  if(start==null||end==null||!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>1439||end<0||end>1439||start===end)return true;
  try {
    const parts=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:timezone}).formatToParts(now);
    const hour=Number(parts.find(part=>part.type==="hour")?.value);
    const minute=Number(parts.find(part=>part.type==="minute")?.value);
    if(!Number.isInteger(hour)||!Number.isInteger(minute)||hour<0||hour>23||minute<0||minute>59)return true;
    const current=hour*60+minute;
    return start<end?current>=start&&current<end:current>=start||current<end;
  }catch{return true;}
}

export function quietTimeInput(value:number) {
  return String(Math.floor(value/60)).padStart(2,"0")+":"+String(value%60).padStart(2,"0");
}

export function parseQuietTimeInput(value:string) {
  if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value))return null;
  const [hour,minute]=value.split(":").map(Number);
  return hour*60+minute;
}

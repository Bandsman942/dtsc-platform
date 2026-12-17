export const CALENDAR_REMINDER_MINUTES=[0,15,30,60,1440] as const;
export const CALENDAR_REMINDER_TYPE="CALENDAR_OWNER_START_1294";
export function isAutonomousCalendarEvent(event:{sourceModule?:string|null;sourceEntityType?:string|null;sourceEntityId?:string|null}){
  return event.sourceModule==="CALENDAR"&&!event.sourceEntityType&&!event.sourceEntityId;
}

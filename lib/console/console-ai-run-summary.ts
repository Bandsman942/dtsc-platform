type AgentStatusRow={status:string;executionClass:string;_count:{_all:number}};
type ToolStatusRow={status:string;toolMode:string;_count:{_all:number}};
export function summarizeAgentRuns(rows:readonly AgentStatusRow[]){
 const count=(test:(row:AgentStatusRow)=>boolean)=>rows.filter(test).reduce((n,row)=>n+row._count._all,0);
 const runs=count(()=>true),completed=count(r=>["COMPLETED","SUCCESS"].includes(r.status)),budgetExhausted=count(r=>r.status==="BUDGET_EXHAUSTED"),failures=count(r=>["FAILED","ERROR"].includes(r.status));
 const running=count(r=>r.status==="RUNNING"),waiting=count(r=>r.status==="WAITING_CONFIRMATION"),ready=count(r=>r.status==="READY_TO_RESUME"),cancelled=count(r=>r.status==="CANCELLED");
 const interactive=count(r=>r.executionClass==="INTERACTIVE"),durable=count(r=>r.executionClass==="DURABLE");
 return {runs,completed,budgetExhausted,failures,running,waiting,ready,cancelled,unknownStatus:runs-completed-budgetExhausted-failures-running-waiting-ready-cancelled,interactive,durable,unknownClass:runs-interactive-durable};
}
export function summarizeToolReceipts(rows:readonly ToolStatusRow[]){
 const count=(test:(row:ToolStatusRow)=>boolean)=>rows.filter(test).reduce((n,row)=>n+row._count._all,0);
 const total=count(()=>true),success=count(r=>r.status==="SUCCESS"),failed=count(r=>r.status==="FAILED"),started=count(r=>r.status==="STARTED");
 return {total,success,failed,started,unknownStatus:total-success-failed-started,mutations:count(r=>r.toolMode==="MUTATE"),reads:count(r=>r.toolMode==="READ"),prepares:count(r=>r.toolMode==="PREPARE")};
}

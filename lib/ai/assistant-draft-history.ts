export type DraftHistory = { past: string[]; present: string; future: string[] };
export const resetDraftHistory = (present: string): DraftHistory => ({past:[],present,future:[]});
export function changeDraftHistory(state: DraftHistory, change: string | ((current:string)=>string)): DraftHistory {
  const next = typeof change === "function" ? change(state.present) : change;
  if (next === state.present || next.length > 100000) return state;
  return {past:[...state.past,state.present].slice(-20),present:next,future:[]};
}
export function moveDraftHistory(state: DraftHistory, direction:"undo"|"redo"): DraftHistory {
  if(direction==="undo") {
    if(!state.past.length)return state;
    return {past:state.past.slice(0,-1),present:state.past[state.past.length-1],future:[state.present,...state.future].slice(0,20)};
  }
  if(!state.future.length)return state;
  return {past:[...state.past,state.present].slice(-20),present:state.future[0],future:state.future.slice(1)};
}

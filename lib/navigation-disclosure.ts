/**
 * State of a row of disclosure menus (site navigation). Hover only previews a menu; a click, tap,
 * Enter or Space decides. The first press on a previewed menu keeps it open instead of closing it.
 */
export type DisclosureState = { key: string | null; pinned: boolean };
export type DisclosureEvent =
  | { type: "hover"; key: string }
  | { type: "leave" }
  | { type: "press"; key: string }
  | { type: "open"; key: string }
  | { type: "dismiss" };

export const CLOSED_DISCLOSURE: DisclosureState = { key: null, pinned: false };

/** Hover intent: a pointer crossing the header must not flash every menu on its way. */
export const HOVER_OPEN_DELAY_MS = 200;
/** Moving between menus is quicker, yet still tolerates a diagonal path towards the open panel. */
export const HOVER_SWITCH_DELAY_MS = 120;
/** Leaves time to come back after a small slip outside the panel. */
export const HOVER_CLOSE_DELAY_MS = 500;

export function nextDisclosureState(state: DisclosureState, event: DisclosureEvent): DisclosureState {
  switch (event.type) {
    case "hover":
      return state.pinned || state.key === event.key ? state : { key: event.key, pinned: false };
    case "leave":
      return state.pinned ? state : CLOSED_DISCLOSURE;
    case "press":
      return state.key === event.key && state.pinned ? CLOSED_DISCLOSURE : { key: event.key, pinned: true };
    case "open":
      return { key: event.key, pinned: true };
    case "dismiss":
      return CLOSED_DISCLOSURE;
  }
}

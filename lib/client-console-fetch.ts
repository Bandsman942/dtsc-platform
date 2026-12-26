export type ConsoleIdentityAnswer = { confirmed: true } | { confirmed: false; message: string };
export type ConsoleIdentityRequest = { handled: boolean; resolve: (answer: ConsoleIdentityAnswer) => void };

export const CONSOLE_IDENTITY_EVENT = "dtsc:console-identity";

function askIdentity(): Promise<ConsoleIdentityAnswer> | null {
  let settle: (answer: ConsoleIdentityAnswer) => void = () => undefined;
  const answer = new Promise<ConsoleIdentityAnswer>((resolve) => { settle = resolve; });
  const request: ConsoleIdentityRequest = { handled: false, resolve: settle };
  window.dispatchEvent(new CustomEvent<ConsoleIdentityRequest>(CONSOLE_IDENTITY_EVENT, { detail: request }));
  return request.handled ? answer : null;
}

/**
 * `fetch` for Console writes. When the server asks for a recent identity check, the shared dialog opens and the
 * same request leaves again once the person has confirmed: the form behind keeps what was typed.
 */
export async function consoleFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 428) return response;
  const body = await response.clone().json().catch(() => null) as { reasonCode?: string } | null;
  if (body?.reasonCode !== "STEP_UP_REQUIRED") return response;
  const answer = await askIdentity();
  if (!answer) return response;
  if (answer.confirmed) return fetch(input, init);
  return Response.json({ error: "IDENTITY_NOT_CONFIRMED", reasonCode: "IDENTITY_NOT_CONFIRMED", message: answer.message }, { status: 428 });
}

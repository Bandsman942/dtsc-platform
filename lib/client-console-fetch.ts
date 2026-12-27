import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastInfo } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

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

const say = (key: string, post = "") => translate(document.documentElement.lang === "en" ? "en" : "fr", `console.approvals.${key}`).replaceAll("{post}", post);

/** The change now waits for a second person: nothing was written, so the screen must not say that it is saved. */
export const awaitsApproval = (response: Response | null | undefined) => response?.headers.get("x-console-approval") === "requested";

/**
 * `fetch` for Console writes. When the server asks for a recent identity check or for the reason of a change that
 * needs a second approval, the shared dialog opens and the same request leaves again: the form behind keeps what
 * was typed. A change that waits for a second person (`awaitsApproval`) is already announced here.
 */
export async function consoleFetch(input: string, init?: RequestInit): Promise<Response> {
  let current = init;
  let response = await fetch(input, current);
  for (let step = 0; step < 2 && response.status === 428; step += 1) {
    const body = await response.clone().json().catch(() => null) as { reasonCode?: string; post?: string } | null;
    if (body?.reasonCode === "STEP_UP_REQUIRED") {
      const answer = await askIdentity();
      if (!answer) return response;
      if (!answer.confirmed) return stopped("IDENTITY_NOT_CONFIRMED", answer.message);
    } else if (body?.reasonCode === "APPROVAL_REASON_REQUIRED") {
      const answer = await confirmSensitiveAction({
        title: say("reasonTitle"), description: say("reasonDescription", body.post), confirmLabel: say("reasonConfirm"), cancelLabel: say("cancel"),
        reason: { label: say("reasonLabel"), minLength: 3 },
      });
      if (!answer.confirmed || !answer.reason) return stopped("APPROVAL_NOT_REQUESTED", say("reasonCancelled"));
      const headers = new Headers(current?.headers);
      headers.set("x-approval-reason", encodeURIComponent(answer.reason.trim().slice(0, 500)));
      current = { ...current, headers };
    } else return response;
    response = await fetch(input, current);
  }
  if (awaitsApproval(response)) {
    const body = await response.clone().json().catch(() => null) as { message?: string } | null;
    if (body?.message) toastInfo(body.message);
  }
  return response;
}

const stopped = (reasonCode: string, message: string) => Response.json({ error: reasonCode, reasonCode, message }, { status: 428 });

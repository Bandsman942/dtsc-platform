import { AiProviderError } from "@/lib/ai/errors";
import type { AiProviderEvent } from "@/lib/ai/provider-events";
import type { AiProviderErrorCode } from "@/lib/ai/types";

const OPENING_MS = 6_000;
/** Failures of the provider, not of the request: another model may answer it. */
const PASSING = new Set<AiProviderErrorCode>(["RATE_LIMITED", "TIMEOUT", "PROVIDER_UNAVAILABLE", "MODEL_UNAVAILABLE", "UNKNOWN_PROVIDER_ERROR"]);

/**
 * A provider can accept a request (HTTP 200), then fail before its first word (#1499). Nothing was shown yet, so the
 * failure is raised here, where the next model can still take over. After a few seconds the stream is handed over as
 * it is: a slow model must not hold back the steps already shown to the person.
 */
export async function openProviderStream(source: ReadableStream<AiProviderEvent>, { providerCode, modelCode, waitMs = OPENING_MS }: { providerCode: string; modelCode: string; waitMs?: number }): Promise<ReadableStream<AiProviderEvent>> {
  const reader = source.getReader();
  const opening = reader.read();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([opening, new Promise<null>((resolve) => { timer = setTimeout(resolve, waitMs, null); })]).finally(() => clearTimeout(timer));
  if (first?.done) throw new AiProviderError({ reasonCode: "PROVIDER_UNAVAILABLE", message: `${providerCode} answered nothing`, retryable: true, providerCode, modelCode });
  if (first?.value.type === "ERROR") {
    const { reasonCode, upstreamReason } = first.value;
    await reader.cancel("PROVIDER_ERROR").catch(() => undefined);
    throw new AiProviderError({ reasonCode, upstreamReason, upstreamStatusCode: 200, message: `${providerCode} failed before its first word`, retryable: PASSING.has(reasonCode), statusCode: reasonCode === "CONTEXT_TOO_LARGE" ? 413 : 502, providerCode, modelCode });
  }

  let next: Promise<ReadableStreamReadResult<AiProviderEvent>> | null = opening;
  return new ReadableStream<AiProviderEvent>({
    async pull(controller) {
      const { done, value } = await (next ?? reader.read());
      next = null;
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
    },
  });
}

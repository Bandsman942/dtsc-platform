import { parseAssistantStep, type AssistantStep } from "./assistant-steps.ts";

/** Compatibility reader for existing plain UTF-8 assistant routes. It never
 * interprets provider text as executable events or claims server cancellation. */
export async function readAssistantTextStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<void> {
  signal.throwIfAborted();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const abort = () => { void reader.cancel(signal.reason).catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) onDelta(chunk);
    }
    const tail = decoder.decode();
    if (tail) onDelta(tail);
  } catch (error) {
    void reader.cancel(error).catch(() => undefined);
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}

/** Versioned wire format, explicitly negotiated. Provider text is only ever a
 * JSON string inside a delta; it can never become a trusted event. */
export const ASSISTANT_EVENT_MEDIA_TYPE = "application/vnd.dtsc.assistant-v1+ndjson";
export type AssistantStreamFormat = "text" | "events-v1";
type TerminalStatus = "completed" | "interrupted" | "failed";
const MAX_DELTA_LENGTH = 16_384;
const MAX_FRAME_LENGTH = 120_000;

export function negotiateAssistantStream(accept: string | null): AssistantStreamFormat {
  return accept?.trim().toLowerCase() === ASSISTANT_EVENT_MEDIA_TYPE ? "events-v1" : "text";
}

export function assistantStreamContentType(format: AssistantStreamFormat): string {
  return (format === "events-v1" ? ASSISTANT_EVENT_MEDIA_TYPE : "text/plain") + "; charset=utf-8";
}

export function assistantDeltaFrames(text: string): string[] {
  const frames: string[] = [];
  for (let offset = 0; offset < text.length; offset += MAX_DELTA_LENGTH) {
    frames.push(JSON.stringify({ type: "delta", text: text.slice(offset, offset + MAX_DELTA_LENGTH) }) + "\n");
  }
  return frames;
}

/** A visible step (lot 8 2/4): written by the server from its own records, before the answer text. */
export function assistantStepFrame(step: AssistantStep): string {
  return JSON.stringify({ type: "step", step }) + "\n";
}

export function assistantTerminalFrame(status: TerminalStatus): string {
  return JSON.stringify({ type: "terminal", status }) + "\n";
}

/** Canonical non-streaming tool replies only use this after their existing
 * persistence/audit path has returned successfully. */
export function completedAssistantResponse(text: string, format: AssistantStreamFormat, headers: HeadersInit, steps: AssistantStep[] = []): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", assistantStreamContentType(format));
  responseHeaders.append("Vary", "Accept");
  return new Response(format === "events-v1" ? steps.map(assistantStepFrame).join("") + assistantDeltaFrames(text).join("") + assistantTerminalFrame("completed") : text, {
    headers: responseHeaders,
  });
}

/** Only a completed terminal event after server persistence is success.
 * EOF without that event, malformed/extra events and explicit failures reject.
 * Legacy text remains supported but cannot provide a typed completion receipt. */
export async function readAssistantResponse(
  response: Response,
  signal: AbortSignal,
  onDelta: (text: string) => void,
  onStep?: (step: AssistantStep) => void,
): Promise<"completed" | "legacy"> {
  if (!response.ok || !response.body) throw new Error("ASSISTANT_RESPONSE_UNAVAILABLE");
  const contentType = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (contentType === "text/plain") {
    await readAssistantTextStream(response.body, signal, onDelta);
    return "legacy";
  }
  if (contentType !== ASSISTANT_EVENT_MEDIA_TYPE) throw new Error("ASSISTANT_PROTOCOL_UNSUPPORTED");
  let pending = "";
  let terminal: TerminalStatus | null = null;
  function consume(line: string) {
    signal.throwIfAborted();
    if (!line || line.length > MAX_FRAME_LENGTH || terminal !== null) throw new Error("ASSISTANT_PROTOCOL_INVALID");
    let frame: unknown;
    try { frame = JSON.parse(line); } catch { throw new Error("ASSISTANT_PROTOCOL_INVALID"); }
    if (!frame || typeof frame !== "object" || Array.isArray(frame)) throw new Error("ASSISTANT_PROTOCOL_INVALID");
    const event = frame as Record<string, unknown>;
    if (event.type === "delta" && Object.keys(event).length === 2 && typeof event.text === "string" && event.text.length > 0 && event.text.length <= MAX_DELTA_LENGTH) {
      onDelta(event.text);
      signal.throwIfAborted();
    } else if (event.type === "step" && Object.keys(event).length === 2 && parseAssistantStep(event.step)) {
      // A step is display information only: it never carries provider text or private reasoning.
      onStep?.(parseAssistantStep(event.step) as AssistantStep);
    } else if (event.type === "terminal" && Object.keys(event).length === 2 && (event.status === "completed" || event.status === "interrupted" || event.status === "failed")) {
      terminal = event.status;
    } else {
      throw new Error("ASSISTANT_PROTOCOL_INVALID");
    }
  }
  await readAssistantTextStream(response.body, signal, chunk => {
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf("\n", start);
      const end = newline === -1 ? chunk.length : newline;
      if (pending.length + end - start > MAX_FRAME_LENGTH) throw new Error("ASSISTANT_PROTOCOL_INVALID");
      pending += chunk.slice(start, end);
      if (newline === -1) break;
      consume(pending);
      pending = "";
      start = newline + 1;
    }
  });
  signal.throwIfAborted();
  if (pending || terminal !== "completed") throw new Error("STREAM_INTERRUPTED");
  return "completed";
}

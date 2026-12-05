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
  } finally {
    signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}

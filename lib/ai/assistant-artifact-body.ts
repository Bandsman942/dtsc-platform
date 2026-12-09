/** Bounded JSON body reader: count transport bytes before retaining or decoding. */
export const ARTIFACT_BODY_MAX_BYTES = 650_000;
export type ArtifactBodyResult = { ok: true; value: unknown } | { ok: false; status: 400 | 413 };
export async function readArtifactBody(req: Request, maxBytes = ARTIFACT_BODY_MAX_BYTES): Promise<ArtifactBodyResult> {
  const length = req.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) return { ok: false, status: 400 };
  if (length !== null && Number(length) > maxBytes) return { ok: false, status: 413 };
  if (!req.body) return { ok: false, status: 400 };
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) return { ok: false, status: 413 };
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, status: 400 };
  } finally {
    // Do not await cancellation: a broken upstream must not delay rejection.
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

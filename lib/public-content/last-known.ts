const TIMEOUT_MS = 4000;

/**
 * A value of the public site kept in the database. If the database is slow or down, the page keeps the last value read
 * by this server, then the fallback written in the code: a visitor never sees an error because of it.
 */
export function lastKnown<T>(label: string, read: () => Promise<T>, fallback: () => T): () => Promise<T> {
  let known: { value: T } | null = null;
  return async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([
        read(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); }),
      ]);
      known = { value };
      return value;
    } catch (error) {
      console.error(`[${label}] stored value unavailable`, error instanceof Error ? error.name : "unknown");
      return known ? known.value : fallback();
    } finally {
      clearTimeout(timer);
    }
  };
}

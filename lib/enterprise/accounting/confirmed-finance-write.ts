/** A confirmed write cannot be reclassified by a follow-up read. Rejections propagate unchanged. */
export async function confirmedFinanceWrite(write: () => Promise<unknown>, refresh?: () => Promise<unknown>): Promise<{ refreshFailed: boolean }> {
  await write();
  if (!refresh) return { refreshFailed: false };
  try {
    await refresh();
    return { refreshFailed: false };
  } catch {
    return { refreshFailed: true };
  }
}

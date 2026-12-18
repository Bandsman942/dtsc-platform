/** Current effective DTSC global conversation history projection. This is not a provider token window or subscription quota. */
export const GLOBAL_CHAT_HISTORY_LIMIT = 24;
export const GLOBAL_CHAT_HISTORY_WARNING = 20;
export function globalChatHistoryState(messageCount: number): "available" | "near" | "full" {
  // Reserve one position for the new user prompt. The response itself may be
  // stored afterwards; only subsequent turns need to fit the history projection.
  return messageCount >= GLOBAL_CHAT_HISTORY_LIMIT ? "full" : messageCount >= GLOBAL_CHAT_HISTORY_WARNING ? "near" : "available";
}

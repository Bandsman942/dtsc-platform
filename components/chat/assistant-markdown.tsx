const MODULE_DEEPLINK_PATTERN = /\]\((\/modules\?open=[A-Za-z0-9_]+)\)/g;

export const ASSISTANT_LINK_STYLES = "[&_a]:font-semibold [&_a]:text-dtsc-blue [&_a]:underline [&_a]:decoration-dtsc-blue/50 [&_a]:underline-offset-2 [&_a]:transition-colors [&_a:hover]:text-dtsc-ink [&_a:focus-visible]:rounded-sm [&_a:focus-visible]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-dtsc-focus";

export function resolveAssistantModuleDeeplinks(markdown: string, origin: string) {
  if (!origin) return markdown;
  return markdown.replace(MODULE_DEEPLINK_PATTERN, (_match, modulePath: string) => `](${origin}${modulePath})`);
}

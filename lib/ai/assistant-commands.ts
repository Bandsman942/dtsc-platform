/**
 * Commands of the « / » menu of the assistants (design 3.0, lot 8 3/4). A command prepares the
 * input or a setting; it never sends a message by itself.
 */
export type AssistantCommand = {
  key: string;
  group: "modes" | "sources" | "style" | "memory";
  label: string;
  description?: string;
  active?: boolean;
  disabled?: boolean;
  /** Keeps the input as it is after the command (a template fills it itself). */
  keepsInput?: boolean;
  onSelect: () => void;
};

export const ASSISTANT_COMMAND_GROUPS: AssistantCommand["group"][] = ["modes", "sources", "style", "memory"];
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The « / » menu is open while the input starts with « / » on its first line. */
export function assistantCommandQuery(value: string) {
  return value.startsWith("/") && !value.includes("\n") ? value.slice(1).trim() : null;
}

export function filterAssistantCommands(commands: AssistantCommand[], query: string) {
  const wanted = fold(query);
  return ASSISTANT_COMMAND_GROUPS.flatMap((group) => commands.filter((command) => command.group === group && (!wanted || fold(command.label + " " + (command.description || "")).includes(wanted))));
}

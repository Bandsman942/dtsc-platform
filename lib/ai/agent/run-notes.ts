/**
 * Design 3.0, lot 9 3/5 (#1509): the person writes to the agent while it works.
 * Pure: limits, the states that accept a message and the message the model reads.
 *
 * - A message waits (PENDING) until the agent's next step, then the model reads it (READ).
 * - Until it is read, the person can edit or remove it.
 * - A run that ends before reading it leaves it unread: the interface gives it back to the person.
 * - It is the person's own words, so it reaches the model as a user message, never as a tool result.
 */

export const AGENT_NOTE_LIMITS = Object.freeze({ content: 2000, pendingPerRun: 5, shownPerRun: 20 });

/** The run states in which a new message is accepted; a question is answered with its own card. */
export const AGENT_NOTE_ACCEPTING_STATUSES = ["PENDING", "RUNNING", "RETRYING", "WAITING_CONFIRMATION", "READY_TO_RESUME"] as const;
export const AGENT_NOTE_TERMINAL_STATUSES = ["COMPLETED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED"] as const;

export type AgentNoteStatus = "PENDING" | "READ" | "UNREAD";
export type AgentNoteView = { id: string; content: string; status: AgentNoteStatus; createdAt: string };

export function acceptsAgentNotes(runStatus: string) {
  return (AGENT_NOTE_ACCEPTING_STATUSES as readonly string[]).includes(runStatus);
}

/** The person's message, trimmed; null when empty or too long. */
export function cleanAgentNote(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= AGENT_NOTE_LIMITS.content ? text : null;
}

/** How a stored message reads in the interface: a message left pending by a finished run was not read. */
export function agentNoteView(note: { id: string; content: string; status: string; createdAt: Date | string }, runStatus: string): AgentNoteView {
  const finished = (AGENT_NOTE_TERMINAL_STATUSES as readonly string[]).includes(runStatus);
  const status: AgentNoteStatus = note.status === "READ" ? "READ" : finished ? "UNREAD" : "PENDING";
  return { id: note.id, content: note.content, status, createdAt: typeof note.createdAt === "string" ? note.createdAt : note.createdAt.toISOString() };
}

/** The user message the model reads before its next step. */
export function agentNotesMessage(notes: Array<{ content: string }>, locale?: string | null) {
  const en = locale === "en";
  const lead = en
    ? (notes.length > 1 ? "Messages I wrote while you were working:" : "A message I wrote while you were working:")
    : (notes.length > 1 ? "Messages que j’ai écrits pendant ton travail :" : "Message que j’ai écrit pendant ton travail :");
  const close = en ? "Take them into account from the next step." : "Tiens-en compte dès l’étape suivante.";
  return [lead, ...notes.map((note) => `- ${note.content}`), close].join("\n");
}

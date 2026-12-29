/** Conservative text-only presentation of existing collaboration messages.
 * No HTML, remote media, link resolution or authorization in this parser.
 * Unsupported or malformed markup remains literal. */
export const COLLABORATION_TEXT_LIMIT = 4000;

export type CollaborationTextBlock =
  | { kind: "text" | "quote" | "code"; text: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "table"; header: string[]; rows: string[][] };

function splitRow(line: string): string[] | null {
  const value = line.trim();
  if (!value.startsWith("|") || !value.endsWith("|")) return null;
  const cells: string[] = [];
  let cell = "";
  let closed = false;
  for (let index = 1; index < value.length; index++) {
    const char = value[index];
    if (char !== "|") { cell += char; continue; }
    // A run of backslashes immediately before a pipe follows the Markdown
    // escape parity rule. Other backslashes (paths, formulas, etc.) are literal.
    const backslashes = cell.match(/\\+$/)?.[0].length ?? 0;
    if (backslashes) cell = cell.slice(0, -backslashes) + "\\".repeat(Math.floor(backslashes / 2));
    if (backslashes % 2) { cell += "|"; continue; }
    cells.push(cell.trim());
    if (cells.length > 12) return null;
    cell = "";
    closed = index === value.length - 1;
  }
  return closed && cells.length >= 2 ? cells : null;
}

export function parseCollaborationText(content: string): CollaborationTextBlock[] {
  const lines = content.split(/\r?\n/);
  const blocks: CollaborationTextBlock[] = [];
  let pending: string[] = [];
  const flush = () => {
    if (pending.length) blocks.push({ kind: "text", text: pending.join("\n") });
    pending = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].match(/^\s*```[\w+-]*\s*$/);
    if (fence) {
      const closing = lines.findIndex((line, index) => index > i && /^\s*```\s*$/.test(line));
      if (closing < 0) { pending.push(...lines.slice(i)); break; }
      flush();
      blocks.push({ kind: "code", text: lines.slice(i + 1, closing).join("\n") });
      i = closing;
      continue;
    }
    const heading = lines[i].match(/^(#{1,3})\s+(.+)$/);
    if (heading) { flush(); blocks.push({kind: "heading", level: heading[1].length, text: heading[2]}); continue; }
    const quote = lines[i].match(/^>\s+(.+)$/);
    if (quote) { flush(); blocks.push({kind: "quote", text: quote[1]}); continue; }
    const listItem = lines[i].match(/^(?:([-+*])|(\d+)\.)\s+(.+)$/);
    if (listItem) {
      flush();
      const ordered = Boolean(listItem[2]);
      const start = ordered ? Number(listItem[2]) : 1;
      if (ordered && (!Number.isSafeInteger(start) || start > 999999)) { pending.push(lines[i]); continue; }
      const items = [listItem[3]];
      while (i + 1 < lines.length && items.length < 100) {
        const next = lines[i + 1].match(/^(?:([-+*])|(\d+)\.)\s+(.+)$/);
        if (!next || Boolean(next[2]) !== ordered || (ordered && Number(next[2]) !== start + items.length)) break;
        items.push(next[3]); i++;
      }
      blocks.push({kind: "list", ordered, start, items});
      continue;
    }
    const header = splitRow(lines[i]);
    const separator = splitRow(lines[i + 1] || "");
    if (!header || !separator || separator.length !== header.length || !separator.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      pending.push(lines[i]);
      continue;
    }
    const rows: string[][] = [];
    let cursor = i + 2;
    while (cursor < lines.length && rows.length < 100) {
      const row = splitRow(lines[cursor]);
      if (!row || row.length !== header.length) break;
      rows.push(row);
      cursor++;
    }
    if (!rows.length || (cursor < lines.length && lines[cursor].trim().startsWith("|"))) {
      pending.push(lines[i]);
      continue;
    }
    flush();
    blocks.push({ kind: "table", header, rows });
    i = cursor - 1;
  }
  flush();
  return blocks;
}

export const COLLABORATION_COLORS = ["blue", "green", "red", "amber", "violet"] as const;
export type CollaborationColor = typeof COLLABORATION_COLORS[number];
export type CollaborationInline = { kind: "text" | "strong" | "em" | "strike" | "code" | "underline" | "highlight" | "math"; text: string } | {kind: "color"; color: CollaborationColor; text: string};

export function parseCollaborationInline(text: string): CollaborationInline[] {
  const result: CollaborationInline[] = [];
  const expression = /(\[\[color:(blue|green|red|amber|violet)\]\]([^\[\]\n]+)\[\[\/color\]\]|`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|(?<![\p{L}\p{N}+])\+\+([^\s+\n](?:[^+\n]*[^\s+\n])?)\+\+(?![\p{L}\p{N}+])|(?<![\p{L}\p{N}=])==([^\s=\n](?:[^=\n]*[^\s=\n])?)==(?![\p{L}\p{N}=])|(?<![\p{L}\p{N}*])\*((?!\s)[^*\n]*?[^\s*])\*(?![\p{L}\p{N}*])|\[\[math:[^\[\]\r\n]{1,200}\]\])/gu;
  let cursor = 0;
  for (const match of text.matchAll(expression)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push({ kind: "text", text: text.slice(cursor, index) });
    if (index > 0 && text[index - 1] === "\\") {
      result.push({ kind: "text", text: match[0] });
    } else if (match[0].startsWith("[[math:")) {
      result.push({kind:"math",text:match[0].slice(7,-2)});
    } else if (match[2] !== undefined) {
      result.push({kind: "color", color: match[2] as CollaborationColor, text: match[3]});
    } else {
      result.push({ kind: match[4] !== undefined ? "code" : match[5] !== undefined || match[6] !== undefined ? "strong" : match[7] !== undefined ? "strike" : match[8] !== undefined ? "underline" : match[9] !== undefined ? "highlight" : "em", text: match[4] ?? match[5] ?? match[6] ?? match[7] ?? match[8] ?? match[9] ?? match[10] });
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) result.push({ kind: "text", text: text.slice(cursor) });
  return result;
}

/** Convert a bounded rectangular spreadsheet selection to Markdown without interpreting HTML. */
export function spreadsheetTextToMarkdown(text: string): string | null {
  if (!text || text.length > 8000) return null;
  const rows = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").map(row => row.split("\t"));
  const width = rows[0]?.length || 0;
  if (width < 2 || width > 12 || rows.length < 2 || rows.length > 101) return null;
  return serializeCollaborationTable(rows);
}

export function serializeCollaborationTable(rows: readonly (readonly string[])[]): string | null {
  const width = rows[0]?.length || 0;
  if (width < 2 || width > 12 || rows.length < 2 || rows.length > 101) return null;
  if (!rows.every(row => row.length === width && row.every(cell => !/[\r\n\t]/.test(cell)))) return null;
  // Escape literal pipes without altering unrelated backslashes. Existing
  // delimiters stay spaced, so a trailing backslash in a cell is preserved.
  const escapeCell = (cell: string) => cell.replace(/\\*\|/g, match => "\\".repeat((match.length - 1) * 2 + 1) + "|");
  const row = (cells: readonly string[]) => "| " + cells.map(escapeCell).join(" | ") + " |";
  const result = [row(rows[0]), row(Array.from({ length: width }, () => "---")), ...rows.slice(1).map(row)].join("\n");
  return result.length <= COLLABORATION_TEXT_LIMIT ? result : null;
}

/** Recognize only a complete, bounded plain-text table. Other text follows
 * the ordinary paste path; never interpret arbitrary clipboard HTML here. */
export function plainCollaborationTableToMarkdown(text: string): string | null {
  if (!text || text.length > 8000) return null;
  const spreadsheet = spreadsheetTextToMarkdown(text);
  if (spreadsheet !== null) return spreadsheet;
  if (text.length > COLLABORATION_TEXT_LIMIT) return null;
  const blocks = parseCollaborationText(text.trim());
  if (blocks.length !== 1 || blocks[0].kind !== "table") return null;
  return serializeCollaborationTable([blocks[0].header, ...blocks[0].rows]);
}

/** Insert a converted block without changing adjacent text or creating
 * unnecessary leading/trailing blank lines. Reject rather than truncate. */
export function insertCollaborationRichPaste(value: string, start: number, end: number, content: string): { value: string; caret: number } | null {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const insertion = (before && !before.endsWith("\n") ? "\n" : "") + content + (after && !after.startsWith("\n") ? "\n" : "");
  const next = before + insertion + after;
  return next.length <= COLLABORATION_TEXT_LIMIT ? { value: next, caret: before.length + insertion.length } : null;
}

/** Bounded, in-memory undo/redo. An external replacement invalidates all old entries. */
export type CollaborationDraftHistory = { current: string; past: string[]; future: string[] };
export function newCollaborationDraftHistory(current: string): CollaborationDraftHistory {
  return { current, past: [], future: [] };
}
export function recordCollaborationDraft(history: CollaborationDraftHistory, current: string, next: string): CollaborationDraftHistory {
  const base = history.current === current ? history : newCollaborationDraftHistory(current);
  if (next === current) return base;
  return { current: next, past: [...base.past, current].slice(-50), future: [] };
}
export function stepCollaborationDraft(history: CollaborationDraftHistory, current: string, direction: "undo" | "redo"): CollaborationDraftHistory {
  if (history.current !== current) return newCollaborationDraftHistory(current);
  const source = direction === "undo" ? history.past : history.future;
  if (!source.length) return history;
  const previous = source[source.length - 1];
  return direction === "undo"
    ? { current: previous, past: source.slice(0, -1), future: [...history.future, current].slice(-50) }
    : { current: previous, past: [...history.past, current].slice(-50), future: source.slice(0, -1) };
}

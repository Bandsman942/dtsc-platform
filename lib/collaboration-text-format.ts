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
  if (!value.startsWith("|") || !value.endsWith("|") || value.includes("\\|")) return null;
  const cells = value.slice(1, -1).split("|").map((cell) => cell.trim());
  return cells.length >= 2 && cells.length <= 12 ? cells : null;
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

export type CollaborationInline = { kind: "text" | "strong" | "em" | "strike" | "code"; text: string };

export function parseCollaborationInline(text: string): CollaborationInline[] {
  const result: CollaborationInline[] = [];
  const expression = /(`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|(?<![\p{L}\p{N}*])\*((?!\s)[^*\n]*?[^\s*])\*(?![\p{L}\p{N}*]))/gu;
  let cursor = 0;
  for (const match of text.matchAll(expression)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push({ kind: "text", text: text.slice(cursor, index) });
    if (index > 0 && text[index - 1] === "\\") {
      result.push({ kind: "text", text: match[0] });
    } else {
      result.push({ kind: match[2] !== undefined ? "code" : match[3] !== undefined || match[4] !== undefined ? "strong" : match[5] !== undefined ? "strike" : "em", text: match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] });
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) result.push({ kind: "text", text: text.slice(cursor) });
  return result;
}

/** Convert a bounded rectangular spreadsheet selection to Markdown without interpreting HTML. */
export function spreadsheetTextToMarkdown(text: string): string | null {
  const rows = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").map(row => row.split("\t"));
  const width = rows[0]?.length || 0;
  if (width < 2 || width > 12 || rows.length < 2 || rows.length > 101 || text.length > 8000) return null;
  return serializeCollaborationTable(rows);
}

export function serializeCollaborationTable(rows: readonly (readonly string[])[]): string | null {
  const width = rows[0]?.length || 0;
  if (width < 2 || width > 12 || rows.length < 2 || rows.length > 101) return null;
  if (!rows.every(row => row.length === width && row.every(cell => !/[|\r\n\t]/.test(cell)))) return null;
  const row = (cells: readonly string[]) => "| " + cells.join(" | ") + " |";
  const result = [row(rows[0]), row(Array.from({ length: width }, () => "---")), ...rows.slice(1).map(row)].join("\n");
  return result.length <= COLLABORATION_TEXT_LIMIT ? result : null;
}

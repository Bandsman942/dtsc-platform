/** Conservative text-only presentation of existing collaboration messages.
 * No HTML, remote media, link resolution or authorization in this parser.
 * Unsupported or malformed markup remains literal. */
export type CollaborationTextBlock =
  | { kind: "text"; text: string }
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

export type CollaborationInline = { kind: "text" | "strong" | "em" | "strike"; text: string };

export function parseCollaborationInline(text: string): CollaborationInline[] {
  const result: CollaborationInline[] = [];
  const expression = /(\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|(?<![\p{L}\p{N}*])\*((?!\s)[^*\n]*?[^\s*])\*(?![\p{L}\p{N}*]))/gu;
  let cursor = 0;
  for (const match of text.matchAll(expression)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push({ kind: "text", text: text.slice(cursor, index) });
    if (index > 0 && text[index - 1] === "\\") {
      result.push({ kind: "text", text: match[0] });
    } else {
      result.push({ kind: match[2] !== undefined || match[3] !== undefined ? "strong" : match[4] !== undefined ? "strike" : "em", text: match[2] ?? match[3] ?? match[4] ?? match[5] });
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) result.push({ kind: "text", text: text.slice(cursor) });
  return result;
}

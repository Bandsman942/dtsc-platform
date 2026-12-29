/**
 * Markdown <-> rich editor document for the artifact Studio.
 *
 * Only the Markdown the Studio emits and renders is converted: paragraphs,
 * headings, lists, quotes, code blocks, rules and inline bold, italic, strike,
 * code and links. Everything else (tables, HTML, images, dtsc-* fences such as
 * widgets, decks and workbooks) is kept verbatim in a read-only preserved block,
 * so editing text around it never alters it.
 */

export type RichMark = { type: "bold" | "italic" | "strike" | "code" } | { type: "link"; attrs: { href: string } };
export type RichNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  text?: string;
  marks?: RichMark[];
};

const FENCE = /^(\s{0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/;
const RULE = /^ {0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/;
const LIST = /^( {0,3})([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const HTML_BLOCK = /^ {0,3}<\/?[a-zA-Z][\w-]*[\s>/]|^ {0,3}<!--/;
const IMAGE_LINE = /^\s*!\[[^\]]*\]\([^)]*\)\s*$/;

/** Short human label for a preserved block. */
export function preservedLabel(source: string, en = false): string {
  const first = source.split("\n")[0] ?? "";
  const fence = first.match(FENCE);
  if (fence && fence[3].startsWith("dtsc")) {
    const kind = fence[3].replace(/^dtsc-?/, "");
    if (kind === "widget") return en ? "Chart or table block" : "Bloc graphique ou tableau";
    return en ? "Studio block (" + (kind || "dtsc") + ")" : "Bloc du Studio (" + (kind || "dtsc") + ")";
  }
  if (/^\s*\|/.test(first) || first.includes("|")) return en ? "Table" : "Tableau";
  if (IMAGE_LINE.test(first)) return en ? "Image" : "Image";
  if (HTML_BLOCK.test(first)) return en ? "HTML block" : "Bloc HTML";
  return en ? "Preserved block" : "Bloc conservé";
}

function preserved(lines: string[]): RichNode {
  return { type: "preservedBlock", attrs: { source: lines.join("\n") } };
}

function isBlank(line: string) { return !line.trim(); }

function startsBlock(line: string, next?: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || LIST.test(line)
    || HTML_BLOCK.test(line) || IMAGE_LINE.test(line) || (line.includes("|") && next !== undefined && TABLE_SEPARATOR.test(next));
}

/* ---------- inline ---------- */

const PUNCT = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const ALNUM = /[\p{L}\p{N}]/u;

function pushText(out: RichNode[], text: string, marks: RichMark[]) {
  if (!text) return;
  const last = out[out.length - 1];
  const same = last && last.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks);
  if (same) last.text += text;
  else out.push(marks.length ? { type: "text", text, marks: [...marks] } : { type: "text", text });
}

function withMark(marks: RichMark[], mark: RichMark): RichMark[] {
  return marks.some((item) => item.type === mark.type) ? marks : [...marks, mark];
}

function closingIndex(source: string, delimiter: string, from: number): number {
  let index = source.indexOf(delimiter, from);
  while (index !== -1) {
    const before = source[index - 1];
    const after = source[index + delimiter.length];
    const escaped = before === "\\";
    const single = delimiter.length === 1 && (after === delimiter || before === delimiter);
    const rightFlank = before !== undefined && !/\s/.test(before);
    const intraword = delimiter === "_" && after !== undefined && ALNUM.test(after);
    if (!escaped && !single && rightFlank && !intraword && index > from) return index;
    index = source.indexOf(delimiter, index + 1);
  }
  return -1;
}

export function parseInline(source: string, marks: RichMark[] = []): RichNode[] {
  const out: RichNode[] = [];
  let buffer = "";
  const flush = () => { pushText(out, buffer, marks); buffer = ""; };
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\" && i + 1 < source.length && PUNCT.test(source[i + 1])) { buffer += source[i + 1]; i += 2; continue; }
    if (ch === "`") {
      let run = 1; while (source[i + run] === "`") run++;
      const ticks = "`".repeat(run);
      const end = source.indexOf(ticks, i + run);
      if (end !== -1 && source[end + run] !== "`") {
        flush();
        let code = source.slice(i + run, end);
        if (code.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
        pushText(out, code, withMark(marks, { type: "code" }));
        i = end + run; continue;
      }
      buffer += ticks; i += run; continue;
    }
    if (ch === "[") {
      const link = source.slice(i).match(/^\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+"(?:\\.|[^"\\])*")?\s*\)/);
      if (link) {
        flush();
        const href = link[2].replace(/^<|>$/g, "");
        out.push(...parseInline(link[1], withMark(marks, { type: "link", attrs: { href } })).filter(() => true));
        mergeAdjacent(out);
        i += link[0].length; continue;
      }
    }
    const pair = source.slice(i, i + 2);
    if (pair === "**" || pair === "__" || pair === "~~") {
      const before = source[i - 1];
      const after = source[i + 2];
      const leftFlank = after !== undefined && !/\s/.test(after) && !(pair === "__" && before !== undefined && ALNUM.test(before));
      const end = leftFlank ? closingIndex(source, pair, i + 2) : -1;
      if (end !== -1) {
        flush();
        const type = pair === "~~" ? "strike" : "bold";
        out.push(...parseInline(source.slice(i + 2, end), withMark(marks, { type })));
        mergeAdjacent(out);
        i = end + 2; continue;
      }
      buffer += pair; i += 2; continue;
    }
    if ((ch === "*" || ch === "_") && source[i + 1] !== ch) {
      const before = source[i - 1];
      const after = source[i + 1];
      const leftFlank = after !== undefined && !/\s/.test(after) && !(ch === "_" && before !== undefined && ALNUM.test(before));
      const end = leftFlank ? closingIndex(source, ch, i + 1) : -1;
      if (end !== -1) {
        flush();
        out.push(...parseInline(source.slice(i + 1, end), withMark(marks, { type: "italic" })));
        mergeAdjacent(out);
        i = end + 1; continue;
      }
    }
    buffer += ch; i += 1;
  }
  flush();
  return out;
}

function mergeAdjacent(nodes: RichNode[]) {
  for (let index = nodes.length - 1; index > 0; index--) {
    const a = nodes[index - 1], b = nodes[index];
    if (a.type === "text" && b.type === "text" && JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? [])) {
      a.text = (a.text ?? "") + (b.text ?? "");
      nodes.splice(index, 1);
    }
  }
}

function paragraph(lines: string[]): RichNode {
  const content: RichNode[] = [];
  lines.forEach((line, index) => {
    if (index) content.push({ type: "hardBreak" });
    content.push(...parseInline(line.replace(/^\s+/, "")));
  });
  mergeAdjacent(content);
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

/* ---------- blocks ---------- */

function parseBlocks(lines: string[]): RichNode[] {
  const blocks: RichNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[2];
      let end = i + 1;
      while (end < lines.length && !new RegExp("^\\s{0,3}" + marker[0] + "{" + marker.length + ",}\\s*$").test(lines[end])) end++;
      const closed = end < lines.length;
      const chunk = lines.slice(i, closed ? end + 1 : lines.length);
      const language = fence[3];
      if (!closed || language.startsWith("dtsc") || fence[1] || line.trim() !== marker + language || lines[end].trim() !== marker) blocks.push(preserved(chunk));
      else {
        const text = lines.slice(i + 1, end).join("\n");
        blocks.push({ type: "codeBlock", attrs: { language: language || null }, content: text ? [{ type: "text", text }] : undefined });
      }
      i = closed ? end + 1 : lines.length; continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const content = parseInline(heading[2] ?? "");
      blocks.push({ type: "heading", attrs: { level: heading[1].length }, content: content.length ? content : undefined });
      i++; continue;
    }

    if (RULE.test(line)) { blocks.push({ type: "horizontalRule" }); i++; continue; }

    if (/^ {0,3}>/.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) { inner.push(lines[i].replace(/^ {0,3}> ?/, "")); i++; }
      const content = parseBlocks(inner);
      blocks.push({ type: "blockquote", content: content.length ? content : [{ type: "paragraph" }] });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1])) {
      const start = i; i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) i++;
      blocks.push(preserved(lines.slice(start, i)));
      continue;
    }

    if (HTML_BLOCK.test(line)) {
      const start = i;
      while (i < lines.length && !isBlank(lines[i])) i++;
      blocks.push(preserved(lines.slice(start, i)));
      continue;
    }

    if (IMAGE_LINE.test(line)) { blocks.push(preserved([line])); i++; continue; }

    if (/^ {4,}\S/.test(line)) {
      const start = i;
      while (i < lines.length && (/^ {4,}/.test(lines[i]) || (isBlank(lines[i]) && i + 1 < lines.length && /^ {4,}/.test(lines[i + 1])))) i++;
      blocks.push(preserved(lines.slice(start, i)));
      continue;
    }

    const item = line.match(LIST);
    if (item) {
      const parsed = parseList(lines, i);
      blocks.push(parsed.node); i = parsed.next; continue;
    }

    const start = i; i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) i++;
    blocks.push(paragraph(lines.slice(start, i)));
  }
  return blocks;
}

function parseList(lines: string[], start: number): { node: RichNode; next: number } {
  const first = lines[start].match(LIST)!;
  const ordered = /\d/.test(first[2]);
  const baseIndent = first[1].length;
  const items: RichNode[] = [];
  let i = start;
  while (i < lines.length) {
    const match = lines[i].match(LIST);
    if (!match || match[1].length !== baseIndent || /\d/.test(match[2]) !== ordered) break;
    const contentIndent = baseIndent + match[2].length + Math.max(1, Math.min(match[3].length, 4));
    const body: string[] = [match[4]];
    i++;
    while (i < lines.length) {
      const current = lines[i];
      if (isBlank(current)) {
        const next = lines[i + 1];
        if (next !== undefined && (next.length - next.trimStart().length) >= contentIndent) { body.push(""); i++; continue; }
        break;
      }
      const indent = current.length - current.trimStart().length;
      if (indent >= contentIndent) { body.push(current.slice(contentIndent)); i++; continue; }
      if (LIST.test(current) && indent > baseIndent) { body.push(current.slice(Math.min(indent, contentIndent))); i++; continue; }
      if (LIST.test(current) || startsBlock(current, lines[i + 1])) break;
      body.push(current.trimStart()); i++;
    }
    const content = parseBlocks(body);
    items.push({ type: "listItem", content: content.length ? content : [{ type: "paragraph" }] });
    if (i < lines.length && isBlank(lines[i])) {
      const next = lines[i + 1];
      const nextMatch = next?.match(LIST);
      if (nextMatch && nextMatch[1].length === baseIndent && /\d/.test(nextMatch[2]) === ordered) { i++; continue; }
      break;
    }
  }
  const node: RichNode = ordered
    ? { type: "orderedList", attrs: { start: Number.parseInt(first[2], 10) || 1 }, content: items }
    : { type: "bulletList", content: items };
  return { node, next: i };
}

export function markdownToRichDocument(markdown: string): RichNode {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const content = parseBlocks(lines);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/* ---------- serialize ---------- */

const MARK_ORDER = ["link", "bold", "italic", "strike", "code"] as const;
const OPEN: Record<string, string> = { bold: "**", italic: "_", strike: "~~" };

function escapeText(text: string): string {
  let out = "";
  for (let index = 0; index < text.length; index++) {
    const ch = text[index];
    const before = text[index - 1];
    const after = text[index + 1];
    if (ch === "\\" || ch === "`") out += "\\" + ch;
    else if (ch === "*" && !((before === undefined || /\s/.test(before)) && (after === undefined || /\s/.test(after)))) out += "\\*";
    else if (ch === "_" && (before === undefined || !ALNUM.test(before) || after === undefined || !ALNUM.test(after)) && !((before === undefined || /\s/.test(before)) && (after === undefined || /\s/.test(after)))) out += "\\_";
    else if (ch === "~" && (text[index + 1] === "~" || before === "~")) out += "\\~";
    else if (ch === "[" && /\]\(/.test(text.slice(index))) out += "\\[";
    else out += ch;
  }
  return out;
}

function codeSpan(text: string): string {
  let run = 1;
  const runs = text.match(/`+/g) ?? [];
  for (const item of runs) run = Math.max(run, item.length + 1);
  const ticks = "`".repeat(run);
  const pad = text.startsWith("`") || text.endsWith("`") || (text.startsWith(" ") && text.endsWith(" ") && text.trim()) ? " " : "";
  return ticks + pad + text + pad + ticks;
}

function markKey(mark: RichMark): string {
  return mark.type === "link" ? "link:" + mark.attrs.href : mark.type;
}

function serializeInline(nodes: RichNode[] = []): string {
  let out = "";
  const stack: RichMark[] = [];
  const close = (mark: RichMark) => {
    if (mark.type === "link") out += "](" + (/[\s()]/.test(mark.attrs.href) ? "<" + mark.attrs.href + ">" : mark.attrs.href) + ")";
    else if (mark.type !== "code") out += OPEN[mark.type];
  };
  const closeTo = (depth: number) => { while (stack.length > depth) close(stack.pop()!); };
  const wantedOf = (node?: RichNode) => node && node.type === "text"
    ? [...(node.marks ?? [])].filter((mark) => mark.type !== "code").sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
    : [];
  nodes.forEach((node, index) => {
    if (node.type === "hardBreak") { closeTo(0); out += "\n"; return; }
    if (node.type !== "text" || !node.text) return;
    const isCode = (node.marks ?? []).some((mark) => mark.type === "code");
    const wanted = wantedOf(node);
    let keep = 0;
    while (keep < stack.length && keep < wanted.length && markKey(stack[keep]) === markKey(wanted[keep])) keep++;
    closeTo(keep);
    let text = node.text;
    const lead = wanted.length > keep ? (text.match(/^\s+/)?.[0] ?? "") : "";
    if (lead) { out += isCode ? "" : lead; text = text.slice(lead.length); if (isCode) text = lead + text; }
    for (const mark of wanted.slice(keep)) {
      out += mark.type === "link" ? "[" : OPEN[mark.type];
      stack.push(mark);
    }
    const next = wantedOf(nodes[index + 1]);
    let nextKeep = 0;
    while (nextKeep < stack.length && nextKeep < next.length && markKey(stack[nextKeep]) === markKey(next[nextKeep])) nextKeep++;
    const trail = !isCode && nextKeep < stack.length ? (text.match(/\s+$/)?.[0] ?? "") : "";
    const core = trail ? text.slice(0, text.length - trail.length) : text;
    out += isCode ? codeSpan(core) : escapeText(core);
    if (trail) { closeTo(nextKeep); out += trail; }
  });
  closeTo(0);
  return out;
}

function escapeLineStart(text: string): string {
  return text.split("\n").map((line) => /^(#{1,6}(\s|$)|>|[-+]\s|\d{1,9}[.)]\s|```|~~~|\||(\*\s*){3,}$|(-\s*){3,}$|(_\s*){3,}$)/.test(line) ? "\\" + line : line).join("\n");
}

function indent(text: string, prefix: string, first = prefix): string {
  return text.split("\n").map((line, index) => (line ? (index ? prefix : first) + line : line)).join("\n");
}

function serializeBlock(node: RichNode): string {
  switch (node.type) {
    case "paragraph": return escapeLineStart(serializeInline(node.content));
    case "heading": return "#".repeat(Math.min(6, Math.max(1, Number(node.attrs?.level) || 2))) + " " + serializeInline(node.content).replace(/\n/g, " ");
    case "horizontalRule": return "---";
    case "codeBlock": {
      const text = (node.content ?? []).map((item) => item.text ?? "").join("");
      let fence = "```";
      while (text.includes(fence)) fence += "`";
      return fence + (node.attrs?.language ? String(node.attrs.language) : "") + "\n" + text + "\n" + fence;
    }
    case "blockquote": return serializeBlocks(node.content).split("\n").map((line) => (line ? "> " + line : ">")).join("\n");
    case "bulletList":
    case "orderedList": {
      const start = Number(node.attrs?.start) || 1;
      return (node.content ?? []).map((item, index) => {
        const marker = node.type === "orderedList" ? String(start + index) + ". " : "- ";
        const body = serializeBlocks(item.content, true);
        return indent(body || "", " ".repeat(marker.length), marker) || marker.trimEnd();
      }).join("\n");
    }
    case "preservedBlock": return String(node.attrs?.source ?? "");
    default: return serializeInline(node.content);
  }
}

function serializeBlocks(nodes: RichNode[] = [], tight = false): string {
  const parts: string[] = [];
  nodes.forEach((node, index) => {
    const text = serializeBlock(node);
    if (!index) { parts.push(text); return; }
    const previous = nodes[index - 1];
    const listInItem = tight && (node.type === "bulletList" || node.type === "orderedList") && previous.type === "paragraph";
    parts.push((listInItem ? "\n" : "\n\n") + text);
  });
  return parts.join("");
}

export function richDocumentToMarkdown(doc: RichNode): string {
  const content = [...(doc.content ?? [])];
  // Editors keep an empty paragraph after the last block; it is not part of the document.
  while (content.length && content[content.length - 1].type === "paragraph" && !content[content.length - 1].content?.length) content.pop();
  return serializeBlocks(content).replace(/\n+$/, "");
}

/** True when the rich editor gives back the same Markdown it was given. */
export function roundTripsExactly(markdown: string): boolean {
  return richDocumentToMarkdown(markdownToRichDocument(markdown)) === markdown.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}

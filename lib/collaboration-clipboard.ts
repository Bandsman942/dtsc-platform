import { COLLABORATION_TEXT_LIMIT, serializeCollaborationTable } from "@/lib/collaboration-text-format";

const IGNORED = new Set(["STYLE", "SCRIPT", "META", "LINK", "TITLE", "NOSCRIPT"]);
const INLINE = new Set(["SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "MARK", "FONT", "A", "CODE", "SUB", "SUP"]);
const BLOCKS = new Set(["P", "DIV", "SECTION", "ARTICLE", "BODY", "H1", "H2", "H3", "BLOCKQUOTE"]);
const MAX_HTML = 100_000;

export function richClipboardToText(html: string, doc: Document): string | null {
  if (!html || html.length > MAX_HTML) return null;
  // A template is inert: never insert clipboard elements into the document.
  const template = doc.createElement("template");
  template.innerHTML = html;
  let visited = 0;
  let supported = true;
  function fail() { supported = false; return ""; }
  function children(node: Node, depth: number): string {
    return Array.from(node.childNodes).map(child => walk(child, depth + 1)).join("");
  }
  function walk(node: Node, depth: number): string {
    if (++visited > 3000 || depth > 40) return fail();
    if (node.nodeType === 8) return "";
    if (node.nodeType === 3) return (node.textContent || "").replace(/\u00a0/g, " ").replace(/[\r\n\t]+/g, " ");
    if (node.nodeType !== 1) return fail();
    const element = node as HTMLElement;
    const tag = element.tagName;
    if (IGNORED.has(tag)) return "";
    if (tag === "BR") return "\n";
    if (tag === "TABLE") {
      const table = element as HTMLTableElement;
      if (table.querySelector("table") || table.rows.length > 101) return fail();
      const rows = Array.from(table.rows).map(row => Array.from(row.cells).map(cell => {
        if (cell.colSpan !== 1 || cell.rowSpan !== 1) return fail();
        const value = children(cell, depth + 1).trim();
        if (/[\r\n\t|]/.test(value)) return fail();
        return value;
      }));
      const result = serializeCollaborationTable(rows);
      return result === null ? fail() : "\n\n" + result + "\n\n";
    }
    if (tag === "UL" || tag === "OL") {
      if (element.querySelector("ul,ol")) return fail();
      const items = Array.from(element.children);
      const start = tag === "OL" ? Number(element.getAttribute("start") || "1") : 1;
      if (!Number.isSafeInteger(start) || start < 0 || start > 999999 || items.length > 100) return fail();
      if (!items.every(item => item.tagName === "LI" && !item.hasAttribute("value"))) return fail();
      const result = items.map((item, index) => {
        const value = children(item, depth + 1).trim();
        if (/\n/.test(value)) return fail();
        return (tag === "OL" ? (start + index) + ". " : "- ") + value;
      });
      return "\n\n" + result.join("\n") + "\n\n";
    }
    if (!INLINE.has(tag) && !BLOCKS.has(tag)) return fail();
    let text = children(node, depth);
    if (!text.trim()) return text;
    const style = element.style;
    const marker = tag === "B" || tag === "STRONG" || style.fontWeight === "bold" || /^[6-9]00$/.test(style.fontWeight) ? "**"
      : tag === "I" || tag === "EM" || style.fontStyle === "italic" ? "*"
      : tag === "U" || style.textDecorationLine.includes("underline") || style.textDecoration.includes("underline") ? "++"
      : tag === "S" || tag === "STRIKE" || tag === "DEL" || style.textDecoration.includes("line-through") ? "~~"
      : tag === "MARK" || style.backgroundColor === "yellow" ? "=="
      : tag === "CODE" ? String.fromCharCode(96) : "";
    // Only one supported mark per span; nested marks or line breaks remain text.
    if (marker && !text.includes(marker) && !/[\r\n]/.test(text)) {
      text = text.replace(/\S(?:[\s\S]*\S)?/, value => marker + value + marker);
    }
    if (tag === "A") {
      const href = element.getAttribute("href");
      if (href && href !== text.trim()) {
        try {
          const url = new URL(href);
          if (url.protocol === "https:" || url.protocol === "http:") text += " (" + url.href + ")";
        } catch { /* Relative and unsupported URLs stay plain text. */ }
      }
    }
    if (/^H[1-3]$/.test(tag)) return "\n\n" + "#".repeat(Number(tag[1])) + " " + text.trim() + "\n\n";
    if (tag === "BLOCKQUOTE") return "\n\n" + text.trim().split("\n").map(line => "> " + line).join("\n") + "\n\n";
    return BLOCKS.has(tag) ? "\n\n" + text.trim() + "\n\n" : text;
  }
  const result = children(template.content, 0).trim().replace(/\n{3,}/g, "\n\n");
  return supported && result && result.length <= COLLABORATION_TEXT_LIMIT ? result : null;
}

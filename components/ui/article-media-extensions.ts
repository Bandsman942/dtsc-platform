import { Extension, Node, mergeAttributes } from "@tiptap/react";
import { tableEditing, addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable } from "@tiptap/pm/tables";

export const ArticleImage = Node.create({
  name: "articleImage", group: "block", atom: true, draggable: true,
  addAttributes() { return { src: { default: null }, alt: { default: "" } }; },
  parseHTML() { return [{ tag: "img[src]", getAttrs: (element) => {
    const src = (element as HTMLElement).getAttribute("src") || "";
    return /^\/api\/announcements\/images\/[A-Za-z0-9_./-]+$/.test(src) ? null : false;
  } }]; },
  renderHTML({ HTMLAttributes }) { return ["img", mergeAttributes(HTMLAttributes, { loading: "lazy" })]; },
});

export const ArticleVideo = Node.create({
  name: "articleVideo", group: "block", atom: true, draggable: true,
  addAttributes() { return { src: { default: null } }; },
  parseHTML() { return [{ tag: "video[src]", getAttrs: (element) => {
    try { const url = new URL((element as HTMLElement).getAttribute("src") || ""); return url.protocol === "https:" && /\.(mp4|webm|ogg)$/i.test(url.pathname) ? null : false; }
    catch { return false; }
  } }]; },
  renderHTML({ HTMLAttributes }) { return ["video", mergeAttributes(HTMLAttributes, { controls: "controls", preload: "metadata" })]; },
});

const ArticleTable = Node.create({
  name: "table", group: "block", content: "tableRow+", isolating: true,
  parseHTML() { return [{ tag: "table" }]; },
  renderHTML({ HTMLAttributes }) { return ["table", mergeAttributes(HTMLAttributes, { class: "dtsc-rich-table" }), ["tbody", 0]]; },
});
const ArticleRow = Node.create({
  name: "tableRow", content: "(tableCell | tableHeader)+",
  parseHTML() { return [{ tag: "tr" }]; },
  renderHTML() { return ["tr", 0]; },
});
const cellAttributes = () => ({
  colspan: { default: 1, parseHTML: (element: HTMLElement) => Math.max(1, Math.min(12, Number(element.getAttribute("colspan")) || 1)) },
  rowspan: { default: 1, parseHTML: (element: HTMLElement) => Math.max(1, Math.min(12, Number(element.getAttribute("rowspan")) || 1)) },
  colwidth: { default: null, rendered: false },
});
const ArticleCell = Node.create({
  name: "tableCell", content: "block+", isolating: true,
  addAttributes: cellAttributes,
  parseHTML() { return [{ tag: "td" }]; },
  renderHTML({ HTMLAttributes }) { return ["td", HTMLAttributes, 0]; },
});
const ArticleHeader = Node.create({
  name: "tableHeader", content: "block+", isolating: true,
  addAttributes: cellAttributes,
  parseHTML() { return [{ tag: "th" }]; },
  renderHTML({ HTMLAttributes }) { return ["th", HTMLAttributes, 0]; },
});
const ArticleTableBehavior = Extension.create({
  name: "articleTableBehavior",
  extendNodeSchema(extension) {
    const roles: Record<string, string> = { table: "table", tableRow: "row", tableCell: "cell", tableHeader: "header_cell" };
    return roles[extension.name] ? { tableRole: roles[extension.name] } : {};
  },
  addProseMirrorPlugins() { return [tableEditing()]; },
});
export const articleMediaExtensions = [ArticleImage, ArticleVideo, ArticleTable, ArticleRow, ArticleCell, ArticleHeader, ArticleTableBehavior];
export const articleTableCommands = { addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable };

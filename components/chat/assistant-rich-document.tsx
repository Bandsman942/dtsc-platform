"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, Node, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Code2, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, SquareCode, Strikethrough, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { sanitizeRichHtml } from "@/lib/rich-content";
import { cn } from "@/lib/utils";
import { markdownToRichDocument, preservedLabel, richDocumentToMarkdown, roundTripsExactly, type RichNode } from "@/lib/ai/assistant-rich-markdown";

/** Read-only island: tables, HTML, images and dtsc-* fences stay byte for byte. */
function preservedBlockExtension(en: boolean) {
  return Node.create({
    name: "preservedBlock",
    group: "block",
    atom: true,
    selectable: true,
    draggable: false,
    addAttributes() { return { source: { default: "" } }; },
    parseHTML() { return [{ tag: "div[data-preserved-block]", getAttrs: (element) => ({ source: (element as HTMLElement).getAttribute("data-source") ?? "" }) }]; },
    renderHTML({ node }) {
      const source = String(node.attrs.source ?? "");
      return ["div", {
        "data-preserved-block": "",
        "data-source": source,
        contenteditable: "false",
        class: "my-2 rounded-control border border-dashed border-dtsc-border bg-dtsc-soft px-3 py-2 text-meta text-dtsc-muted",
      }, ["span", { class: "font-semibold text-dtsc-ink" }, preservedLabel(source, en)], ["span", {}, en ? " · kept as is, edit it in Source" : " · conservé tel quel, modifiable dans Source"]];
    },
  });
}

type Props = { content: string; onChange: (value: string) => void; readOnly: boolean; locale: string; limit: number };

export function AssistantRichDocument({ content, onChange, readOnly, locale, limit }: Props) {
  const en = locale === "en";
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const emitted = useRef(content);
  const callback = useRef(onChange);
  callback.current = onChange;
  const [overLimit, setOverLimit] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [normalized] = useState(() => !roundTripsExactly(content));

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, underline: false, link: { openOnClick: false, autolink: false, protocols: ["https", "http", "mailto"] } }),
      preservedBlockExtension(en),
    ],
    content: markdownToRichDocument(content) as JSONContent,
    immediatelyRender: false,
    editable: !readOnly,
    editorProps: {
      transformPastedHTML: sanitizeRichHtml,
      attributes: {
        "data-artifact-rich-content": "",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("richContent"),
        class: "min-h-64 break-words px-4 py-3 text-body text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus [&_a]:text-dtsc-blue [&_a]:underline [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-dtsc-border [&_blockquote]:pl-3 [&_blockquote]:text-dtsc-muted [&_code]:rounded-control [&_code]:bg-dtsc-soft [&_code]:px-1 [&_code]:font-mono [&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:text-title [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-heading [&_h3]:mb-1 [&_h3]:mt-3 [&_h3]:text-body [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_hr]:my-4 [&_hr]:border-dtsc-border [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-control [&_pre]:bg-dtsc-soft [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-6",
      },
    },
    onUpdate: ({ editor: instance }) => {
      const next = richDocumentToMarkdown(instance.getJSON() as RichNode);
      if (next.length > limit) { setOverLimit(true); instance.commands.undo(); return; }
      setOverLimit(false);
      emitted.current = next;
      callback.current(next);
    },
  });

  useEffect(() => { editor?.setEditable(!readOnly); }, [editor, readOnly]);
  // A change from outside (source mode, versions, recovery) reloads the editor.
  useEffect(() => {
    if (!editor || content === emitted.current) return;
    emitted.current = content;
    editor.commands.setContent(markdownToRichDocument(content) as JSONContent, { emitUpdate: false });
  }, [content, editor]);

  const active = useEditorState({ editor, selector: ({ editor: instance }) => instance ? {
    bold: instance.isActive("bold"), italic: instance.isActive("italic"), strike: instance.isActive("strike"), code: instance.isActive("code"),
    h2: instance.isActive("heading", { level: 2 }), h3: instance.isActive("heading", { level: 3 }),
    bullet: instance.isActive("bulletList"), ordered: instance.isActive("orderedList"), quote: instance.isActive("blockquote"),
    codeBlock: instance.isActive("codeBlock"), link: instance.isActive("link"),
    undo: instance.can().undo(), redo: instance.can().redo(),
  } : null });

  if (!editor) return <p role="status" className="rounded-group border border-dtsc-border p-3 text-body text-dtsc-muted">{t("richLoading")}</p>;

  function applyLink() {
    if (!editor) return;
    const value = url.trim();
    if (!value) { editor.chain().focus().extendMarkRange("link").unsetLink().run(); setLinkOpen(false); return; }
    try {
      const parsed = new URL(value);
      if (!["https:", "http:", "mailto:"].includes(parsed.protocol)) throw Error("INVALID_URL");
      if (editor.state.selection.empty && !editor.isActive("link")) editor.chain().focus().insertContent({ type: "text", text: parsed.href, marks: [{ type: "link", attrs: { href: parsed.href } }] }).run();
      else editor.chain().focus().extendMarkRange("link").setLink({ href: parsed.href }).run();
      setLinkOpen(false); setUrl(""); setLinkError(false);
    } catch { setLinkError(true); }
  }

  const actions = [
    { key: "undo", label: en ? "Undo" : "Annuler", icon: Undo2, pressed: undefined, disabled: !active?.undo, run: () => editor.chain().focus().undo().run() },
    { key: "redo", label: en ? "Redo" : "Rétablir", icon: Redo2, pressed: undefined, disabled: !active?.redo, run: () => editor.chain().focus().redo().run() },
    { key: "bold", label: t("richBold"), icon: Bold, pressed: active?.bold, run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", label: t("richItalic"), icon: Italic, pressed: active?.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { key: "strike", label: t("richStrike"), icon: Strikethrough, pressed: active?.strike, run: () => editor.chain().focus().toggleStrike().run() },
    { key: "h2", label: t("richHeading2"), icon: Heading2, pressed: active?.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: "h3", label: t("richHeading3"), icon: Heading3, pressed: active?.h3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { key: "bullet", label: t("richBullet"), icon: List, pressed: active?.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", label: t("richOrdered"), icon: ListOrdered, pressed: active?.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "quote", label: t("richQuote"), icon: Quote, pressed: active?.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
    { key: "code", label: t("richCode"), icon: Code2, pressed: active?.code, run: () => editor.chain().focus().toggleCode().run() },
    { key: "codeBlock", label: t("richCodeBlock"), icon: SquareCode, pressed: active?.codeBlock, run: () => editor.chain().focus().toggleCodeBlock().run() },
    { key: "rule", label: t("richRule"), icon: Minus, pressed: undefined, run: () => editor.chain().focus().setHorizontalRule().run() },
    { key: "link", label: t("richLink"), icon: Link2, pressed: active?.link || linkOpen, run: () => { setUrl(editor.getAttributes("link").href ?? ""); setLinkError(false); setLinkOpen((open) => !open); } },
  ];

  return <div data-artifact-rich-editor className="min-w-0 rounded-group border border-input bg-dtsc-surface focus-within:border-dtsc-focus focus-within:ring-1 focus-within:ring-dtsc-focus">
    <div role="toolbar" aria-label={t("richToolbar")} data-no-group-swipe className="flex min-w-0 flex-wrap gap-1 border-b border-dtsc-border p-1">
      {actions.map(({ key, label, icon: Icon, pressed, disabled, run }) => <Button key={key} type="button" size="icon" variant="ghost"
        data-rich-action={key} disabled={readOnly || Boolean(disabled)} title={label} aria-label={label} aria-pressed={pressed === undefined ? undefined : Boolean(pressed)}
        onMouseDown={(event) => event.preventDefault()} onClick={run}
        className={cn("h-11 w-11 shrink-0", pressed ? "bg-dtsc-selected text-dtsc-ink" : "text-dtsc-muted")}><Icon className="h-4 w-4" aria-hidden="true" /></Button>)}
    </div>
    {linkOpen ? <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-dtsc-border p-2">
      <Input type="url" value={url} autoFocus onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applyLink(); } if (event.key === "Escape") { event.preventDefault(); setLinkOpen(false); editor.commands.focus(); } }} placeholder="https://" aria-label={t("richLinkAddress")} className="min-w-0 flex-1" />
      <Button type="button" size="sm" onClick={applyLink}>{t("richLinkApply")}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => { setLinkOpen(false); editor.commands.focus(); }}>{t("close")}</Button>
      {linkError ? <p role="alert" className="w-full text-meta text-dtsc-danger">{t("richLinkError")}</p> : null}
    </div> : null}
    {normalized ? <p className="border-b border-dtsc-border px-4 py-2 text-meta text-dtsc-muted">{t("richNormalized")}</p> : null}
    <div className="min-w-0 max-h-[60dvh] overflow-y-auto overscroll-contain"><EditorContent editor={editor} /></div>
    {overLimit ? <p role="alert" className="border-t border-dtsc-border px-4 py-2 text-meta text-dtsc-danger">{t("richLimit")}</p> : null}
  </div>;
}

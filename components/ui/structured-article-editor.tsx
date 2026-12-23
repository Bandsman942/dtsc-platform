"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { ImagePlus, Table2, Video, Link2, Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Quote, Undo2, Redo2, Strikethrough } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n";
import { Input } from "@/components/ui/input";
import { articleMediaExtensions, articleTableCommands } from "@/components/ui/article-media-extensions";
import { uploadStructuredArticleImage } from "@/lib/client-announcement-image";
import { sanitizeRichHtml } from "@/lib/rich-content";

type ArticleContent = { text: string; html: string };
type Props = { locale?: string | null; initialHtml?: string; disabled?: boolean; imageUploadUrl?: string; onUploadStateChange?: (uploading: boolean) => void; onContentChange: (value: ArticleContent) => void };

/** Structured text profile. The full legacy editor remains available for complex media/table documents. */
export function StructuredArticleEditor({ locale, initialHtml = "", disabled, imageUploadUrl, onUploadStateChange, onContentChange }: Props) {
  const initial = useRef(initialHtml);
  const callback = useRef(onContentChange);
  callback.current = onContentChange;
  const t = (key: string) => translate(locale, "announcements.editor." + key);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [linkMode, setLinkMode] = useState<"link" | "video" | null>(null);
  const [url, setUrl] = useState("");
  const [value, setValue] = useState<ArticleContent>({ text: "", html: initial.current });
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } }), ...articleMediaExtensions],
    content: sanitizeRichHtml(initial.current) || "<p></p>",
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { transformPastedHTML: sanitizeRichHtml, attributes: { class: "min-h-64 break-words px-3 py-4 text-base leading-7 text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-cyan-500 [&_blockquote]:pl-4 [&_a]:text-dtsc-blue [&_a]:underline [&_pre]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-dtsc-border [&_td]:p-2 [&_th]:border [&_th]:border-dtsc-border [&_th]:p-2 [&_th]:bg-dtsc-soft [&_img]:mx-auto [&_img]:max-w-full [&_img]:max-h-[480px] [&_img]:object-contain [&_video]:max-w-full", role: "textbox", "aria-multiline": "true", "aria-label": t("body") } },
    onCreate: ({ editor }) => {
      const next = { text: editor.getText().trim(), html: editor.isEmpty ? "" : editor.getHTML() };
      setValue(next); callback.current(next);
    },
    onUpdate: ({ editor }) => {
      const next = { text: editor.getText().trim(), html: editor.isEmpty ? "" : editor.getHTML() };
      setValue(next); callback.current(next);
    },
  });
  useEffect(() => { editor?.setEditable(!disabled && !uploading); }, [editor, disabled, uploading]);
  const active = useEditorState({ editor, selector: ({ editor: instance }) => instance ? {
    bold: instance.isActive("bold"), italic: instance.isActive("italic"), underline: instance.isActive("underline"),
    strike: instance.isActive("strike"), h2: instance.isActive("heading", { level: 2 }), h3: instance.isActive("heading", { level: 3 }),
    bullet: instance.isActive("bulletList"), ordered: instance.isActive("orderedList"), quote: instance.isActive("blockquote"), table: instance.isActive("table"),
  } : null });
  if (!editor) return <p role="status" className="p-4 text-sm text-dtsc-muted">{t("loading")}</p>;
  async function insertImage(file: File) {
    if (!editor || !imageUploadUrl || uploadingRef.current || disabled) return;
    uploadingRef.current = true; setUploading(true); onUploadStateChange?.(true); setMediaError(false);
    try {
      const src = await uploadStructuredArticleImage(file, imageUploadUrl);
      const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 300);
      if (!editor.isDestroyed) editor.chain().focus().insertContent({ type: "articleImage", attrs: { src, alt } }).run();
    } catch { setMediaError(true); } finally { uploadingRef.current = false; setUploading(false); onUploadStateChange?.(false); }
  }
  function insertTable() {
    if (!editor) return;
    const row = (header: boolean) => ({ type: "tableRow", content: Array.from({ length: 3 }, () => ({ type: header ? "tableHeader" : "tableCell", content: [{ type: "paragraph" }] })) });
    editor.chain().focus().insertContent([{ type: "table", content: [row(true), row(false), row(false)] }, { type: "paragraph" }]).run();
  }
  function insertUrl() {
    if (!editor || !linkMode) return;
    try {
      const parsed = new URL(url.trim());
      if (!["https:", "http:"].includes(parsed.protocol) || (linkMode === "video" && (parsed.protocol !== "https:" || !/\.(mp4|webm|ogg)$/i.test(parsed.pathname)))) throw Error("INVALID_URL");
      if (linkMode === "video") editor.chain().focus().insertContent({ type: "articleVideo", attrs: { src: parsed.href } }).run();
      else if (editor.state.selection.empty) editor.chain().focus().insertContent({ type: "text", text: parsed.href, marks: [{ type: "link", attrs: { href: parsed.href } }] }).run();
      else editor.chain().focus().extendMarkRange("link").setLink({ href: parsed.href }).run();
      setLinkMode(null); setUrl(""); setMediaError(false);
    } catch { setMediaError(true); }
  }
  const actions = [
    { key: "bold", icon: Bold, pressed: active?.bold, run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", icon: Italic, pressed: active?.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { key: "underline", icon: Underline, pressed: active?.underline, run: () => editor.chain().focus().toggleUnderline().run() },
    { key: "strike", icon: Strikethrough, pressed: active?.strike, run: () => editor.chain().focus().toggleStrike().run() },
    { key: "h2", icon: Heading2, pressed: active?.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: "h3", icon: Heading3, pressed: active?.h3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { key: "bullet", icon: List, pressed: active?.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", icon: ListOrdered, pressed: active?.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "quote", icon: Quote, pressed: active?.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
    { key: "undo", icon: Undo2, pressed: undefined, run: () => editor.chain().focus().undo().run() },
    { key: "redo", icon: Redo2, pressed: undefined, run: () => editor.chain().focus().redo().run() },
  ];
  return <div className="min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface">
    <div role="toolbar" aria-label={t("toolbar")} className="flex flex-wrap gap-1 border-b border-dtsc-border p-2">
      {actions.map(({ key, icon: Icon, pressed, run }) => <Button key={key} type="button" size="icon" variant="ghost" disabled={disabled || uploading} title={t(key)} aria-label={t(key)} aria-pressed={pressed} onClick={run} className={`min-h-10 min-w-10 ${pressed ? "bg-dtsc-soft text-dtsc-blue" : "text-dtsc-muted"}`}><Icon className="h-4 w-4" /></Button>)}
      <Button type="button" size="icon" variant="ghost" disabled={disabled || uploading} title={t("table")} aria-label={t("table")} onClick={insertTable}><Table2 className="h-4 w-4 text-cyan-500" /></Button>
      <Button type="button" size="icon" variant="ghost" disabled={disabled || uploading} title={t("link")} aria-label={t("link")} onClick={() => { setUrl(""); setLinkMode("link"); }}><Link2 className="h-4 w-4 text-blue-500" /></Button>
      <Button type="button" size="icon" variant="ghost" disabled={disabled || uploading} title={t("video")} aria-label={t("video")} onClick={() => { setUrl(""); setLinkMode("video"); }}><Video className="h-4 w-4 text-violet-500" /></Button>
      {imageUploadUrl && <><Button type="button" size="icon" variant="ghost" disabled={disabled || uploading} title={t("image")} aria-label={t("image")} onClick={() => fileInput.current?.click()}><ImagePlus className="h-4 w-4 text-emerald-500" /></Button><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void insertImage(file); }} /></>}
    </div>
    {active?.table && <div className="flex flex-wrap gap-1 border-b border-dtsc-border px-2 py-1">{Object.entries(articleTableCommands).map(([key, command]) => <Button key={key} type="button" size="sm" variant="ghost" disabled={disabled || uploading} onMouseDown={(event) => event.preventDefault()} onClick={() => { editor.view.focus(); command(editor.state, editor.view.dispatch); }}>{t(key)}</Button>)}</div>}
    {linkMode && <div className="flex flex-wrap gap-2 p-2"><Input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" aria-label={t(linkMode)} className="min-w-0 flex-1" /><Button type="button" onClick={insertUrl}>{t("insert")}</Button><Button type="button" variant="ghost" onClick={() => { setLinkMode(null); setMediaError(false); }}>{t("cancel")}</Button></div>}
    {uploading && <p role="status" className="p-2 text-sm text-dtsc-muted">{t("uploading")}</p>}
    {mediaError && <p role="alert" className="p-2 text-sm text-rose-700 dark:text-rose-300">{t("mediaError")}</p>}
    <div className="min-w-0 overflow-x-auto"><EditorContent editor={editor} /></div>
    <input type="hidden" name="content" value={value.text} />
    <input type="hidden" name="contentHtml" value={value.html} />
  </div>;
}

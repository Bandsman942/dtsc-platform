"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Quote, Undo2, Redo2, Strikethrough } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n";

type ArticleContent = { text: string; html: string };
type Props = { locale?: string | null; initialHtml?: string; disabled?: boolean; onContentChange: (value: ArticleContent) => void };

/** Structured text profile. The full legacy editor remains available for complex media/table documents. */
export function StructuredArticleEditor({ locale, initialHtml = "", disabled, onContentChange }: Props) {
  const initial = useRef(initialHtml);
  const callback = useRef(onContentChange);
  callback.current = onContentChange;
  const t = (key: string) => translate(locale, "announcements.editor." + key);
  const [value, setValue] = useState<ArticleContent>({ text: "", html: initial.current });
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } })],
    content: initial.current || "<p></p>",
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { attributes: { class: "min-h-64 break-words px-3 py-4 text-base leading-7 text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-500 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-cyan-500 [&_blockquote]:pl-4 [&_a]:text-dtsc-blue [&_a]:underline [&_pre]:overflow-x-auto", role: "textbox", "aria-multiline": "true", "aria-label": t("body") } },
    onCreate: ({ editor }) => {
      const next = { text: editor.getText().trim(), html: editor.isEmpty ? "" : editor.getHTML() };
      setValue(next); callback.current(next);
    },
    onUpdate: ({ editor }) => {
      const next = { text: editor.getText().trim(), html: editor.isEmpty ? "" : editor.getHTML() };
      setValue(next); callback.current(next);
    },
  });
  useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);
  const active = useEditorState({ editor, selector: ({ editor: instance }) => instance ? {
    bold: instance.isActive("bold"), italic: instance.isActive("italic"), underline: instance.isActive("underline"),
    strike: instance.isActive("strike"), h2: instance.isActive("heading", { level: 2 }), h3: instance.isActive("heading", { level: 3 }),
    bullet: instance.isActive("bulletList"), ordered: instance.isActive("orderedList"), quote: instance.isActive("blockquote"),
  } : null });
  if (!editor) return <p role="status" className="p-4 text-sm text-dtsc-muted">{t("loading")}</p>;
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
      {actions.map(({ key, icon: Icon, pressed, run }) => <Button key={key} type="button" size="icon" variant="ghost" disabled={disabled} title={t(key)} aria-label={t(key)} aria-pressed={pressed} onClick={run} className={`min-h-10 min-w-10 ${pressed ? "bg-dtsc-soft text-dtsc-blue" : "text-dtsc-muted"}`}><Icon className="h-4 w-4" /></Button>)}
    </div>
    <EditorContent editor={editor} />
    <input type="hidden" name="content" value={value.text} />
    <input type="hidden" name="contentHtml" value={value.html} />
  </div>;
}

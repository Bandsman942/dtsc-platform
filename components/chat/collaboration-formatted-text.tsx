"use client";

import { createElement, type ReactNode } from "react";
import { parseCollaborationMath, type FormulaNode } from "@/lib/collaboration-math";
import { parseCollaborationInline, parseCollaborationText, type CollaborationColor } from "@/lib/collaboration-text-format";
import { cn } from "@/lib/utils";

export function formulaElement(node:FormulaNode):ReactNode {
  if(node.kind === "row") return createElement("mrow",null,...node.children.map(formulaElement));
  if(node.kind === "fraction" || node.kind === "power" || node.kind === "subscript") return createElement(node.kind === "fraction"?"mfrac":node.kind === "power"?"msup":"msub",null,formulaElement(node.left),formulaElement(node.right));
  if(node.kind === "root") return createElement("msqrt",null,formulaElement(node.child));
  if("text" in node) return createElement(node.kind === "number"?"mn":node.kind === "symbol"?"mi":"mo",null,node.text);
  return null;
}

const COLOR_STYLES: Record<CollaborationColor, string> = {
  blue: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100",
  green: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  red: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-100",
  amber: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  violet: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100",
};

/** A single, text-only render path for the sent message and its draft preview.
 * The caller supplies permission-aware mentions/links when displaying a persisted message. */
export function CollaborationFormattedText({ content, renderText = (text) => text }: { content: string; renderText?: (text: string) => ReactNode }) {
  function renderInline(content: string) {
    return parseCollaborationInline(content).map((part, index) => {
      if (part.kind === "math") {
        const formula = parseCollaborationMath(part.text);
        return formula ? <span key={index} className="inline-block max-w-full overflow-x-auto align-middle" aria-label={part.text}>{createElement("math",{xmlns:"http://www.w3.org/1998/Math/MathML"},formulaElement(formula))}</span> : <span key={index}>{`[[math:${part.text}]]`}</span>;
      }
      if (part.kind === "code") return <code key={index} className="rounded bg-current/10 px-1 font-mono">{part.text}</code>;
      const children = renderText(part.text);
      if (part.kind === "color") return <span key={index} className={cn("rounded-sm px-0.5", COLOR_STYLES[part.color])}>{children}</span>;
      if (part.kind === "strong") return <strong key={index}>{children}</strong>;
      if (part.kind === "em") return <em key={index}>{children}</em>;
      if (part.kind === "strike") return <s key={index}>{children}</s>;
      if (part.kind === "underline") return <u key={index}>{children}</u>;
      if (part.kind === "highlight") return <mark key={index} className="rounded-sm bg-amber-200 text-slate-900 dark:bg-amber-300 dark:text-slate-950">{children}</mark>;
      return <span key={index}>{children}</span>;
    });
  }

  return <div className="min-w-0 max-w-full space-y-2 text-sm leading-relaxed [overflow-wrap:anywhere]">
    {parseCollaborationText(content).map((block, index) => {
      if (block.kind === "text") return <p key={index} className="whitespace-pre-wrap break-words">{renderInline(block.text)}</p>;
      if (block.kind === "code") return <pre key={index} tabIndex={0} data-horizontal-rail data-no-group-swipe className="max-w-full overflow-x-auto rounded-lg border border-current/25 p-2 text-xs"><code>{block.text}</code></pre>;
      if (block.kind === "quote") return <blockquote key={index} className="border-l-2 border-current/40 pl-2">{renderInline(block.text)}</blockquote>;
      if (block.kind === "heading") return <p role="heading" aria-level={block.level + 2} key={index} className={cn("font-semibold", block.level === 1 ? "text-base" : "text-sm")}>{renderInline(block.text)}</p>;
      if (block.kind === "list") {
        const List = block.ordered ? "ol" : "ul";
        return <List key={index} start={block.ordered ? block.start : undefined} className={cn("space-y-1 pl-5", block.ordered ? "list-decimal" : "list-disc")}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{!block.ordered && /^\[[ xX]\]\s/.test(item) ? <span className="inline-flex items-baseline gap-1.5"><span role="checkbox" aria-checked={/^\[[xX]\]/.test(item)} aria-disabled="true" className="shrink-0">{/^\[[xX]\]/.test(item) ? "☑" : "☐"}</span><span>{renderInline(item.slice(4))}</span></span> : renderInline(item)}</li>)}</List>;
      }
      if (block.kind !== "table") return null;
      return <div key={index} data-horizontal-rail data-no-group-swipe data-collaboration-table-scroll tabIndex={0} role="region" aria-label={block.header.join(" · ")} className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain [scrollbar-width:thin] rounded-lg border border-current/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
          <table className="w-max min-w-full table-auto border-collapse text-left text-xs [overflow-wrap:break-word] [word-break:normal]">
            <thead><tr>{block.header.map((cell, column) => <th key={column} scope="col" className="min-w-[6rem] max-w-[20rem] border-b border-current/25 px-2 py-2 align-top font-semibold">{renderInline(cell)}</th>)}</tr></thead>
            <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex} className="border-b border-current/15 last:border-b-0">{row.map((cell, column) => <td key={column} className="min-w-[6rem] max-w-[20rem] px-2 py-2 align-top">{renderInline(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>;
    })}
  </div>;
}

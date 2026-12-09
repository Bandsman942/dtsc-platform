/** Markdown formatting preserves paragraph boundaries and never changes the source outside selection. */
export function formatArtifactSelection(content: string, start: number, end: number, before: string, after: string, limit: number) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > content.length) return null;
  const selected = content.slice(start, end);
  let replacement = before + selected + after;
  let selectionStart = start + before.length;
  let selectionEnd = selectionStart + selected.length;
  // Markdown inline emphasis cannot reliably span blank paragraphs. Wrap each
  // nonempty line, keeping whitespace outside the delimiters and blank lines intact.
  if (selected.includes("\n") && (before === "**" || before === "*") && before === after) {
    replacement = selected.split("\n").map(line => {
      const text = line.trim();
      if (!text) return line;
      const offset = line.length - line.trimStart().length;
      return line.slice(0, offset) + before + text + after + line.slice(offset + text.length);
    }).join("\n");
    selectionStart = start;
    selectionEnd = start + replacement.length;
  }
  const next = content.slice(0, start) + replacement + content.slice(end);
  return next.length <= limit ? { content: next, selectionStart, selectionEnd } : null;
}

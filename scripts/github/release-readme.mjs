import { buildSemanticTag } from './release-production-core.mjs';

function releaseSection(markdown) {
  const visible = markdown.replace(/<!--[\s\S]*?-->/g, '').replaceAll('\r\n', '\n');
  const headings = [...visible.matchAll(/^## Version du dépôt.*$/gm)];
  if (!headings.length) return null;
  if (headings.length !== 1) throw new Error('README.md: multiple release sections.');
  const [heading] = headings;
  const paragraph = visible.slice(heading.index + heading[0].length)
    .split(/^#{1,6} /m, 1)[0].trim().split(/\n\s*\n/, 1)[0];
  // A new number, issue URL, date or formatting alone is not a new explanation.
  const words = paragraph.replace(/\]\([^)]+\)/g, ']').toLowerCase().match(/\p{L}+/gu) ?? [];
  return { heading: heading[0], words: words.join(' ') };
}

export function validateReleaseReadme(markdown, version, previousMarkdown) {
  const expected = '## Version du dépôt · ' + buildSemanticTag(version);
  const section = releaseSection(markdown);
  if (section?.heading !== expected) throw new Error('README.md: expected "' + expected + '".');
  if (!section.words) throw new Error('README.md: explain the change and its impact.');
  if (previousMarkdown !== undefined && section.words === releaseSection(previousMarkdown)?.words) {
    throw new Error('README.md: update the release paragraph, not just the version.');
  }
}

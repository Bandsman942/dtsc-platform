import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanTextContrast } from "./lib/text-contrast-scan.mjs";

// The rule itself, on small samples: a missed or false detection fails here first.
const folder = mkdtempSync(join(tmpdir(), "dtsc-contrast-"));
const scan = (markup) => {
  const file = join(folder, "sample.tsx");
  writeFileSync(file, `export const Sample = () => ${markup};\n`);
  return scanTextContrast(file).length;
};
try {
  for (const [markup, expected] of [
    ['<p className="text-cyan-600">a</p>', 1],
    ['<p className="text-cyan-700">a</p>', 1],
    ['<p className="text-cyan-700 dark:text-cyan-300">a</p>', 0],
    ['<p className="text-violet-600">a</p>', 1],
    ['<div className="bg-amber-50"><p className="text-amber-900">a</p></div>', 0],
    ['<div className="bg-amber-50"><p className="text-amber-600">a</p></div>', 1],
    ['<div className="bg-[#001736]"><p className="text-cyan-200">a</p></div>', 0],
    ['<div className="bg-[#001736]"><p className="text-cyan-700">a</p></div>', 1],
    ['<Mail className="h-4 w-4 text-cyan-600" />', 0],
    ['<span className="bg-cyan-400 text-cyan-600">a</span>', 0],
  ]) assert.equal(scan(markup), expected, markup);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

const files = ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(".tsx"));
assert.ok(files.length > 500);
assert.deepEqual(files.flatMap(scanTextContrast), [], "coloured text under 4.5: use text-<hue>-700 dark:text-<hue>-300, or -800 on a tinted background");
// The role is readable on its own background in both themes: qa-design-foundation-1336.mjs calculates it.
assert.match(readFileSync("components/workspace/status-badge.tsx", "utf8"), /warning: "[^"]*bg-dtsc-warning-soft text-dtsc-warning"/);
// Styles applied to the links of an assistant answer are written on their container, out of reach of the scan.
// They use the link role, which keeps its contrast in both themes (#1463).
assert.match(readFileSync("components/chat/assistant-markdown.tsx", "utf8"), /\[&_a\]:text-dtsc-blue /);
// This panel keeps white text in both themes, so its background must not turn light with the theme.
assert.doesNotMatch(readFileSync("components/auth/account-product-shell.tsx", "utf8"), /bg-\[var\(--dtsc-brand-primary\)\][^"]*text-white/);
console.log(`QA1324 · coloured text readable in both themes across ${files.length} files`);

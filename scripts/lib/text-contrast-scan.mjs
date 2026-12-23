import { readFileSync } from "node:fs";
import ts from "typescript";

const HUES = "cyan|sky|blue|indigo|violet|purple|pink|rose|red|orange|amber|yellow|lime|green|emerald|teal";
const text = () => new RegExp(`(?<![\\w:/\\]!-])text-(${HUES})-(\\d{2,3})(?![\\w/-])`, "g");
/** Strongest shade that stays under 4.5 on a light surface, weakest one that stays under 4.5 on a dark surface. */
const TOO_PALE = { cyan: 600, sky: 600, blue: 500, indigo: 500, violet: 500, purple: 500, pink: 600, rose: 600, red: 600, orange: 600, amber: 600, yellow: 600, lime: 600, green: 600, emerald: 600, teal: 600 };
const TOO_DARK = { cyan: 700, sky: 600, blue: 500, indigo: 500, violet: 500, purple: 500, pink: 600, rose: 500, red: 500, orange: 700, amber: 700, yellow: 700, lime: 700, green: 700, emerald: 700, teal: 700 };

/** What a class list puts behind its text: a surface that follows the theme, or a fixed background. */
function background(classes) {
  if (/(?<![\w:/-])bg-(\[#0|\[#1|slate-[89]|gray-9|zinc-9|black|dtsc-navy)/.test(classes) || /(?<![\w:-])(from|via)-\[#0/.test(classes) || /bg-\[(linear|radial)-gradient\([^\]]*#0[0-3]/.test(classes)) return "dark";
  if (new RegExp(`(?<![\\w:/-])bg-(${HUES})-(50|100|200)(?!\\d)`).test(classes) && !/(?<![\w:/-])bg-[a-z]+-(50|100|200)\/[1-3]?\d(?!\d)/.test(classes)) return /dark:bg-/.test(classes) ? "theme" : "light";
  if (new RegExp(`(?<![\\w:/-])bg-(${HUES})-[3-9]00(?![\\d/])`).test(classes)) return "solid";
  return /(?<![\w:/-])bg-/.test(classes) ? "theme" : null;
}

/** Coloured text whose shade cannot be read on its background. Icons and solid fills are left out. */
export function scanTextContrast(file) {
  const content = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const classesOf = (element) => element.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === "className")?.getText() || "";

  (function walk(node) {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && text().test(node.text)) {
      const elements = [];
      let attribute = "";
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isJsxAttribute(parent) && !attribute) attribute = parent.name.getText();
        const element = ts.isJsxElement(parent) ? parent.openingElement : ts.isJsxSelfClosingElement(parent) || ts.isJsxOpeningElement(parent) ? parent : null;
        if (element && elements.at(-1) !== element) elements.push(element);
      }
      if (!attribute || /class/i.test(attribute)) {
        const own = attribute ? classesOf(elements[0]) : node.text;
        const tag = attribute ? elements[0].tagName.getText() : "";
        const icon = tag === "svg" || (/^[A-Z]/.test(tag) && !/^(Link|Button|Badge|StatusBadge|Input)$/.test(tag) && /(?<![\w-])(h-|w-|size-)\d/.test(own + node.text));
        const candidates = [node.text, ...(attribute ? [own] : []), ...elements.slice(attribute ? 1 : 0).map(classesOf)];
        const behind = candidates.map(background).find(Boolean) || "theme";
        const themed = /dark:text-/.test(node.text);
        for (const [value, hue, shade] of node.text.matchAll(text())) {
          const level = Number(shade);
          if (level <= 300 || behind === "solid") continue;
          const pale = level <= TOO_PALE[hue];
          const dark = level >= TOO_DARK[hue] && !themed;
          const unreadable = behind === "dark" ? level >= 500 : behind === "light" ? pale : icon ? level >= 700 && dark : pale || dark;
          if (unreadable && !(icon && behind !== "theme")) found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${value} (${behind})`);
        }
      }
    }
    ts.forEachChild(node, walk);
  })(source);
  return found;
}

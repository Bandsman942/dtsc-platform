import { readFileSync } from "node:fs";
import ts from "typescript";

const ATTRIBUTES = new Set(["title", "label", "placeholder", "description", "aria-label", "hint", "helper", "alt", "eyebrow", "emptyLabel", "confirmLabel", "cancelLabel"]);
const CALLS = /^(set\w*(Message|Feedback|Error)|toast(Error|Success|Info)|feedback|Error)$/;
const PROPERTIES = new Set(["label", "title", "description", "confirmLabel", "cancelLabel", "placeholder", "helper", "message"]);
const TRANSLATORS = /^(t|c|tr|copy|translate\w*)$/;
const isText = (text) => /[A-Za-zÀ-ÿ]{2,}/.test(text) && !/^(USD|CDF|DTSC|HR & CFO|OK|API|MFA|OTP|URL)$/.test(text.trim());

/** Visible literals of a component that no language choice covers, plus every `tr("…")` key it uses. */
export function scanConsoleCopy(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const untranslated = [];
  const keys = [];

  const localized = (node) => {
    if (/^[a-zA-Z]+(\.[a-zA-Z0-9_]+)+$/.test(node.text || "")) return true;
    for (let parent = node.parent; parent; parent = parent.parent) {
      if ((ts.isPropertyAssignment(parent) || ts.isVariableDeclaration(parent)) && /^(fr|en|FR|EN)$/.test(parent.name.getText())) return true;
      if (ts.isConditionalExpression(parent) && /\ben\b|locale|english/i.test(parent.condition.getText())) return true;
      if (ts.isCallExpression(parent) && TRANSLATORS.test(parent.expression.getText())) return true;
    }
    return false;
  };
  const visible = (start) => {
    let node = start;
    let parent = node.parent;
    while (parent && (ts.isConditionalExpression(parent) || ts.isParenthesizedExpression(parent) || (ts.isBinaryExpression(parent) && /^(\|\||\?\?)$/.test(parent.operatorToken.getText())))) {
      if (ts.isConditionalExpression(parent) && parent.condition === node) return false;
      node = parent;
      parent = parent.parent;
    }
    if (!parent) return false;
    if (ts.isJsxAttribute(parent)) return ATTRIBUTES.has(parent.name.getText());
    if (ts.isJsxExpression(parent)) return !ts.isJsxAttribute(parent.parent) || ATTRIBUTES.has(parent.parent.name.getText());
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) return CALLS.test(parent.expression.getText()) && Boolean(parent.arguments?.includes(node));
    return ts.isPropertyAssignment(parent) && parent.initializer === node && PROPERTIES.has(parent.name.getText());
  };
  const collectKeys = (argument) => {
    if (ts.isStringLiteralLike(argument)) keys.push(argument.text);
    else if (ts.isConditionalExpression(argument)) { collectKeys(argument.whenTrue); collectKeys(argument.whenFalse); }
  };

  (function walk(node) {
    if (ts.isCallExpression(node) && node.expression.getText() === "tr" && node.arguments[0]) collectKeys(node.arguments[0]);
    const text = ts.isJsxText(node) ? node.text.replace(/&[a-z]+;/g, " ")
      : ts.isStringLiteralLike(node) ? node.text
        : ts.isTemplateExpression(node) ? [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ") : "";
    if (text && isText(text) && !localized(node) && (ts.isJsxText(node) || visible(node))) untranslated.push(text.trim().replace(/\s+/g, " "));
    ts.forEachChild(node, walk);
  })(source);
  return { untranslated, keys };
}

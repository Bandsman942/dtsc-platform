import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { contrast, designColor } from "./lib/design-contract.mjs";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { publicHomeCopy } = await import("../lib/public-i18n/home.ts");

const read = (path) => readFileSync(path, "utf8");

// 1. The figures of the sample registers are right: DTSC corrects an addition on that page.
const number = (text) => Number((text ?? "0").replace(/[^\d]/g, ""));
for (const [locale, { ledger }] of Object.entries(publicHomeCopy)) {
  assert.match(ledger.example, /fictives|fictional/, "The registers must say that they are an example");
  const [cash, stock, credit] = ledger.pages;
  for (const page of ledger.pages) assert.equal(page.rows.length, 6, `${locale} ${page.id}: the ruler counts six rows`);
  let balance = 0;
  for (const row of cash.rows.slice(0, 5)) { balance += number(row.first) - number(row.second); assert.equal(number(row.result), balance, `${locale} ${row.label}`); }
  const total = cash.rows[5];
  const sum = (rows, key) => rows.slice(0, 5).reduce((value, row) => value + number(row[key]), 0);
  assert.deepEqual([number(total.first), number(total.second), number(total.result)], [sum(cash.rows, "first"), sum(cash.rows, "second"), balance]);
  assert.equal(balance - number(total.resultWritten), number(total.signal), "The error announced is the error made");
  assert.equal(number(total.first) - number(total.firstWritten), number(total.signal));
  for (const row of [...stock.rows.slice(0, 5), ...credit.rows.slice(0, 5)]) assert.equal(number(row.result), number(row.first) - number(row.second), `${locale} ${row.label}`);
  assert.equal(number(stock.rows[5].result), stock.rows.slice(0, 5).filter((row) => row.signal).length);
  const due = credit.rows[5];
  assert.deepEqual([number(due.first), number(due.second), number(due.result)], ["first", "second", "result"].map((key) => sum(credit.rows, key)));
  assert.equal(number(due.result) - number(due.resultWritten), number(due.signal.match(/\d+/)[0]));
}

// 2. Handwriting belongs to the client, never to DTSC.
for (const { needs, industries } of Object.values(publicHomeCopy)) for (const item of [...needs.items, ...industries.items]) assert.match(item.quote, /^(«\u00a0.*\u00a0»|“.*”)$/);

// 3. No internal note and no empty slot in the wording of the site.
const wording = [...readdirSync("lib/public-i18n").map((file) => `lib/public-i18n/${file}`), ...readdirSync("lib").filter((file) => /^public-.*\.ts$/.test(file)).map((file) => `lib/${file}`)];
for (const file of wording) assert.doesNotMatch(read(file), /preuve autorisée|authorized proof|ne créent pas de nouveaux services|do not create new DTSC|Prolongeable dans DTSC|Can be extended in DTSC|Conçu pour rester lisible|Designed to stay readable|Sources vérifiables|Verifiable sources|\[(?:Chiffre|Témoignage|Nom)|Logo client/i, `${file}: internal note or empty slot`);

// 4. The colours of the register are readable in both themes.
let measured = 0;
const reaches = (minimum, front, back, theme) => {
  const ratio = contrast(front.startsWith("#") ? front : designColor(front, theme), designColor(back, theme));
  measured += 1;
  assert.ok(ratio >= minimum, `${theme}: ${front} on ${back} is ${ratio.toFixed(2)}, ${minimum} expected`);
};
for (const theme of ["light", "dark"]) {
  for (const back of ["surface", "page", "mist", "mist-strong"]) reaches(4.5, "handwriting", back, theme);
  for (const text of ["ink", "muted", "blue"]) reaches(4.5, text, "mist", theme);
  for (const text of ["bordeaux", "gold-text"]) reaches(4.5, text, "surface", theme);
  for (const text of ["#ffffff", "cloth-muted", "gold-action"]) reaches(4.5, text, "navy", theme);
  for (const fill of ["gold-action", "gold-action-hover"]) reaches(4.5, "on-accent", fill, theme);
  reaches(4.5, "ink", "mist-strong", theme);
  reaches(3, "focus", "mist", theme);
}

// 5. Movement can be stopped, and stops by itself for a visitor who asked for less.
for (const file of ["components/public/home/ledger-carousel.tsx", "components/public/hero-image-carousel.tsx"]) {
  const code = read(file);
  assert.match(code, /prefers-reduced-motion: reduce/, file);
  assert.match(code, /copy\.pause/, file);
}
for (const file of ["dtsc-logo-label.webp", "dtsc-platform-stock-fr.webp", "dtsc-platform-stock-en.webp"]) assert.ok(existsSync(`public/brand/${file}`), file);
// The typefaces of the site are loaded by its header only: the application keeps Geist.
assert.doesNotMatch(read("app/layout.tsx"), /Schibsted|Playwrite|public-fonts/);
console.log(`PASS public home #1374 — ${Object.keys(publicHomeCopy).length} × 3 registers recalculated, ${wording.length} wording files, ${measured} contrasts.`);

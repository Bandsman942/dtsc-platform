import { ARTIFACT_CONTENT_LIMIT, type ArtifactWorkbook } from "./assistant-artifact-contract.ts";

type ArtifactSheet = ArtifactWorkbook["sheets"][number];
type WorkbookRow = ArtifactSheet["rows"][number];

const CELL_LIMIT = 1000;
const COLUMN_LIMIT = 26;
const ROW_LIMIT = 100;
const TOTAL_CELL_LIMIT = 2000;

function delimiterForCsv(source: string) {
  let quoted = false;
  let commas = 0;
  let semicolons = 0;
  for (const character of source) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    if (character === "\n" || character === "\r") break;
    if (character === ",") commas++;
    if (character === ";") semicolons++;
  }
  return semicolons > commas ? ";" : ",";
}

/** Import as text to retain leading zeroes, decimals and formula-like values verbatim. */
export function importArtifactWorkbookCsv(source: string): ArtifactSheet["rows"] {
  const text = source.replace(/^\uFEFF/, "");
  if (!text.length || text.length > ARTIFACT_CONTENT_LIMIT) throw new Error("WORKBOOK_CSV_LIMIT");
  const delimiter = delimiterForCsv(text);
  const rows: ArtifactSheet["rows"] = [];
  let row: WorkbookRow = [];
  let field = "";
  let cells = 0;
  let quoted = false;
  let quoteClosed = false;

  function appendField() {
    if (field.length > CELL_LIMIT || row.length >= COLUMN_LIMIT || ++cells > TOTAL_CELL_LIMIT) {
      throw new Error("WORKBOOK_CSV_LIMIT");
    }
    row.push(field === "" ? null : { kind: "text", value: field });
    field = "";
    quoteClosed = false;
  }

  function appendRow() {
    if (rows.length >= ROW_LIMIT) throw new Error("WORKBOOK_CSV_LIMIT");
    appendField();
    rows.push(row);
    row = [];
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') field += character;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else {
        quoted = false;
        quoteClosed = true;
      }
      continue;
    }

    if (character === delimiter) {
      appendField();
    } else if (character === "\r" || character === "\n") {
      appendRow();
      if (character === "\r" && text[index + 1] === "\n") index++;
    } else {
      if (quoteClosed || (character === '"' && field.length > 0)) throw new Error("WORKBOOK_CSV_SYNTAX");
      if (character === '"') quoted = true;
      else field += character;
    }
  }

  if (quoted) throw new Error("WORKBOOK_CSV_SYNTAX");
  if (row.length || field || quoteClosed) appendRow();
  return rows;
}

export function exportArtifactWorkbookCsv(sheet: ArtifactSheet) {
  const columns = Math.max(...sheet.rows.map(row => row.length));
  const csvRows = sheet.rows.map(row => Array.from({ length: columns }, (_, index) => {
    const cell = row[index];
    let value = cell?.kind === "formula" ? "=" + cell.expression : cell?.value ?? "";
    // CSV has no type markers. Formula-like text must remain inactive in spreadsheet apps.
    if (cell?.kind !== "number" && /^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }).join(","));
  return "\uFEFF" + csvRows.join("\r\n") + "\r\n";
}

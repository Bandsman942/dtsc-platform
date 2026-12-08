import type { Cell } from "exceljs";
import { artifactWorkbookSchema, type ArtifactWorkbook } from "./assistant-artifact-contract.ts";

export const WORKBOOK_XLSX_MAX_BYTES = 1_000_000;
const MAX_INFLATED_BYTES = 8_000_000;
const MAX_PARTS = 150;
const INVALID_XLSX = "WORKBOOK_XLSX_INVALID";
const decimalFormat = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 14 });

type WorkbookSheet = ArtifactWorkbook["sheets"][number];
type WorkbookCell = WorkbookSheet["rows"][number][number];

async function verifyInflatedSize(bytes: ArrayBuffer, size: number) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > size) {
        await reader.cancel();
        throw new Error(INVALID_XLSX);
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (length !== size) throw new Error(INVALID_XLSX);
}

/** Verify the actual expanded sizes before ExcelJS inflates an untrusted file. */
async function verifyWorkbookArchive(bytes: ArrayBuffer) {
  if (bytes.byteLength < 22 || bytes.byteLength > WORKBOOK_XLSX_MAX_BYTES) throw new Error(INVALID_XLSX);
  const view = new DataView(bytes);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  const names = new Set<string>();
  let end = bytes.byteLength - 22;
  const minimum = Math.max(0, end - 65535);
  while (end >= minimum && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.byteLength)) end--;
  if (end < minimum || u16(end + 4) || u16(end + 6)) throw new Error(INVALID_XLSX);
  const entryCount = u16(end + 10);
  const directory = u32(end + 16);
  if (!entryCount || entryCount > MAX_PARTS || u16(end + 8) !== entryCount
    || directory + u32(end + 12) !== end) throw new Error(INVALID_XLSX);

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let position = directory;
  let total = 0;
  for (let index = 0; index < entryCount; index++) {
    if (position + 46 > end || u32(position) !== 0x02014b50) throw new Error(INVALID_XLSX);
    const method = u16(position + 10);
    const compressed = u32(position + 20);
    const size = u32(position + 24);
    const nameLength = u16(position + 28);
    const local = u32(position + 42);
    const next = position + 46 + nameLength + u16(position + 30) + u16(position + 32);
    total += size;
    if (next > end || total > MAX_INFLATED_BYTES || u16(position + 8) & 1 || u16(position + 34)
      || local + 30 > directory || u32(local) !== 0x04034b50 || u16(local + 6) & 1
      || u16(local + 8) !== method || u16(local + 26) !== nameLength) throw new Error(INVALID_XLSX);

    const start = local + 30 + nameLength + u16(local + 28);
    if (start + compressed > directory) throw new Error(INVALID_XLSX);
    const name = decoder.decode(bytes.slice(position + 46, position + 46 + nameLength));
    const localName = decoder.decode(bytes.slice(local + 30, local + 30 + nameLength));
    if (!name || name !== localName || names.has(name) || name.startsWith("/")
      || name.includes("\\") || name.includes("\0") || name.split("/").includes("..")) throw new Error(INVALID_XLSX);
    names.add(name);
    if (method === 8) await verifyInflatedSize(bytes.slice(start, start + compressed), size);
    else if (method !== 0 || compressed !== size) throw new Error(INVALID_XLSX);
    position = next;
  }
  if (position !== end || !names.has("[Content_Types].xml") || !names.has("xl/workbook.xml")) {
    throw new Error(INVALID_XLSX);
  }
}

function importCell(cell: Cell): WorkbookCell {
  const value = cell.value;
  if (value == null) return null;
  if (typeof value === "number") {
    const exact = decimalFormat.format(value);
    if (Number(exact) !== value) throw new Error(INVALID_XLSX);
    return { kind: "number", value: exact };
  }
  if (typeof value === "string" || typeof value === "boolean") return { kind: "text", value: String(value) };
  if (value instanceof Date) return { kind: "text", value: value.toISOString() };
  if ("richText" in value) return { kind: "text", value: value.richText.map(part => part.text).join("") };
  if ("hyperlink" in value) return { kind: "text", value: value.text };
  if ("formula" in value || "sharedFormula" in value) return { kind: "formula", expression: cell.formula };
  throw new Error(INVALID_XLSX);
}

export async function importArtifactWorkbookXlsx(bytes: ArrayBuffer): Promise<WorkbookSheet[]> {
  await verifyWorkbookArchive(bytes);
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (!workbook.worksheets.length || workbook.worksheets.length > 8) throw new Error(INVALID_XLSX);
  let cells = 0;
  const sheets = workbook.worksheets.map(sheet => {
    const rowCount = Math.max(1, sheet.rowCount);
    const columnCount = Math.max(1, sheet.columnCount);
    cells += rowCount * columnCount;
    if (rowCount > 100 || columnCount > 26 || cells > 2000) throw new Error(INVALID_XLSX);
    return {
      name: sheet.name,
      rows: Array.from({ length: rowCount }, (_, row) =>
        Array.from({ length: columnCount }, (_, column) => importCell(sheet.getCell(row + 1, column + 1)))),
    };
  });
  return artifactWorkbookSchema.parse({ version: 1, sheets }).sheets;
}

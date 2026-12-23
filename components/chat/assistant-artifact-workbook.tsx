"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ARTIFACT_CONTENT_LIMIT, readArtifactWorkbook, writeArtifactWorkbook, type ArtifactWorkbook } from "@/lib/ai/assistant-artifact-contract";
import { importArtifactWorkbookCsv } from "@/lib/ai/assistant-artifact-workbook-csv";
import { previewWorkbookRows, workbookPreviewText, workbookVisibleRows, workbookChart, type WorkbookView } from "@/lib/ai/assistant-artifact-workbook-preview";
import { translate } from "@/lib/i18n";

type WorkbookSheet = ArtifactWorkbook["sheets"][number];
type WorkbookCell = WorkbookSheet["rows"][number][number];
const initialView: WorkbookView = { query: "", column: 0, direction: "source", keepHeader: false };

function coordinate(row: number, column: number) {
  return String.fromCharCode(65 + column) + String(row + 1);
}

export function AssistantArtifactWorkbook({ content, locale, readOnly, onChange }: {
  content: string;
  locale: string;
  readOnly: boolean;
  onChange: (content: string) => void;
}) {
  const t = (key: string) => translate(locale, "assistantArtifact." + key);
  const descriptionId = useId();
  const workbook = useMemo(() => readArtifactWorkbook(content)?.workbook, [content]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [view, setView] = useState<WorkbookView>(initialView);
  const [chartColumns, setChartColumns] = useState({ labelColumn: 0, valueColumn: 1 });
  const [selection, setSelection] = useState({ row: 0, column: 0 });
  const [error, setError] = useState(false);
  const [importError, setImportError] = useState(false);
  const [importing, setImporting] = useState(false);
  const draftRef = useRef({ content, readOnly });
  const importRequest = useRef(0);
  draftRef.current = { content, readOnly };
  useEffect(() => {
    return () => { importRequest.current++; };
  }, []);
  const index = sheetIndex < (workbook?.sheets.length ?? 0) ? sheetIndex : 0;
  const sheet = workbook?.sheets[index];
  const preview = useMemo(() => sheet ? previewWorkbookRows(sheet.rows) : [], [sheet]);
  const columnCount = sheet ? Math.max(...sheet.rows.map(row => row.length)) : 1;
  const sortColumn = Math.min(view.column, columnCount - 1);
  const visibleRows = useMemo(() => sheet ? workbookVisibleRows(sheet.rows, preview, { ...view, column: sortColumn }, locale) : [], [sheet, preview, view, sortColumn, locale]);
  const chart = useMemo(() => workbookChart(sheet?.rows ?? [], preview, visibleRows, { labelColumn: Math.min(chartColumns.labelColumn, columnCount - 1), valueColumn: Math.min(chartColumns.valueColumn, columnCount - 1), keepHeader: view.keepHeader }, locale), [sheet, preview, visibleRows, chartColumns, columnCount, view.keepHeader, locale]);
  const rowIndex = selection.row < (sheet?.rows.length ?? 0) ? selection.row : 0;
  const columnIndex = selection.column < columnCount ? selection.column : 0;
  const cell = sheet?.rows[rowIndex]?.[columnIndex] ?? null;
  const address = coordinate(rowIndex, columnIndex);

  function update(next: ArtifactWorkbook) {
    if (readOnly) return false;
    const result = writeArtifactWorkbook(content, next);
    setError(result === null);
    if (result === null) return false;
    onChange(result);
    return true;
  }

  function changeRows(rows: NonNullable<typeof sheet>["rows"]) {
    if (!workbook || !sheet) return;
    update({ ...workbook, sheets: workbook.sheets.map((item, position) => position === index ? { ...sheet, rows } : item) });
  }

  function changeCell(next: WorkbookCell) {
    if (!sheet) return;
    changeRows(sheet.rows.map((row, i) => i === rowIndex
      ? Array.from({ length: Math.max(row.length, columnIndex + 1) }, (_, j) => j === columnIndex ? next : row[j] ?? null)
      : row));
  }

  function appendSheets(incoming: WorkbookSheet[]) {
    const sheets = workbook?.sheets ?? [];
    const names = new Set(sheets.map(item => item.name.toUpperCase()));
    const additions = incoming.map(sheet => {
      let name = sheet.name;
      let number = 2;
      while (names.has(name.toUpperCase())) {
        const suffix = " " + number++;
        name = sheet.name.slice(0, 31 - suffix.length).trimEnd() + suffix;
      }
      names.add(name.toUpperCase());
      return { ...sheet, name };
    });
    if (update({ version: 1, sheets: [...sheets, ...additions] })) {
      setSheetIndex(sheets.length);
      setView(initialView);
      setChartColumns({ labelColumn: 0, valueColumn: 1 });
      setSelection({ row: 0, column: 0 });
    }
  }

  function numberedSheet(rows: WorkbookSheet["rows"] = [[null]]): WorkbookSheet {
    return { name: t("workbookSheet") + " " + ((workbook?.sheets.length ?? 0) + 1), rows };
  }

  async function importFile(file: File, format: "csv" | "xlsx") {
    const request = ++importRequest.current;
    setImportError(false);
    setImporting(true);
    try {
      let incoming: WorkbookSheet[];
      if (format === "csv") {
        if (file.size > ARTIFACT_CONTENT_LIMIT) throw new Error("WORKBOOK_CSV_LIMIT");
        incoming = [numberedSheet(importArtifactWorkbookCsv(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())))];
      } else {
        const { importArtifactWorkbookXlsx, WORKBOOK_XLSX_MAX_BYTES } = await import("@/lib/ai/assistant-artifact-workbook-xlsx");
        if (file.size > WORKBOOK_XLSX_MAX_BYTES) throw new Error("WORKBOOK_XLSX_LIMIT");
        incoming = await importArtifactWorkbookXlsx(await file.arrayBuffer());
      }
      if (importRequest.current !== request) return;
      if (draftRef.current.readOnly || draftRef.current.content !== content) throw new Error("WORKBOOK_DRAFT_CHANGED");
      appendSheets(incoming);
    } catch {
      if (importRequest.current === request) setImportError(true);
    } finally {
      if (importRequest.current === request) setImporting(false);
    }
  }

  return (
    <section className="min-w-0 max-w-full space-y-3 rounded-xl border border-dtsc-border p-3">
      <h3 className="font-semibold"><StudioSectionLabel kind="workbook">{t("studioWorkbook")}</StudioSectionLabel></h3>
      <p className="text-xs text-dtsc-muted">{t("workbookHelp")}</p>
      <div data-responsive-actions className="flex min-w-0 flex-wrap items-end gap-2">
        {sheet && workbook ? (
          <label className="grid min-w-0 gap-1 font-semibold">
            {t("workbookSheet")}
            <select
              className="min-h-11 min-w-0 max-w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2"
              value={index}
              onChange={event => {
                setSheetIndex(Number(event.target.value));
                setView(initialView);
                setChartColumns({ labelColumn: 0, valueColumn: 1 });
                setSelection({ row: 0, column: 0 });
                setError(false);
              }}
            >
              {workbook.sheets.map((item, i) => <option key={item.name} value={i}>{item.name}</option>)}
            </select>
          </label>
        ) : null}
        {!readOnly ? (
          <>
            <Button type="button" variant="outline" disabled={(workbook?.sheets.length ?? 0) >= 8} onClick={() => appendSheets([numberedSheet()])}>{t("workbookAddSheet")}</Button>
            {(["csv", "xlsx"] as const).map(format => (
              <label key={format} className="grid min-w-0 max-w-full gap-1 text-sm font-semibold">
                {t(format === "csv" ? "workbookImportCsv" : "workbookImportXlsx")}
                <Input
                  type="file"
                  accept={format === "csv" ? ".csv,text/csv" : ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
                  className="h-auto min-h-11 min-w-0 max-w-full"
                  disabled={importing || (workbook?.sheets.length ?? 0) >= 8}
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void importFile(file, format);
                  }}
                />
              </label>
            ))}
            {sheet ? (
              <>
                <Button type="button" variant="outline" disabled={sheet.rows.length >= 100} onClick={() => changeRows([...sheet.rows, Array<WorkbookCell>(columnCount).fill(null)])}>{t("workbookAddRow")}</Button>
                <Button type="button" variant="outline" disabled={columnCount >= 26} onClick={() => changeRows(sheet.rows.map(row => Array.from({ length: columnCount + 1 }, (_, i) => row[i] ?? null)))}>{t("workbookAddColumn")}</Button>
              </>
            ) : null}
          </>
        ) : null}
      </div>
      {importing ? <p role="status" className="text-sm text-dtsc-muted">{t("workbookImporting")}</p> : null}
      {importError ? <p role="alert" className="break-words text-sm text-red-700 dark:text-red-300">{t("workbookImportError")}</p> : null}
      {error ? <p role="alert" className="break-words text-sm text-red-700 dark:text-red-300">{t("workbookInvalid")}</p> : null}
      {sheet ? (
        <>
          <p className="text-xs text-dtsc-muted">{t("workbookPreviewHelp")}</p>
          <details className="min-w-0 rounded-lg border border-dtsc-border p-2">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold"><StudioSectionLabel kind="filter" compact>{t("workbookView")} · <span className="tabular-nums">{visibleRows.length} / {sheet.rows.length}</span></StudioSectionLabel></summary>
            <p className="mb-2 text-xs text-dtsc-muted">{t("workbookViewHelp")}</p>
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 basis-40 gap-1 text-sm">{t("workbookSearch")}
                <Input value={view.query} maxLength={160} className="min-h-11 min-w-0" onChange={event => setView({ ...view, query: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">{t("workbookSortColumn")}
                <select value={sortColumn} onChange={event => setView({ ...view, column: Number(event.target.value) })} className="min-h-11 rounded-lg border border-dtsc-border bg-dtsc-page px-2">
                  {Array.from({ length: columnCount }, (_, c) => <option key={c} value={c}>{String.fromCharCode(65 + c)}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">{t("workbookSortOrder")}
                <select value={view.direction} onChange={event => setView({ ...view, direction: event.target.value as WorkbookView["direction"] })} className="min-h-11 max-w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2">
                  <option value="source">{t("workbookOriginalOrder")}</option>
                  <option value="asc">{t("workbookAscending")}</option>
                  <option value="desc">{t("workbookDescending")}</option>
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={view.keepHeader} onChange={event => setView({ ...view, keepHeader: event.target.checked })} />{t("workbookKeepHeader")}</label>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setView(initialView)}>{t("workbookResetView")}</Button>
            </div>
            <p role="status" className="mt-2 text-xs text-dtsc-muted"><span className="tabular-nums">{visibleRows.length} / {sheet.rows.length}</span> {t("workbookVisibleRows")}</p>
            {!visibleRows.length ? <p className="text-sm text-dtsc-muted">{t("workbookNoMatch")}</p> : null}
          </details>
          <details data-workbook-chart className="min-w-0 rounded-lg border border-dtsc-border p-2">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-dtsc-ink"><StudioSectionLabel kind="chart" compact>{t("workbookChart")}</StudioSectionLabel></summary>
            <p className="mb-2 text-xs text-dtsc-muted">{t("workbookChartHelp")}</p>
            <div className="flex min-w-0 flex-wrap gap-2">
              {(["labelColumn", "valueColumn"] as const).map(key => <label key={key} className="grid min-w-0 flex-1 gap-1 text-sm">{t(key === "labelColumn" ? "workbookChartLabel" : "workbookChartValue")}
                <select value={Math.min(chartColumns[key], columnCount - 1)} onChange={event => setChartColumns(current => ({ ...current, [key]: Number(event.target.value) }))} className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2">
                  {Array.from({ length: columnCount }, (_, c) => <option key={c} value={c}>{String.fromCharCode(65 + c)}</option>)}
                </select>
              </label>)}
            </div>
            <p role="status" className="my-2 text-xs text-dtsc-muted">{t("workbookChartShown")} {chart.points.length}/{chart.eligible} · {t("workbookChartSkipped")} {chart.skipped} · {t("workbookChartOmitted")} {chart.omitted}</p>
            {chart.points.length ? <figure aria-label={t("workbookChart")} className="min-w-0 space-y-2">
              {chart.points.map(point => <div key={point.row} data-workbook-chart-row={point.row + 1} className="min-w-0 rounded-lg border border-dtsc-border p-2">
                <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs"><span className="min-w-0 break-all font-medium">{point.label} <span className="text-dtsc-muted">({coordinate(point.row, Math.min(chartColumns.valueColumn, columnCount - 1))})</span></span><span data-workbook-chart-value className="tabular-nums">{point.text}</span></div>
                <div aria-hidden="true" className="relative mt-1 h-3 overflow-hidden rounded bg-dtsc-soft">
                  <span className="absolute inset-y-0 rounded-sm bg-dtsc-blue" style={{ left: `${point.start}%`, width: `${point.width}%` }} />
                  <span className="absolute inset-y-0 w-px bg-dtsc-ink" style={{ left: `${Math.min(99.8, chart.zero)}%` }} />
                </div>
              </div>)}
            </figure> : <p className="text-sm text-dtsc-muted">{t("workbookChartEmpty")}</p>}
          </details>
          <div data-horizontal-rail data-no-group-swipe tabIndex={0} role="region" aria-label={sheet.name} className="max-h-[45dvh] min-w-0 max-w-full overflow-auto rounded-lg border border-dtsc-border">
            <table className="w-full border-collapse text-sm" aria-label={sheet.name}>
              <thead className="sticky top-0 bg-dtsc-surface">
                <tr><td />{Array.from({ length: columnCount }, (_, column) => <th key={column} scope="col" className="px-2 py-1">{String.fromCharCode(65 + column)}</th>)}</tr>
              </thead>
              <tbody>
                {visibleRows.map(r => (
                  <tr key={r} className="border-t border-dtsc-border">
                    <th scope="row" className="px-2">{r + 1}</th>
                    {Array.from({ length: columnCount }, (_, c) => {
                      const item = sheet.rows[r][c];
                      const source = item?.kind === "formula" ? "=" + item.expression : item?.value ?? "";
                      const result = item?.kind === "formula" ? preview[r]?.[c] : undefined;
                      const calculated = workbookPreviewText(result, locale);
                      const text = calculated ?? source;
                      const display = calculated === null ? text : <span className={result?.kind === "error" ? "text-red-700 dark:text-red-300" : "text-dtsc-blue"} data-workbook-preview>{text}</span>;
                      return (
                        <td key={c} className="border-l border-dtsc-border">
                          {readOnly ? <span className="block min-w-24 break-all px-2 py-1" title={source || undefined}>{display}{calculated !== null ? <span className="block text-xs text-dtsc-muted">{source}</span> : null}</span> : (
                            <button
                              type="button"
                              aria-label={`${t("workbookCell")} ${coordinate(r, c)}`}
                              aria-pressed={r === rowIndex && c === columnIndex}
                              title={calculated !== null ? `${source} · ${calculated}` : source || undefined}
                              aria-describedby={calculated !== null ? descriptionId + "-" + r + "-" + c : undefined}
                              className="h-11 w-full min-w-24 truncate px-2 text-left hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus active:bg-dtsc-soft aria-pressed:bg-dtsc-soft"
                              onClick={() => { setSelection({ row: r, column: c }); setError(false); }}
                            >{display}</button>
                          )}
                          {!readOnly && calculated !== null ? <span id={descriptionId + "-" + r + "-" + c} className="sr-only">{source} · {calculated}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!readOnly ? <div hidden={!visibleRows.includes(rowIndex)}><WorkbookCellEditor key={JSON.stringify([index, address, cell])} cell={cell} address={address} locale={locale} onApply={changeCell} /></div> : null}
          {!readOnly && !visibleRows.includes(rowIndex) ? <p className="text-xs text-dtsc-muted">{t("workbookSelectionHidden")}</p> : null}
        </>
      ) : null}
    </section>
  );
}

function WorkbookCellEditor({ cell, address, locale, onApply }: {
  cell: WorkbookCell;
  address: string;
  locale: string;
  onApply: (cell: WorkbookCell) => void;
}) {
  const t = (key: string) => translate(locale, "assistantArtifact." + key);
  const [kind, setKind] = useState<NonNullable<WorkbookCell>["kind"]>(cell?.kind ?? "text");
  const [value, setValue] = useState(cell?.kind === "formula" ? cell.expression : cell?.value ?? "");
  const canClear = cell !== null || value.length > 0;

  return (
    <fieldset className="min-w-0 max-w-full rounded-lg border border-dtsc-border p-2">
      <legend className="px-1 text-sm font-semibold">{t("workbookCell")} {address}</legend>
      <div data-responsive-actions className="flex min-w-0 flex-wrap items-end gap-2">
        <label className="grid min-w-0 gap-1">
          {t("workbookCellKind")}
          <select className="min-h-11 rounded-lg border border-dtsc-border bg-dtsc-page px-2" value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
            <option value="text">{t("workbookText")}</option>
            <option value="number">{t("workbookNumber")}</option>
            <option value="formula">{t("workbookFormula")}</option>
          </select>
        </label>
        <label className="grid min-w-0 flex-1 gap-1">
          {t("workbookValue")}
          <Input
            value={value}
            onChange={event => setValue(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
            inputMode={kind === "number" ? "decimal" : "text"}
            className="min-h-11 min-w-0"
            maxLength={kind === "formula" ? 81 : 1000}
          />
        </label>
        <Button type="button" className="min-h-11" disabled={!value.length} onClick={() => {
          if (kind === "formula") onApply({ kind, expression: value.replace(/^=/, "") });
          else onApply({ kind, value });
        }}>{t("workbookApply")}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={!canClear} onClick={() => { setValue(""); onApply(null); }}>{t("workbookClear")}</Button>
      </div>
    </fieldset>
  );
}

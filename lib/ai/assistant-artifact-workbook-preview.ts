/** Local, read-only preview of the existing bounded workbook grammar. Not a
 * financial calculation engine, not an Office cached value, never eval. */
export type PreviewCell = null | {kind:"text"|"number";value:string} | {kind:"formula";expression:string};
export type PreviewResult = {kind:"blank"|"text"} | {kind:"number";value:number} | {kind:"error";code:"REF"|"VALUE"|"DIV0"|"NUM"};
type Result = PreviewResult;
const error = (code: Extract<Result,{kind:"error"}>["code"]): Result => ({kind:"error",code});
const numeric = (value:number):Result => Number.isFinite(value) ? {kind:"number",value} : error("NUM");
const ref = "[A-Z](?:100|[1-9][0-9]?)";
const literal = "-?(?:0|[1-9][0-9]{0,8})(?:\\.[0-9]{1,6})?";
const operand = `(?:${ref}|${literal})`;
const arithmetic = new RegExp(`^(${operand})([+*/-])(${operand})$`);
const aggregate = new RegExp(`^(SUM|AVERAGE|MIN|MAX)\\((${ref}):(${ref})\\)$`);
const conditional = new RegExp(`^IF\\((${ref})(<=|>=|<>|=|<|>)(${literal}),(${operand}),(${operand})\\)$`);
const refPattern = new RegExp(`^${ref}$`);
const literalPattern = new RegExp(`^${literal}$`);
const numberCell = /^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,14})?$/;
function coords(address:string) {return [Number(address.slice(1))-1,address.charCodeAt(0)-65] as const;}
export function previewWorkbookRows(rows:readonly (readonly PreviewCell[])[]):Result[][] {
  if (rows.length>100 || rows.some(row=>row.length>26) || rows.reduce((n,row)=>n+row.length,0)>2000) return [];
  const output:Result[][]=[];
  for (const [r,row] of rows.entries()) {
    const current:Result[]=[];output.push(current);
    for (const [c,cell] of row.entries()) {
      const earlier=(rr:number,cc:number)=>rr>=0&&rr<rows.length&&cc>=0&&cc<rows[rr].length&&(rr<r||(rr===r&&cc<c));
      const read=(address:string):Result=>{const [rr,cc]=coords(address);return earlier(rr,cc)?output[rr][cc]:error("REF");};
      const scalar=(token:string):Result=>{
        const value=refPattern.test(token)?read(token):literalPattern.test(token)?numeric(Number(token)):error("VALUE");
        return value.kind==="blank"?numeric(0):value.kind==="text"?error("VALUE"):value;
      };
      const evaluate=(expression:string):Result=>{
        if (expression.length>80 || expression.trim()!==expression) return error("VALUE");
        const refs=expression.match(/[A-Z](?:100|[1-9][0-9]?)/g)??[];
        if (!refs.length) return error("VALUE");
        if(refs.some(address=>{const [rr,cc]=coords(address);return !earlier(rr,cc);}))return error("REF");
        let match=arithmetic.exec(expression);
        if(match){
          const a=scalar(match[1]),b=scalar(match[3]);
          if(a.kind!=="number")return a;if(b.kind!=="number")return b;
          const x=a.value,y=b.value;
          switch(match[2]){case "+":return numeric(x+y);case "-":return numeric(x-y);case "*":return numeric(x*y);case "/":return y===0?error("DIV0"):numeric(x/y);}
        }
        match=aggregate.exec(expression);
        if(match){
          const [r1,c1]=coords(match[2]),[r2,c2]=coords(match[3]);
          if(r1>r2||c1>c2)return error("REF");
          const values:number[]=[];
          for(let rr=r1;rr<=r2;rr++)for(let cc=c1;cc<=c2;cc++){
            if(!earlier(rr,cc))return error("REF");const v=output[rr][cc];
            if(v.kind==="error")return v;if(v.kind==="number")values.push(v.value);
          }
          const sum=()=>values.reduce((a,b)=>a+b,0);
          switch(match[1]){case "SUM":return numeric(sum());case "AVERAGE":return values.length?numeric(sum()/values.length):error("DIV0");case "MIN":return numeric(values.length?Math.min(...values):0);case "MAX":return numeric(values.length?Math.max(...values):0);}
        }
        match=conditional.exec(expression);
        if(match){
          const a=scalar(match[1]);if(a.kind!=="number")return a;
          const x=a.value,y=Number(match[3]);
          const pass=match[2]==="<="?x<=y:match[2]===">="?x>=y:match[2]==="<>"?x!==y:match[2]==="="?x===y:match[2]==="<"?x<y:x>y;
          return scalar(pass?match[4]:match[5]);
        }
        return error("VALUE");
      };
      current.push(!cell?{kind:"blank"}:cell.kind==="text"?{kind:"text"}:cell.kind==="formula"?evaluate(cell.expression):numberCell.test(cell.value)&&cell.value.replace(/[-.]/g,"").length<=15?numeric(Number(cell.value)):error("VALUE"));
    }
  }
  return output;
}
/** 12 significant digits for display only. Internal computations use the
 * unrounded IEEE-754 values; the visible ≈ marker is mandatory in the UI. */
export function workbookPreviewText(result:Result|undefined,locale:string):string|null {
  if(!result)return null;
  if(result.kind==="error")return ({REF:"#REF!",VALUE:"#VALUE!",DIV0:"#DIV/0!",NUM:"#NUM!"} as const)[result.code];
  if(result.kind!=="number")return null;
  const value=result.value;
  return "≈ "+new Intl.NumberFormat(locale.toLowerCase().startsWith("fr")?"fr-FR":"en-US",{maximumSignificantDigits:12,notation:Math.abs(value)>=1e12||(value!==0&&Math.abs(value)<1e-6)?"scientific":"standard"}).format(value);
}

export type WorkbookView = { query: string; column: number; direction: "source" | "asc" | "desc"; keepHeader: boolean };
/** A view, never a permutation of the stored rows. Original addresses and
 * formula dependencies survive sorting/filtering. Missing/error cells sort last. */
export function workbookVisibleRows(rows: readonly (readonly PreviewCell[])[], preview: readonly (readonly Result[])[], view: WorkbookView, locale: string): number[] {
  const language = locale.toLowerCase().startsWith("fr") ? "fr-FR" : "en-US";
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(language);
  const query = normalize(view.query.slice(0, 160).trim());
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  const source = (cell: PreviewCell | undefined) => !cell ? "" : cell.kind === "formula" ? "=" + cell.expression : cell.value;
  const visible = rows.map((_, index) => index).filter(index => {
    if (view.keepHeader && index === 0) return true;
    if (!query) return true;
    return rows[index].some((cell, column) => normalize(source(cell)).includes(query) || normalize(workbookPreviewText(preview[index]?.[column], locale) ?? "").includes(query));
  });
  if (view.direction === "source" || !Number.isInteger(view.column) || view.column < 0 || view.column >= 26) return visible;
  const key = (index: number) => {
    const cell = rows[index][view.column];
    const result = preview[index]?.[view.column];
    if (result?.kind === "number") return { rank: 0, number: result.value, text: "" };
    if (cell?.kind === "text" && cell.value.trim()) return { rank: 1, number: 0, text: cell.value };
    return { rank: 2, number: 0, text: "" };
  };
  return visible.sort((a, b) => {
    if (view.keepHeader && (a === 0 || b === 0)) return a - b;
    const x = key(a), y = key(b);
    if (x.rank !== y.rank) return x.rank - y.rank;
    const order = x.rank === 0 ? (x.number < y.number ? -1 : x.number > y.number ? 1 : 0) : x.rank === 1 ? collator.compare(x.text, y.text) : 0;
    return (view.direction === "desc" ? -order : order) || a - b;
  });
}

export const WORKBOOK_CHART_LIMIT = 24;
export type WorkbookChartPoint = { row: number; label: string; value: number; text: string; start: number; width: number };
/** One numeric column, visible rows only. Never aggregate or infer currencies.
 * Missing, invalid and nonnumeric cells are excluded, not converted to zero. */
export function workbookChart(rows: readonly (readonly PreviewCell[])[], preview: readonly (readonly Result[])[], visibleRows: readonly number[], options: { labelColumn: number; valueColumn: number; keepHeader: boolean }, locale: string) {
  const validColumn = (c: number) => Number.isInteger(c) && c >= 0 && c < 26;
  const data: Array<Omit<WorkbookChartPoint, "start" | "width">> = [];
  let skipped = 0;
  const seen = new Set<number>();
  if (validColumn(options.labelColumn) && validColumn(options.valueColumn)) {
    for (const row of visibleRows) {
      if (!Number.isInteger(row) || row < 0 || row >= rows.length || seen.has(row) || (options.keepHeader && row === 0)) continue;
      seen.add(row);
      const result = preview[row]?.[options.valueColumn];
      if (result?.kind !== "number" || !Number.isFinite(result.value)) { skipped++; continue; }
      const cell = rows[row]?.[options.labelColumn];
      const label = (cell?.kind === "formula" ? workbookPreviewText(preview[row]?.[options.labelColumn], locale) : cell?.value)?.trim().slice(0, 100);
      const value = result.value;
      data.push({ row, label: label || String(row + 1), value, text: workbookPreviewText(result, locale) ?? String(value) });
    }
  }
  const shown = data.slice(0, WORKBOOK_CHART_LIMIT);
  const min = Math.min(0, ...shown.map(p => p.value));
  const max = Math.max(0, ...shown.map(p => p.value));
  // Normalize before subtracting to avoid overflow for opposite extreme values.
  const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const lo = min / scale, hi = max / scale, span = hi - lo || 1;
  const zero = lo === 0 ? 0 : (-lo / span) * 100;
  const points = shown.map(p => {
    const end = ((p.value / scale - lo) / span) * 100;
    return { ...p, start: Math.min(zero, end), width: Math.abs(end - zero) };
  });
  return { points, zero, skipped, omitted: data.length - shown.length, eligible: data.length };
}

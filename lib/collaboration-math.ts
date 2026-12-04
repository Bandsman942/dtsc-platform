/** Bounded formula grammar: no HTML, evaluation, network, links or custom macros. */
export type FormulaNode =
  | {kind:"row"; children:FormulaNode[]}
  | {kind:"number"|"symbol"|"operator"; text:string}
  | {kind:"fraction"|"power"|"subscript"; left:FormulaNode; right:FormulaNode}
  | {kind:"root"; child:FormulaNode};

export function parseCollaborationMath(source:string):FormulaNode|null {
  if (!source.trim() || source.length > 200) return null;
  let cursor = 0;
  let count = 0;
  const skip = () => {while (cursor < source.length && /\s/.test(source[cursor])) cursor++;};
  const fail = ():never => {throw new Error("invalid formula");};
  function group(depth:number):FormulaNode {
    skip();
    if(source[cursor++] !== "{") return fail();
    const result = row(depth+1, "}");
    if(source[cursor++] !== "}") return fail();
    return result;
  }
  function atom(depth:number):FormulaNode {
    if(depth > 8 || ++count > 160) return fail();
    skip();
    if(source[cursor] === "{") return group(depth);
    if(source.startsWith("\\frac",cursor)) {
      cursor += 5;
      return {kind:"fraction",left:group(depth),right:group(depth)};
    }
    if(source.startsWith("\\sqrt",cursor)) {
      cursor += 5;
      return {kind:"root",child:group(depth)};
    }
    const value = source.slice(cursor).match(/^(?:\d+(?:\.\d+)?|[\p{L}]|[+\-−×*÷/=<>≤≥≠±%.,:()∑∏∞√])/u)?.[0];
    if(!value) return fail();
    cursor += value.length;
    return {kind:/^\d/.test(value)?"number":/^\p{L}$/u.test(value)?"symbol":"operator",text:value};
  }
  function row(depth:number, stop:string):FormulaNode {
    if(depth > 8) return fail();
    const children:FormulaNode[]=[];
    skip();
    while(cursor < source.length && source[cursor] !== stop) {
      let item=atom(depth);
      skip();
      if(source[cursor] === "^" || source[cursor] === "_") {
        const kind=source[cursor++] === "^"?"power":"subscript";
        item={kind,left:item,right:atom(depth+1)};
      }
      children.push(item);
      skip();
    }
    if(!children.length) return fail();
    return {kind:"row",children};
  }
  try {
    const result=row(0,"");
    return cursor === source.length ? result : null;
  } catch {return null;}
}

export type VisualBlockStyle="paragraph"|"heading1"|"heading2"|"heading3"|"bullet"|"bold"|"italic";
export type VisualBlock={style:VisualBlockStyle;text:string};
const plain=(text:string)=>text.length<=4000&&!/[\r\n*_#`~<>\[\]\\|]/.test(text)&&!/^\s*(?:[-+>] |\d+[.)] |---|===|!)/.test(text)&&!/^ {4}|^\t| {2}$/.test(text);
export function parseVisualDocument(source:string):VisualBlock[]|null{
 if(source.length>100000||source.includes("\r"))return null;
 const lines=source.split("\n");
 if(lines.length>200)return null;
 const blocks:VisualBlock[]=[];
 for(const line of lines){
   let style:VisualBlockStyle="paragraph",text=line;
   if(line.startsWith("### ")){style="heading3";text=line.slice(4);}
   else if(line.startsWith("## ")){style="heading2";text=line.slice(3);}
   else if(line.startsWith("# ")){style="heading1";text=line.slice(2);}
   else if(line.startsWith("- ")){style="bullet";text=line.slice(2);}
   else if(line.startsWith("**")&&line.endsWith("**")&&line.length>4){style="bold";text=line.slice(2,-2);}
   else if(line.startsWith("*")&&line.endsWith("*")&&line.length>2){style="italic";text=line.slice(1,-1);}
   if(!plain(text)||(style!=="paragraph"&&!text))return null;
   blocks.push({style,text});
 }
 return serializeVisualDocument(blocks)===source?blocks:null;
}
export function serializeVisualDocument(blocks:readonly VisualBlock[]):string|null{
 if(!blocks.length||blocks.length>200)return null;
 const lines:string[]=[];
 for(const {style,text} of blocks){
  if(!plain(text)||(style!=="paragraph"&&!text))return null;
  switch(style){case "paragraph":lines.push(text);break;case "heading1":lines.push("# "+text);break;case "heading2":lines.push("## "+text);break;case "heading3":lines.push("### "+text);break;case "bullet":lines.push("- "+text);break;case "bold":lines.push("**"+text+"**");break;case "italic":lines.push("*"+text+"*");break;default:return null;}
 }
 const source=lines.join("\n");
 return source.length<=100000?source:null;
}

/** Reorder or copy only a losslessly parsed visual document; preserve its source semantics. */
export function editVisualBlock(blocks:readonly VisualBlock[],index:number,operation:"up"|"down"|"duplicate"):VisualBlock[]|null{
 if(!Number.isInteger(index)||index<0||index>=blocks.length)return null;
 const next=blocks.map(block=>({...block}));
 if(operation==="duplicate"){if(next.length>=200)return null;next.splice(index+1,0,{...next[index]});}
 else{const target=index+(operation==="up"?-1:1);if(target<0||target>=next.length)return null;const [block]=next.splice(index,1);next.splice(target,0,block);}
 return serializeVisualDocument(next)===null?null:next;
}

// Bound actual multipart bytes before parsing, including chunked requests without Content-Length.
export const MAX_ADMISSION_BODY_BYTES = 1_200_000;
const fields = new Set(["organizationCode","offerId","offerRevision","consent","contactConfirmed","transactionReference","receipt"]);
type Result = {ok:true;form:FormData}|{ok:false;status:400|413|415;error:string};
const failure = (status:400|413|415,error:string):Result=>({ok:false,status,error});

export async function readAdmissionForm(request:Request):Promise<Result>{
  const type=request.headers.get("content-type")||"";
  if(!/^multipart\/form-data\s*;/i.test(type))return failure(415,"INVALID_INPUT");
  const declared=request.headers.get("content-length");
  if(declared!==null){
    if(!/^\d+$/.test(declared))return failure(400,"INVALID_INPUT");
    if(Number(declared)>MAX_ADMISSION_BODY_BYTES)return failure(413,"FILE_TOO_LARGE");
  }
  if(!request.body)return failure(400,"INVALID_INPUT");
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_ADMISSION_BODY_BYTES){
        // Do not wait for an untrusted sender to finish sending its oversized request.
        void reader.cancel().catch(()=>undefined);
        return failure(413,"FILE_TOO_LARGE");
      }
      chunks.push(value);
    }
  }catch{return failure(400,"INVALID_INPUT");}
  finally{reader.releaseLock();}
  if(declared!==null&&Number(declared)!==size)return failure(400,"INVALID_INPUT");
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{
    const form=await new Response(bytes.buffer,{headers:{"Content-Type":type}}).formData();
    const seen=new Set<string>();
    for(const [name,value] of form.entries()){
      if(!fields.has(name)||seen.has(name)||(name==="receipt"?typeof value==="string":typeof value!=="string"))return failure(400,"INVALID_INPUT");
      if(typeof value==="string"&&value.length>512)return failure(400,"INVALID_INPUT");
      seen.add(name);
    }
    return {ok:true,form};
  }catch{return failure(400,"INVALID_INPUT");}
}

export type DocumentImageOptions={maxDimension?:number;quality?:number;outputType?:'image/jpeg'|'image/png';background?:string};

/** Downsample document artwork while keeping report text and spreadsheet cells vector/sharp. */
export async function optimizeDocumentImage(blob:Blob,options:DocumentImageOptions={}):Promise<Blob>{
 if(!blob.type.startsWith('image/')||blob.type==='image/svg+xml')return blob;
 if(typeof createImageBitmap!=='function'||typeof document==='undefined')return blob;
 let bitmap:ImageBitmap|undefined;
 try{
  bitmap=await createImageBitmap(blob);
  const maxDimension=Math.max(128,options.maxDimension||1200);
  const scale=Math.min(1,maxDimension/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  const outputType=options.outputType||(blob.type==='image/png'?'image/png':'image/jpeg');
  if(scale===1&&blob.type===outputType&&blob.size<=48*1024)return blob;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');if(!context)return blob;
  if(outputType==='image/jpeg'){context.fillStyle=options.background||'#fff';context.fillRect(0,0,width,height);}
  context.drawImage(bitmap,0,0,width,height);
  const optimized=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,outputType,Math.min(.94,Math.max(.7,options.quality??.86))));
  return optimized&&(optimized.size<blob.size||blob.type!==outputType)?optimized:blob;
 }catch{return blob;}finally{bitmap?.close();}
}

/** Optimise images already embedded in an uploaded Excel template before exporting it. */
export async function optimizeWorkbookImages(workbook:{media?:Array<{buffer?:Uint8Array|ArrayBuffer;extension?:string}>}):Promise<void>{
 for(const media of workbook.media||[]){
  if(!media.buffer)continue;
  const extension=String(media.extension||'').toLowerCase();
  if(extension!=='png'&&extension!=='jpeg'&&extension!=='jpg')continue;
  const bytes=media.buffer instanceof Uint8Array?new Uint8Array(media.buffer):new Uint8Array(media.buffer);
  const original=new Blob([bytes],{type:extension==='png'?'image/png':'image/jpeg'});
  const optimized=await optimizeDocumentImage(original,{maxDimension:1600,quality:.86,outputType:extension==='png'?'image/png':'image/jpeg',background:'#fff'});
  if(optimized!==original){media.buffer=new Uint8Array(await optimized.arrayBuffer());media.extension=optimized.type==='image/png'?'png':'jpeg';}
 }
}

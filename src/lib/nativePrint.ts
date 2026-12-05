import {Capacitor,registerPlugin} from '@capacitor/core';
import {optimizeDocumentImage} from '@/lib/documentImageOptimization';
const NativePrint=registerPlugin<{print(options:{html:string;paperSize?:string;orientation?:string;name?:string}):Promise<void>}>('NativePrint');
const imageCache=new Map<string,Promise<string>>();
async function compactImageSource(source:string){
 const cached=imageCache.get(source);if(cached)return cached;
 const task=(async()=>{try{const response=await fetch(source,{mode:'cors',credentials:'omit'});if(!response.ok)return source;const original=await response.blob();const optimized=await optimizeDocumentImage(original,{maxDimension:1200,quality:.86,outputType:'image/jpeg',background:'#fff'});if(optimized===original)return source;return await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Image could not be prepared'));reader.readAsDataURL(optimized);});}catch{return source;}})();
 imageCache.set(source,task);return task;
}
export async function printSchoolDocument(options:{paperSize?:string;orientation?:string;name?:string}={}){
 const sections=Array.from(document.querySelectorAll('.print-document'));
 if(!sections.length){window.alert('Open a printable document first.');return;}
 const images=Array.from(document.querySelectorAll<HTMLImageElement>('.print-document img'));
 const originalSources=images.map(image=>image.getAttribute('src'));
 try{
  await Promise.all(images.map(async image=>{const source=image.currentSrc||image.src;if(source)image.src=await compactImageSource(source);}));
  if(Capacitor.getPlatform()!=='android'){
   const previous=document.title;const pageStyle=document.createElement('style');const paper=['A4','A5','Letter'].includes(options.paperSize||'')?options.paperSize:'A4';
   pageStyle.textContent=`@media print { @page { size: ${paper} ${options.orientation==='landscape'?'landscape':'portrait'}; } }`;document.head.append(pageStyle);if(options.name)document.title=options.name;
   try{window.print();}finally{document.title=previous;pageStyle.remove();}
   return;
  }
  // Optimised images are embedded in the separate print WebView; report text stays vector.
  const css=Array.from(document.styleSheets).map(sheet=>{try{return Array.from(sheet.cssRules).map(rule=>rule.cssText).join('\\n');}catch{return '';}}).join('\\n');
  const styles=`<style>${css}</style>`;
  const clones=sections.map(node=>node.cloneNode(true) as HTMLElement);
  const content=clones.map(node=>node.outerHTML).join('');
  const html=`<!doctype html><html><head><meta charset="UTF-8">${styles}<style>body{background:white;color:#111;padding:16px}header.print\\\\:block{display:block}.overflow-auto,.overflow-x-auto,.school-table-scroll{overflow:visible;max-height:none}table{width:100%;min-width:0!important}th,td{padding:5px}.result-print-page{break-after:page}.result-print-page:last-child{break-after:auto}</style></head><body>${content}</body></html>`;
  try{await NativePrint.print({html,...options});}catch{window.alert('The print dialog could not be opened. Please try again.');}
 }finally{images.forEach((image,index)=>{const original=originalSources[index];if(original===null)image.removeAttribute('src');else if(original!==undefined)image.setAttribute('src',original);});}
}

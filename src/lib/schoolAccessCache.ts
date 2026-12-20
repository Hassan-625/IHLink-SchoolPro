/**
 * Session-scoped cache for school access snapshots.
 * Cached values improve navigation UX only; database RLS and server checks remain authoritative.
 */
type Entry={value:unknown;expires:number;staleUntil:number};
const values=new Map<string,Entry>();
const pending=new Map<string,Promise<any>>();
let generation=0;
const PREFIX="ihlink.schoolpro.access:";
const FRESH_TTL=5*60*1000;
const STALE_TTL=30*60*1000;

function storage(){try{return typeof window!=="undefined"?window.sessionStorage:null;}catch{return null;}}
function read<T>(key:string):Entry|undefined{
 const memory=values.get(key);if(memory)return memory;
 const store=storage();if(!store)return;
 try{const raw=store.getItem(PREFIX+key);if(!raw)return;const entry=JSON.parse(raw) as Entry;
  if(!entry||typeof entry.expires!=="number"||typeof entry.staleUntil!=="number"||entry.staleUntil<=Date.now()){store.removeItem(PREFIX+key);return;}
  values.set(key,entry);return entry;
 }catch{return;}
}
export function cachedSchoolAccess<T>(key:string,allowStale=false):T|undefined{
 const item=read<T>(key);if(!item)return;
 return item.expires>Date.now()||(allowStale&&item.staleUntil>Date.now())?item.value as T:undefined;
}
export function saveSchoolAccess<T>(key:string,value:T){
 const now=Date.now();const entry:Entry={value,expires:now+FRESH_TTL,staleUntil:now+STALE_TTL};
 values.set(key,entry);try{storage()?.setItem(PREFIX+key,JSON.stringify(entry));}catch{/* Storage can be unavailable or full; memory cache still works. */}
}
export function schoolAccessRequest<T>(key:string,run:()=>Promise<T>):Promise<T>{
 const cached=cachedSchoolAccess<T>(key);if(cached!==undefined)return Promise.resolve(cached);
 const existing=pending.get(key);if(existing)return existing;
 const started=generation;const request=run().then(value=>{if(started===generation)saveSchoolAccess(key,value);return value}).finally(()=>{if(pending.get(key)===request)pending.delete(key)});
 pending.set(key,request);return request;
}
export function clearSchoolAccess(){
 generation++;values.clear();pending.clear();const store=storage();if(!store)return;
 try{for(let i=store.length-1;i>=0;i--){const key=store.key(i);if(key?.startsWith(PREFIX))store.removeItem(key);}}catch{/* Ignore storage cleanup failures. */}
}
if(typeof window!=="undefined"){window.addEventListener("ihlink:account-change",clearSchoolAccess);window.addEventListener("ihlink:school-refresh",clearSchoolAccess);}

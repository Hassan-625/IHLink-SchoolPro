import {useEffect,useState} from 'react';

/** Persist unfinished page work for the current browser tab across route remounts. */
export function useSessionDraftState<T>(key:string,initialValue:T):[T,(value:T|((previous:T)=>T))=>void]{
 const read=(storageKey:string):T=>{
  try{const saved=typeof window!=='undefined'?window.sessionStorage.getItem(storageKey):null;return saved===null?initialValue:JSON.parse(saved) as T;}
  catch{return initialValue;}
 };
 const [stored,setStored]=useState<{key:string;value:T}>(()=>({key,value:read(key)}));
 const value=stored.key===key?stored.value:read(key);
 useEffect(()=>{if(stored.key!==key)setStored({key,value});},[key,stored.key]);
 useEffect(()=>{
  if(stored.key!==key)return;
  try{window.sessionStorage.setItem(key,JSON.stringify(value));}catch{/* Keep the in-memory draft if storage is unavailable. */}
 },[key,value,stored.key]);
 const update=(next:T|((previous:T)=>T))=>setStored(previous=>{
  const current=previous.key===key?previous.value:read(key);
  return {key,value:typeof next==='function'?(next as (previous:T)=>T)(current):next};
 });
 return [value,update];
}

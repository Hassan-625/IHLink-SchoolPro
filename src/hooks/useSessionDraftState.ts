import {useEffect,useState} from 'react';

/** Persist unfinished page work for the current browser tab across route remounts. */
export function useSessionDraftState<T>(key:string,initialValue:T):[T,(value:T|((previous:T)=>T))=>void]{
 const [value,setValue]=useState<T>(()=>{
  try{const saved=typeof window!=='undefined'?window.sessionStorage.getItem(key):null;return saved===null?initialValue:JSON.parse(saved) as T;}
  catch{return initialValue;}
 });
 useEffect(()=>{
  try{window.sessionStorage.setItem(key,JSON.stringify(value));}catch{/* Keep the in-memory draft if storage is unavailable. */}
 },[key,value]);
 return [value,setValue];
}

import {useCallback,useEffect,useRef,useState} from 'react';

const eventName='schoolpro:parent-child-selection';
const storagePrefix='ihlink_schoolpro_parent_child';

export function useParentPortalSelection(schoolId?:string|null,guardianId?:string|null){
 const key=schoolId&&guardianId?`${storagePrefix}:${schoolId}:${guardianId}`:null;
 const [selectedChild,setSelectedChildState]=useState('');
 const selectedChildRef=useRef('');
 useEffect(()=>{
  if(!key){selectedChildRef.current='';setSelectedChildState('');return;}
  let stored='';
  try{stored=window.localStorage.getItem(key)||'';}catch{/* Storage may be unavailable. */}
  selectedChildRef.current=stored;
  setSelectedChildState(stored);
  const sync=(event:Event)=>{
   const detail=(event as CustomEvent<{key:string;value:string}>).detail;
   if(detail?.key===key){selectedChildRef.current=detail.value;setSelectedChildState(detail.value);}
  };
  window.addEventListener(eventName,sync);
  return()=>window.removeEventListener(eventName,sync);
 },[key]);
 const setSelectedChild=useCallback((value:string|((current:string)=>string))=>{
  const next=typeof value==='function'?value(selectedChildRef.current):value;
  selectedChildRef.current=next;
  setSelectedChildState(next);
  if(key){
   try{window.localStorage.setItem(key,next);}catch{/* Storage may be unavailable; in-page selection still works. */}
   window.dispatchEvent(new CustomEvent(eventName,{detail:{key,value:next}}));
  }
 },[key]);
 return [selectedChild,setSelectedChild] as const;
}

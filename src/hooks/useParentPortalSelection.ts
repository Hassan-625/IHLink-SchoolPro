import {useCallback,useEffect,useState} from 'react';

const eventName='schoolpro:parent-child-selection';
const storagePrefix='ihlink_schoolpro_parent_child';

export function useParentPortalSelection(schoolId?:string|null,guardianId?:string|null){
 const key=schoolId&&guardianId?`${storagePrefix}:${schoolId}:${guardianId}`:null;
 const [selectedChild,setSelectedChildState]=useState('');
 useEffect(()=>{
  if(!key){setSelectedChildState('');return;}
  try{setSelectedChildState(window.localStorage.getItem(key)||'');}catch{setSelectedChildState('');}
  const sync=(event:Event)=>{
   const detail=(event as CustomEvent<{key:string;value:string}>).detail;
   if(detail?.key===key)setSelectedChildState(detail.value);
  };
  window.addEventListener(eventName,sync);
  return()=>window.removeEventListener(eventName,sync);
 },[key]);
 const setSelectedChild=useCallback((value:string|((current:string)=>string))=>{
  setSelectedChildState(current=>{
   const next=typeof value==='function'?value(current):value;
   if(key){
    try{window.localStorage.setItem(key,next);}catch{/* Storage may be unavailable; in-page selection still works. */}
    window.dispatchEvent(new CustomEvent(eventName,{detail:{key,value:next}}));
   }
   return next;
  });
 },[key]);
 return [selectedChild,setSelectedChild] as const;
}

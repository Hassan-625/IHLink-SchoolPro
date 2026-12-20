import {cachedSchoolAccess,schoolAccessRequest} from '@/lib/schoolAccessCache';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useAuth} from '@/context/AuthContext';
export function useSchoolProEntitlements(){
 const ctx=useSchoolProContext(),{user}=useAuth();
 const key=String(user?.id||'')+':'+String(ctx.schoolId||'');
 const [state,setState]=useState<{key:string;data:any;loading:boolean;error:string|null}>({key:'',data:null,loading:true,error:null});
 useEffect(()=>{
  let active=true,request=0;
  const cached=cachedSchoolAccess<any>('entitlements:'+key,true);setState(cached?{key,data:cached.data,loading:false,error:cached.error?'School access could not be checked.':null}:{key,data:null,loading:true,error:null});
  if(ctx.loading)return()=>{active=false};
  if(!supabase||!ctx.schoolId||!user){setState({key,data:null,loading:false,error:ctx.error});return()=>{active=false};}
  const db=supabase,school=ctx.schoolId;
  async function refresh(){
   const sequence=++request;
   try{
    const {data,error}=await schoolAccessRequest('entitlements:'+key,async()=>{const result=await db.rpc('schoolpro_subscription_entitlements',{p_school:school});if(result.error)throw result.error;return result;});
    if(active&&sequence===request)setState({key,data:error?null:data,loading:false,error:error?'School access could not be checked.':null});
   }catch{if(active&&sequence===request)setState({key,data:null,loading:false,error:'School access could not be checked.'});}
  }
  void refresh();
  // Do not refetch on window focus: Chrome tab switches must not restart module work.
  // Access is refreshed on identity/workspace changes and through the cache expiry policy.
  return()=>{active=false;};
 },[key,ctx.loading,ctx.error]);
 const current=state.key===key;const cached=cachedSchoolAccess<any>('entitlements:'+key,true);
 return {entitlements:current?state.data:cached?.data||null,loading:ctx.loading||(!cached&&(!current||state.loading)),error:current?state.error:cached?.error?'School access could not be checked.':null};
}

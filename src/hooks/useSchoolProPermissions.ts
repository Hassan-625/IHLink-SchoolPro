import {cachedSchoolAccess,schoolAccessRequest} from '@/lib/schoolAccessCache';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from './useSchoolProContext';
import {useSchoolProEntitlements} from './useSchoolProEntitlements';
import {permissionPlanFeature,studentReadPermissions,parentReadPermissions} from '@/lib/schoolPermissions';

type PermissionCache = {
 data: string[] | null;
 error: {message: string} | null;
};

const permissionErrorMessage=(value:unknown):string|null=>{
 if(value instanceof Error)return value.message;
 if(value&&typeof value==='object'&&'message' in value)return String((value as {message:unknown}).message);
 return null;
};

export function useSchoolProPermissions(){
 const {user,profile}=useAuth();
 const ctx=useSchoolProContext();
 const plan=useSchoolProEntitlements();

 const isPlanAllowed=(permission:string)=>{
  const feature=permissionPlanFeature(permission);
  return !feature||
   profile?.role==='super_admin'||
   (!plan.loading&&!plan.error&&
    plan.entitlements?.active===true&&
    plan.entitlements?.[feature]===true);
 };

 const [state,setState]=useState<{
  key:string;
  permissions:string[];
  loading:boolean;
  error:string|null
 }>({key:'',permissions:[],loading:true,error:null});

 const key=String(user?.id||'')+':'+String(ctx.schoolId||'')+':'+ctx.role;

 useEffect(()=>{
  let active=true;
  const cached=cachedSchoolAccess<PermissionCache>('permissions:'+key,true);

  setState(cached
   ?{key,permissions:cached.data||[],loading:false,error:cached.permissionErrorMessage(error)||null}
   :{key,permissions:[],loading:true,error:null});

  if(ctx.loading)return;

  if(!supabase||!ctx.schoolId){
   setState({key,permissions:[],loading:false,error:ctx.error});
   return;
  }

  if(['student','parent'].includes(ctx.role.toLowerCase())){
   setState({key,permissions:[],loading:false,error:null});
   return;
  }

  const db=supabase;
  void schoolAccessRequest(
   'permissions:'+key,
   async()=>{const result=await db.rpc('schoolpro_user_permissions',{p_school:ctx.schoolId});if(result.error)throw result.error;return result;}
  ).then(({data,error})=>{
   if(active){
    setState({
     key,
     permissions:error?[]:(data||[]) as string[],
     loading:false,
     error:permissionErrorMessage(error)||null
    });
   }
  }).catch(error=>{if(active)setState({key,permissions:[],loading:false,error:permissionErrorMessage(error)||'School permissions could not be checked.'});});

  return()=>{active=false};
 },[key,ctx.schoolId,ctx.loading,ctx.error,ctx.role]);

 const cached=cachedSchoolAccess<PermissionCache>('permissions:'+key,true);
 const permissions=state.key===key?state.permissions:cached?.data||[];
 const role=ctx.role.toLowerCase();

 const portalPermissions=ctx.schoolId
  ?role==='student'
   ?studentReadPermissions
   :role==='parent'
    ?parentReadPermissions
    :[]
  :[];

 const hasRolePermission=(p:string|null,portal=false)=>{
  if(!p)return false;
  if(profile?.role==='super_admin')return true;
  return portal?portalPermissions.includes(p):permissions.includes(p);
 };

 return {
  permissions,
  portalPermissions,
  role,
  loading:ctx.loading||(
   !['student','parent'].includes(role)&&
   !cached&&
   (state.key!==key||state.loading)
  ),
  error:state.error,
  planLoading:plan.loading,
  planError:plan.error||null,
  hasRolePermission,
  isPlanAllowed,
  can:(p:string|null)=>Boolean(p&&hasRolePermission(p)&&isPlanAllowed(p)),
  canPortal:(p:string|null)=>Boolean(p&&hasRolePermission(p,true)&&isPlanAllowed(p))
 };
}

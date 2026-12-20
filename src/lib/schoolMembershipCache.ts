import type { SupabaseClient } from "@supabase/supabase-js";
type SchoolMembership={id:string;school_id:string;role:string;schoolpro_schools?:{name?:string}|null}|null;
const memberships=new Map<string,Promise<SchoolMembership>>();
const PREFIX="ihlink.schoolpro.membership:";
const TTL=30*60*1000;
function readMembership(key:string):SchoolMembership|undefined{
 try{const raw=typeof window!=="undefined"?sessionStorage.getItem(PREFIX+key):null;if(!raw)return;const saved=JSON.parse(raw) as {expires:number;value:SchoolMembership};if(saved.expires<=Date.now()){sessionStorage.removeItem(PREFIX+key);return;}return saved.value;}catch{return;}
}
function saveMembership(key:string,value:SchoolMembership){try{if(typeof window!=="undefined")sessionStorage.setItem(PREFIX+key,JSON.stringify({expires:Date.now()+TTL,value}));}catch{/* Session storage is an optimization, never required for access. */}}
export function getSchoolMembership(client:SupabaseClient,userId:string,schoolId?:string|null):Promise<SchoolMembership>{
 const key=`${userId}:${schoolId||"*"}`;
 const existing=memberships.get(key);if(existing)return existing;
 const persisted=readMembership(key);if(persisted!==undefined){const ready=Promise.resolve(persisted);memberships.set(key,ready);return ready;}
 let query=client.from("schoolpro_members").select("id,school_id,role,schoolpro_schools!schoolpro_members_school_id_fkey(name)").eq("user_id",userId).limit(1);
 if(schoolId)query=query.eq("school_id",schoolId);
 const request=Promise.resolve(query.maybeSingle()).then(({data,error})=>{
  if(error){memberships.delete(key);throw error;}
  const membership=(data as SchoolMembership)||null;saveMembership(key,membership);
  if(membership?.school_id){const resolved=Promise.resolve(membership);memberships.set(`${userId}:${membership.school_id}`,resolved);saveMembership(`${userId}:${membership.school_id}`,membership);}
  return membership;
 }).catch(error=>{memberships.delete(key);throw error;});
 memberships.set(key,request);return request;
}
export function clearSchoolMembershipCache(){
 memberships.clear();try{if(typeof window!=="undefined")for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(PREFIX))sessionStorage.removeItem(key);}}catch{/* Ignore unavailable storage. */}
}
if(typeof window!=="undefined"){
 window.addEventListener("ihlink:account-change",clearSchoolMembershipCache);
 window.addEventListener("ihlink:school-refresh",clearSchoolMembershipCache);
}

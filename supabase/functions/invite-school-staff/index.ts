import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(v=>v.toString(16).padStart(2,'0')).join('');
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return respond({error:'Use the school access form.'},405);
 try{
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return respond({error:'Please sign in again.'},401);
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const options={auth:{persistSession:false,autoRefreshToken:false}};
  const caller=createClient(url,anon,options),admin=createClient(url,key,options);
  const {data:{user},error:ue}=await caller.auth.getUser(token);if(ue||!user)return respond({error:'Please sign in again.'},401);
  const body=await req.json();
  if(body.action==='accept'){
   const code=String(body.code||'').trim();if(code.length<20||code.length>120)return respond({error:'Enter the joining code supplied by your school.'},400);
   const {data:identity,error:identityError}=await admin.auth.admin.getUserById(user.id);
   if(identityError)throw identityError;
   if(!identity.user?.email_confirmed_at||String(identity.user.email||'').trim().toLowerCase()!==String(user.email||'').trim().toLowerCase())return respond({error:'Verify the email address on your IHLink account before accepting school access.'},403);
   const {data:allowed,error:re}=await admin.rpc('schoolpro_take_login_attempt',{p_key:await hash('school-accept:'+user.id),p_limit:8});if(re)throw re;if(!allowed)return respond({error:'Too many attempts. Please try again in 15 minutes.'},429);
   const {data,error}=await admin.rpc('schoolpro_accept_access_invitation',{p_user:user.id,p_hash:await hash(code)});if(error)throw error;
   return data?respond({ok:true}):respond({error:'This joining code is invalid, expired or belongs to another email.'},400);
  }
  const {schoolId,email,role,relationship='guardian'}=body;
  const storedRole=role==='principal'?'administrator':role;
  const positionTitle=role==='principal'?'Principal':null;
  const guardianPhone=String(body.guardianPhone||'').trim();
  const normalized=String(email||'').trim().toLowerCase();
  const firstName=String(body.firstName||'').trim(),middleName=String(body.middleName||'').trim(),surname=String(body.surname||'').trim();
  const [{data:school,error:se},{data:member,error:me},{data:profile,error:pe}]=await Promise.all([admin.from('schoolpro_schools').select('owner_id,code').eq('id',schoolId).maybeSingle(),admin.from('schoolpro_members').select('role').eq('school_id',schoolId).eq('user_id',user.id).maybeSingle(),admin.from('profiles').select('status,role').eq('id',user.id).maybeSingle()]);
  if(se||me||pe)throw new Error('lookup');
  if(!school||profile?.status!=='active'||(profile.role!=='super_admin'&&school.owner_id!==user.id&&!['proprietor','administrator'].includes(member?.role||'')))return respond({error:'Only school leaders can add accounts to this school.'},403);
  if(body.action==='recover-parent-test-account'){
   if(profile.role!=='super_admin'||school.code!=='SP-D0FBDE4E01C6')return respond({error:'Only a Super Admin can recover the HA ACADEMY test guardian account.'},403);
   const target=String(body.email||'').trim().toLowerCase();
   if(!/^parent_[0-9]{3}@ha\\.school$/.test(target))return respond({error:'Recovery is limited to imported HA ACADEMY test guardian accounts.'},400);
   const {data:students,error:studentsError}=await admin.from('schoolpro_students').select('id,guardian_name').eq('school_id',schoolId).eq('status','active').eq('guardian_email',target);
   if(studentsError)throw studentsError;
   if(!students?.length)return respond({error:'No active HA ACADEMY student records use this test guardian email.'},404);
   const guardianName=String(students.find((row:any)=>row.guardian_name)?.guardian_name||'').trim();
   const nameParts=guardianName.split(/\\s+/).filter(Boolean),surname=nameParts.at(-1)||'';
   if(!surname)return respond({error:'The imported guardian surname is missing; correct the student contact record first.'},400);
   const {data:existing,error:existingError}=await admin.from('profiles').select('id,status').eq('email',target).maybeSingle();
   if(existingError)throw existingError;
   if(!existing?.id||existing.status!=='active')return respond({error:'The existing test guardian account was not found or is inactive. No new account was created.'},404);
   const {data:identity,error:identityError}=await admin.auth.admin.getUserById(existing.id);
   if(identityError||!identity.user)throw identityError||new Error('identity');
   const {data:rateAllowed,error:rateError}=await admin.rpc('schoolpro_take_login_attempt',{p_key:await hash('school-test-guardian-recovery:'+user.id),p_limit:3});
   if(rateError)throw rateError;
   if(!rateAllowed)return respond({error:'Test-account recovery is rate limited. Try again later.'},429);
   const joiningCode=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await hash(joiningCode);
   const {data:pending,error:pendingError}=await admin.from('schoolpro_access_invitations').select('id').eq('school_id',schoolId).eq('email',target).eq('role','parent').is('accepted_at',null).order('expires_at',{ascending:false}).limit(1);
   if(pendingError)throw pendingError;
   if(pending?.length){
    const {error:updateError}=await admin.from('schoolpro_access_invitations').update({student_ids:students.map((row:any)=>row.id),token_hash:tokenHash,expires_at:new Date(Date.now()+7*86400000).toISOString()}).eq('id',pending[0].id).is('accepted_at',null);
    if(updateError)throw updateError;
   }else{
    const {error:inviteError}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:target,role:'parent',student_ids:students.map((row:any)=>row.id),relationship:'guardian',token_hash:tokenHash,expires_at:new Date(Date.now()+7*86400000).toISOString(),created_by:user.id});
    if(inviteError)throw inviteError;
   }
   const {error:credentialError}=await admin.rpc('schoolpro_set_initial_credential',{p_user:existing.id,p_school:schoolId,p_surname:surname});
   if(credentialError)throw credentialError;
   const {error:acceptError}=await admin.rpc('schoolpro_accept_access_invitation',{p_user:existing.id,p_hash:tokenHash});
   if(acceptError)throw acceptError;
   const {error:passwordError}=await admin.auth.admin.updateUserById(existing.id,{password:surname,ban_duration:'none',app_metadata:{...(identity.user.app_metadata||{}),schoolpro_initial_login:true,schoolpro_test_account:true}});
   if(passwordError)throw passwordError;
   return respond({ok:true,email:target,children:students.length,initialPassword:'surname',surname,linked:true});
  }
  if(body.action==='list'){
   const {data,error}=await admin.from('schoolpro_access_invitations').select('id,email,role,position_title,expires_at,accepted_at').eq('school_id',schoolId).neq('role','parent').is('accepted_at',null).order('expires_at',{ascending:false}).limit(200);
   if(error)throw error;return respond({ok:true,invitations:data});
  }
  const {data:allowed,error:rateError}=await admin.rpc('schoolpro_take_login_attempt',{p_key:await hash('school-add:'+user.id),p_limit:60});if(rateError)throw rateError;if(!allowed)return respond({error:'Please wait 15 minutes before adding more accounts.'},429);
  if(body.action==='regenerate'){
   const code=crypto.randomUUID()+crypto.randomUUID();
   const {data,error}=await admin.from('schoolpro_access_invitations').update({token_hash:await hash(code),expires_at:new Date(Date.now()+7*86400000).toISOString()}).eq('id',String(body.invitationId||'')).eq('school_id',schoolId).is('accepted_at',null).select('email,role,position_title').maybeSingle();
   if(error)throw error;if(!data)return respond({error:'This invitation is no longer waiting for acceptance. Refresh the staff list.'},400);
   return respond({ok:true,schoolCode:school.code,joiningCode:code,email:data.email,role:data.position_title==='Principal'?'principal':data.role,positionTitle:data.position_title});
  }
  if(body.action==='bulk-provision-guardians'){
   const {data:students,error:studentError}=await admin.from('schoolpro_students').select('id,guardian_name,guardian_phone,guardian_email').eq('school_id',schoolId).eq('status','active').not('guardian_email','is',null);
   if(studentError)throw studentError;
   const groups=new Map<string,{email:string;name:string;phone:string;studentIds:string[]}>();
   for(const student of students||[]){
    const email=String(student.guardian_email||'').trim().toLowerCase();
    if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)continue;
    const group=groups.get(email)||{email,name:String(student.guardian_name||'').trim(),phone:String(student.guardian_phone||'').trim(),studentIds:[]};
    if(!group.name&&student.guardian_name)group.name=String(student.guardian_name).trim();
    if(!group.phone&&student.guardian_phone)group.phone=String(student.guardian_phone).trim();
    if(!group.studentIds.includes(student.id))group.studentIds.push(student.id);
    groups.set(email,group);
   }
   const results:{email:string;status:string;children:number;detail?:string}[]=[];
   for(const guardian of groups.values()){
    let createdUserId:string|null=null;
    try{
     const parts=guardian.name.split(/\s+/).filter(Boolean);
     const surname=parts.length?parts[parts.length-1]:'';
     if(!surname){results.push({email:guardian.email,status:'needs-attention',children:guardian.studentIds.length,detail:'Guardian surname is missing from the imported contact name.'});continue;}
     const {data:existing,error:profileError}=await admin.from('profiles').select('id,status,first_name,middle_name,last_name,phone').eq('email',guardian.email).maybeSingle();
     if(profileError)throw profileError;
     if(existing){
      if(existing.status!=='active'){results.push({email:guardian.email,status:'inactive-account',children:guardian.studentIds.length,detail:'The existing IHLink account is inactive. A school administrator must restore the account before linking children.'});continue;}
      const {data:links,error:linksError}=await admin.from('schoolpro_guardian_links').select('student_id,status').eq('school_id',schoolId).eq('guardian_user_id',existing.id).in('student_id',guardian.studentIds);
      if(linksError)throw linksError;
      const linkedIds=new Set((links||[]).map((link:any)=>link.student_id));
      const missing=guardian.studentIds.filter(id=>!linkedIds.has(id));
      if(!missing.length){results.push({email:guardian.email,status:'already-linked',children:guardian.studentIds.length});continue;}
      const {data:pending,error:pendingError}=await admin.from('schoolpro_access_invitations').select('id,student_ids').eq('school_id',schoolId).eq('email',guardian.email).eq('role','parent').is('accepted_at',null).gt('expires_at',new Date().toISOString()).order('expires_at',{ascending:false}).limit(1);
      if(pendingError)throw pendingError;
      if(pending?.length){
       const pendingIds=Array.isArray(pending[0].student_ids)?pending[0].student_ids:[];
       const mergedIds=Array.from(new Set([...pendingIds,...missing]));
       const {error:updatePendingError}=await admin.from('schoolpro_access_invitations').update({student_ids:mergedIds,expires_at:new Date(Date.now()+7*86400000).toISOString()}).eq('id',pending[0].id).is('accepted_at',null);
       if(updatePendingError)throw updatePendingError;
       results.push({email:guardian.email,status:'invitation-already-pending',children:mergedIds.length});
       continue;
      }
      const invitationCode=crypto.randomUUID()+crypto.randomUUID();
      const {error:inviteError}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:guardian.email,role:'parent',student_ids:missing,relationship:'guardian',token_hash:await hash(invitationCode),expires_at:new Date(Date.now()+7*86400000).toISOString(),created_by:user.id});
      if(inviteError)throw inviteError;
      results.push({email:guardian.email,status:'existing-account-pending',children:missing.length});
      continue;
     }
     const firstName=parts[0]||surname,middleName=parts.length>2?parts.slice(1,-1).join(' '):null;
     const {data:created,error:createError}=await admin.auth.admin.createUser({email:guardian.email,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,ban_duration:'876000h',app_metadata:{schoolpro_initial_login:true},user_metadata:{requested_service:'schoolpro',first_name:firstName,middle_name:middleName,last_name:surname}});
     if(createError||!created.user)throw createError||new Error('Guardian account could not be created.');
     createdUserId=created.user.id;
     const {error:updateProfileError}=await admin.from('profiles').update({first_name:firstName,middle_name:middleName,last_name:surname,phone:guardian.phone||null}).eq('id',createdUserId);
     if(updateProfileError)throw updateProfileError;
     const {error:credentialError}=await admin.rpc('schoolpro_set_initial_credential',{p_user:createdUserId,p_school:schoolId,p_surname:surname});
     if(credentialError)throw credentialError;
     const invitationCode=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await hash(invitationCode);
     const {error:inviteError}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:guardian.email,role:'parent',student_ids:guardian.studentIds,relationship:'guardian',token_hash:tokenHash,expires_at:new Date(Date.now()+7*86400000).toISOString(),created_by:user.id});
     if(inviteError)throw inviteError;
     results.push({email:guardian.email,status:'created-awaiting-first-login',children:guardian.studentIds.length});
    }catch(error){
     if(createdUserId)await admin.auth.admin.deleteUser(createdUserId);
     results.push({email:guardian.email,status:'failed',children:guardian.studentIds.length,detail:error instanceof Error?error.message:'Provisioning failed.'});
    }
   }
   return respond({ok:true,schoolCode:school.code,processed:results.length,results});
  }
  if(!schoolId||!/^\S+@\S+\.\S+$/.test(normalized)||normalized.length>254||!['teacher', 'class_teacher', 'head_teacher', 'vice_principal', 'administrator', 'principal', 'bursar', 'accountant', 'registrar', 'admissions_officer', 'exam_officer', 'librarian', 'counsellor', 'nurse', 'discipline_master', 'game_master', 'hostel_manager', 'transport_manager', 'inventory_officer', 'hr_officer', 'receptionist', 'it_admin', 'board_member', 'parent'].includes(role)||(role!=='parent'&&(!firstName||!middleName||!surname||[firstName,middleName,surname].some(x=>x.length>100))))return respond({error:'Enter first name, middle name, surname, valid email and school role.'},400);
  const studentIds=Array.from(new Set(Array.isArray(body.studentIds)?body.studentIds:body.studentId?[body.studentId]:[])) as string[];
  if(role==='parent'){
   if(guardianPhone.length>40)return respond({error:'Guardian phone must be 40 characters or fewer.'},400);
   if(!studentIds.length||studentIds.length>50||!['mother','father','guardian','sponsor'].includes(relationship))return respond({error:'Choose at least one enrolled child and a relationship.'},400);
   const {data:students,error}=await admin.from('schoolpro_students').select('id').in('id',studentIds).eq('school_id',schoolId).eq('status','active');if(error)throw error;
   if(students?.length!==studentIds.length)return respond({error:'Choose enrolled children from this school.'},400);
  }
  const {data:existing,error:ee}=await admin.from('profiles').select('id,last_name,phone').eq('email',normalized).maybeSingle();if(ee)throw ee;
  if(existing?.id===school.owner_id)return respond({error:'The proprietor already has school access.'},400);
  if(role==='parent'){
   // Do not provision an Auth user, confirm an email, or create a guardian link
   // on the school's behalf. The intended guardian must authenticate with this
   // exact email and accept the school invitation before any student access exists.
   const invitationCode=crypto.randomUUID()+crypto.randomUUID();
   const {error:invitationError}=await admin.from('schoolpro_access_invitations').insert({
    school_id:schoolId,email:normalized,role:'parent',student_ids:studentIds,
    relationship,token_hash:await hash(invitationCode),
    expires_at:new Date(Date.now()+7*86400000).toISOString(),created_by:user.id
   });
   if(invitationError)throw invitationError;
   return respond({ok:true,created:false,requiresAcceptance:true,guardianInvitation:true,
    email:normalized,role:'parent',schoolCode:school.code,expiresInDays:7});
  }
  const code=crypto.randomUUID()+crypto.randomUUID(),tokenHash=await hash(code);
  if(existing){
   const {data:initial,error:initialError}=await admin.from('schoolpro_initial_credentials').select('user_id').eq('user_id',existing.id).eq('school_id',schoolId).is('consumed_at',null).maybeSingle();if(initialError)throw initialError;
   if(initial){
    const {data:identity,error:identityError}=await admin.auth.admin.getUserById(existing.id);if(identityError)throw identityError;
    if(identity.user?.app_metadata.schoolpro_initial_login===true){
     const {data:renewed,error:renewError}=await admin.from('schoolpro_initial_credentials').update({expires_at:new Date(Date.now()+90*86400000).toISOString()}).eq('user_id',existing.id).eq('school_id',schoolId).is('consumed_at',null).select('user_id');if(renewError||renewed?.length!==1)throw renewError||new Error('renew');
     const {error:challengeError}=await admin.from('schoolpro_account_challenges').delete().eq('user_id',existing.id);if(challengeError)throw challengeError;
     const {error:invitationError}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:normalized,role:storedRole,position_title:positionTitle,student_ids:role==='parent'?studentIds:[],relationship,token_hash:tokenHash,created_by:user.id});if(invitationError)throw invitationError;
   if(role==='parent'&&guardianPhone&&!String(existing.phone||'').trim()){let phoneUpdate=admin.from('profiles').update({phone:guardianPhone}).eq('id',existing.id);phoneUpdate=existing.phone===null?phoneUpdate.is('phone',null):phoneUpdate.eq('phone',existing.phone);const {error:phoneError}=await phoneUpdate;if(phoneError)throw phoneError;}
     const {data:linked,error:linkError}=await admin.rpc('schoolpro_accept_access_invitation',{p_user:existing.id,p_hash:tokenHash});if(linkError||!linked)throw linkError||new Error('link');
     return respond({ok:true,schoolCode:school.code,created:true,email:normalized,role,initialPassword:'surname',surname:existing.last_name,expiresInDays:90});
    }
   }
   const {error}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:normalized,role:storedRole,position_title:positionTitle,student_ids:role==='parent'?studentIds:[],relationship,token_hash:tokenHash,created_by:user.id});if(error)throw error;
   if(role==='parent'&&guardianPhone&&!String(existing.phone||'').trim()){let phoneUpdate=admin.from('profiles').update({phone:guardianPhone}).eq('id',existing.id);phoneUpdate=existing.phone===null?phoneUpdate.is('phone',null):phoneUpdate.eq('phone',existing.phone);const {error:phoneError}=await phoneUpdate;if(phoneError)throw phoneError;}
   return respond({ok:true,schoolCode:school.code,created:false,requiresAcceptance:true,joiningCode:code,email:normalized,role});
  }
  // A random inaccessible Auth password and ban prevent surname sessions or OAuth bypass.
  const {data:created,error:ce}=await admin.auth.admin.createUser({email:normalized,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,ban_duration:'876000h',app_metadata:{schoolpro_initial_login:true},user_metadata:{requested_service:'schoolpro',first_name:firstName,middle_name:middleName,last_name:surname}});
  if(ce||!created.user)throw ce||new Error('create');
  const uid=created.user.id;
  try{
   const {error:profileError}=await admin.from('profiles').update({first_name:firstName,middle_name:middleName,last_name:surname,phone:role==='parent'?(guardianPhone||null):null}).eq('id',uid);if(profileError)throw profileError;
   const {error:credentialError}=await admin.rpc('schoolpro_set_initial_credential',{p_user:uid,p_school:schoolId,p_surname:surname});if(credentialError)throw credentialError;
   const {error:inviteError}=await admin.from('schoolpro_access_invitations').insert({school_id:schoolId,email:normalized,role:storedRole,position_title:positionTitle,student_ids:role==='parent'?studentIds:[],relationship,token_hash:tokenHash,created_by:user.id});if(inviteError)throw inviteError;
   const {data:linked,error:linkError}=await admin.rpc('schoolpro_accept_access_invitation',{p_user:uid,p_hash:tokenHash});if(linkError||!linked)throw linkError||new Error('link');
  }catch(error){await admin.auth.admin.deleteUser(uid);throw error;}
  return respond({ok:true,schoolCode:school.code,created:true,email:normalized,role,initialPassword:'surname',expiresInDays:90});
 }catch{return respond({error:'School access could not be created. Please check the details or contact support.'},400);}
});

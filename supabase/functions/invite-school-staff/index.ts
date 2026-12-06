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
  const [{data:school,error:se},{data:member,error:me},{data:profile,error:pe}]=await Promise.all([admin.from('schoolpro_schools').select('owner_id,code').eq('id',schoolId).maybeSingle(),admin.from('schoolpro_members').select('role,status').eq('school_id',schoolId).eq('user_id',user.id).maybeSingle(),admin.from('profiles').select('status,role').eq('id',user.id).maybeSingle()]);
  if(se||me||pe)throw new Error('lookup');
  if(!school||profile?.status!=='active'||(profile.role!=='super_admin'&&school.owner_id!==user.id&&!(member?.status==='active'&&['proprietor','administrator'].includes(member?.role||''))))return respond({error:'Only school leaders can add accounts to this school.'},403);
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
   const results:{email:string;status:string;account:string;children:number;linked:number;alreadyLinked:number;detail?:string}[]=[];
   let accountsCreated=0,accountsReused=0,childrenLinked=0,childrenAlreadyLinked=0;
   for(const guardian of groups.values()){
    let createdUserId:string|null=null;
    try{
     const parts=guardian.name.split(/\s+/).filter(Boolean),surname=parts.at(-1)||'';
     if(!surname){results.push({email:guardian.email,status:'needs-attention',account:'not-created',children:guardian.studentIds.length,linked:0,alreadyLinked:0,detail:'Guardian surname is missing from the imported contact name.'});continue;}
     const {data:existing,error:profileError}=await admin.from('profiles').select('id,status').ilike('email',guardian.email).maybeSingle();
     if(profileError)throw profileError;
     let guardianUserId:string,account:'created'|'reused';
     if(existing){
      if(existing.status!=='active'){results.push({email:guardian.email,status:'inactive-account',account:'reused',children:guardian.studentIds.length,linked:0,alreadyLinked:0,detail:'The existing IHLink account is inactive. Restore it before granting school access.'});continue;}
      const {data:identity,error:identityError}=await admin.auth.admin.getUserById(existing.id);
      if(identityError)throw identityError;
      if(!identity.user?.email_confirmed_at){results.push({email:guardian.email,status:'email-verification-required',account:'reused',children:guardian.studentIds.length,linked:0,alreadyLinked:0,detail:'The existing IHLink account email is not verified. Verify it before the school links children.'});continue;}
      guardianUserId=existing.id;account='reused';
     }else{
      const firstName=parts[0]||surname,middleName=parts.length>2?parts.slice(1,-1).join(' '):null;
      const {data:created,error:createError}=await admin.auth.admin.createUser({email:guardian.email,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,ban_duration:'876000h',app_metadata:{schoolpro_initial_login:true},user_metadata:{requested_service:'schoolpro',first_name:firstName,middle_name:middleName,last_name:surname}});
      if(createError||!created.user)throw createError||new Error('Guardian account could not be created.');
      createdUserId=created.user.id;guardianUserId=created.user.id;account='created';
      const {error:updateProfileError}=await admin.from('profiles').update({first_name:firstName,middle_name:middleName,last_name:surname,phone:guardian.phone||null}).eq('id',guardianUserId);
      if(updateProfileError)throw updateProfileError;
      // Surname is validated by the first-login challenge. The guardian must
      // choose a new password before activation; it is never stored as an Auth password.
      const {error:credentialError}=await admin.rpc('schoolpro_set_initial_credential',{p_user:guardianUserId,p_school:schoolId,p_surname:surname});
      if(credentialError)throw credentialError;
     }
     const {data:existingLinks,error:linksError}=await admin.from('schoolpro_guardian_links').select('student_id,status').eq('school_id',schoolId).eq('guardian_user_id',guardianUserId).in('student_id',guardian.studentIds);
     if(linksError)throw linksError;
     const linkByStudent=new Map((existingLinks||[]).map((link:any)=>[link.student_id,link.status]));
     const already=guardian.studentIds.filter(id=>linkByStudent.get(id)==='active').length;
     const suspended=guardian.studentIds.filter(id=>linkByStudent.get(id)==='suspended');
     const missing=guardian.studentIds.filter(id=>!linkByStudent.has(id));
     if(missing.length){
      const rows=missing.map(studentId=>({school_id:schoolId,student_id:studentId,guardian_user_id:guardianUserId,relationship:'guardian',status:'active',linked_by:user.id}));
      const {error:insertError}=await admin.from('schoolpro_guardian_links').upsert(rows,{onConflict:'student_id,guardian_user_id',ignoreDuplicates:true});
      if(insertError)throw insertError;
     }
     const {data:verifiedLinks,error:verifyError}=await admin.from('schoolpro_guardian_links').select('student_id,status').eq('school_id',schoolId).eq('guardian_user_id',guardianUserId).in('student_id',guardian.studentIds);
     if(verifyError)throw verifyError;
     const activeIds=new Set((verifiedLinks||[]).filter((link:any)=>link.status==='active').map((link:any)=>link.student_id));
     const newlyLinked=guardian.studentIds.filter(id=>!linkByStudent.has(id)&&activeIds.has(id)).length;
     const unresolved=guardian.studentIds.length-activeIds.size;
     let detail=suspended.length?String(suspended.length)+' suspended existing link(s) left unchanged.':unresolved?String(unresolved)+' child link(s) could not be confirmed.':undefined;
     if(!unresolved){
      const {error:closeError}=await admin.from('schoolpro_access_invitations').update({accepted_at:new Date().toISOString()}).eq('school_id',schoolId).eq('email',guardian.email).eq('role','parent').is('accepted_at',null);
      if(closeError)detail=(detail?detail+' ':'')+'Child links are active, but an older pending invitation could not be closed.';
     }
     if(account==='created')accountsCreated++;else accountsReused++;
     childrenLinked+=newlyLinked;childrenAlreadyLinked+=already;
     results.push({email:guardian.email,status:unresolved?'partial-conflict':(newlyLinked?'linked':'already-linked'),account,children:guardian.studentIds.length,linked:newlyLinked,alreadyLinked:already,detail});
    }catch(error){
     if(createdUserId)await admin.auth.admin.deleteUser(createdUserId);
     results.push({email:guardian.email,status:'failed',account:createdUserId?'creation-rolled-back':'reused-or-not-created',children:guardian.studentIds.length,linked:0,alreadyLinked:0,detail:error instanceof Error?error.message:'Guardian provisioning failed.'});
    }
   }
   return respond({ok:true,schoolCode:school.code,processed:results.length,accountsCreated,accountsReused,childrenLinked,childrenAlreadyLinked,results});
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

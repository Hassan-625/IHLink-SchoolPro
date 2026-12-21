import {useCallback,useEffect,useMemo,useState} from 'react';
import {AlertTriangle,HeartPulse,RefreshCw,Send,ShieldCheck,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,schoolSections,status} from './schoolShared';
import {SchoolStudentSelect} from '@/components/SchoolStudentSelect';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string;class_id?:string|null};
type Report={id:string;student_id:string;parent_user_id:string;reference_code:string;symptoms:string;started_on:string;severity:string;parent_notes:string|null;status:string;school_response:string|null;first_aid_record_id:string|null;created_at:string};
type FirstAidLink={id:string;student_id:string|null;incident_at:string;incident_type:string;severity:string;status:string};
type Profile={id:string;student_id:string;allergies:string|null;disabilities_or_support_needs:string|null;recurrent_illnesses:string|null;blood_group:string|null;emergency_notes:string|null;updated_at?:string};
const name=(s?:Child)=>s?[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' '):'Student';
const date=(v:string)=>new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
const staffRoles=['proprietor','administrator','vice_principal','head_teacher','nurse'];
const statusTone:Record<string,string>={submitted:'amber',under_review:'gray',school_contacted:'blue',resolved:'emerald',closed:'gray'};

export function SchoolProSicknessReports({staff=false}:{staff?:boolean}){
 const {user}=useAuth(),ctx=useSchoolProContext();
 const authorised=staff&&staffRoles.includes(ctx.role.toLowerCase().replaceAll(' ','_'));
 const [children,setChildren]=useState<Child[]>([]),[reports,setReports]=useState<Report[]>([]),[profiles,setProfiles]=useState<Profile[]>([]),[firstAidRecords,setFirstAidRecords]=useState<FirstAidLink[]>([]);
 const [visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const handleRosterChange=useCallback((ids:string[])=>setVisibleStudentIds(ids),[]);
 const [childId,setChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [symptoms,setSymptoms]=useState(''),[startedOn,setStartedOn]=useState(new Date().toISOString().slice(0,10)),[severity,setSeverity]=useState('moderate'),[parentNotes,setParentNotes]=useState('');
 const [selected,setSelected]=useState(''),[nextStatus,setNextStatus]=useState('under_review'),[response,setResponse]=useState(''),[selectedFirstAidId,setSelectedFirstAidId]=useState('');
 const [allergies,setAllergies]=useState(''),[disability,setDisability]=useState(''),[recurrent,setRecurrent]=useState(''),[bloodGroup,setBloodGroup]=useState(''),[emergency,setEmergency]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setLoading(false);return;}
  setLoading(true);setMessage('');
  if(staff){
   const [s,r,p,a]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
    supabase.from('schoolpro_parent_sickness_reports').select('id,student_id,parent_user_id,reference_code,symptoms,started_on,severity,parent_notes,status,school_response,first_aid_record_id,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(300),
    supabase.from('schoolpro_student_medical_profiles').select('id,student_id,allergies,disabilities_or_support_needs,recurrent_illnesses,blood_group,emergency_notes').eq('school_id',ctx.schoolId),
    authorised?supabase.from('schoolpro_first_aid_records').select('id,student_id,incident_at,incident_type,severity,status').eq('school_id',ctx.schoolId).eq('person_type','student').order('incident_at',{ascending:false}).limit(500):Promise.resolve({data:[],error:null})
   ]);
   if(s.error||r.error||p.error||a.error)setMessage(customerMessage(s.error?.message||r.error?.message||p.error?.message||a.error?.message||'Could not load health records.'));
   const roster=(s.data||[]) as Child[],list=(r.data||[]) as Report[],medical=(p.data||[]) as Profile[];
   setChildren(roster);setReports(list);setProfiles(medical);setFirstAidRecords((a.data||[]) as FirstAidLink[]);setChildId(current=>roster.some(x=>x.id===current)?current:roster[0]?.id||'');setSelected(current=>list.some(x=>x.id===current)?current:list[0]?.id||'');
  }else{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(links.error){setMessage(customerMessage(links.error.message));setLoading(false);return;}
   const ids=(links.data||[]).map(x=>x.student_id);
   if(!ids.length){setChildren([]);setReports([]);setLoading(false);return;}
   const [s,r]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
    supabase.from('schoolpro_parent_sickness_reports').select('id,student_id,parent_user_id,reference_code,symptoms,started_on,severity,parent_notes,status,school_response,created_at').eq('school_id',ctx.schoolId).eq('parent_user_id',user.id).order('created_at',{ascending:false})
   ]);
   if(s.error||r.error)setMessage(customerMessage(s.error?.message||r.error?.message||'Could not load sickness reports.'));
   const roster=(s.data||[]) as Child[],list=(r.data||[]) as Report[];setChildren(roster);setReports(list);setChildId(current=>ids.includes(current)?current:ids[0]||'');
  }
  setLoading(false);
 },[user?.id,ctx.schoolId,staff,authorised]);
 useEffect(()=>{void load();},[load]);
 const childMap=useMemo(()=>new Map(children.map(c=>[c.id,c])),[children]);
 const visibleChildren=useMemo(()=>staff&&studentFilterActive?children.filter(c=>visibleStudentIds.includes(c.id)):children,[staff,studentFilterActive,children,visibleStudentIds]);
 const visibleReports=useMemo(()=>staff&&studentFilterActive?reports.filter(r=>visibleStudentIds.includes(r.student_id)):reports,[staff,studentFilterActive,reports,visibleStudentIds]);
 const current=visibleReports.find(r=>r.id===selected);
 useEffect(()=>{if(!staff)return;if(studentFilterActive&&!visibleStudentIds.includes(childId))setChildId(visibleStudentIds[0]||'');},[staff,studentFilterActive,visibleStudentIds,childId,setChildId]);
 useEffect(()=>{if(!staff)return;if(selected&&!visibleReports.some(r=>r.id===selected))setSelected(visibleReports[0]?.id||'');else if(!selected&&visibleReports.length)setSelected(visibleReports[0].id);},[staff,selected,visibleReports]);
 const selectedProfile=profiles.find(p=>p.student_id===childId);
 useEffect(()=>{if(current){setNextStatus(current.status);setResponse(current.school_response||'');setSelectedFirstAidId(current.first_aid_record_id||'');}},[selected,current?.status,current?.school_response,current?.first_aid_record_id]);
 useEffect(()=>{setAllergies(selectedProfile?.allergies||'');setDisability(selectedProfile?.disabilities_or_support_needs||'');setRecurrent(selectedProfile?.recurrent_illnesses||'');setBloodGroup(selectedProfile?.blood_group||'');setEmergency(selectedProfile?.emergency_notes||'');},[childId,selectedProfile?.id,selectedProfile?.updated_at]);
 async function submit(){
  if(!supabase||!user||!ctx.schoolId||!childId||symptoms.trim().length<5||busy)return;
  setBusy(true);const {error}=await supabase.from('schoolpro_parent_sickness_reports').insert({school_id:ctx.schoolId,student_id:childId,parent_user_id:user.id,symptoms:symptoms.trim(),started_on:startedOn,severity,parent_notes:parentNotes.trim()||null});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setSymptoms('');setParentNotes('');setMessage('Sickness report sent to the school. The school clinic and authorised administrators can now review it.');await load();
 }
 async function review(){
  if(!supabase||!user||!current||busy)return;setBusy(true);
  const {data,error}=await supabase.rpc('schoolpro_review_parent_sickness_report',{p_report:current.id,p_status:nextStatus,p_response:response.trim()||null});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}if(!data){setMessage('The report was not updated. Check your clinic access.');return;}setMessage('Sickness report reviewed, parent response saved and audit history recorded.');await load();
 }
 async function saveFirstAidLink(){
  if(!supabase||!current||!authorised||busy)return;setBusy(true);
  const {data,error}=await supabase.rpc('schoolpro_link_parent_sickness_first_aid',{p_report:current.id,p_first_aid_record:selectedFirstAidId||null});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}if(!data){setMessage('The First Aid link was not saved. Check clinic permissions.');return;}
  setMessage(selectedFirstAidId?'Existing First Aid record linked to the sickness report.':'First Aid link removed from the sickness report.');await load();
 }
 async function saveProfile(){
  if(!supabase||!user||!childId||busy)return;setBusy(true);
  const payload={school_id:ctx.schoolId,student_id:childId,allergies:allergies.trim()||null,disabilities_or_support_needs:disability.trim()||null,recurrent_illnesses:recurrent.trim()||null,blood_group:bloodGroup.trim()||null,emergency_notes:emergency.trim()||null,updated_by:user.id,updated_at:new Date().toISOString()};
  const {error}=await supabase.from('schoolpro_student_medical_profiles').upsert(payload,{onConflict:'school_id,student_id'});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setMessage('Private student medical profile saved.');await load();
 }
 if(staff&&!authorised)return <ModulePage product="schoolpro" sections={schoolSections} title="Clinic & Sickness Reports" description="Restricted to authorised school administrators and clinic staff." userName={ctx.schoolName} userRole={ctx.role}><Card><p className="text-sm">Your role is not authorised to review sickness reports or private medical profiles.</p></Card></ModulePage>;
 const urgent=reports.filter(r=>r.severity==='urgent'&&['submitted','under_review'].includes(r.status)).length;
 return <ModulePage product="schoolpro" sections={staff?schoolSections:parentSections} title={staff?'Clinic & Sickness Reports':'Report a Child Sickness'} description={staff?'Review parent sickness alerts and maintain confidential student medical profiles.':'Send a sickness alert to the school and follow the school response for your linked child.'} userName={ctx.schoolName} userRole={staff?ctx.role:'Parent / Guardian'} metrics={staff?[{label:'Awaiting review',value:String(reports.filter(r=>['submitted','under_review'].includes(r.status)).length)},{label:'Urgent alerts',value:String(urgent)},{label:'Medical profiles',value:String(profiles.length)}]:[{label:'Linked children',value:String(children.length)},{label:'Reports submitted',value:String(reports.length)}]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4"/>} disabled={loading} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {loading?<Card><p className="text-sm text-muted">Loading health records…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:staff?<div className="space-y-4">
   {urgent>0&&<Card><div className="flex items-center gap-2 text-rose-700"><AlertTriangle className="h-5 w-5"/><b>{urgent} urgent sickness report(s) require attention</b></div><p className="mt-1 text-sm">These alerts are highlighted in the review queue below. Contact the parent or school clinic promptly.</p></Card>}
   <Card><div className="flex items-center gap-2"><HeartPulse className="h-5 w-5"/><h2 className="font-bold">Private student medical profile</h2></div><p className="mt-1 text-sm text-muted">Staff-only information for allergies, disabilities/support needs and recurrent illness. Do not publish this clinical profile to the parent portal.</p>
    <div className="mt-3"><p className="text-sm font-semibold">Filter student roster</p><SchoolStudentFilters schoolId={ctx.schoolId} students={children} onChange={handleRosterChange} onActiveChange={setStudentFilterActive}/></div><div className="mt-3"><p className="text-sm font-semibold">Student</p><SchoolStudentSelect schoolId={ctx.schoolId} students={visibleChildren} value={childId} onChange={setChildId} required/></div>
    <div className="mt-3 grid gap-3 md:grid-cols-2">{[['allergies',allergies,setAllergies],['disability/support needs',disability,setDisability],['recurrent illnesses',recurrent,setRecurrent],['blood group',bloodGroup,setBloodGroup]].map(([label,value,setter]:any)=><label key={label} className="text-sm font-semibold">{label}<textarea className="mt-1 w-full rounded-xl border p-3" rows={2} value={value} onChange={e=>setter(e.target.value)} maxLength={2000}/></label>)}<label className="text-sm font-semibold md:col-span-2">Emergency notes<textarea className="mt-1 w-full rounded-xl border p-3" rows={2} value={emergency} onChange={e=>setEmergency(e.target.value)} maxLength={2000}/></label></div>
    <Button className="mt-3" disabled={busy||!childId} onClick={()=>void saveProfile()}>Save private medical profile</Button>
   </Card>
   <Card><div className="flex items-center gap-2"><AlertTriangle className="h-5 w-5"/><h2 className="font-bold">Parent sickness alert queue</h2></div><div className="mt-3 space-y-2">{visibleReports.map(r=><button key={r.id} onClick={()=>setSelected(r.id)} className={'w-full rounded-xl border p-3 text-left '+(selected===r.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap justify-between gap-2"><b className="text-sm">{name(childMap.get(r.student_id))} · {r.reference_code}</b>{status(r.severity.toUpperCase(),r.severity==='urgent'?'rose':r.severity==='mild'?'emerald':'amber')}</div><p className="mt-1 text-sm">{r.symptoms}</p><p className="mt-1 text-xs text-muted">{date(r.created_at)} · {r.status.replaceAll('_',' ')}</p></button>)}{!visibleReports.length&&<p className="py-4 text-sm text-muted">{studentFilterActive?'No parent sickness reports match the selected section, class and arm.':'No parent sickness reports received.'}</p>}</div>
    {current&&<div className="mt-4 border-t pt-4"><b>{current.reference_code} · {name(childMap.get(current.student_id))}</b><p className="mt-2 whitespace-pre-wrap text-sm">{current.symptoms}</p>{current.parent_notes&&<p className="mt-2 text-sm">Parent notes: {current.parent_notes}</p>}<p className="mt-1 text-xs text-muted">Symptoms began: {current.started_on} · Severity: {current.severity}</p>{authorised&&<div className="mt-3 rounded-xl border p-3"><p className="text-sm font-semibold">First Aid Register link</p><select className="mt-1 w-full rounded-xl border p-3 text-sm" value={selectedFirstAidId} onChange={e=>setSelectedFirstAidId(e.target.value)}><option value="">No First Aid record linked</option>{selectedFirstAidId&&!firstAidRecords.some(r=>r.id===selectedFirstAidId)&&<option value={selectedFirstAidId}>Existing linked record</option>}{firstAidRecords.filter(r=>r.student_id===current.student_id).map(r=><option key={r.id} value={r.id}>{date(r.incident_at)} · {r.incident_type.replaceAll("_"," ")} · {r.severity} · {r.status.replaceAll("_"," ")}</option>)}</select><p className="mt-1 text-xs text-muted">Link an existing First Aid entry for this same student. Clinical notes remain in the First Aid Register and are not shown to parents.</p><Button className="mt-2" size="sm" variant="secondary" disabled={busy||selectedFirstAidId===(current.first_aid_record_id||"")} onClick={()=>void saveFirstAidLink()}>Save First Aid link</Button></div>}<label className="mt-3 block text-sm font-semibold">Review status<select className="mt-1 w-full rounded-xl border p-3" value={nextStatus} onChange={e=>setNextStatus(e.target.value)}>{['under_review','school_contacted','resolved','closed'].map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label><label className="mt-3 block text-sm font-semibold">Response to parent<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} value={response} onChange={e=>setResponse(e.target.value)} maxLength={2000} placeholder="Record the school action and guidance for the parent."/></label><Button className="mt-3" disabled={busy} onClick={()=>void review()}>Save review and send parent response</Button></div>}
   </Card>
  </div>:<div className="space-y-4">
   <Card><div className="flex items-center gap-2"><AlertTriangle className="h-5 w-5"/><h2 className="font-bold">Send a sickness alert</h2></div><p className="mt-1 text-sm text-muted">This report goes to authorised school clinic and administration staff for review. For a medical emergency, contact emergency services and the school directly; do not rely on this form alone.</p>
    <div className="mt-3 grid gap-3 md:grid-cols-2"><label className="text-sm font-semibold">Child<select className="mt-1 w-full rounded-xl border p-3" value={childId} onChange={e=>setChildId(e.target.value)}>{children.map(c=><option key={c.id} value={c.id}>{name(c)} · {c.class_name}</option>)}</select></label><label className="text-sm font-semibold">Symptoms began<input type="date" className="mt-1 w-full rounded-xl border p-3" value={startedOn} onChange={e=>setStartedOn(e.target.value)}/></label><label className="text-sm font-semibold">Severity<select className="mt-1 w-full rounded-xl border p-3" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="mild">Mild</option><option value="moderate">Moderate</option><option value="urgent">Urgent — contact school immediately</option></select></label><label className="text-sm font-semibold md:col-span-2">Symptoms<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={3000} value={symptoms} onChange={e=>setSymptoms(e.target.value)} placeholder="Describe the symptoms observed."/></label><label className="text-sm font-semibold md:col-span-2">Additional information<textarea className="mt-1 w-full rounded-xl border p-3" rows={2} maxLength={2000} value={parentNotes} onChange={e=>setParentNotes(e.target.value)} placeholder="Medication already given, known triggers, or other relevant context."/></label></div>
    <Button className="mt-3" disabled={busy||!childId||symptoms.trim().length<5} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void submit()}>{busy?'Sending…':'Send sickness report'}</Button>
   </Card>
   <Card><h2 className="font-bold">My sickness reports</h2><div className="mt-3 space-y-2">{reports.filter(r=>!childId||r.student_id===childId).map(r=><div key={r.id} className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2"><b className="text-sm">{r.reference_code} · {name(childMap.get(r.student_id))}</b>{status(r.status.replaceAll('_',' '),statusTone[r.status]||'gray')}</div><p className="mt-2 whitespace-pre-wrap text-sm">{r.symptoms}</p><p className="mt-1 text-xs text-muted">{date(r.created_at)} · {r.severity}</p>{r.school_response&&<p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm"><b>School response:</b> {r.school_response}</p>}</div>)}{!reports.length&&<p className="py-4 text-sm text-muted">No sickness reports submitted yet.</p>}</div></Card>
  </div>}
 </ModulePage>;
}

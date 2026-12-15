import {useCallback,useEffect,useMemo,useState} from 'react';
import {RefreshCw,ClipboardList,CheckCircle2} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolSections} from './schoolShared';
import {SchoolStudentSelect} from '@/components/SchoolStudentSelect';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Member={id:string;user_id:string;role:string;status:string;employment_status:string;profile:{first_name:string|null;last_name:string|null;email:string}|null};
type Student={id:string;first_name:string;last_name:string;admission_number:string|null;class_name:string|null;class_id?:string|null;status:string};
type FirstAid={id:string;school_id:string;person_type:'student'|'staff';student_id:string|null;member_id:string|null;incident_at:string;incident_type:string;severity:string;location:string|null;symptoms_or_injury:string;first_aid_given:string;supplies_used:string|null;outcome:string;referral_details:string|null;attended_by:string|null;guardian_contacted:boolean;guardian_contact_note:string|null;follow_up_required:boolean;follow_up_at:string|null;follow_up_note:string|null;status:string;recorded_by:string;closure_note:string|null;created_at:string};
type Event={id:string;first_aid_record_id:string;event_type:string;actor_id:string|null;created_at:string};
const input='mt-1 w-full min-w-0 rounded-xl border bg-white p-3 text-sm';
const roleKey=(v:string)=>v.trim().toLowerCase().replaceAll(' ','_');
const pretty=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
function localDateTime(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
const blank=()=>({personType:'student' as 'student'|'staff',studentId:'',memberId:'',incidentAt:localDateTime(),incidentType:'injury',severity:'moderate',location:'',symptoms:'',treatment:'',supplies:'',outcome:'returned_to_class',referral:'',attendedBy:'',guardianContacted:false,guardianNote:'',followUpRequired:false,followUpAt:'',followUpNote:''});
export function SchoolProFirstAidRegister(){
 const ctx=useSchoolProContext(),{user}=useAuth();const role=roleKey(ctx.role);
 const canManage=['proprietor','administrator','vice_principal','head_teacher','nurse'].includes(role);
 const canReport=canManage||['teacher','class_teacher'].includes(role);
 const [members,setMembers]=useState<Member[]>([]),[students,setStudents]=useState<Student[]>([]),[records,setRecords]=useState<FirstAid[]>([]),[events,setEvents]=useState<Event[]>([]),[visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const [form,setForm]=useState(blank()),[followups,setFollowups]=useState<Record<string,{note:string;date:string;status:string}>>({}),[closures,setClosures]=useState<Record<string,string>>({});
 const [statusFilter,setStatusFilter]=useState('all'),[personFilter,setPersonFilter]=useState('all'),[severityFilter,setSeverityFilter]=useState('all'),[search,setSearch]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const memberName=(id:string|null)=>{const m=members.find(x=>x.id===id);return m?[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||pretty(m.role):'—';};
 const studentName=(id:string|null)=>{const s=students.find(x=>x.id===id);return s?[s.first_name,s.last_name].filter(Boolean).join(' ')||s.admission_number||'Student':'—';};
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId){setLoading(false);return;}
  setLoading(true);setError('');
  const [memberResult,studentResult,recordResult,eventResult]=await Promise.all([
   supabase.from('schoolpro_members').select('id,user_id,role,status,employment_status,profile:profiles!schoolpro_members_user_id_fkey(first_name,last_name,email)').eq('school_id',ctx.schoolId).eq('status','active').eq('employment_status','active').order('created_at'),
   supabase.from('schoolpro_students').select('id,first_name,last_name,admission_number,class_name,class_id,status').eq('school_id',ctx.schoolId).order('first_name'),
   supabase.from('schoolpro_first_aid_records').select('*').eq('school_id',ctx.schoolId).order('incident_at',{ascending:false}).limit(500),
   supabase.from('schoolpro_first_aid_record_events').select('id,first_aid_record_id,event_type,actor_id,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(1000)
  ]);
  const issue=memberResult.error||studentResult.error||recordResult.error||eventResult.error;
  if(issue){setError(customerMessage(issue.message));setMembers([]);setStudents([]);setRecords([]);setEvents([]);setLoading(false);return;}
  setMembers((memberResult.data||[]) as unknown as Member[]);setStudents((studentResult.data||[]) as Student[]);
  setRecords((recordResult.data||[]) as FirstAid[]);setEvents((eventResult.data||[]) as Event[]);
  if(!form.attendedBy&&user?.id){const own=(memberResult.data||[]).find((m:any)=>m.user_id===user.id);if(own)setForm(x=>({...x,attendedBy:own.id}));}
  setLoading(false);
 },[ctx.schoolId,user?.id,form.attendedBy]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(form.personType==='student'&&form.studentId&&studentFilterActive&&!visibleStudentIds.includes(form.studentId))setForm(x=>({...x,studentId:''}))},[form.personType,form.studentId,studentFilterActive,visibleStudentIds]);
 const visible=useMemo(()=>{const q=search.trim().toLowerCase();return records.filter(r=>(r.person_type!=='student'||!studentFilterActive||visibleStudentIds.includes(r.student_id||''))&&(statusFilter==='all'||r.status===statusFilter)&&(personFilter==='all'||r.person_type===personFilter)&&(severityFilter==='all'||r.severity===severityFilter)&&(!q||[r.person_type==='student'?studentName(r.student_id):memberName(r.member_id),r.symptoms_or_injury,r.first_aid_given,r.location,r.incident_type,r.outcome,memberName(r.attended_by)].join(' ').toLowerCase().includes(q)));},[records,statusFilter,personFilter,severityFilter,search,members,students,visibleStudentIds,studentFilterActive]);
 const openCount=records.filter(r=>r.status!=='closed').length;
 const followUpCount=records.filter(r=>r.status==='follow_up'||r.follow_up_required&&r.status!=='closed').length;
 const referredCount=records.filter(r=>r.status==='referred').length;
 async function createRecord(){
  if(!supabase||!ctx.schoolId||busy)return;
  if((form.personType==='student'&&!form.studentId)||(form.personType==='staff'&&!form.memberId)||!form.attendedBy||!form.incidentAt||form.symptoms.trim().length<5||form.treatment.trim().length<3){setError('Choose the person, responsible first aider, incident date, incident details and treatment provided.');return;}
  if(form.personType==='student'&&form.guardianContacted&&form.guardianNote.trim().length<3){setError('Add a note about the guardian contact.');return;}
  if(form.followUpRequired&&!form.followUpAt){setError('Choose the follow-up date.');return;}
  setBusy(true);setError('');setMessage('');
  const {data,error:issue}=await supabase.rpc('schoolpro_create_first_aid_record',{p_school:ctx.schoolId,p_person_type:form.personType,p_student:form.personType==='student'?form.studentId:null,p_member:form.personType==='staff'?form.memberId:null,p_incident_at:new Date(form.incidentAt).toISOString(),p_incident_type:form.incidentType,p_severity:form.severity,p_location:form.location,p_symptoms:form.symptoms,p_first_aid:form.treatment,p_supplies:form.supplies,p_outcome:form.outcome,p_referral:form.referral,p_attended_by:form.attendedBy,p_guardian_contacted:form.personType==='student'&&form.guardianContacted,p_guardian_note:form.guardianNote,p_follow_up_required:form.followUpRequired,p_follow_up_at:form.followUpAt||null,p_follow_up_note:form.followUpNote});
  setBusy(false);if(issue){setError(customerMessage(issue.message));return;}
  setMessage('First aid incident recorded. Its treatment and follow-up history are retained in the register.');setForm(blank());await load();
 }
 async function updateFollowUp(row:FirstAid){
  if(!supabase||busy)return;const f=followups[row.id]||{note:row.follow_up_note||'',date:row.follow_up_at||'',status:row.status};
  if(f.note.trim().length<3){setError('Enter a follow-up note before saving.');return;}
  setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_update_first_aid_follow_up',{p_record:row.id,p_follow_up_required:Boolean(f.date),p_follow_up_at:f.date||null,p_follow_up_note:f.note,p_status:f.status});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('First aid follow-up updated and added to the history.');await load();
 }
 async function closeRecord(row:FirstAid){
  if(!supabase||busy)return;const note=closures[row.id]||'';if(note.trim().length<5){setError('Enter a closure note of at least five characters.');return;}
  setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_close_first_aid_record',{p_record:row.id,p_note:note});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('First aid record closed and history retained.');setClosures(x=>({...x,[row.id]:''}));await load();
 }
 return <ModulePage product="schoolpro" sections={schoolSections} title="First Aid Register" description="Record first aid incidents involving students or staff, the treatment provided, responsible personnel, referrals and follow-up history." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Total incidents',value:String(records.length)},{label:'Open follow-ups',value:String(followUpCount)},{label:'Referrals',value:String(referredCount)},{label:'Open records',value:String(openCount)}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh register</Button></div>
  {canReport&&<Card><div className="flex items-center gap-2"><ClipboardList className="h-5 w-5"/><h2 className="text-lg font-bold">Record first aid incident</h2></div><p className="mt-1 text-xs text-muted">Clinical details are visible only to authorised clinic staff, school leadership, the recording staff member and the assigned first aider.</p>
   <div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="text-sm font-semibold">Person type<select className={input} value={form.personType} onChange={e=>setForm(x=>({...x,personType:e.target.value as 'student'|'staff',studentId:'',memberId:'',guardianContacted:false,guardianNote:''}))}><option value="student">Student</option><option value="staff">Staff member</option></select></label>
    {form.personType==='student'?<div><p className="text-sm font-semibold">Student</p><SchoolStudentSelect schoolId={ctx.schoolId} students={students.filter(s=>!studentFilterActive||visibleStudentIds.includes(s.id))} value={form.studentId} onChange={id=>setForm(x=>({...x,studentId:id}))} required/></div>:<label className="text-sm font-semibold">Staff member<select className={input} value={form.memberId} onChange={e=>setForm(x=>({...x,memberId:e.target.value}))}><option value="">Select staff member</option>{members.map(m=><option key={m.id} value={m.id}>{[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||m.role}</option>)}</select></label>}
    <label className="text-sm font-semibold">Incident date and time<input type="datetime-local" className={input} value={form.incidentAt} onChange={e=>setForm(x=>({...x,incidentAt:e.target.value}))}/></label>
    <label className="text-sm font-semibold">Incident type<select className={input} value={form.incidentType} onChange={e=>setForm(x=>({...x,incidentType:e.target.value}))}>{['injury','illness','allergic_reaction','burn','cut','fall','breathing_difficulty','other'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label>
    <label className="text-sm font-semibold">Severity<select className={input} value={form.severity} onChange={e=>setForm(x=>({...x,severity:e.target.value}))}>{['mild','moderate','urgent','emergency'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label>
    <label className="text-sm font-semibold">Location<input className={input} value={form.location} onChange={e=>setForm(x=>({...x,location:e.target.value}))} placeholder="Classroom, playground, lab…"/></label>
    <label className="text-sm font-semibold sm:col-span-2">Symptoms / injury description<textarea rows={3} className={input} value={form.symptoms} onChange={e=>setForm(x=>({...x,symptoms:e.target.value}))} placeholder="Describe what happened and the observed condition."/></label>
    <label className="text-sm font-semibold sm:col-span-2">First aid administered<textarea rows={3} className={input} value={form.treatment} onChange={e=>setForm(x=>({...x,treatment:e.target.value}))} placeholder="Record the first aid treatment and care provided."/></label>
    <label className="text-sm font-semibold">Supplies / materials used<input className={input} value={form.supplies} onChange={e=>setForm(x=>({...x,supplies:e.target.value}))} placeholder="Bandage, dressing, ice pack…"/></label>
    <label className="text-sm font-semibold">Outcome<select className={input} value={form.outcome} onChange={e=>setForm(x=>({...x,outcome:e.target.value}))}>{[['returned_to_class','Returned to class'],['sent_home','Sent home'],['referred_to_clinic','Referred to clinic'],['emergency_referral','Emergency referral'],['monitoring','Monitoring'],['other','Other']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label className="text-sm font-semibold">Responsible first aider<select className={input} value={form.attendedBy} onChange={e=>setForm(x=>({...x,attendedBy:e.target.value}))}><option value="">Select responsible personnel</option>{members.map(m=><option key={m.id} value={m.id}>{[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||m.role} · {pretty(m.role)}</option>)}</select></label>
    <label className="text-sm font-semibold">Referral details<textarea rows={2} className={input} value={form.referral} onChange={e=>setForm(x=>({...x,referral:e.target.value}))} placeholder="Clinic, hospital or emergency referral details."/></label>
    {form.personType==='student'&&<div className="rounded-xl border p-3 sm:col-span-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.guardianContacted} onChange={e=>setForm(x=>({...x,guardianContacted:e.target.checked}))}/> Guardian contacted</label>{form.guardianContacted&&<textarea rows={2} className={input} value={form.guardianNote} onChange={e=>setForm(x=>({...x,guardianNote:e.target.value}))} placeholder="Who was contacted, when and what was communicated?"/>}</div>}
    <div className="rounded-xl border p-3 sm:col-span-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.followUpRequired} onChange={e=>setForm(x=>({...x,followUpRequired:e.target.checked}))}/> Follow-up required</label>{form.followUpRequired&&<div className="mt-2 grid gap-2 sm:grid-cols-2"><label className="text-sm">Follow-up date<input type="date" className={input} value={form.followUpAt} onChange={e=>setForm(x=>({...x,followUpAt:e.target.value}))}/></label><label className="text-sm">Follow-up note<textarea rows={2} className={input} value={form.followUpNote} onChange={e=>setForm(x=>({...x,followUpNote:e.target.value}))}/></label></div>}</div>
   </div><Button className="mt-4" disabled={busy||loading} onClick={()=>void createRecord()}>{busy?'Saving…':'Save first aid record'}</Button>
  </Card>}
  <Card><div className="flex items-center gap-2"><ClipboardList className="h-5 w-5"/><h2 className="font-bold">First aid history</h2></div><div className="my-3"><SchoolStudentFilters schoolId={ctx.schoolId||''} students={students} onChange={setVisibleStudentIds} onActiveChange={setStudentFilterActive}/></div><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   <label className="text-sm font-semibold">Search<input className={input} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Person, incident, treatment…"/></label>
   <label className="text-sm font-semibold">Person type<select className={input} value={personFilter} onChange={e=>setPersonFilter(e.target.value)}><option value="all">All</option><option value="student">Students</option><option value="staff">Staff</option></select></label>
   <label className="text-sm font-semibold">Severity<select className={input} value={severityFilter} onChange={e=>setSeverityFilter(e.target.value)}><option value="all">All</option>{['mild','moderate','urgent','emergency'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label>
   <label className="text-sm font-semibold">Status<select className={input} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All</option>{['treated','referred','follow_up','closed'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label>
  </div>
  {loading?<p className="mt-4 text-sm">Loading first aid history…</p>:!visible.length?<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-muted">No first aid incidents match this register view.</p>:<div className="mt-4 space-y-3">{visible.map(row=><article key={row.id} className="rounded-xl border p-3 sm:p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{row.person_type==='student'?studentName(row.student_id):memberName(row.member_id)} <span className="text-xs font-normal text-muted">· {pretty(row.person_type)}</span></h3><p className="mt-1 text-xs text-muted">{new Date(row.incident_at).toLocaleString()} · {pretty(row.incident_type)} · {row.location||'Location not recorded'}</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{pretty(row.severity)}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{pretty(row.status)}</span></div></div><p className="mt-3 text-sm"><b>Incident:</b> {row.symptoms_or_injury}</p><p className="mt-2 text-sm"><b>First aid given:</b> {row.first_aid_given}</p><p className="mt-2 text-xs text-muted">Attended by {memberName(row.attended_by)} · Outcome: {pretty(row.outcome)} · Recorded by {members.find(m=>m.user_id===row.recorded_by)?memberName(members.find(m=>m.user_id===row.recorded_by)!.id):'Authorised staff'}</p>{row.guardian_contacted&&<p className="mt-2 text-sm">Guardian contacted: {row.guardian_contact_note||'Yes'}</p>}{row.referral_details&&<p className="mt-2 text-sm">Referral: {row.referral_details}</p>}{row.follow_up_note&&<p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm">Follow-up: {row.follow_up_note}{row.follow_up_at?' · '+row.follow_up_at:''}</p>}{row.closure_note&&<p className="mt-2 text-sm">Closure: {row.closure_note}</p>}
   <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">Record history ({events.filter(e=>e.first_aid_record_id===row.id).length})</summary><div className="mt-2 space-y-1">{events.filter(e=>e.first_aid_record_id===row.id).map(e=><p key={e.id} className="text-xs text-muted">{new Date(e.created_at).toLocaleString()} · {pretty(e.event_type)}</p>)}</div></details>
   {canManage&&row.status!=='closed'&&<div className="mt-3 grid gap-2 border-t pt-3 sm:grid-cols-2"><div><label className="text-sm font-semibold">Update follow-up note<textarea rows={2} className={input} value={followups[row.id]?.note??row.follow_up_note??''} onChange={e=>setFollowups(x=>({...x,[row.id]:{note:e.target.value,date:x[row.id]?.date??row.follow_up_at??'',status:x[row.id]?.status??row.status}}))}/></label><div className="mt-2 grid grid-cols-2 gap-2"><label className="text-xs">Follow-up date<input type="date" className={input} value={followups[row.id]?.date??row.follow_up_at??''} onChange={e=>setFollowups(x=>({...x,[row.id]:{note:x[row.id]?.note??row.follow_up_note??'',date:e.target.value,status:x[row.id]?.status??row.status}}))}/></label><label className="text-xs">Status<select className={input} value={followups[row.id]?.status??row.status} onChange={e=>setFollowups(x=>({...x,[row.id]:{note:x[row.id]?.note??row.follow_up_note??'',date:x[row.id]?.date??row.follow_up_at??'',status:e.target.value}}))}>{['treated','referred','follow_up'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label></div><Button size="sm" className="mt-2" variant="secondary" disabled={busy} onClick={()=>void updateFollowUp(row)}>Save follow-up</Button></div><div><label className="text-sm font-semibold">Closure note<textarea rows={2} className={input} value={closures[row.id]||''} onChange={e=>setClosures(x=>({...x,[row.id]:e.target.value}))}/></label><Button size="sm" className="mt-2" disabled={busy||(closures[row.id]||'').trim().length<5} onClick={()=>void closeRecord(row)} leftIcon={<CheckCircle2 className="h-4 w-4"/>}>Close record</Button></div></div>}
  </article>)}</div>}
  </Card>
  <p className="text-xs text-muted">This is a first aid incident register, not a diagnosis or replacement for emergency medical services. Emergency referrals should follow the school’s emergency response procedure.</p>
 </ModulePage>;
}

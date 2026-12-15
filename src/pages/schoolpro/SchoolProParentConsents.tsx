import {useCallback,useEffect,useMemo,useState} from 'react';
import {CheckCircle2,ClipboardCheck,RefreshCw,Send,Users} from 'lucide-react';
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

type Student={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string;class_id?:string|null};
type Request={id:string;school_id:string;student_id:string;title:string;category:string;description:string;response_due_at:string|null;status:'open'|'closed';created_at:string};
type Response={id:string;request_id:string;student_id:string;guardian_user_id:string;decision:'consented'|'declined';note:string|null;responded_at:string};
const fullName=(s?:Student)=>s?[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' '):'Student';
const stamp=(v?:string|null)=>v?new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'}):'No deadline';
const label=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const categories=[['trip','Trip / excursion'],['medical','Medical treatment / care'],['media','Photography / media'],['activity','School activity'],['general','General permission']];
export function SchoolProParentConsents({staff=false}:{staff?:boolean}){
 const {user}=useAuth(),ctx=useSchoolProContext();
 const [students,setStudents]=useState<Student[]>([]),[requests,setRequests]=useState<Request[]>([]),[responses,setResponses]=useState<Response[]>([]),[visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const [selected,setSelected]=useState('');
 const [selectedChildId,setSelectedChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [studentId,setStudentId]=useState(''),[title,setTitle]=useState(''),[category,setCategory]=useState('trip'),[description,setDescription]=useState(''),[due,setDue]=useState('');
 const [decision,setDecision]=useState<'consented'|'declined'>('consented'),[note,setNote]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setLoading(false);return;}
  setLoading(true);setMessage('');
  if(staff){
   const [s,r,p]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
    supabase.from('schoolpro_parent_consent_requests').select('id,school_id,student_id,title,category,description,response_due_at,status,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(300),
    supabase.from('schoolpro_parent_consent_responses').select('id,request_id,student_id,guardian_user_id,decision,note,responded_at').eq('school_id',ctx.schoolId).order('responded_at',{ascending:false}).limit(1000)
   ]);
   const error=s.error||r.error||p.error;if(error)setMessage(customerMessage(error.message));
   setStudents((s.data||[]) as Student[]);const rs=(r.data||[]) as Request[];setRequests(rs);setResponses((p.data||[]) as Response[]);
   setStudentId(current=>(s.data||[]).some(x=>x.id===current)?current:(s.data||[])[0]?.id||'');
   setSelected(current=>rs.some(x=>x.id===current)?current:rs[0]?.id||'');
  }else{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(links.error){setMessage(customerMessage(links.error.message));setLoading(false);return;}
   const ids=[...new Set((links.data||[]).map(x=>x.student_id))];
   setSelectedChildId(current=>ids.includes(current)?current:'');
   if(!ids.length){setStudents([]);setRequests([]);setResponses([]);setLoading(false);return;}
   const [s,r,p]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
    supabase.from('schoolpro_parent_consent_requests').select('id,school_id,student_id,title,category,description,response_due_at,status,created_at').eq('school_id',ctx.schoolId).in('student_id',ids).order('created_at',{ascending:false}),
    supabase.from('schoolpro_parent_consent_responses').select('id,request_id,student_id,guardian_user_id,decision,note,responded_at').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id)
   ]);
   const error=s.error||r.error||p.error;if(error)setMessage(customerMessage(error.message));
   setStudents((s.data||[]) as Student[]);setRequests((r.data||[]) as Request[]);setResponses((p.data||[]) as Response[]);
   setSelected(current=>(r.data||[]).some(x=>x.id===current)?current:(r.data||[])[0]?.id||'');
  }
  setLoading(false);
 },[user?.id,ctx.schoolId,staff]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(studentId&&studentFilterActive&&!visibleStudentIds.includes(studentId))setStudentId('')},[studentId,studentFilterActive,visibleStudentIds]);
 const studentMap=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const visibleRequests=staff?requests.filter(x=>!studentFilterActive||visibleStudentIds.includes(x.student_id)):requests.filter(x=>!selectedChildId||x.student_id===selectedChildId);
 const current=visibleRequests.find(x=>x.id===selected);
 const ownResponse=(id:string)=>responses.find(x=>x.request_id===id&&x.guardian_user_id===user?.id);
 useEffect(()=>{const existing=ownResponse(selected);setDecision(existing?.decision||'consented');setNote(existing?.note||'');},[selected,responses,user?.id]);
 const responseStats=(id:string)=>responses.filter(x=>x.request_id===id);
 async function createRequest(){
  if(!supabase||!user||!ctx.schoolId||!studentId||title.trim().length<4||description.trim().length<10||busy)return;
  setBusy(true);
  const {error}=await supabase.from('schoolpro_parent_consent_requests').insert({school_id:ctx.schoolId,student_id:studentId,title:title.trim(),category,description:description.trim(),response_due_at:due?new Date(due).toISOString():null,created_by:user.id,status:'open'});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}
  setTitle('');setDescription('');setDue('');setMessage('Consent request issued to the linked parent or guardian.');await load();
 }
 async function submitResponse(){
  if(!supabase||!user||!ctx.schoolId||!current||busy)return;
  setBusy(true);
  const existing=await supabase.from('schoolpro_parent_consent_responses').select('id').eq('request_id',current.id).eq('guardian_user_id',user.id).maybeSingle();
  if(existing.error){setBusy(false);setMessage(customerMessage(existing.error.message));return;}
  const payload={decision,note:note.trim()||null,responded_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  const result=existing.data
   ? await supabase.from('schoolpro_parent_consent_responses').update(payload).eq('id',existing.data.id).select('id').maybeSingle()
   : await supabase.from('schoolpro_parent_consent_responses').insert({school_id:ctx.schoolId,request_id:current.id,student_id:current.student_id,guardian_user_id:user.id,...payload}).select('id').maybeSingle();
  setBusy(false);if(result.error){setMessage(customerMessage(result.error.message));return;}
  setMessage('Your consent decision has been recorded.');await load();
 }
 async function setRequestStatus(row:Request,next:'open'|'closed'){
  if(!supabase||busy)return;setBusy(true);
  const {error}=await supabase.from('schoolpro_parent_consent_requests').update({status:next,updated_at:new Date().toISOString()}).eq('id',row.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setMessage(next==='closed'?'Consent request closed.':'Consent request reopened.');await load();
 }
 return <ModulePage product="schoolpro" sections={staff?schoolSections:parentSections} title={staff?'Parent Consent Management':'Consent & Permission Forms'} description={staff?'Issue school permission requests and review parent decisions for each student.':'Review school permission requests for your linked children and record your consent or decline.'} userName={ctx.schoolName} userRole={staff?ctx.role:'Parent / Guardian'} metrics={[{label:staff?'Open requests':'Awaiting your response',value:String(staff?visibleRequests.filter(x=>x.status==='open').length:visibleRequests.filter(x=>!ownResponse(x.id)).length)},{label:staff?'Recorded decisions':'Decisions recorded',value:String(staff?responses.length:responses.length)},{label:'Linked children',value:String(students.length)}]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {!staff&&students.length>0&&<div className="flex justify-end"><label className="text-sm font-semibold">Filter by child<select aria-label="Filter consent requests by child" className="ml-2 rounded-xl border p-2" value={selectedChildId} onChange={e=>setSelectedChildId(e.target.value)}><option value="">All linked children</option>{students.map(s=><option key={s.id} value={s.id}>{fullName(s)}</option>)}</select></label></div>}
  {loading?<Card><p className="text-sm text-muted">Loading consent forms…</p></Card>:!staff&&!students.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   {staff&&<><Card><div className="mb-3"><SchoolStudentFilters schoolId={ctx.schoolId||''} students={students} onChange={setVisibleStudentIds} onActiveChange={setStudentFilterActive}/></div><p className="text-xs text-muted">The selected section, class and arm also limit the students available in the request form and the request register.</p></Card><Card><div className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5"/><h2 className="font-bold">Issue a consent / permission request</h2></div><div className="mt-3 grid gap-3 md:grid-cols-2">
    <div><p className="text-sm font-semibold">Student</p><SchoolStudentSelect schoolId={ctx.schoolId} students={students.filter(s=>!studentFilterActive||visibleStudentIds.includes(s.id))} value={studentId} onChange={setStudentId} required/></div>
    <label className="text-sm font-semibold">Request type<select className="mt-1 w-full rounded-xl border p-3" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label className="text-sm font-semibold md:col-span-2">Title<input className="mt-1 w-full rounded-xl border p-3" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Permission for educational excursion"/></label>
    <label className="text-sm font-semibold md:col-span-2">Information for parent<textarea className="mt-1 w-full rounded-xl border p-3" rows={4} maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Explain the activity, arrangements, relevant risks and what permission is being requested."/></label>
    <label className="text-sm font-semibold">Response deadline<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={due} onChange={e=>setDue(e.target.value)}/></label>
   </div><Button className="mt-3" disabled={busy||!studentId||title.trim().length<4||description.trim().length<10} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void createRequest()}>{busy?'Issuing…':'Issue request to parent'}</Button><p className="mt-2 text-xs text-muted">This creates a parent-facing permission request for the selected student. It does not replace signed statutory forms or emergency medical authorisations where those are required.</p></Card></>}
   <div className="grid gap-4 xl:grid-cols-2"><Card><h2 className="font-bold">{staff?'Consent requests':'School requests'}</h2><div className="mt-3 space-y-2">{visibleRequests.map(row=>{const stats=responseStats(row.id),mine=ownResponse(row.id);return <button key={row.id} onClick={()=>setSelected(row.id)} className={'w-full rounded-xl border p-3 text-left '+(selected===row.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{row.title}</b>{status(staff?label(row.status):mine?label(mine.decision):'Awaiting response',staff?(row.status==='open'?'amber':'gray'):(mine?.decision==='consented'?'emerald':mine?'rose':'amber'))}</div><p className="mt-1 text-xs text-muted">{fullName(studentMap.get(row.student_id))} · {label(row.category)} · {stamp(row.created_at)}</p>{staff&&<p className="mt-1 text-xs text-muted">{stats.length} decision(s) recorded</p>}</button>})}{!visibleRequests.length&&<p className="py-5 text-sm text-muted">{staff?'No consent requests have been issued.':'No consent requests for this child.'}</p>}</div></Card>
   <Card><h2 className="font-bold">{staff?'Request details & responses':'Permission details'}</h2>{current?<><p className="mt-2 text-sm font-semibold">{current.title}</p><p className="mt-1 text-xs text-muted">{fullName(studentMap.get(current.student_id))} · {label(current.category)} · Response by {stamp(current.response_due_at)}</p><p className="mt-3 whitespace-pre-wrap text-sm">{current.description}</p>{staff?<><div className="mt-4 flex flex-wrap items-center justify-between gap-2"><b className="text-sm">Parent decisions ({responseStats(current.id).length})</b><Button size="sm" variant="secondary" disabled={busy} onClick={()=>void setRequestStatus(current,current.status==='open'?'closed':'open')}>{current.status==='open'?'Close request':'Reopen request'}</Button></div><div className="mt-2 space-y-2">{responseStats(current.id).map(r=><div key={r.id} className="rounded-xl border p-3"><div className="flex justify-between gap-2"><b className="text-sm">Guardian response</b>{status(label(r.decision),r.decision==='consented'?'emerald':'rose')}</div>{r.note&&<p className="mt-1 whitespace-pre-wrap text-sm">{r.note}</p>}<p className="mt-1 text-xs text-muted">Recorded {stamp(r.responded_at)}</p></div>)}{!responseStats(current.id).length&&<p className="text-sm text-muted">No parent decision recorded yet.</p>}</div></>:current.status==='closed'?<p className="mt-4 text-sm text-muted">This request is closed. Contact the school if you need to discuss it.</p>:<><div className="mt-4 rounded-xl border p-3"><p className="text-xs font-semibold text-muted">YOUR CURRENT DECISION</p>{ownResponse(current.id)?<div className="mt-2 flex items-center gap-2">{status(label(ownResponse(current.id)!.decision),ownResponse(current.id)!.decision==='consented'?'emerald':'rose')}<span className="text-xs text-muted">Recorded {stamp(ownResponse(current.id)!.responded_at)}</span></div>:<p className="mt-2 text-sm">No response recorded yet.</p>}</div><label className="mt-3 block text-sm font-semibold">Your decision<select className="mt-1 w-full rounded-xl border p-3" value={decision} onChange={e=>setDecision(e.target.value as 'consented'|'declined')}><option value="consented">I give consent</option><option value="declined">I do not give consent</option></select></label><label className="mt-3 block text-sm font-semibold">Optional note<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} placeholder="Add a note or question for the school."/></label><Button className="mt-3" disabled={busy} onClick={()=>void submitResponse()} leftIcon={<CheckCircle2 className="h-4 w-4"/>}>{busy?'Saving…':ownResponse(current.id)?'Update my decision':'Submit my decision'}</Button><p className="mt-2 text-xs text-muted">Your response is recorded against your guardian account. If more than one guardian is linked, each guardian’s decision is kept separately.</p></>}</>:<p className="mt-3 text-sm text-muted">Select a request to view its details.</p>}</Card></div>
  </>}
 </ModulePage>;
}

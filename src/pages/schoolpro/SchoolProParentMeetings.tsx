import {useCallback,useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {CalendarClock,RefreshCw,Send,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,schoolSections,status} from './schoolShared';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Student={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string;class_id?:string|null};
type Meeting={id:string;student_id:string;parent_user_id:string;requested_with:string;topic:string;message:string;preferred_at:string|null;alternative_at:string|null;status:string;scheduled_at:string|null;staff_response:string|null;parent_follow_up?:string|null;created_at:string};
const name=(s?:Student)=>s?[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' '):'Student';
const stamp=(v?:string|null)=>v?new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'}):'Not scheduled';
const label=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const tones:Record<string,string>={requested:'amber',under_review:'gray',confirmed:'emerald',reschedule_requested:'amber',declined:'rose',completed:'emerald',cancelled:'gray'};
const staffRoles=['proprietor','administrator','principal','vice_principal','head_teacher','headmaster','headmistress','class_teacher','form_master','counsellor'];
export function SchoolProParentMeetings({staff=false}:{staff?:boolean}){
 const {user}=useAuth(),ctx=useSchoolProContext();
 const allowed=staffRoles.includes(ctx.role.toLowerCase().replaceAll(' ','_'));
 const [children,setChildren]=useState<Student[]>([]),[rows,setRows]=useState<Meeting[]>([]),[staffStudentIds,setStaffStudentIds]=useState<string[]>([]);
 const [childId,setChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [requestedWith,setRequestedWith]=useState('class_teacher'),[topic,setTopic]=useState(''),[messageText,setMessageText]=useState(''),[preferred,setPreferred]=useState(''),[alternative,setAlternative]=useState('');
 const [selected,setSelected]=useState(''),[nextStatus,setNextStatus]=useState('under_review'),[scheduled,setScheduled]=useState(''),[response,setResponse]=useState('');
 const [parentActionNote,setParentActionNote]=useState(''),[reschedulePreferred,setReschedulePreferred]=useState(''),[rescheduleAlternative,setRescheduleAlternative]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setLoading(false);return;}
  setLoading(true);setNotice('');
  try{
  if(staff&&!allowed){setRows([]);setChildren([]);setLoading(false);return;}
  if(staff){
   const [s,m]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
    supabase.from('schoolpro_parent_meeting_requests').select('id,student_id,parent_user_id,requested_with,topic,message,preferred_at,alternative_at,status,scheduled_at,staff_response,parent_follow_up,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(300)
   ]);
   if(s.error||m.error)setNotice(customerMessage(s.error?.message||m.error?.message||'Could not load requests.'));
   setChildren((s.data||[]) as Student[]);const meetingRows=(m.data||[]) as Meeting[];setRows(meetingRows);setSelected(current=>meetingRows.some(x=>x.id===current)?current:meetingRows[0]?.id||'');
  }else{
   const l=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(l.error){setNotice(customerMessage(l.error.message));setLoading(false);return;}
   const ids=(l.data||[]).map(x=>x.student_id);
   if(!ids.length){setChildren([]);setRows([]);setLoading(false);return;}
   const [s,m]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
    supabase.from('schoolpro_parent_meeting_requests').select('id,student_id,parent_user_id,requested_with,topic,message,preferred_at,alternative_at,status,scheduled_at,staff_response,parent_follow_up,created_at').eq('school_id',ctx.schoolId).eq('parent_user_id',user.id).in('student_id',ids).order('created_at',{ascending:false})
   ]);
   if(s.error||m.error)setNotice(customerMessage(s.error?.message||m.error?.message||'Could not load requests.'));
   setChildren((s.data||[]) as Student[]);setRows((m.data||[]) as Meeting[]);
   setChildId(current=>ids.includes(current)?current:ids[0]||'');
  }
  }catch(error){
   setNotice(customerMessage(error instanceof Error?error.message:'Could not load meeting requests. Please try again.'));
  }finally{
   setLoading(false);
  }
 },[user?.id,ctx.schoolId,staff,allowed]);
 useEffect(()=>{void load();},[load]);
 const childMap=useMemo(()=>new Map(children.map(x=>[x.id,x])),[children]);
 const visibleRows=staff?rows.filter(x=>staffStudentIds.includes(x.student_id)):rows.filter(x=>!childId||x.student_id===childId);
 const current=visibleRows.find(x=>x.id===selected);
 async function submit(){
  if(!supabase||!user||!ctx.schoolId||!childId||topic.trim().length<4||messageText.trim().length<10||busy)return;
  const now=Date.now();
  const preferredTime=preferred?new Date(preferred).getTime():null;
  const alternativeTime=alternative?new Date(alternative).getTime():null;
  if(preferredTime!==null&&(!Number.isFinite(preferredTime)||preferredTime<=now)){setNotice('The preferred meeting date and time must be in the future.');return;}
  if(alternativeTime!==null&&(!Number.isFinite(alternativeTime)||alternativeTime<=now)){setNotice('The alternative meeting date and time must be in the future.');return;}
  if(preferredTime!==null&&alternativeTime!==null&&alternativeTime<=preferredTime){setNotice('The alternative date and time must be later than the preferred date and time.');return;}
  setBusy(true);
  const {error}=await supabase.from('schoolpro_parent_meeting_requests').insert({school_id:ctx.schoolId,student_id:childId,parent_user_id:user.id,requested_with:requestedWith,topic:topic.trim(),message:messageText.trim(),preferred_at:preferred?new Date(preferred).toISOString():null,alternative_at:alternative?new Date(alternative).toISOString():null});
  setBusy(false);if(error){setNotice(customerMessage(error.message));return;}
  setTopic('');setMessageText('');setPreferred('');setAlternative('');setNotice('Your meeting request has been sent to the school.');await load();
 }
 async function save(){
  if(!supabase||!user||!current||busy)return;
  const scheduledTime=scheduled?new Date(scheduled).getTime():null;
  if(nextStatus==='confirmed'&&(scheduledTime===null||!Number.isFinite(scheduledTime)||scheduledTime<=Date.now())){setNotice('Choose a valid future date and time before confirming the meeting.');return;}
  if(['declined','reschedule_requested'].includes(nextStatus)&&response.trim().length<5){setNotice('Add a clear response for the parent before declining or requesting a reschedule.');return;}
  setBusy(true);
  const {error}=await supabase.from('schoolpro_parent_meeting_requests').update({status:nextStatus,scheduled_at:scheduled?new Date(scheduled).toISOString():null,staff_response:response.trim()||null,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',current.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
  setBusy(false);if(error){setNotice(customerMessage(error.message));return;}setNotice('Meeting request updated.');await load();
 }
 async function parentAction(action:'cancel'|'reschedule'){
  if(!supabase||!current||staff||busy)return;
  if(action==='reschedule'&&(!reschedulePreferred||parentActionNote.trim().length<10)){setNotice('Choose a new preferred date/time and explain the rescheduling request.');return;}
  if(action==='reschedule'){
   const preferredTime=new Date(reschedulePreferred).getTime();
   const alternativeTime=rescheduleAlternative?new Date(rescheduleAlternative).getTime():null;
   if(!Number.isFinite(preferredTime)||preferredTime<=Date.now()){setNotice('The new preferred meeting date and time must be in the future.');return;}
   if(alternativeTime!==null&&(!Number.isFinite(alternativeTime)||alternativeTime<=preferredTime)){setNotice('The alternative date and time must be later than the new preferred date and time.');return;}
  }
  setBusy(true);
  const {error}=await supabase.rpc('schoolpro_parent_update_meeting_request',{p_request_id:current.id,p_action:action,p_preferred_at:action==='reschedule'?new Date(reschedulePreferred).toISOString():null,p_alternative_at:action==='reschedule'&&rescheduleAlternative?new Date(rescheduleAlternative).toISOString():null,p_message:parentActionNote.trim()||null});
  setBusy(false);
  if(error){setNotice(customerMessage(error.message));return;}
  setParentActionNote('');setReschedulePreferred('');setRescheduleAlternative('');
  setNotice(action==='cancel'?'Meeting request cancelled.':'Your new meeting dates have been sent to the school.');
  await load();
 }
 useEffect(()=>{if(current){setNextStatus(current.status);setScheduled(current.scheduled_at?new Date(current.scheduled_at).toISOString().slice(0,16):'');setResponse(current.staff_response||'');}},[selected,current?.status,current?.scheduled_at]);
 return <ModulePage product="schoolpro" sections={staff?schoolSections:parentSections} title={staff?'Parent Meeting Requests':'Parent–Teacher Meetings'} description={staff?'Review family meeting requests, confirm a suitable time and send a response.':'Request a meeting with your child’s class teacher, subject teacher or school leadership and track the school’s response.'} userName={ctx.schoolName} userRole={staff?ctx.role:'Parent / Guardian'} metrics={[{label:staff?'Requests to review':'Requests sent',value:String(visibleRows.filter(x=>['requested','under_review','reschedule_requested'].includes(x.status)).length)},{label:'Confirmed',value:String(visibleRows.filter(x=>x.status==='confirmed').length)}]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {notice&&<p role="status" className="rounded-xl border p-3 text-sm">{notice}</p>}{(!staff||allowed)&&<Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">School-wide parent engagement</h2><p className="mt-1 text-sm text-muted">PTA meetings, Open Days, parent forums and class parent meetings are published on the School Calendar. Parents can review event details and submit attendance responses.</p></div><Link to={staff?'/schoolpro/calendar':'/schoolpro/parent-calendar'}><Button variant="secondary">{staff?'Manage school meetings & events':'View school meetings & events'}</Button></Link></div></Card>}{staff&&allowed&&<Card><h2 className="font-bold">Filter by class</h2><p className="mb-3 mt-1 text-xs text-muted">Choose a section, class and arm to narrow the parent requests and linked student list.</p><SchoolStudentFilters schoolId={ctx.schoolId||''} students={children} requireClass onChange={setStaffStudentIds}/></Card>}
  {loading?<Card><p className="text-sm text-muted">Loading meeting requests…</p></Card>:staff&&!allowed?<Card><p className="text-sm">Your role is not authorised to review parent meeting requests.</p></Card>:!staff&&!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   {!staff&&<Card><div className="flex items-center gap-2"><CalendarClock className="h-5 w-5"/><h2 className="font-bold">Request a meeting</h2></div><div className="mt-3 grid gap-3 md:grid-cols-2">
    <label className="text-sm font-semibold">Child<select className="mt-1 w-full rounded-xl border p-3" value={childId} onChange={e=>setChildId(e.target.value)}>{children.map(c=><option key={c.id} value={c.id}>{name(c)} · {c.class_name}</option>)}</select></label>
    <label className="text-sm font-semibold">Meet with<select className="mt-1 w-full rounded-xl border p-3" value={requestedWith} onChange={e=>setRequestedWith(e.target.value)}>{[['class_teacher','Class teacher'],['subject_teacher','Subject teacher'],['school_leadership','School leadership'],['counsellor','Counsellor'],['other','Other']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label className="text-sm font-semibold md:col-span-2">Meeting topic<input className="mt-1 w-full rounded-xl border p-3" maxLength={160} value={topic} onChange={e=>setTopic(e.target.value)} placeholder="What would you like to discuss?"/></label>
    <label className="text-sm font-semibold md:col-span-2">Details<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={4000} value={messageText} onChange={e=>setMessageText(e.target.value)} placeholder="Share context to help the school prepare."/></label>
    <label className="text-sm font-semibold">Preferred date/time<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={preferred} onChange={e=>setPreferred(e.target.value)}/></label>
    <label className="text-sm font-semibold">Alternative date/time<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={alternative} onChange={e=>setAlternative(e.target.value)}/></label>
   </div><Button className="mt-3" disabled={busy||!childId||topic.trim().length<4||messageText.trim().length<10} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void submit()}>{busy?'Sending…':'Send meeting request'}</Button></Card>}
   <div className="grid gap-4 xl:grid-cols-2"><Card><h2 className="font-bold">{staff?'Meeting requests':'My meeting requests'}</h2><div className="mt-3 space-y-2">{visibleRows.map(row=><button key={row.id} onClick={()=>setSelected(row.id)} className={'w-full rounded-xl border p-3 text-left '+(selected===row.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{row.topic}</b>{status(label(row.status),tones[row.status]||'gray')}</div><p className="mt-1 text-xs text-muted">{name(childMap.get(row.student_id))} · {label(row.requested_with)} · {stamp(row.created_at)}</p></button>)}{!visibleRows.length&&<p className="py-5 text-sm text-muted">No meeting requests for this child.</p>}</div></Card>
    <Card><h2 className="font-bold">{staff?'Review request':'Request details'}</h2>{current?<><p className="mt-2 text-sm font-semibold">{current.topic}</p><p className="mt-1 text-xs text-muted">{name(childMap.get(current.student_id))} · {label(current.requested_with)}</p><p className="mt-3 whitespace-pre-wrap text-sm">{current.message}</p>{current.parent_follow_up&&<p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm"><b>Parent follow-up:</b> {current.parent_follow_up}</p>}<p className="mt-3 text-xs text-muted">Preferred: {stamp(current.preferred_at)} · Alternative: {stamp(current.alternative_at)}</p>{staff?<><label className="mt-3 block text-sm font-semibold">Status<select className="mt-1 w-full rounded-xl border p-3" value={nextStatus} onChange={e=>setNextStatus(e.target.value)}>{['under_review','confirmed','reschedule_requested','declined','completed','cancelled'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label><label className="mt-3 block text-sm font-semibold">Confirmed date/time<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={scheduled} onChange={e=>setScheduled(e.target.value)}/></label><label className="mt-3 block text-sm font-semibold">Response to parent<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={3000} value={response} onChange={e=>setResponse(e.target.value)}/></label><Button className="mt-3" disabled={busy} onClick={()=>void save()}>Save response</Button></>:<><p className="mt-3 text-sm"><b>School response:</b> {current.staff_response||'Awaiting school response.'}</p>{current.scheduled_at&&<p className="mt-2 text-sm"><b>Confirmed meeting:</b> {stamp(current.scheduled_at)}</p>}{!staff&&['requested','under_review','reschedule_requested','confirmed'].includes(current.status)&&<div className="mt-4 space-y-3 border-t pt-3"><h3 className="font-semibold">Manage this request</h3>{['reschedule_requested','confirmed'].includes(current.status)&&<><p className="text-sm text-muted">Propose new dates if the suggested meeting time is unsuitable.</p><label className="block text-sm font-semibold">New preferred date/time<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={reschedulePreferred} onChange={e=>setReschedulePreferred(e.target.value)}/></label><label className="block text-sm font-semibold">Alternative date/time<input type="datetime-local" className="mt-1 w-full rounded-xl border p-3" value={rescheduleAlternative} onChange={e=>setRescheduleAlternative(e.target.value)}/></label></>}<label className="block text-sm font-semibold">Message to school / cancellation reason<textarea className="mt-1 w-full rounded-xl border p-3" rows={2} maxLength={4000} value={parentActionNote} onChange={e=>setParentActionNote(e.target.value)} placeholder="Explain the change or why you need to cancel."/></label><div className="flex flex-wrap gap-2">{['reschedule_requested','confirmed'].includes(current.status)&&<Button disabled={busy||!reschedulePreferred||parentActionNote.trim().length<10} onClick={()=>void parentAction('reschedule')}>Send reschedule proposal</Button>}<Button variant="secondary" disabled={busy} onClick={()=>void parentAction('cancel')}>Cancel request</Button></div></div>}</>}</>:<p className="mt-3 text-sm text-muted">Select a request to view details.</p>}</Card></div>
  </>}
 </ModulePage>;
}

import {useCallback,useEffect,useMemo,useState} from 'react';
import {HeartPulse,MessageSquareWarning,RefreshCw,Send,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string};
type Concern={id:string;student_id:string;reference_code:string;category:string;subject:string;description:string;status:string;staff_summary:string|null;created_at:string;updated_at:string};
type Update={id:string;concern_id:string;message:string;created_at:string;author_user_id:string};
type AttendanceConcern={id:string;student_id:string;concern_type:'repeated_lateness'|'frequent_absence'|'unexplained_absence';observed_count:number;threshold:number;lookback_instructional_days:number;window_start:string;window_end:string;status:string;parent_notified_at:string|null;last_triggered_at:string};
type Health={id:string;student_id:string;title:string;parent_safe_summary:string;action_required:string|null;follow_up_at:string|null;published_at:string};
const fullName=(c:Child)=>[c.first_name,c.middle_name,c.last_name].filter(Boolean).join(' ');
const date=(v:string)=>new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
const concernCategories=['academic','attendance','bullying','safety','behaviour','wellbeing','sickness','transport','other'];
const concernStatus:Record<string,string>={submitted:'amber',under_review:'gray',action_required:'rose',resolved:'emerald',closed:'gray'};
const attendanceConcernLabel:Record<AttendanceConcern['concern_type'],string>={repeated_lateness:'Repeated late arrivals',frequent_absence:'Frequent absences',unexplained_absence:'Unexplained absences'};
const attendanceConcernStatus:Record<string,string>={open:'amber',under_review:'gray',parent_notified:'emerald',resolved:'emerald'};
const shortDate=(v:string)=>new Date(v+'T00:00:00').toLocaleDateString('en-NG',{dateStyle:'medium'});

export function SchoolProParentCare({view='concerns'}:{view?:'concerns'|'health'}){
 const {user}=useAuth();const ctx=useSchoolProContext();
 const [children,setChildren]=useState<Child[]>([]),[concerns,setConcerns]=useState<Concern[]>([]),[updates,setUpdates]=useState<Update[]>([]),[health,setHealth]=useState<Health[]>([]),[attendanceConcerns,setAttendanceConcerns]=useState<AttendanceConcern[]>([]);
 const [childId,setChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [category,setCategory]=useState('wellbeing'),[subject,setSubject]=useState(''),[description,setDescription]=useState('');
 const [selectedConcern,setSelectedConcern]=useState(''),[reply,setReply]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setChildren([]);setConcerns([]);setUpdates([]);setHealth([]);setAttendanceConcerns([]);setLoading(false);return;}
  setLoading(true);setMessage('');
  try{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(links.error){setMessage(customerMessage(links.error.message));return;}
   const ids=(links.data||[]).map(x=>x.student_id);
   if(!ids.length){setChildren([]);setConcerns([]);setUpdates([]);setHealth([]);setAttendanceConcerns([]);return;}
   const [s,c,h,attendance]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
    supabase.from('schoolpro_parent_concerns').select('id,student_id,reference_code,category,subject,description,status,staff_summary,created_at,updated_at').eq('school_id',ctx.schoolId).eq('parent_user_id',user.id).in('student_id',ids).order('created_at',{ascending:false}),
    supabase.from('schoolpro_family_health_updates').select('id,student_id,title,parent_safe_summary,action_required,follow_up_at,published_at').eq('school_id',ctx.schoolId).in('student_id',ids).eq('published',true).order('published_at',{ascending:false}),
    view==='concerns'?supabase.from('schoolpro_attendance_concerns').select('id,student_id,concern_type,observed_count,threshold,lookback_instructional_days,window_start,window_end,status,parent_notified_at,last_triggered_at').eq('school_id',ctx.schoolId).in('student_id',ids).order('last_triggered_at',{ascending:false}).limit(30):Promise.resolve({data:[],error:null})
   ]);
   const err=s.error||c.error||h.error||attendance.error;if(err){setMessage(customerMessage(err.message));return;}
   const childRows=(s.data||[]) as Child[];const concernRows=(c.data||[]) as Concern[];
   setChildren(childRows);setConcerns(concernRows);setHealth((h.data||[]) as Health[]);setAttendanceConcerns((attendance.data||[]) as AttendanceConcern[]);
   setChildId(current=>ids.includes(current)?current:ids[0]||'');
   setSelectedConcern(current=>concernRows.some(x=>x.id===current)?current:concernRows[0]?.id||'');
   if(concernRows.length){
    const u=await supabase.from('schoolpro_parent_concern_updates').select('id,concern_id,message,created_at,author_user_id').in('concern_id',concernRows.map(x=>x.id)).eq('parent_visible',true).order('created_at');
    if(u.error)setMessage(customerMessage(u.error.message));
    setUpdates((u.data||[]) as Update[]);
   }else setUpdates([]);
  }catch(error){
   setMessage(customerMessage(error instanceof Error?error.message:'Could not load family care records. Please try again.'));
  }finally{
   setLoading(false);
  }
 },[user?.id,ctx.schoolId,view]);
 useEffect(()=>{void load();},[load]);
 const childById=useMemo(()=>new Map(children.map(x=>[x.id,x])),[children]);
 const visibleConcerns=concerns.filter(x=>!childId||x.student_id===childId);
 const currentConcern=visibleConcerns.find(x=>x.id===selectedConcern);
 const visibleHealth=health.filter(x=>!childId||x.student_id===childId);
 const visibleAttendanceConcerns=attendanceConcerns.filter(x=>!childId||x.student_id===childId);
 async function submitConcern(){
  if(!supabase||!user||!ctx.schoolId||!childId||subject.trim().length<4||description.trim().length<10||busy)return;
  setBusy(true);
  try{
   const r=await supabase.from('schoolpro_parent_concerns').insert({school_id:ctx.schoolId,student_id:childId,parent_user_id:user.id,category,subject:subject.trim(),description:description.trim()}).select('id').single();
   if(r.error){setMessage(customerMessage(r.error.message));return;}
   setSubject('');setDescription('');setMessage('Your concern has been submitted. Keep its reference number for follow-up.');await load();
  }catch(error){
   setMessage(customerMessage(error instanceof Error?error.message:'Could not submit your concern. Please try again.'));
  }finally{
   setBusy(false);
  }
 }
 async function sendReply(){
  if(!supabase||!user||!ctx.schoolId||!currentConcern||reply.trim().length<1||busy)return;
  setBusy(true);
  try{
   const r=await supabase.from('schoolpro_parent_concern_updates').insert({school_id:ctx.schoolId,concern_id:currentConcern.id,author_user_id:user.id,message:reply.trim(),parent_visible:true});
   if(r.error){setMessage(customerMessage(r.error.message));return;}
   setReply('');setMessage('Your follow-up message was sent.');await load();
  }catch(error){
   setMessage(customerMessage(error instanceof Error?error.message:'Could not send your follow-up message. Please try again.'));
  }finally{
   setBusy(false);
  }
 }
 return <ModulePage product="schoolpro" sections={parentSections} title={view==='concerns'?"Student Care & Concerns":"Health Updates"} description={view==='concerns'?"Report a concern about a linked child and follow its status and replies from the school.":"View health and clinic updates that the school has explicitly published for your linked children."} userName={ctx.schoolName} userRole="Parent / Guardian" metrics={view==='concerns'?[{label:"Linked children",value:String(children.length)},{label:"Concerns submitted",value:String(visibleConcerns.length)}]:[{label:"Linked children",value:String(children.length)},{label:"Published health updates",value:String(visibleHealth.length)}]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {loading?<Card><p className="text-sm text-muted">Loading your family care records…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   {view==="concerns"&&<Card><div className="flex items-center gap-2"><MessageSquareWarning className="h-5 w-5"/><h2 className="font-bold">Attendance follow-up from the school</h2></div><p className="mt-1 text-sm text-muted">These are attendance patterns the school has shared with your family under its notification policy. Contact the school if you need clarification or support.</p><div className="mt-3 space-y-3">{visibleAttendanceConcerns.map(item=><div key={item.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b>{attendanceConcernLabel[item.concern_type]}</b>{status(item.status.replaceAll('_',' '),attendanceConcernStatus[item.status]||'gray')}</div><p className="mt-1 text-sm">{item.observed_count} recorded in the last {item.lookback_instructional_days} instructional days (school trigger: {item.threshold}).</p><p className="mt-1 text-xs text-muted">Review period: {shortDate(item.window_start)} – {shortDate(item.window_end)} · {fullName(childById.get(item.student_id)||{id:'',first_name:'',last_name:'',class_name:''})}</p>{item.parent_notified_at&&<p className="mt-1 text-xs text-muted">Shared with parent/guardian: {date(item.parent_notified_at)}</p>}</div>)}{!visibleAttendanceConcerns.length&&<p className="py-4 text-sm text-muted">There are no attendance follow-ups to display for this child.</p>}</div></Card>}
   {view==="concerns"&&<><Card><div className="flex items-center gap-2"><MessageSquareWarning className="h-5 w-5"/><h2 className="font-bold">Report a student concern</h2></div><p className="mt-1 text-sm text-muted">Use this for academic difficulties, attendance, bullying, safety, behaviour, wellbeing or transport concerns. Select “Sickness / illness” to notify the school about a child who is unwell; include symptoms, when they began and any immediate care already given. For an emergency, contact the school and emergency services directly.</p>
    <div className="mt-4 grid gap-3 md:grid-cols-2">
     <label className="text-sm font-semibold">Child<select className="mt-1 w-full rounded-xl border p-3" value={childId} onChange={e=>setChildId(e.target.value)}>{children.map(c=><option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></label>
     <label className="text-sm font-semibold">Concern category<select className="mt-1 w-full rounded-xl border p-3" value={category} onChange={e=>setCategory(e.target.value)}>{concernCategories.map(x=><option key={x} value={x}>{x.replaceAll('_',' ').replace(/^./,v=>v.toUpperCase())}</option>)}</select></label>
     <label className="text-sm font-semibold md:col-span-2">Subject<input className="mt-1 w-full rounded-xl border p-3" maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Briefly describe the concern"/></label>
     <label className="text-sm font-semibold md:col-span-2">Details<textarea className="mt-1 w-full rounded-xl border p-3" rows={4} maxLength={5000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Share relevant details and what support you are requesting."/></label>
    </div><Button className="mt-3" disabled={busy||!childId||subject.trim().length<4||description.trim().length<10} onClick={()=>void submitConcern()}>{busy?'Submitting…':'Submit concern'}</Button>
   </Card>
   <div className="grid gap-4 xl:grid-cols-2">
    <Card><h2 className="font-bold">My concern reports</h2><div className="mt-3 space-y-2">{visibleConcerns.map(c=><button key={c.id} onClick={()=>setSelectedConcern(c.id)} className={'w-full rounded-xl border p-3 text-left '+(selectedConcern===c.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{c.subject}</b>{status(c.status.replaceAll('_',' '),concernStatus[c.status]||'gray')}</div><p className="mt-1 text-xs text-muted">{c.reference_code} · {fullName(childById.get(c.student_id)||{id:'',first_name:'',last_name:'',class_name:''})} · {date(c.created_at)}</p></button>)}{!visibleConcerns.length&&<p className="py-5 text-sm text-muted">No concern reports for this child.</p>}</div></Card>
    <Card><h2 className="font-bold">Concern updates</h2>{currentConcern?<><p className="mt-1 text-xs text-muted">{currentConcern.reference_code} · {currentConcern.status.replaceAll('_',' ')}</p>{currentConcern.staff_summary&&<div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm"><b>School update:</b><p className="mt-1 whitespace-pre-wrap">{currentConcern.staff_summary}</p></div>}<div className="mt-3 max-h-72 space-y-2 overflow-auto">{updates.filter(x=>x.concern_id===currentConcern.id).map(x=><div key={x.id} className="rounded-xl border p-3"><p className="whitespace-pre-wrap text-sm">{x.message}</p><p className="mt-1 text-xs text-muted">{date(x.created_at)}</p></div>)}</div>{!['resolved','closed'].includes(currentConcern.status)&&<div className="mt-3"><textarea className="w-full rounded-xl border p-3 text-sm" rows={2} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Add a follow-up message"/><Button className="mt-2" size="sm" disabled={busy||!reply.trim()} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void sendReply()}>Send follow-up</Button></div>}</>:<p className="mt-3 text-sm text-muted">Select a concern to view its updates.</p>}</Card>
   </div>
   </>}{view==="health"&&<><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">Choose a child to view their published updates.</p><select aria-label="Filter health updates by child" className="rounded-xl border p-3 text-sm" value={childId} onChange={e=>setChildId(e.target.value)}>{children.map(c=><option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></div><Card><div className="flex items-center gap-2"><HeartPulse className="h-5 w-5"/><h2 className="font-bold">Health & clinic updates</h2></div><p className="mt-1 text-sm text-muted">Only updates deliberately published by authorised school clinic staff appear here. Private clinical notes remain confidential.</p><div className="mt-3 space-y-3">{visibleHealth.map(h=><div key={h.id} className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2"><b>{h.title}</b><span className="text-xs text-muted">{date(h.published_at)}</span></div><p className="mt-2 whitespace-pre-wrap text-sm">{h.parent_safe_summary}</p>{h.action_required&&<p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm"><b>Action requested:</b> {h.action_required}</p>}{h.follow_up_at&&<p className="mt-2 text-xs text-muted">Follow-up: {date(h.follow_up_at)}</p>}<p className="mt-1 text-xs text-muted">{fullName(childById.get(h.student_id)||{id:'',first_name:'',last_name:'',class_name:''})}</p></div>)}{!visibleHealth.length&&<p className="py-5 text-sm text-muted">No health updates have been published for this child.</p>}</div></Card>
  </>}
  </>}
 </ModulePage>;
}

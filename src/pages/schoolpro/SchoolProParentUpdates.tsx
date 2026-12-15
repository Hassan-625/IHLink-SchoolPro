import {useEffect,useState} from 'react';
import {CalendarDays,CheckCircle2,MessageSquare,RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;last_name:string;class_id:string|null};
type UpdateRow={id:string;title:string;body?:string|null;published_at?:string|null;audience?:string|null;event_date?:string;end_date?:string|null;event_type?:string|null;details?:string|null;class_id?:string|null;rsvp_deadline?:string|null;starts_at?:string|null;ends_at?:string|null;location?:string|null;meeting_mode?:string|null;meeting_url?:string|null};
type CalendarResponse={event_id:string;response:'attending'|'not_attending';responded_at:string};
const date=(v?:string|null)=>v?new Date(v+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'}):'—';
export function SchoolProParentUpdates({kind}:{kind:'announcements'|'calendar'|'activities'}){
 const {user}=useAuth();const ctx=useSchoolProContext();const {session}=useSchoolSession();
 const [children,setChildren]=useState<Child[]>([]),[rows,setRows]=useState<UpdateRow[]>([]),[acknowledged,setAcknowledged]=useState<string[]>([]),[responses,setResponses]=useState<Record<string,CalendarResponse>>({}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busyId,setBusyId]=useState('');
 const [selectedChildId,setSelectedChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const isCalendar=kind!=='announcements';
 const isActivities=kind==='activities';
 async function load(){
  if(!supabase||!user||!ctx.schoolId||!session){setChildren([]);setRows([]);setAcknowledged([]);setResponses({});setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setRows([]);setLoading(false);return;}
  const ids=(links.data||[]).map(x=>x.student_id);
  if(!ids.length){setChildren([]);setRows([]);setAcknowledged([]);setResponses({});setSelectedChildId('');setLoading(false);return;}
  const [students,history]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,last_name,class_id').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   supabase.from('schoolpro_enrollment_history').select('student_id,class_id').eq('school_id',ctx.schoolId).eq('session',session).in('student_id',ids)
  ]);
  if(students.error||history.error){setError(customerMessage(students.error?.message||history.error?.message||'Could not load linked children.'));setChildren([]);setRows([]);setLoading(false);return;}
  const classByStudent=new Map((history.data||[]).map(x=>[x.student_id,x.class_id]));
  const linked=(students.data||[]).map(c=>({...c,class_id:classByStudent.get(c.id)||c.class_id})) as Child[];
  setChildren(linked);
  setSelectedChildId(current=>ids.includes(current)?current:'');
  let result:any;
  if(isCalendar){
   const selectedChildIsValid=ids.includes(selectedChildId);
   const scopedChildren=selectedChildIsValid?linked.filter(c=>c.id===selectedChildId):linked;
   const classIds=[...new Set(scopedChildren.map(c=>c.class_id).filter(Boolean))] as string[];
   let query=supabase.from('schoolpro_calendar_events').select('id,title,event_date,end_date,event_type,details,class_id,session,rsvp_deadline,starts_at,ends_at,location,meeting_mode,meeting_url').eq('school_id',ctx.schoolId).eq('session',session);
   query=classIds.length?query.or('class_id.is.null,class_id.in.('+classIds.join(',')+')'):query.is('class_id',null);
   if(isActivities)query=query.in('event_type',['sports','athletics','competition','games','cultural','excursion','club','activity']);
   result=await query.order('event_date',{ascending:true});
  }else{
   result=await supabase.from('schoolpro_announcements').select('id,title,body,audience,published_at,session').eq('school_id',ctx.schoolId).eq('session',session).eq('published',true).order('published_at',{ascending:false}).limit(100);
  }
  if(result.error){setError(customerMessage(result.error.message));setRows([]);setResponses({});}else {const nextRows=(result.data||[]) as UpdateRow[];setRows(nextRows);if(isCalendar&&nextRows.length){const responseResult=await supabase.from('schoolpro_parent_calendar_responses').select('event_id,response,responded_at').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).in('event_id',nextRows.map(x=>x.id));if(responseResult.error)setError(customerMessage(responseResult.error.message));setResponses(Object.fromEntries(((responseResult.data||[]) as CalendarResponse[]).map(x=>[x.event_id,x])));}else if(isCalendar)setResponses({});}
  if(!isCalendar){const ack=await supabase.from('schoolpro_parent_announcement_acknowledgements').select('announcement_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id);if(ack.error)setError(customerMessage(ack.error.message));setAcknowledged((ack.data||[]).map(x=>x.announcement_id));}else setAcknowledged([]);
  setLoading(false);
 }
 useEffect(()=>{void load();},[user?.id,ctx.schoolId,session,kind,selectedChildId]);
 async function respondToEvent(id:string,response:'attending'|'not_attending'){if(!supabase||!user||!ctx.schoolId||busyId)return;setBusyId(id);const existing=responses[id];const result=existing?await supabase.from('schoolpro_parent_calendar_responses').update({response,responded_at:new Date().toISOString()}).eq('school_id',ctx.schoolId).eq('event_id',id).eq('guardian_user_id',user.id):await supabase.from('schoolpro_parent_calendar_responses').insert({school_id:ctx.schoolId,event_id:id,guardian_user_id:user.id,response});setBusyId('');if(result.error){setError(customerMessage(result.error.message));return;}setResponses(v=>({...v,[id]:{event_id:id,response,responded_at:new Date().toISOString()}}));}
 async function acknowledge(id:string){if(!supabase||!user||!ctx.schoolId||busyId)return;setBusyId(id);const {error}=await supabase.from('schoolpro_parent_announcement_acknowledgements').insert({school_id:ctx.schoolId,announcement_id:id,guardian_user_id:user.id,acknowledged_at:new Date().toISOString()});setBusyId('');if(error&&error.code!=='23505'){setError(customerMessage(error.message));return;}setAcknowledged(v=>v.includes(id)?v:[...v,id]);}
 return <ModulePage product="schoolpro" sections={parentSections} title={isCalendar?'School Calendar':'School Announcements'} description={isCalendar?'School-wide and linked-child class events for the selected academic session.':'Published notices intended for parents and guardians.'} userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:isCalendar?'Events':'Announcements',value:String(rows.length)},{label:'Session',value:session||'—'}]}>
  <div className="flex flex-wrap items-center justify-end gap-3">{isCalendar&&<label className="text-sm font-semibold">Filter by child<select aria-label="Filter calendar events by child" className="ml-2 rounded-xl border p-2" value={selectedChildId} onChange={e=>setSelectedChildId(e.target.value)}><option value="">All linked children</option>{children.map(c=><option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}</select></label>}<Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {error&&<Card><p role="alert" className="text-sm text-rose-700">{error}</p></Card>}
  {loading?<Card><p className="text-sm text-muted">Loading {isCalendar?'school events':'published announcements'}…</p></Card>:!children.length?<Card><div className="py-8 text-center"><p className="font-semibold">No linked children found</p><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:!rows.length?<Card><div className="py-8 text-center">{isCalendar?<CalendarDays className="mx-auto h-9 w-9 text-muted"/>:<MessageSquare className="mx-auto h-9 w-9 text-muted"/>}<p className="mt-3 font-semibold">No {isCalendar?'calendar events':'parent announcements'} available</p><p className="mt-2 text-sm text-muted">Nothing has been published for your family in {session}.</p></div></Card>:<div className="grid gap-3">{rows.map(row=><Card key={row.id}><div className="flex items-start gap-3">{isCalendar?<CalendarDays className="mt-1 h-5 w-5 shrink-0 text-muted"/>:<MessageSquare className="mt-1 h-5 w-5 shrink-0 text-muted"/>}<div className="min-w-0 flex-1"><h2 className="font-bold">{row.title}</h2>{isCalendar?<><p className="mt-1 text-sm font-medium">{date(row.event_date)}{row.end_date&&row.end_date!==row.event_date?' – '+date(row.end_date):''}{row.event_type?' · '+row.event_type:''}{row.starts_at?' · '+new Date(row.starts_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}):''}{row.ends_at?' – '+new Date(row.ends_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}):''}</p>{(row.location||row.meeting_mode)&&<p className="mt-1 text-xs text-muted">{row.location||'Venue to be confirmed'} · {(row.meeting_mode||'in_person').replaceAll('_',' ')}</p>}{row.meeting_url?.startsWith('https://')&&<a className="mt-2 inline-block text-sm font-semibold underline" href={row.meeting_url} target="_blank" rel="noreferrer">Join virtual meeting</a>}{row.details&&<p className="mt-3 whitespace-pre-wrap text-sm">{row.details}</p>}{row.class_id&&<p className="mt-2 text-xs text-muted">For a linked child’s class</p>}{(()=>{const eventStart=new Date(row.event_date+'T00:00:00');const daysAway=Math.ceil((eventStart.getTime()-new Date(new Date().toDateString()).getTime())/86400000);const deadlinePassed=!!row.rsvp_deadline&&new Date(row.rsvp_deadline).getTime()<=Date.now();return <>{daysAway>=0&&daysAway<=7&&<p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">Upcoming event reminder · {daysAway===0?'Today':daysAway===1?'Tomorrow':`In ${daysAway} days`}</p>}<div className="mt-4 rounded-lg border p-3"><p className="text-sm font-semibold">Will your family attend?</p>{row.rsvp_deadline&&<p className="mt-1 text-xs text-muted">RSVP deadline: {new Date(row.rsvp_deadline).toLocaleString('en-NG')}</p>}{deadlinePassed&&<p className="mt-2 text-sm font-semibold text-rose-700">The RSVP deadline has passed. Responses are closed.</p>}<div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant={responses[row.id]?.response==='attending'?'primary':'secondary'} disabled={busyId===row.id||deadlinePassed} onClick={()=>void respondToEvent(row.id,'attending')}> {busyId===row.id?'Saving…':'Attending'}</Button><Button size="sm" variant={responses[row.id]?.response==='not_attending'?'primary':'secondary'} disabled={busyId===row.id||deadlinePassed} onClick={()=>void respondToEvent(row.id,'not_attending')}>Not attending</Button></div>{responses[row.id]&&<p className="mt-2 text-xs text-muted">Your response: {responses[row.id].response==='attending'?'Attending':'Not attending'} · Updated {new Date(responses[row.id].responded_at).toLocaleString('en-NG')}</p>}</div></>})()}</>:<><p className="mt-1 text-xs text-muted">Published {row.published_at?new Date(row.published_at).toLocaleString('en-NG'):'by the school'}</p><p className="mt-3 whitespace-pre-wrap text-sm">{row.body}</p><div className="mt-3 flex flex-wrap items-center gap-2">{acknowledged.includes(row.id)?status('Acknowledged','emerald'):<Button size="sm" disabled={busyId===row.id} leftIcon={<CheckCircle2 className="h-4 w-4"/>} onClick={()=>void acknowledge(row.id)}>{busyId===row.id?'Recording…':'Acknowledge notice'}</Button>}<span className="text-xs text-muted">Your acknowledgement is recorded for your guardian account.</span></div></>}</div></div></Card>)}</div>}
 </ModulePage>;
}

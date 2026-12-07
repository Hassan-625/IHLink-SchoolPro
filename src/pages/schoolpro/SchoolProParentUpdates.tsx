import {useEffect,useState} from 'react';
import {CalendarDays,MessageSquare,RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections} from './schoolShared';

type Child={id:string;first_name:string;last_name:string;class_id:string|null};
type UpdateRow={id:string;title:string;body?:string|null;published_at?:string|null;audience?:string|null;event_date?:string;end_date?:string|null;event_type?:string|null;details?:string|null;class_id?:string|null};
const childName=(c:Child)=>[c.first_name,c.last_name].filter(Boolean).join(' ');
const date=(v?:string|null)=>v?new Date(v+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'}):'—';
export function SchoolProParentUpdates({kind}:{kind:'announcements'|'calendar'}){
 const {user}=useAuth();const ctx=useSchoolProContext();const {session}=useSchoolSession();
 const [children,setChildren]=useState<Child[]>([]),[rows,setRows]=useState<UpdateRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const isCalendar=kind==='calendar';
 async function load(){
  if(!supabase||!user||!ctx.schoolId||!session){setChildren([]);setRows([]);setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setRows([]);setLoading(false);return;}
  const ids=(links.data||[]).map(x=>x.student_id);
  if(!ids.length){setChildren([]);setRows([]);setLoading(false);return;}
  const [students,history]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,last_name,class_id').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   supabase.from('schoolpro_enrollment_history').select('student_id,class_id').eq('school_id',ctx.schoolId).eq('session',session).in('student_id',ids)
  ]);
  if(students.error||history.error){setError(customerMessage(students.error?.message||history.error?.message||'Could not load linked children.'));setChildren([]);setRows([]);setLoading(false);return;}
  const classByStudent=new Map((history.data||[]).map(x=>[x.student_id,x.class_id]));
  const linked=(students.data||[]).map(c=>({...c,class_id:classByStudent.get(c.id)||c.class_id})) as Child[];
  setChildren(linked);
  let result:any;
  if(isCalendar){
   const classIds=[...new Set(linked.map(c=>c.class_id).filter(Boolean))] as string[];
   let query=supabase.from('schoolpro_calendar_events').select('id,title,event_date,end_date,event_type,details,class_id,session').eq('school_id',ctx.schoolId).eq('session',session);
   query=classIds.length?query.or('class_id.is.null,class_id.in.('+classIds.join(',')+')'):query.is('class_id',null);
   result=await query.order('event_date',{ascending:true});
  }else{
   result=await supabase.from('schoolpro_announcements').select('id,title,body,audience,published_at,session').eq('school_id',ctx.schoolId).eq('session',session).eq('published',true).order('published_at',{ascending:false}).limit(100);
  }
  if(result.error){setError(customerMessage(result.error.message));setRows([]);}else setRows((result.data||[]) as UpdateRow[]);
  setLoading(false);
 }
 useEffect(()=>{void load();},[user?.id,ctx.schoolId,session,kind]);
 return <ModulePage product="schoolpro" sections={parentSections} title={isCalendar?'School Calendar':'School Announcements'} description={isCalendar?'School-wide and linked-child class events for the selected academic session.':'Published notices intended for parents and guardians.'} userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:isCalendar?'Events':'Announcements',value:String(rows.length)},{label:'Session',value:session||'—'}]}>
  <div className="flex justify-end"><Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {error&&<Card><p role="alert" className="text-sm text-rose-700">{error}</p></Card>}
  {loading?<Card><p className="text-sm text-muted">Loading {isCalendar?'school events':'published announcements'}…</p></Card>:!children.length?<Card><div className="py-8 text-center"><p className="font-semibold">No linked children found</p><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:!rows.length?<Card><div className="py-8 text-center">{isCalendar?<CalendarDays className="mx-auto h-9 w-9 text-muted"/>:<MessageSquare className="mx-auto h-9 w-9 text-muted"/>}<p className="mt-3 font-semibold">No {isCalendar?'calendar events':'parent announcements'} available</p><p className="mt-2 text-sm text-muted">Nothing has been published for your family in {session}.</p></div></Card>:<div className="grid gap-3">{rows.map(row=><Card key={row.id}><div className="flex items-start gap-3">{isCalendar?<CalendarDays className="mt-1 h-5 w-5 shrink-0 text-muted"/>:<MessageSquare className="mt-1 h-5 w-5 shrink-0 text-muted"/>}<div className="min-w-0 flex-1"><h2 className="font-bold">{row.title}</h2>{isCalendar?<><p className="mt-1 text-sm font-medium">{date(row.event_date)}{row.end_date&&row.end_date!==row.event_date?' – '+date(row.end_date):''}{row.event_type?' · '+row.event_type:''}</p>{row.details&&<p className="mt-3 whitespace-pre-wrap text-sm">{row.details}</p>}{row.class_id&&<p className="mt-2 text-xs text-muted">For a linked child’s class</p>}</>:<><p className="mt-1 text-xs text-muted">Published {row.published_at?new Date(row.published_at).toLocaleString('en-NG'):'by the school'}</p><p className="mt-3 whitespace-pre-wrap text-sm">{row.body}</p></>}</div></div></Card>)}</div>}
 </ModulePage>;
}

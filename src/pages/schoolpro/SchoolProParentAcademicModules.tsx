import {useEffect,useMemo,useState} from 'react';
import {BookOpen,CalendarDays,Library,RefreshCw,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_id:string|null;class_name:string};
type Row={id:string;student_id?:string;class_id?:string;title?:string;exam_title?:string;exam_type?:string;exam_date?:string;instructions?:string|null;due_at?:string|null;max_score?:number|null;subject?:{name?:string}|null;weekday?:number;starts_at?:string;ends_at?:string;start_time?:string;end_time?:string;room?:string|null;venue?:string|null;borrowed_at?:string;returned_at?:string|null;fine?:number;status?:string;book?:{title?:string;author?:string}|null};
type Submission={id:string;assignment_id:string;student_id:string;status:string|null;submitted_at:string|null;score:number|null;feedback:string|null};
const name=(child:Child)=>[child.first_name,child.middle_name,child.last_name].filter(Boolean).join(' ');
const day=(n:number)=>['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][n]||'—';
const date=(value?:string|null)=>value?new Date(value).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
const money=(value?:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(value||0));
const loanIsReturned=(row:Pick<Row,'returned_at'|'status'>)=>Boolean(row.returned_at)||String(row.status||'').toLowerCase()==='returned';
const loanIsOverdue=(row:Pick<Row,'due_at'|'returned_at'|'status'>)=>{if(loanIsReturned(row)||!row.due_at)return false;const dueDate=row.due_at.slice(0,10);if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(dueDate)||Number.isNaN(Date.parse(dueDate)))return false;const today=new Date();const todayDate=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');return dueDate<todayDate;};

export function SchoolProParentAcademicModules({kind}:{kind:'assignments'|'library'|'timetable'|'exam-timetable'}){
 const {user}=useAuth();const ctx=useSchoolProContext();const {session}=useSchoolSession();const [selectedChild,setSelectedChild]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [children,setChildren]=useState<Child[]>([]),[rows,setRows]=useState<Row[]>([]),[submissions,setSubmissions]=useState<Submission[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const title=kind==='assignments'?'Children’s Assignments':kind==='library'?'Children’s Library':kind==='exam-timetable'?'Children’s Examination Timetable':'Children’s Timetable';
 const description=kind==='assignments'?'Homework and class tasks assigned to your linked children.':kind==='library'?'Books borrowed by your linked children, including due and return dates.':kind==='exam-timetable'?'Published examination dates, subjects and session times for your linked children.':'Class timetable for your linked children in the selected academic session.';
 async function load(){
  if(!supabase||!user||!ctx.schoolId||!session){setChildren([]);setRows([]);setSubmissions([]);setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setRows([]);setSubmissions([]);setLoading(false);return;}
  const ids=(links.data||[]).map(x=>x.student_id);
  if(!ids.length){setChildren([]);setRows([]);setSubmissions([]);setSelectedChild('');setLoading(false);return;}
  const studentResult=await supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_id,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name');
  if(studentResult.error){setError(customerMessage(studentResult.error.message));setChildren([]);setRows([]);setSubmissions([]);setLoading(false);return;}
  const linked=studentResult.data||[] as Child[];
  const history=await supabase.from('schoolpro_enrollment_history').select('student_id,class_id,session').eq('school_id',ctx.schoolId).in('student_id',ids);
  if(history.error){setError(customerMessage(history.error.message));setChildren([]);setRows([]);setSubmissions([]);setLoading(false);return;}
  const historyRows=history.data||[];
  const sessionClassByStudent=new Map(historyRows.filter(row=>row.session===session).map(row=>[row.student_id,row.class_id]));
  const studentsWithHistory=new Set(historyRows.map(row=>row.student_id));
  const enriched=(linked as Child[]).map(child=>({...child,class_id:sessionClassByStudent.get(child.id)||(studentsWithHistory.has(child.id)?null:child.class_id)}));
  const classIds=[...new Set(enriched.map(x=>x.class_id).filter(Boolean))] as string[];
  setChildren(enriched);setSelectedChild(current=>ids.includes(current)?current:'');
  if(kind!=='library'&&!classIds.length){setRows([]);setSubmissions([]);setLoading(false);return;}
  let result:any;
  if(kind==='assignments')result=await supabase.from('schoolpro_assignments').select('id,school_id,class_id,title,instructions,due_at,max_score,session,subject:schoolpro_subjects(name)').eq('school_id',ctx.schoolId).eq('session',session).in('class_id',classIds).order('due_at',{ascending:true});
  else if(kind==='exam-timetable')result=await supabase.from('schoolpro_exam_timetable_entries').select('id,class_id,exam_title,exam_type,exam_date,start_time,end_time,venue,instructions,status,subject:schoolpro_subjects(name)').eq('school_id',ctx.schoolId).eq('session',session).eq('status','published').in('class_id',classIds).order('exam_date').order('start_time');
  else if(kind==='library')result=await supabase.from('schoolpro_library_loans').select('id,student_id,borrowed_at,due_at,returned_at,fine,status,book:schoolpro_library_books(title,author)').eq('school_id',ctx.schoolId).eq('session',session).in('student_id',ids).order('borrowed_at',{ascending:false});
  else result=await supabase.from('schoolpro_timetable_entries').select('id,class_id,weekday,starts_at,ends_at,room,subject:schoolpro_subjects(name)').eq('school_id',ctx.schoolId).eq('session',session).in('class_id',classIds).order('weekday').order('starts_at');
  if(result.error)setError(customerMessage(result.error.message));
  const raw=(result.data||[]) as Row[];
  setRows(kind==='library'?raw:raw.map(row=>({...row,student_id:enriched.find(child=>child.class_id===row.class_id)?.id})));
  if(kind==='assignments'&&raw.length){
   const progress=await supabase.from('schoolpro_assignment_submissions').select('id,assignment_id,student_id,status,submitted_at,score,feedback').in('assignment_id',raw.map(row=>row.id)).in('student_id',ids);
   if(progress.error){setError(customerMessage(progress.error.message));setSubmissions([]);}else setSubmissions((progress.data||[]) as Submission[]);
  }else setSubmissions([]);
  setLoading(false);
 }
 useEffect(()=>{void load();},[user?.id,ctx.schoolId,session,kind]);
 const visibleChildren=useMemo(()=>children.filter(child=>!selectedChild||child.id===selectedChild),[children,selectedChild]);
 const visibleClassIds=new Set(visibleChildren.map(child=>child.class_id).filter(Boolean));
 const visibleStudentIds=new Set(visibleChildren.map(child=>child.id));
 const visibleRows=rows.filter(row=>kind==='library'?visibleStudentIds.has(row.student_id||''):visibleClassIds.has(row.class_id||''));
 const childById=new Map(children.map(child=>[child.id,child]));
 return <ModulePage product="schoolpro" sections={parentSections} title={title} description={description+' Parent access is read-only.'} userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:'Records',value:String(visibleRows.length)},{label:'Session',value:session||'—'}]}>
  <div className="flex justify-end"><Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
  {loading?<Card><p className="text-sm text-muted">Loading your children’s records…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   <Card><label className="block text-sm font-semibold">Child<select value={selectedChild} onChange={e=>setSelectedChild(e.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">All linked children</option>{children.map(child=><option key={child.id} value={child.id}>{name(child)} · {child.class_name}</option>)}</select></label><p className="mt-2 text-xs text-muted">Academic session: {session}</p></Card>
   {!visibleRows.length?<Card><div className="py-8 text-center">{kind==='library'?<Library className="mx-auto h-9 w-9 text-muted"/>:kind==='assignments'?<BookOpen className="mx-auto h-9 w-9 text-muted"/>:<CalendarDays className="mx-auto h-9 w-9 text-muted"/>}<h2 className="mt-3 font-bold">No {kind==='assignments'?'assignments':kind==='library'?'library loans':kind==='exam-timetable'?'examination entries':'timetable entries'} available</h2><p className="mt-2 text-sm text-muted">The school has not published records for your linked children in this session.</p></div></Card>:<div className="grid gap-3">{visibleRows.map(row=><Card key={row.id}><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-bold">{kind==='assignments'?row.title:kind==='library'?row.book?.title:kind==='exam-timetable'?row.exam_title:row.subject?.name||'Class period'}</h3><p className="mt-1 text-xs text-muted">{kind==='assignments'?row.subject?.name||'Subject not specified':kind==='library'?row.book?.author||'Author not listed':kind==='exam-timetable'?(row.subject?.name||'Subject')+' · '+(row.venue||'Venue to be announced'):day(Number(row.weekday))+' · '+(row.room||'Room not specified')}</p></div>{kind==='library'?status(loanIsOverdue(row)?'Overdue':loanIsReturned(row)?'Returned':row.status||'Borrowed',loanIsOverdue(row)?'rose':loanIsReturned(row)?'emerald':'amber'):kind==='assignments'?status(row.due_at&&new Date(row.due_at)<new Date()?'Past due':'Assigned',row.due_at&&new Date(row.due_at)<new Date()?'rose':'gray'):kind==='exam-timetable'?status('Published','emerald'):null}</div>
  {kind==='assignments'&&<><p className="mt-3 whitespace-pre-wrap text-sm">{row.instructions||'No additional instructions.'}</p><p className="mt-3 text-xs text-muted">Due: {row.due_at?new Date(row.due_at).toLocaleString('en-NG'):'No deadline'} · {visibleChildren.filter(child=>child.class_id===row.class_id).map(name).join(', ')}</p><div className="mt-3 border-t pt-3"><h4 className="text-sm font-semibold">Submission progress</h4><div className="mt-2 space-y-2">{visibleChildren.filter(child=>child.class_id===row.class_id).map(child=>{const submission=submissions.find(item=>item.assignment_id===row.id&&item.student_id===child.id);return <div key={child.id} className="rounded-lg bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{name(child)}</span>{status(submission?(submission.status|| (submission.score!==null?'graded':'submitted')).replaceAll('_',' '):'Not submitted',submission?(submission.score!==null?'emerald':'amber'):'gray')}</div>{submission?.submitted_at&&<p className="mt-1 text-xs text-muted">Submitted: {new Date(submission.submitted_at).toLocaleString('en-NG')}</p>}{submission?.score!==null&&submission?.score!==undefined&&<p className="mt-1 text-sm"><b>Score:</b> {submission.score}{row.max_score!==null&&row.max_score!==undefined?' / '+row.max_score:''}</p>}{submission?.feedback&&<p className="mt-1 whitespace-pre-wrap text-sm"><b>Teacher feedback:</b> {submission.feedback}</p>}</div>;})}</div></div></>}
  {kind==='library'&&<div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p><b>Borrowed:</b> {date(row.borrowed_at)}</p><p><b>Due:</b> {date(row.due_at)}</p><p><b>Recorded fine:</b> {money(row.fine)}</p><p><b>Child:</b> {name(childById.get(row.student_id||'')||{first_name:'',last_name:'',class_name:'',class_id:null,id:''})}</p></div>}
  {kind==='timetable'&&<div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p><b>Day:</b> {day(Number(row.weekday))}</p><p><b>Time:</b> {row.starts_at||'—'} – {row.ends_at||'—'}</p><p><b>Child class:</b> {visibleChildren.filter(child=>child.class_id===row.class_id).map(child=>child.class_name).filter(Boolean).join(', ')||'—'}</p></div>}
  {kind==='exam-timetable'&&<div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p><b>Exam type:</b> {(row.exam_type||'other').replaceAll('_',' ').toUpperCase()}</p><p><b>Date:</b> {date(row.exam_date)}</p><p><b>Time:</b> {(row.start_time||'—').slice(0,5)} – {(row.end_time||'—').slice(0,5)}</p><p><b>Class:</b> {visibleChildren.filter(child=>child.class_id===row.class_id).map(child=>child.class_name).filter(Boolean).join(', ')||'—'}</p>{row.instructions&&<p className="sm:col-span-2"><b>Instructions:</b> {row.instructions}</p>}</div>}
  </Card>)}</div>}
  </>}
 </ModulePage>;
}

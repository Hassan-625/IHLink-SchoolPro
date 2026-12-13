import {useCallback,useEffect,useMemo,useState} from 'react';
import {BookOpen,CalendarDays,ClipboardCheck,RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {SchoolClassSelect} from '@/components/SchoolClassSelect';
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolSections} from './schoolShared';

type Scheme={id?:string;school_id?:string;session:string;term:string;class_id:string|null;subject_id:string|null;week_number:number;week_start:string;week_end:string;topic:string;subtopics:string;objectives:string;teaching_activities:string;learning_resources:string;assessment:string;assignment:string;status:string;created_by?:string;review_comment?:string|null;revision?:number};
const blank=(session=''):Scheme=>({session,term:'',class_id:null,subject_id:null,week_number:1,week_start:'',week_end:'',topic:'',subtopics:'',objectives:'',teaching_activities:'',learning_resources:'',assessment:'',assignment:'',status:'draft'});
const input='mt-1 w-full min-w-0 rounded-xl border bg-white p-3 text-sm';
const labelStatus=(s:string)=>({draft:'Draft',submitted:'Awaiting review',approved:'Approved',changes_requested:'Changes requested'}[s]||s.replaceAll('_',' '));
const roleKey=(s:string)=>s.trim().toLowerCase().replaceAll(' ','_');
export function SchoolProSchemeOfWork(){
 const {session:workingSession}=useSchoolSession();const ctx=useSchoolProContext();const {user}=useAuth();
 const role=roleKey(ctx.role);const reviewer=['proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'].includes(role);
 const [classes,setClasses]=useState<any[]>([]),[subjects,setSubjects]=useState<any[]>([]),[allocations,setAllocations]=useState<any[]>([]),[memberId,setMemberId]=useState('');
 const [rows,setRows]=useState<Scheme[]>([]),[form,setForm]=useState<Scheme>(blank(workingSession)),[preview,setPreview]=useState<Scheme|null>(null);
 const [feedback,setFeedback]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [filterClass,setFilterClass]=useState(''),[filterTerm,setFilterTerm]=useState(''),[filterWeek,setFilterWeek]=useState(''),[filterStatus,setFilterStatus]=useState('');
 const fieldLabel='block text-sm font-semibold';
 const reload=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!workingSession){setRows([]);setLoading(false);return;}
  setLoading(true);const r=await supabase.from('schoolpro_schemes_of_work').select('*').eq('school_id',ctx.schoolId).eq('session',workingSession).order('week_number').order('created_at',{ascending:false});
  setLoading(false);if(r.error){setRows([]);setError(customerMessage(r.error.message));}else setRows((r.data||[]) as Scheme[]);
 },[ctx.schoolId,workingSession]);
 useEffect(()=>{let active=true;setLoading(true);setRows([]);setClasses([]);setSubjects([]);setAllocations([]);setMemberId('');setForm(blank(workingSession));setPreview(null);setMessage('');setError('');
  if(!supabase||!ctx.schoolId){setLoading(false);return()=>{active=false};}
  const db=supabase;void Promise.all([
   db.from('schoolpro_classes').select('id,name,arm,level,form_teacher_id,archived_at').eq('school_id',ctx.schoolId).is('archived_at',null).order('name'),
   db.from('schoolpro_subjects').select('id,name').eq('school_id',ctx.schoolId).order('name'),
   db.from('schoolpro_subject_assignments').select('class_id,subject_id,teacher_member_id').eq('school_id',ctx.schoolId).eq('session',workingSession),
   db.from('schoolpro_members').select('id,role').eq('school_id',ctx.schoolId).eq('user_id',user?.id||'').maybeSingle()
  ]).then(([a,b,c,d])=>{if(!active)return;setClasses(a.data||[]);setSubjects(b.data||[]);setAllocations(c.data||[]);setMemberId(d.data?.id||'');if(a.error||b.error||c.error||d.error)setError('Class, subject or staff assignment data could not be fully loaded.');setLoading(false);}).catch(()=>{if(active){setError('Scheme of Work setup could not be loaded.');setLoading(false);}});
  return()=>{active=false};
 },[ctx.schoolId,user?.id,workingSession]);
 useEffect(()=>{void reload();},[reload]);
 useEffect(()=>{setForm(blank(workingSession));setPreview(null);setFilterClass('');setFilterTerm('');setFilterWeek('');setFilterStatus('');},[workingSession]);
 const availableSubjects=useMemo(()=>subjects.filter(s=>reviewer||classes.find(c=>c.id===form.class_id)?.form_teacher_id===memberId||allocations.some(a=>a.class_id===form.class_id&&a.subject_id===s.id&&a.teacher_member_id===memberId)),[subjects,reviewer,classes,form.class_id,memberId,allocations]);
 const visible=rows.filter(r=>(!filterClass||r.class_id===filterClass)&&(!filterTerm||r.term===filterTerm)&&(!filterWeek||String(r.week_number)===filterWeek)&&(!filterStatus||r.status===filterStatus));
 function edit(row:Scheme){setForm({...row});setPreview(null);setMessage('');setError('');}
 async function saveDraft():Promise<string|null>{
  if(!supabase||!ctx.schoolId||busy)return null;
  if(!form.class_id||!form.subject_id||!form.term||!form.session||!form.week_start||!form.week_end||form.week_end<form.week_start||!form.topic.trim()){setError('Complete class, subject, term, week dates and topic. Check that the week end is not before its start.');return null;}
  setBusy(true);setError('');setMessage('');
  try{
   const {data,error:issue}=await supabase.rpc('schoolpro_save_scheme_of_work',{p_id:form.id||null,p_school:ctx.schoolId,p_session:form.session,p_term:form.term,p_class:form.class_id,p_subject:form.subject_id,p_week_number:form.week_number,p_week_start:form.week_start,p_week_end:form.week_end,p_topic:form.topic,p_subtopics:form.subtopics,p_objectives:form.objectives,p_teaching_activities:form.teaching_activities,p_learning_resources:form.learning_resources,p_assessment:form.assessment,p_assignment:form.assignment});
   if(issue)throw issue;const id=String(data);setForm(x=>({...x,id,status:'draft'}));setMessage('Weekly Scheme of Work draft saved.');await reload();return id;
  }catch(e){setError(customerMessage(e instanceof Error?e.message:'The Scheme of Work could not be saved.'));return null;}finally{setBusy(false);}
 }
 async function submit(){
  const id=form.id||await saveDraft();if(!id||!supabase)return;
  setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_submit_scheme_of_work',{p_id:id});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('Scheme of Work submitted to the school for review.');setForm(blank(workingSession));await reload();
 }
 async function review(decision:'approved'|'changes_requested'){
  if(!supabase||!preview?.id||busy)return;setBusy(true);setError('');
  const {error:issue}=await supabase.rpc('schoolpro_review_scheme_of_work',{p_id:preview.id,p_decision:decision,p_comment:feedback});
  setBusy(false);if(issue){setError(customerMessage(issue.message));return;}
  setMessage(decision==='approved'?'Weekly Scheme of Work approved.':'Scheme returned to the teacher with requested changes.');setPreview(null);await reload();
 }
 const statusTone=(s:string)=>s==='approved'?'bg-emerald-50 text-emerald-700':s==='changes_requested'?'bg-amber-50 text-amber-800':s==='submitted'?'bg-blue-50 text-blue-700':'bg-slate-100 text-slate-700';
 return <ModulePage product="schoolpro" sections={schoolSections} title="Weekly Scheme of Work" description="Prepare weekly teaching plans by session, term, class and subject. Teachers submit plans for academic review and approval." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Weekly plans',value:String(rows.length)},{label:'Awaiting review',value:String(rows.filter(r=>r.status==='submitted').length)},{label:'Approved',value:String(rows.filter(r=>r.status==='approved').length)},{label:'Changes requested',value:String(rows.filter(r=>r.status==='changes_requested').length)}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void reload()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div>
  <div className="grid min-w-0 gap-5 xl:grid-cols-2">
   <Card><div className="flex items-center gap-2"><BookOpen className="h-5 w-5"/><h2 className="text-lg font-bold">{form.id?'Edit weekly plan':'Prepare weekly plan'}</h2></div><p className="mt-1 text-sm text-muted">A weekly plan is separate from daily lesson notes. Save a draft or submit it for academic review.</p>
    <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
     <label className={fieldLabel+' sm:col-span-2'}>Academic session<AcademicPeriodSelect kind="session" label="" value={form.session} onChange={e=>setForm(x=>({...x,session:e.target.value}))}/></label>
     <label className={fieldLabel}>Term<AcademicPeriodSelect kind="term" label="" value={form.term} onChange={e=>setForm(x=>({...x,term:e.target.value}))}/></label>
     <label className={fieldLabel}>Week number<input type="number" min={1} max={53} className={input} value={form.week_number} onChange={e=>setForm(x=>({...x,week_number:Number(e.target.value)}))}/></label>
     <SchoolClassSelect classes={classes} value={form.class_id||''} onChange={id=>setForm(x=>({...x,class_id:id||null,subject_id:null}))}/>
     <label className={fieldLabel}>Subject<select className={input} value={form.subject_id||''} onChange={e=>setForm(x=>({...x,subject_id:e.target.value||null}))}><option value="">Select subject</option>{availableSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
     <label className={fieldLabel}>Week starts<input type="date" className={input} value={form.week_start} onChange={e=>setForm(x=>({...x,week_start:e.target.value}))}/></label>
     <label className={fieldLabel}>Week ends<input type="date" className={input} value={form.week_end} onChange={e=>setForm(x=>({...x,week_end:e.target.value}))}/></label>
     <label className={fieldLabel+' sm:col-span-2'}>Topic / theme<input maxLength={250} className={input} value={form.topic} onChange={e=>setForm(x=>({...x,topic:e.target.value}))}/></label>
    </div>
    <div className="mt-4 space-y-3">
     <label className={fieldLabel}>Subtopics / content breakdown<textarea rows={3} className={input} value={form.subtopics} onChange={e=>setForm(x=>({...x,subtopics:e.target.value}))}/></label>
     <label className={fieldLabel}>Learning objectives<textarea rows={3} className={input} value={form.objectives} onChange={e=>setForm(x=>({...x,objectives:e.target.value}))}/></label>
     <label className={fieldLabel}>Teaching and learning activities<textarea rows={4} className={input} value={form.teaching_activities} onChange={e=>setForm(x=>({...x,teaching_activities:e.target.value}))}/></label>
     <label className={fieldLabel}>Learning resources / instructional materials<textarea rows={3} className={input} value={form.learning_resources} onChange={e=>setForm(x=>({...x,learning_resources:e.target.value}))}/></label>
     <label className={fieldLabel}>Assessment / evaluation<textarea rows={3} className={input} value={form.assessment} onChange={e=>setForm(x=>({...x,assessment:e.target.value}))}/></label>
     <label className={fieldLabel}>Assignment / homework<textarea rows={3} className={input} value={form.assignment} onChange={e=>setForm(x=>({...x,assignment:e.target.value}))}/></label>
    </div>
    <div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy||loading} onClick={()=>void saveDraft()}>{busy?'Saving…':'Save draft'}</Button><Button disabled={busy||loading} variant="secondary" onClick={()=>void submit()}>Submit for review</Button><Button disabled={busy} variant="secondary" onClick={()=>setForm(blank(workingSession))}>New plan</Button></div>
   </Card>
   <Card><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Weekly plan register</h2><CalendarDays className="h-5 w-5 text-muted"/></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2"><SchoolClassSelect classes={classes} value={filterClass} emptyLabel="All classes" onChange={setFilterClass}/><AcademicPeriodSelect kind="term" label="Filter term" value={filterTerm} onChange={e=>setFilterTerm(e.target.value)}/><label className={fieldLabel}>Week number<select className={input} value={filterWeek} onChange={e=>setFilterWeek(e.target.value)}><option value="">All weeks</option>{Array.from({length:53},(_,i)=>i+1).map(n=><option key={n} value={n}>Week {n}</option>)}</select></label><label className={fieldLabel}>Status<select className={input} value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}><option value="">All statuses</option>{['draft','submitted','approved','changes_requested'].map(s=><option key={s} value={s}>{labelStatus(s)}</option>)}</select></label></div>
    {loading?<p className="mt-4 text-sm">Loading weekly plans…</p>:!visible.length?<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-muted">No weekly schemes found for this session and filter.</p>:<div className="mt-4 divide-y">{visible.map(row=><article key={row.id} className="py-4 first:pt-1"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold">{row.topic}</h3><p className="mt-1 text-sm text-muted">{classes.find(c=>c.id===row.class_id)?.name||'Class'} · {subjects.find(s=>s.id===row.subject_id)?.name||'Subject'}</p><p className="mt-1 text-xs text-muted">{row.term} {row.session} · Week {row.week_number} · {row.week_start} to {row.week_end} · Revision {row.revision||1}</p></div><span className={'rounded-full px-2.5 py-1 text-xs font-semibold '+statusTone(row.status)}>{labelStatus(row.status)}</span></div><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={()=>{setPreview(row);setFeedback(row.review_comment||'');}}>View plan</Button>{['draft','changes_requested'].includes(row.status)&&row.created_by===user?.id&&<Button size="sm" variant="secondary" onClick={()=>edit(row)}>Edit draft</Button>}</div></article>)}</div>}
   </Card>
  </div>
  {preview&&<Card><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Review weekly plan</h2><Button size="sm" variant="secondary" onClick={()=>setPreview(null)}>Close</Button></div><h3 className="mt-3 font-semibold">{preview.topic}</h3><p className="mt-1 text-sm text-muted">{classes.find(c=>c.id===preview.class_id)?.name} · {subjects.find(s=>s.id===preview.subject_id)?.name} · {preview.term} {preview.session} · Week {preview.week_number} · {preview.week_start} to {preview.week_end}</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{[['Subtopics',preview.subtopics],['Learning objectives',preview.objectives],['Teaching activities',preview.teaching_activities],['Resources',preview.learning_resources],['Assessment',preview.assessment],['Assignment',preview.assignment]].map(([title,value])=><section key={title} className="rounded-xl border p-3"><h4 className="font-semibold">{title}</h4><p className="mt-2 whitespace-pre-wrap text-sm">{value||'—'}</p></section>)}</div>{preview.review_comment&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">Previous review: {preview.review_comment}</p>}{reviewer&&preview.status==='submitted'&&<div className="mt-4 border-t pt-4"><label className={fieldLabel}>Review comment<textarea rows={3} className={input} value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="Explain any required changes."/></label><div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void review('approved')} leftIcon={<ClipboardCheck className="h-4 w-4"/>}>Approve plan</Button><Button disabled={busy} variant="secondary" onClick={()=>void review('changes_requested')}>Request changes</Button></div></div>}</Card>}
 </ModulePage>;
}

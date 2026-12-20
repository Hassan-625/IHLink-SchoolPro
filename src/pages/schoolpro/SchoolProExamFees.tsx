import {useCallback,useEffect,useMemo,useState} from 'react';
import {ModulePage} from '@/components/ModulePage';
import {useSessionDraftState} from '@/hooks/useSessionDraftState';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {schoolSections} from './schoolShared';
import {customerMessage} from '@/lib/customerMessage';
import {SchoolClassNameSelect} from '@/components/SchoolClassNameSelect';

type Student={id:string;first_name:string;last_name:string;admission_number:string;class_name:string;class_id:string|null};
type Schedule={id:string;exam_type:string;session:string;candidate_class:string;amount:number;due_date:string|null;created_at:string};
type Candidate={id:string;registration_number:string|null;status:string;invoice_id:string;student_id:string;schedule_id:string;invoice_status:string;amount_due:number;amount_paid:number};
const examTypes=[['common_entrance','Common Entrance'],['jssce','JSSCE'],['waec','WAEC'],['neco','NECO'],['gce','GCE'],['nabteb','NABTEB']];
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);
const field='w-full rounded-lg border border-border bg-white p-2.5 text-sm';
export function SchoolProExamFees(){
 const {profile}=useAuth();const ctx=useSchoolProContext();const schoolId=ctx.schoolId;
 const [students,setStudents]=useState<Student[]>([]),[classes,setClasses]=useState<{id:string;name:string;arm:string;level:string}[]>([]),[schedules,setSchedules]=useState<Schedule[]>([]),[candidates,setCandidates]=useState<Candidate[]>([]);
 const [exam,setExam]=useSessionDraftState(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:exam`,'common_entrance'),[session,setSession]=useSessionDraftState(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:session`,''),[candidateClass,setCandidateClass]=useSessionDraftState(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:class`,''),[amount,setAmount]=useSessionDraftState(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:amount`,''),[dueDate,setDueDate]=useSessionDraftState(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:due-date`,''),[selected,setSelected]=useSessionDraftState<string[]>(`schoolpro:exam-fees:${ctx.schoolId||'no-school'}`+`:selected-candidates`,[]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState<{error:boolean;text:string}|null>(null);
 const load=useCallback(async()=>{
  if(!supabase||!schoolId)return;
  const db=supabase as any;const [s,e,c,cl]=await Promise.all([
   db.from('schoolpro_students').select('id,first_name,last_name,admission_number,class_name,class_id').eq('school_id',schoolId).eq('status','active').order('class_name').order('last_name'),
   db.from('schoolpro_exam_fee_schedules').select('id,exam_type,session,candidate_class,amount,due_date,created_at').eq('school_id',schoolId).order('created_at',{ascending:false}),
   db.from('schoolpro_exam_candidates').select('id,registration_number,status,invoice_id,student_id,schedule_id').eq('school_id',schoolId),
   db.from('schoolpro_classes').select('id,name,arm,level').eq('school_id',schoolId).is('archived_at',null).order('name').order('arm')
  ]);
  const error=s.error||e.error||c.error||cl.error;if(error)setMessage({error:true,text:customerMessage(error.message)});
  setStudents((s.data||[]) as Student[]);setClasses((cl.data||[]) as {id:string;name:string;arm:string;level:string}[]);setSchedules(((e.data||[]) as any[]).map(x=>({...x,amount:Number(x.amount)})));const candidateRows=(c.data||[]) as any[];const invoiceIds=candidateRows.map(x=>x.invoice_id);const invoiceResult=invoiceIds.length?await db.from('schoolpro_invoices').select('id,status,amount_due,amount_paid').in('id',invoiceIds):{data:[],error:null};if(invoiceResult.error)setMessage({error:true,text:customerMessage(invoiceResult.error.message)});const invoiceMap=new Map((invoiceResult.data||[]).map((x:any)=>[x.id,x]));setCandidates(candidateRows.map(x=>{const i=invoiceMap.get(x.invoice_id) as any;return {...x,invoice_status:i?.status||'unknown',amount_due:Number(i?.amount_due||0),amount_paid:Number(i?.amount_paid||0)}}));
 },[schoolId]);
 useEffect(()=>{void load()},[load]);
 const eligibleClasses=useMemo(()=>classes.filter(c=>exam==='common_entrance'?/^primary\b/i.test(c.name):exam==='jssce'?/^jss\s*3\b/i.test(c.name):/^sss\s*3\b/i.test(c.name)),[classes,exam]);
 const eligible=useMemo(()=>students.filter(s=>!!candidateClass&&classes.some(c=>c.id===s.class_id&&c.name===candidateClass)),[students,classes,candidateClass]);
 async function create(){
  if(!supabase||!schoolId||busy)return;
  if(!session.trim()||!candidateClass||!amount||Number(amount)<=0||!selected.length){setMessage({error:true,text:'Select an examination, session, class, amount and at least one candidate.'});return;}
  setBusy(true);setMessage(null);
  const {data,error}=await (supabase as any).rpc('schoolpro_create_exam_schedule',{p_school:schoolId,p_exam_type:exam,p_session:session,p_candidate_class:candidateClass,p_amount:Number(amount),p_due_date:dueDate||null,p_student_ids:selected});
  setBusy(false);
  if(error){setMessage({error:true,text:customerMessage(error.message)});return;}
  setMessage({error:false,text:`${data?.candidates_created||selected.length} candidate invoice(s) created. Parents can view and pay them from School Payments.`});
  setSelected([]);setAmount('');setDueDate('');await load();
 }
 const name=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' '):'School User';
 return <ModulePage product="schoolpro" sections={schoolSections} title="Examination Fees & Candidates" description="Configure external examination charges, register eligible candidates and issue parent-visible invoices." userName={name||'School User'} userRole="School Finance" metrics={[{label:'Schedules',value:String(schedules.length)},{label:'Registered candidates',value:String(candidates.filter(c=>c.status==='registered').length)},{label:'Paid invoices',value:String(candidates.filter(c=>c.invoice_status==='paid').length)},{label:'Outstanding invoices',value:String(candidates.filter(c=>['unpaid','part_paid'].includes(c.invoice_status)).length)}]}>
 {message&&<div className={`rounded-xl border p-3 text-sm ${message.error?'border-rose-200 bg-rose-50 text-rose-700':'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{message.text}</div>}
 {!schoolId?<Card><p className="text-sm text-muted">Select a school workspace to manage examination fees.</p></Card>:<>
 <Card><h3 className="font-bold">Create examination schedule and register candidates</h3><p className="mt-1 text-sm text-muted">Each selected candidate receives an examination invoice in the existing SchoolPro finance ledger. Candidate selection covers active students in the chosen class across all its arms.</p>
 <div className="mt-4 grid gap-3 md:grid-cols-2">
 <label className="text-sm">Examination<select className={field} value={exam} onChange={e=>{setExam(e.target.value);setCandidateClass('');setSelected([])}}>{examTypes.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className="text-sm">Academic session<input className={field} placeholder="e.g. 2026/2027" value={session} onChange={e=>{setSession(e.target.value);setSelected([])}}/></label>
 <div className="text-sm"><p className="mb-1 font-medium">Candidate section and class</p><SchoolClassNameSelect key={exam} classes={eligibleClasses} value={candidateClass} onChange={name=>{setCandidateClass(name);setSelected([])}}/><p className="mt-1 text-xs text-muted">Only examination-eligible classes are shown. One examination fee schedule can cover candidates in every arm of the selected class.</p></div>
 <label className="text-sm">Examination charge (₦)<input className={field} type="number" min="1" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
 <label className="text-sm">Payment deadline<input className={field} type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
 </div>
 <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><b className="text-sm">Eligible students ({eligible.length})</b><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={()=>setSelected(eligible.map(s=>s.id))} disabled={!eligible.length}>Select class</Button><Button size="sm" variant="secondary" onClick={()=>setSelected([])} disabled={!selected.length}>Clear</Button></div></div>
 <div className="mt-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border p-3">{eligible.map(s=><label key={s.id} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(current=>e.target.checked?[...current,s.id]:current.filter(id=>id!==s.id))}/><span className="min-w-0 flex-1">{s.last_name} {s.first_name}<span className="block text-xs text-muted">{s.admission_number} · {s.class_name}</span></span></label>)}{!eligible.length&&<p className="text-sm text-muted">Choose a class to load eligible students.</p>}</div>
 <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><span className="text-sm">{selected.length} selected · {money(Number(amount||0)*selected.length)} total</span><Button onClick={()=>void create()} disabled={busy||!selected.length}>{busy?'Creating…':'Create schedule & invoices'}</Button></div>
 </Card>
 <Card><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">Examination schedules</h3><p className="text-sm text-muted">Schedules and candidate counts for this school.</p></div><Button size="sm" variant="secondary" onClick={()=>void load()}>Refresh</Button></div>
 <div className="mt-4 space-y-3">{schedules.map(s=>{const rows=candidates.filter(c=>c.schedule_id===s.id);return <div key={s.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{examTypes.find(([v])=>v===s.exam_type)?.[1]||s.exam_type}</b><p className="text-sm text-muted">{s.session} · {s.candidate_class} · Due {s.due_date||'Not set'}</p></div><b>{money(s.amount)} per candidate</b></div><p className="mt-2 text-sm">{rows.length} candidate(s) · {rows.filter(c=>c.invoice_status==='paid').length} paid · {rows.filter(c=>['unpaid','part_paid'].includes(c.invoice_status)).length} outstanding</p>{rows.length>0&&<div className="mt-2 space-y-1">{rows.map(c=>{const student=students.find(s=>s.id===c.student_id);return <div key={c.id} className="flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{student?student.last_name+' '+student.first_name:'Candidate'}{c.registration_number?' · '+c.registration_number:''}</span><span>{c.invoice_status.replaceAll('_',' ')} · {money(Math.max(0,c.amount_due-c.amount_paid))} balance</span></div>})}</div>}</div>})}{!schedules.length&&<p className="text-sm text-muted">No examination schedules created yet.</p>}</div>
 </Card>
 </>}
 </ModulePage>;
}

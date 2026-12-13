import {useCallback,useEffect,useMemo,useState} from 'react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {schoolSections} from './schoolShared';
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {customerMessage} from '@/lib/customerMessage';

type Student={id:string;first_name:string;last_name:string;admission_number:string;class_name:string};
type Schedule={id:string;exam_type:string;session:string;candidate_class:string;amount:number;due_date:string|null;created_at:string};
type Candidate={id:string;registration_number:string|null;status:string;invoice_id:string;student_id:string;schedule_id:string};
const examTypes=[['common_entrance','Common Entrance'],['jssce','JSSCE'],['waec','WAEC'],['neco','NECO'],['gce','GCE'],['nabteb','NABTEB']];
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);
const field='w-full rounded-lg border border-border bg-white p-2.5 text-sm';
export function SchoolProExamFees(){
 const {profile}=useAuth();const ctx=useSchoolProContext();const schoolId=ctx.schoolId;
 const [students,setStudents]=useState<Student[]>([]),[schedules,setSchedules]=useState<Schedule[]>([]),[candidates,setCandidates]=useState<Candidate[]>([]);
 const [exam,setExam]=useState('common_entrance'),[session,setSession]=useState(''),[candidateClass,setCandidateClass]=useState(''),[amount,setAmount]=useState(''),[dueDate,setDueDate]=useState(''),[selected,setSelected]=useState<string[]>([]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState<{error:boolean;text:string}|null>(null);
 const load=useCallback(async()=>{
  if(!supabase||!schoolId)return;
  const [s,e,c]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,last_name,admission_number,class_name').eq('school_id',schoolId).eq('status','active').order('class_name').order('last_name'),
   supabase.from('schoolpro_exam_fee_schedules').select('id,exam_type,session,candidate_class,amount,due_date,created_at').eq('school_id',schoolId).order('created_at',{ascending:false}),
   supabase.from('schoolpro_exam_candidates').select('id,registration_number,status,invoice_id,student_id,schedule_id').eq('school_id',schoolId)
  ]);
  const error=s.error||e.error||c.error;if(error)setMessage({error:true,text:customerMessage(error.message)});
  setStudents((s.data||[]) as Student[]);setSchedules(((e.data||[]) as any[]).map(x=>({...x,amount:Number(x.amount)})));setCandidates((c.data||[]) as Candidate[]);
 },[schoolId]);
 useEffect(()=>{void load()},[load]);
 const classes=useMemo(()=>[...new Set(students.map(s=>s.class_name).filter(Boolean))].sort(),[students]);
 const eligible=useMemo(()=>students.filter(s=>s.class_name===candidateClass),[students,candidateClass]);
 const selectedSchedule=schedules.find(s=>s.id===schedules[0]?.id);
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
 return <ModulePage product="schoolpro" sections={schoolSections} title="Examination Fees & Candidates" description="Configure external examination charges, register eligible candidates and issue parent-visible invoices." userName={name||'School User'} userRole="School Finance" metrics={[{label:'Schedules',value:String(schedules.length)},{label:'Candidates',value:String(candidates.filter(c=>c.status==='registered').length)},{label:'Open candidate invoices',value:String(candidates.length)}]}>
 {message&&<div className={`rounded-xl border p-3 text-sm ${message.error?'border-rose-200 bg-rose-50 text-rose-700':'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{message.text}</div>}
 {!schoolId?<Card><p className="text-sm text-muted">Select a school workspace to manage examination fees.</p></Card>:<>
 <Card><h3 className="font-bold">Create examination schedule and register candidates</h3><p className="mt-1 text-sm text-muted">Each selected candidate receives an examination invoice in the existing SchoolPro finance ledger. Candidate selection is restricted to active students in the chosen class.</p>
 <div className="mt-4 grid gap-3 md:grid-cols-2">
 <label className="text-sm">Examination<select className={field} value={exam} onChange={e=>setExam(e.target.value)}>{examTypes.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className="text-sm">Academic session<input className={field} placeholder="e.g. 2026/2027" value={session} onChange={e=>setSession(e.target.value)}/></label>
 <label className="text-sm">Candidate class<select className={field} value={candidateClass} onChange={e=>{setCandidateClass(e.target.value);setSelected([])}}><option value="">Select class</option>{classes.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
 <label className="text-sm">Examination charge (₦)<input className={field} type="number" min="1" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
 <label className="text-sm">Payment deadline<input className={field} type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
 </div>
 <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><b className="text-sm">Eligible students ({eligible.length})</b><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={()=>setSelected(eligible.map(s=>s.id))} disabled={!eligible.length}>Select class</Button><Button size="sm" variant="secondary" onClick={()=>setSelected([])} disabled={!selected.length}>Clear</Button></div></div>
 <div className="mt-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border p-3">{eligible.map(s=><label key={s.id} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(current=>e.target.checked?[...current,s.id]:current.filter(id=>id!==s.id))}/><span className="min-w-0 flex-1">{s.last_name} {s.first_name}<span className="block text-xs text-muted">{s.admission_number} · {s.class_name}</span></span></label>)}{!eligible.length&&<p className="text-sm text-muted">Choose a class to load eligible students.</p>}</div>
 <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><span className="text-sm">{selected.length} selected · {money(Number(amount||0)*selected.length)} total</span><Button disabled={busy||!selected.length}>{busy?'Creating…':'Create schedule & invoices'}</Button></div>
 </Card>
 <Card><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">Examination schedules</h3><p className="text-sm text-muted">Schedules and candidate counts for this school.</p></div><Button size="sm" variant="secondary" onClick={()=>void load()}>Refresh</Button></div>
 <div className="mt-4 space-y-3">{schedules.map(s=>{const rows=candidates.filter(c=>c.schedule_id===s.id);return <div key={s.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{examTypes.find(([v])=>v===s.exam_type)?.[1]||s.exam_type}</b><p className="text-sm text-muted">{s.session} · {s.candidate_class} · Due {s.due_date||'Not set'}</p></div><b>{money(s.amount)} per candidate</b></div><p className="mt-2 text-sm">{rows.length} registered candidate(s) · {rows.length} invoice(s) issued</p></div>})}{!schedules.length&&<p className="text-sm text-muted">No examination schedules created yet.</p>}</div>
 </Card>
 </>}
 </ModulePage>;
}

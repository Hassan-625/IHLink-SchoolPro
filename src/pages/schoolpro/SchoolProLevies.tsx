import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {SchoolFeeClassTargetSelect} from '@/components/SchoolFeeClassTargetSelect';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {schoolSections} from './schoolShared';
import {customerMessage} from '@/lib/customerMessage';

type LevySchedule={id:string;name:string;class_name:string|null;term:string;session:string;amount:number;due_date:string|null;is_active:boolean;created_at:string};
type LevyItem={fee_structure_id:string;label:string;amount:number};
const levyOptions=['Development Fee','PTA Fee','Computer Fee','Graduation Fee','Magazine Fee','Medical Fee','Excursion Fee','Other Levy'];
const field='w-full rounded-lg border border-border bg-white p-2.5 text-sm';
const money=(value:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(value);

export function SchoolProLevies(){
 const {profile}=useAuth();const ctx=useSchoolProContext();const schoolId=ctx.schoolId;
 const [schedules,setSchedules]=useState<LevySchedule[]>([]),[items,setItems]=useState<LevyItem[]>([]);
 const [levy,setLevy]=useState('Development Fee'),[customName,setCustomName]=useState(''),[className,setClassName]=useState(''),[classTargets,setClassTargets]=useState<string[]|null>(null);
 const [term,setTerm]=useState('First Term'),[session,setSession]=useState(''),[amount,setAmount]=useState(''),[dueDate,setDueDate]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{error:boolean;text:string}|null>(null);
 const load=useCallback(async()=>{
  if(!supabase||!schoolId)return;
  const db=supabase as any;
  const [structureResult,itemResult]=await Promise.all([
   db.from('schoolpro_fee_structures').select('id,name,class_name,term,session,amount,due_date,is_active,created_at').eq('school_id',schoolId).order('created_at',{ascending:false}),
   db.from('schoolpro_fee_items').select('fee_structure_id,label,amount').eq('category','levy')
  ]);
  const error=structureResult.error||itemResult.error;
  if(error){setNotice({error:true,text:customerMessage(error.message)});return;}
  const levyItems=(itemResult.data||[]) as LevyItem[];
  const itemIds=new Set(levyItems.map(item=>item.fee_structure_id));
  const rows=(structureResult.data||[]).filter((row:LevySchedule)=>itemIds.has(row.id)).map((row:LevySchedule)=>({...row,amount:Number(row.amount)}));
  setSchedules(rows);setItems(levyItems);
 },[schoolId]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{setClassName('');setClassTargets(null);},[schoolId]);
 async function create(event:FormEvent){
  event.preventDefault();
  if(!supabase||!schoolId||busy)return;
  const name=levy==='Other Levy'?customName.trim():levy;
  const value=Number(amount);
  if(!name||!session.trim()||!term||!amount.trim()||!Number.isFinite(value)||value<=0||Math.abs(value*100-Math.round(value*100))>0.000001){
   setNotice({error:true,text:'Enter a levy name, academic session and a valid amount greater than zero.'});return;
  }
  const targets=className?[className]:(classTargets||[]);
  if(!targets.length){setNotice({error:true,text:'Select a section or class before creating this levy.'});return;}
  setBusy(true);setNotice(null);
  const {data,error}=await (supabase as any).rpc('create_schoolpro_fee_bundle',{
   p_school:schoolId,p_name:name,p_classes:targets,p_term:term,p_session:session.trim(),p_due:dueDate||null,
   p_items:[{label:name,amount:value,category:'levy',is_optional:false}]
  });
  setBusy(false);
  if(error){setNotice({error:true,text:customerMessage(error.message)});return;}
  setNotice({error:false,text:'"'+name+'" was configured. The fee schedule and eligible student invoices have been created in the existing SchoolPro finance ledger.'});
  setAmount('');setDueDate('');setCustomName('');await load();
 }
 const name=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:'School User';
 return <ModulePage product="schoolpro" sections={schoolSections} title="School Levies" description="Configure school-specific levies by academic period and class, then bill eligible students through the existing finance ledger." userName={name} userRole="School Finance" metrics={[{label:'Levy schedules',value:String(schedules.length)},{label:'Active schedules',value:String(schedules.filter(row=>row.is_active).length)},{label:'Configured levy items',value:String(items.length)}]}>
  {notice&&<div role="status" className={'rounded-xl border p-3 text-sm '+(notice.error?'border-rose-200 bg-rose-50 text-rose-700':'border-emerald-200 bg-emerald-50 text-emerald-700')}>{notice.text}</div>}
  {!schoolId?<Card><p className="text-sm text-muted">Select a school workspace to configure levies.</p></Card>:<>
   <Card>
    <h3 className="font-bold">Create a levy schedule</h3>
    <p className="mt-1 text-sm text-muted">Each levy is a required charge. Configure it once for a class and it applies to every arm of that class. You can configure different amounts for different terms, sessions and classes.</p>
    <form onSubmit={create} className="mt-4 grid gap-3 md:grid-cols-2">
     <label className="text-sm font-medium">Levy type<select className={field} value={levy} onChange={event=>setLevy(event.target.value)}>{levyOptions.map(option=><option key={option}>{option}</option>)}</select></label>
     {levy==='Other Levy'&&<label className="text-sm font-medium">Custom levy name<input required maxLength={100} className={field} value={customName} onChange={event=>setCustomName(event.target.value)} placeholder="Enter levy name"/></label>}
     <label className="text-sm font-medium">Amount (₦)<input required type="number" min="0.01" step="0.01" className={field} value={amount} onChange={event=>setAmount(event.target.value)} placeholder="e.g. 5000"/></label>
     <label className="text-sm font-medium">Academic session<input required maxLength={20} className={field} value={session} onChange={event=>setSession(event.target.value)} placeholder="e.g. 2026/2027"/></label>
     <label className="text-sm font-medium">Term<select className={field} value={term} onChange={event=>setTerm(event.target.value)}>{['First Term','Second Term','Third Term','Annual','One-time'].map(value=><option key={value}>{value}</option>)}</select></label>
     <label className="text-sm font-medium">Due date<input type="date" className={field} value={dueDate} onChange={event=>setDueDate(event.target.value)}/></label>
     <div className="md:col-span-2"><label className="mb-1 block text-sm font-medium">Section and class</label><SchoolFeeClassTargetSelect schoolId={schoolId} onChange={value=>setClassName(value)} onTargetsChange={setClassTargets}/><p className="mt-1 text-xs text-muted">Choose a class to cover all its arms, or choose a section to create one levy schedule for each class in that section. A class or section is required; school-wide levies must be configured explicitly per class.</p></div>
     <div className="md:col-span-2"><Button disabled={busy}>{busy?'Creating levy…':'Create levy and invoices'}</Button></div>
    </form>
   </Card>
   <Card>
    <h3 className="font-bold">Configured levy schedules</h3>
    <p className="mt-1 text-sm text-muted">Existing levy schedules and their billing scope.</p>
    {schedules.length===0?<p className="mt-4 text-sm text-muted">No levy schedules have been configured for this school yet.</p>:<div className="mt-4 space-y-3">{schedules.map(row=><div key={row.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{row.name}</p><p className="text-xs text-muted">{row.session} · {row.term} · {row.class_name||'Legacy school-wide schedule'}</p></div><span className="text-sm font-semibold">{money(row.amount)}</span></div><div className="mt-2 flex flex-wrap gap-3 text-xs text-muted"><span>{row.due_date?'Due '+row.due_date:'No due date'}</span><span>{row.is_active?'Active':'Inactive'}</span></div></div>)}</div>}
   </Card>
  </>}
 </ModulePage>;
}

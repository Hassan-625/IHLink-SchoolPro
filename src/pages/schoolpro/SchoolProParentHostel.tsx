import {useEffect,useMemo,useState} from 'react';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {Home,RefreshCw,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string};
type Allocation={id:string;student_id:string;session:string;active:boolean;room?:{hostel_name?:string|null;room?:string|null;fee?:number|null}|null};
const childName=(c:Child)=>[c.first_name,c.middle_name,c.last_name].filter(Boolean).join(' ');

export function SchoolProParentHostel(){
 const {user}=useAuth();const ctx=useSchoolProContext();const {session}=useSchoolSession();
 const [children,setChildren]=useState<Child[]>([]),[allocations,setAllocations]=useState<Allocation[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [selected,setSelected]=useParentPortalSelection(ctx.schoolId,user?.id);
 async function load(){
  if(!supabase||!user||!ctx.schoolId||!session){setChildren([]);setAllocations([]);setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setAllocations([]);setLoading(false);return;}
  const ids=[...new Set((links.data||[]).map(x=>x.student_id))];
  if(!ids.length){setChildren([]);setAllocations([]);setSelected('');setLoading(false);return;}
  const [students,rooms]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   supabase.from('schoolpro_hostel_allocations').select('id,student_id,session,active,room:schoolpro_hostel_rooms(hostel_name,room,fee)').eq('school_id',ctx.schoolId).eq('session',session).eq('active',true).in('student_id',ids)
  ]);
  if(students.error||rooms.error){setError(customerMessage(students.error?.message||rooms.error?.message||'Unable to load boarding details.'));setChildren([]);setAllocations([]);}
  else{setChildren((students.data||[]) as Child[]);setAllocations((rooms.data||[]) as Allocation[]);setSelected(current=>ids.includes(current)?current:'');}
  setLoading(false);
 }
 useEffect(()=>{void load();},[user?.id,ctx.schoolId,session]);
 const visible=useMemo(()=>allocations.filter(a=>!selected||a.student_id===selected),[allocations,selected]);
 const byId=new Map(children.map(c=>[c.id,c]));
 return <ModulePage product="schoolpro" sections={parentSections} title="Hostel & Boarding" description="Read-only boarding and room allocation details for your linked children." userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:'Active allocations',value:String(allocations.length)},{label:'Academic session',value:session||'—'}]}>
  <div className="flex justify-end"><Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
  {loading?<Card><p className="text-sm text-muted">Loading boarding details…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   <Card><label className="block text-sm font-semibold">Child<select value={selected} onChange={e=>setSelected(e.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">All linked children</option>{children.map(c=><option key={c.id} value={c.id}>{childName(c)} · {c.class_name}</option>)}</select></label><p className="mt-2 text-xs text-muted">Academic session: {session}</p></Card>
   {!visible.length?<Card><div className="py-8 text-center"><Home className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No active hostel allocation</h2><p className="mt-2 text-sm text-muted">No boarding room has been allocated to {selected?'this child':'your linked children'} for this academic session.</p></div></Card>:<div className="grid gap-3">{visible.map(a=>{const c=byId.get(a.student_id);return <Card key={a.id}><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{c?childName(c):'Linked child'}</h3><p className="mt-1 text-sm text-muted">{c?.class_name||'Class not listed'}</p></div>{status('Active','emerald')}</div><div className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><p><b>Hostel:</b> {a.room?.hostel_name||'Not specified'}</p><p><b>Room:</b> {a.room?.room||'Not specified'}</p><p><b>Boarding fee:</b> {a.room?.fee==null?'Not specified':new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(a.room.fee))}</p><p><b>Session:</b> {a.session}</p></div></Card>;})}</div>}
  </>}
 </ModulePage>;
}

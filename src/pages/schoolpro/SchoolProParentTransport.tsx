import {useCallback,useEffect,useMemo,useState} from 'react';
import {Bus,MapPin,Phone,RefreshCw,Users,Truck} from 'lucide-react';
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

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string};
type Route={name:string;vehicle?:string|null;driver_name?:string|null;driver_phone?:string|null;fee?:number|null;active:boolean};
type Assignment={id:string;student_id:string;route_id:string;pickup_point?:string|null;active:boolean;session?:string|null;term?:string|null;route?:Route|null};
const childName=(child:Child)=>[child.first_name,child.middle_name,child.last_name].filter(Boolean).join(' ');
const money=(amount?:number|null)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(amount||0));

export function SchoolProParentTransport(){
 const {user}=useAuth();const ctx=useSchoolProContext();const {session}=useSchoolSession();const [selectedChild,setSelectedChild]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [children,setChildren]=useState<Child[]>([]),[assignments,setAssignments]=useState<Assignment[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setChildren([]);setAssignments([]);setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setAssignments([]);setLoading(false);return;}
  const ids=[...new Set((links.data||[]).map(link=>link.student_id))];
  if(!ids.length){setChildren([]);setAssignments([]);setSelectedChild('');setLoading(false);return;}
  const [studentResult,transportResult]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   supabase.from('schoolpro_student_transport').select('id,student_id,route_id,pickup_point,active,session,term,route:schoolpro_transport_routes!schoolpro_student_transport_route_id_fkey(name,vehicle,driver_name,driver_phone,fee,active)').eq('school_id',ctx.schoolId).eq('active',true).in('student_id',ids).order('session',{ascending:false})
  ]);
  const issue=studentResult.error||transportResult.error;
  if(issue){setError(customerMessage(issue.message));setChildren([]);setAssignments([]);setLoading(false);return;}
  const linked=(studentResult.data||[]) as Child[];
  setChildren(linked);setSelectedChild(current=>linked.some(child=>child.id===current)?current:'');
  setAssignments((transportResult.data||[]) as unknown as Assignment[]);
  setLoading(false);
 },[user?.id,ctx.schoolId]);
 useEffect(()=>{void load();},[load]);
 const visibleChildren=useMemo(()=>children.filter(child=>!selectedChild||child.id===selectedChild),[children,selectedChild]);
 const childIds=new Set(visibleChildren.map(child=>child.id));
 const visibleAssignments=assignments.filter(item=>childIds.has(item.student_id)&&Boolean(item.route?.active)&&(!session||!item.session||item.session===session));
 const childById=new Map(children.map(child=>[child.id,child]));
 return <ModulePage product="schoolpro" sections={parentSections} title="Children’s Transport" description="View transport arrangements recorded by the school for your linked children. Parent access is read-only." userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:'Active assignments',value:String(visibleAssignments.length)},{label:'Academic session',value:session||'—'}]}>
  <div className="flex justify-end"><Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh transport</Button></div>
  {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
  {loading?<Card><p className="text-sm text-muted">Loading your children’s transport arrangements…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   <Card><label className="block text-sm font-semibold">Child<select value={selectedChild} onChange={event=>setSelectedChild(event.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">All linked children</option>{children.map(child=><option key={child.id} value={child.id}>{childName(child)} · {child.class_name}</option>)}</select></label><p className="mt-2 text-xs text-muted">Only active transport assignments for your linked children are shown. {session?'Academic session: '+session+'.':''}</p></Card>
   {!visibleAssignments.length?<Card><div className="py-8 text-center"><Bus className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No active transport assignment</h2><p className="mt-2 text-sm text-muted">The school has not assigned an active transport route to the selected child or children for this session.</p></div></Card>:<div className="grid gap-3">{visibleAssignments.map(item=>{const child=childById.get(item.student_id);const route=item.route;return <Card key={item.id}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-muted">{child?childName(child):'Linked child'} · {child?.class_name||'—'}</p><h2 className="mt-1 text-lg font-bold">{route?.name||'Assigned transport route'}</h2><p className="mt-1 text-sm text-muted">{[item.session,item.term].filter(Boolean).join(' · ')||'Current assignment'}</p></div>{status('Active','emerald')}</div><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="font-semibold">Pickup point</p><p className="text-muted">{item.pickup_point||'Not specified by the school'}</p></div></div><div className="flex items-start gap-2 text-sm"><Truck className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="font-semibold">Vehicle</p><p className="text-muted">{route?.vehicle||'Not specified by the school'}</p></div></div><div className="flex items-start gap-2 text-sm"><Users className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="font-semibold">Driver</p><p className="text-muted">{route?.driver_name||'Not specified by the school'}</p></div></div><div className="flex items-start gap-2 text-sm"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="font-semibold">Driver contact</p>{route?.driver_phone?<a className="text-primary underline" href={'tel:'+route.driver_phone}>{route.driver_phone}</a>:<p className="text-muted">Not specified by the school</p>}</div></div><div className="flex items-start gap-2 text-sm"><span className="mt-0.5 text-muted">₦</span><div><p className="font-semibold">Route fee</p><p className="text-muted">{route?.fee===undefined||route?.fee===null?'Not specified by the school':money(route.fee)}</p><p className="text-xs text-muted">School-set route fee; check the Fees page for billed and outstanding amounts.</p></div></div></div></Card>})}</div>}
  </>}
 </ModulePage>;
}

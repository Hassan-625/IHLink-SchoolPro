import {useCallback,useEffect,useMemo,useState} from 'react';
import {CheckCircle2,RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections} from './schoolShared';

type Student={id:string;first_name:string;last_name:string;class_name:string};
type Update={id:string;student_id:string;title:string;category:string;parent_safe_summary:string;support_action:string|null;follow_up_at:string|null;published_at:string};
type Acknowledgement={behaviour_update_id:string;acknowledged_at:string};
const stamp=(v:string)=>new Date(v).toLocaleDateString('en-NG',{day:'2-digit',month:'short',year:'numeric'});
const label=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
export function SchoolProParentBehaviour(){
 const {user,profile}=useAuth();const ctx=useSchoolProContext();const [selectedChild,setSelectedChild]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [students,setStudents]=useState<Student[]>([]),[rows,setRows]=useState<Update[]>([]);
 const [acknowledgements,setAcknowledgements]=useState<Acknowledgement[]>([]);
 const [busy,setBusy]=useState(false),[ackBusyId,setAckBusyId]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setStudents([]);setRows([]);setAcknowledgements([]);setBusy(false);return;}
  setBusy(true);setMessage('');
  try{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(links.error)throw links.error;
   const ids=[...new Set((links.data||[]).map(x=>x.student_id))];
   if(!ids.length){setStudents([]);setRows([]);setAcknowledgements([]);setSelectedChild('');return;}
   const [s,u,a]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids),
    supabase.from('schoolpro_family_behaviour_updates').select('id,student_id,title,category,parent_safe_summary,support_action,follow_up_at,published_at').eq('school_id',ctx.schoolId).in('student_id',ids).eq('published',true).order('published_at',{ascending:false}),
    supabase.from('schoolpro_family_behaviour_acknowledgements').select('behaviour_update_id,acknowledged_at').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id)
   ]);
   if(s.error||u.error||a.error)throw s.error||u.error||a.error;
   const studentRows=(s.data||[]) as Student[];
   setStudents(studentRows);setRows((u.data||[]) as Update[]);setAcknowledgements((a.data||[]) as Acknowledgement[]);
   setSelectedChild(current=>ids.includes(current)?current:'');
  }catch(e:any){setMessage(customerMessage(e?.message||'Behaviour updates could not be loaded.'));}
  finally{setBusy(false);}
 },[user?.id,ctx.schoolId]);
 useEffect(()=>{void load();},[load]);
 const names=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const ackMap=useMemo(()=>new Map(acknowledgements.map(a=>[a.behaviour_update_id,a.acknowledged_at])),[acknowledgements]);
 const visible=rows.filter(x=>!selectedChild||x.student_id===selectedChild);
 const userName=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:'Parent';
 async function acknowledge(row:Update){
  if(!supabase||!user||!ctx.schoolId||ackMap.has(row.id)||ackBusyId)return;
  setAckBusyId(row.id);setMessage('');
  const {data,error}=await supabase.from('schoolpro_family_behaviour_acknowledgements').insert({school_id:ctx.schoolId,behaviour_update_id:row.id,student_id:row.student_id,guardian_user_id:user.id}).select('behaviour_update_id,acknowledged_at').single();
  setAckBusyId('');
  if(error){setMessage(customerMessage(error.message));return;}
  setAcknowledgements(current=>[...current,data as Acknowledgement]);
  setMessage('Update acknowledged. The school can now see that your family has received it.');
 }
 return <ModulePage product="schoolpro" sections={parentSections} title="Behaviour & Wellbeing Updates" description="Read school-published updates about your linked children's behaviour support, positive development and follow-up actions." userName={userName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(students.length)},{label:'Published updates',value:String(visible.length)},{label:'Acknowledged',value:String(visible.filter(x=>ackMap.has(x.id)).length)}]}>
  <div className="flex flex-wrap justify-end gap-2"><select aria-label="Filter by child" className="rounded-lg border px-3 py-2 text-sm" value={selectedChild} onChange={e=>setSelectedChild(e.target.value)}><option value="all">All children</option>{students.map(s=><option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}</select><Button size="sm" variant="secondary" disabled={busy} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {busy&&!students.length?<Card><p className="text-sm text-muted">Loading your children's behaviour and wellbeing updates…</p></Card>:<div className="grid gap-3">{visible.map(row=>{const child=names.get(row.student_id),acknowledgedAt=ackMap.get(row.id);return <Card key={row.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold">{row.title}</h3><p className="text-xs text-muted">{child?child.first_name+' '+child.last_name:'Linked child'} · {child?.class_name||''} · {label(row.category)} · Published {stamp(row.published_at)}</p></div>{acknowledgedAt?<span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5"/>Acknowledged {stamp(acknowledgedAt)}</span>:<Button size="sm" variant="secondary" disabled={!!ackBusyId} onClick={()=>void acknowledge(row)}>{ackBusyId===row.id?'Saving…':'Acknowledge update'}</Button>}</div><p className="mt-3 whitespace-pre-wrap text-sm">{row.parent_safe_summary}</p>{row.support_action&&<p className="mt-3 rounded-lg border p-3 text-sm"><b>Suggested support / action:</b> {row.support_action}</p>}{row.follow_up_at&&<p className="mt-2 text-sm"><b>Follow-up date:</b> {stamp(row.follow_up_at)}</p>}</Card>})}{!visible.length&&<Card><p className="py-3 text-sm text-muted">{students.length?'There are no published behaviour or wellbeing updates for this view.':'No linked children were found in this school workspace.'}</p></Card>}</div>}
  <p className="text-xs text-muted">Acknowledgement confirms receipt only; it does not mean that you agree with every statement. Only updates deliberately published by authorised school staff appear here. Internal discipline records, staff notes and confidential case details are not shown.</p>
 </ModulePage>;
}
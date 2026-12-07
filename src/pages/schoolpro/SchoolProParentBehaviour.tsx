import {useCallback,useEffect,useMemo,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';

type Student={id:string;first_name:string;last_name:string;class_name:string};
type Update={id:string;student_id:string;title:string;category:string;parent_safe_summary:string;support_action:string|null;follow_up_at:string|null;published_at:string};
const stamp=(v:string)=>new Date(v).toLocaleDateString('en-NG',{day:'2-digit',month:'short',year:'numeric'});
const label=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
export function SchoolProParentBehaviour(){
 const {user,profile}=useAuth();
 const [students,setStudents]=useState<Student[]>([]),[rows,setRows]=useState<Update[]>([]);
 const [filter,setFilter]=useState('all'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user)return;setBusy(true);setMessage('');
  try{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id,school_id').eq('guardian_user_id',user.id).eq('status','active');
   if(links.error)throw links.error;
   const ids=[...new Set((links.data||[]).map(x=>x.student_id))];
   if(!ids.length){setStudents([]);setRows([]);return;}
   const [s,u]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,last_name,class_name').in('id',ids),
    supabase.from('schoolpro_family_behaviour_updates').select('id,student_id,title,category,parent_safe_summary,support_action,follow_up_at,published_at').in('student_id',ids).eq('published',true).order('published_at',{ascending:false})
   ]);
   if(s.error||u.error)throw s.error||u.error;
   setStudents((s.data||[]) as Student[]);setRows((u.data||[]) as Update[]);
  }catch(e:any){setMessage(customerMessage(e?.message||'Behaviour updates could not be loaded.'));}
  finally{setBusy(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);
 const names=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const visible=rows.filter(x=>filter==='all'||x.student_id===filter);
 return <ModulePage product="schoolpro" sections={[]} title="Behaviour & Wellbeing Updates" description="Read school-published updates about your linked children's behaviour support, positive development and follow-up actions." userName={profile?.first_name||'Parent'} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(students.length)},{label:'Published updates',value:String(rows.length)},{label:'Follow-ups scheduled',value:String(rows.filter(x=>x.follow_up_at).length)}]}>
  <div className="flex flex-wrap justify-end gap-2"><select aria-label="Filter by child" className="rounded-lg border px-3 py-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All children</option>{students.map(s=><option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}</select><Button size="sm" variant="secondary" disabled={busy} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  <div className="grid gap-3">{visible.map(row=>{const child=names.get(row.student_id);return <Card key={row.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold">{row.title}</h3><p className="text-xs text-muted">{child?child.first_name+' '+child.last_name:'Linked child'} · {child?.class_name||''} · {label(row.category)} · Published {stamp(row.published_at)}</p></div></div><p className="mt-3 whitespace-pre-wrap text-sm">{row.parent_safe_summary}</p>{row.support_action&&<p className="mt-3 rounded-lg border p-3 text-sm"><b>Suggested support / action:</b> {row.support_action}</p>}{row.follow_up_at&&<p className="mt-2 text-sm"><b>Follow-up date:</b> {stamp(row.follow_up_at)}</p>}</Card>})}{!visible.length&&<Card><p className="py-3 text-sm text-muted">There are no published behaviour or wellbeing updates for this view.</p></Card>}</div>
  <p className="text-xs text-muted">Only updates deliberately published by authorised school staff appear here. Internal discipline records, staff notes and confidential case details are not shown.</p>
 </ModulePage>;
}
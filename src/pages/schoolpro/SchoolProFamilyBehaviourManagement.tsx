import {useCallback,useEffect,useState} from 'react';
import {RefreshCw,ShieldCheck} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolSections} from './schoolShared';
import {SchoolStudentSelect} from '@/components/SchoolStudentSelect';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Student={id:string;first_name:string;last_name:string;class_name:string;class_id?:string|null};
type Update={id:string;student_id:string;title:string;category:string;parent_safe_summary:string;support_action:string|null;follow_up_at:string|null;published:boolean;created_at:string};
type Ack={behaviour_update_id:string;guardian_user_id:string};
const roles=['proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master'];
const full=(s?:Student)=>s?[s.first_name,s.last_name].filter(Boolean).join(' '):'Student';
export function SchoolProFamilyBehaviourManagement(){
 const ctx=useSchoolProContext(),{user}=useAuth(),allowed=roles.includes(ctx.role.toLowerCase().replaceAll(' ','_'));
 const [students,setStudents]=useState<Student[]>([]),[rows,setRows]=useState<Update[]>([]),[ackCounts,setAckCounts]=useState<Record<string,number>>({});
 const [visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const handleRosterChange=useCallback((ids:string[])=>setVisibleStudentIds(ids),[]);
 const visibleStudents=students.filter(s=>!studentFilterActive||visibleStudentIds.includes(s.id));
 const visibleRows=rows.filter(r=>!studentFilterActive||visibleStudentIds.includes(r.student_id));
 const [student,setStudent]=useState(''),[title,setTitle]=useState(''),[category,setCategory]=useState('behaviour'),[summary,setSummary]=useState(''),[action,setAction]=useState(''),[follow,setFollow]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!allowed)return;setBusy(true);
  const [s,u,a]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
   supabase.from('schoolpro_family_behaviour_updates').select('id,student_id,title,category,parent_safe_summary,support_action,follow_up_at,published,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(250),
   supabase.from('schoolpro_family_behaviour_acknowledgements').select('behaviour_update_id,guardian_user_id').eq('school_id',ctx.schoolId)
  ]);
  const error=s.error||u.error||a.error;if(error)setMessage(customerMessage(error.message));else{const sr=(s.data||[]) as Student[];setStudents(sr);setRows((u.data||[]) as Update[]);const counts:Record<string,number>={};for(const ack of (a.data||[]) as Ack[])counts[ack.behaviour_update_id]=(counts[ack.behaviour_update_id]||0)+1;setAckCounts(counts);setStudent(v=>sr.some(x=>x.id===v)?v:sr[0]?.id||'');}
  setBusy(false);
 },[ctx.schoolId,allowed]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(studentFilterActive&&!visibleStudentIds.includes(student))setStudent(visibleStudentIds[0]||'');},[studentFilterActive,visibleStudentIds,student]);
 async function create(publish:boolean){
  if(!supabase||!user||!ctx.schoolId||!student||title.trim().length<3||summary.trim().length<5||busy)return;
  setBusy(true);const {error}=await supabase.from('schoolpro_family_behaviour_updates').insert({school_id:ctx.schoolId,student_id:student,title:title.trim(),category,parent_safe_summary:summary.trim(),support_action:action.trim()||null,follow_up_at:follow||null,published:publish,published_at:publish?new Date().toISOString():null,created_by:user.id});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}
  setTitle('');setSummary('');setAction('');setFollow('');setMessage(publish?'Parent-safe update published.':'Draft saved.');await load();
 }
 async function toggle(row:Update,publish:boolean){
  if(!supabase||busy)return;setBusy(true);const {error}=await supabase.from('schoolpro_family_behaviour_updates').update({published:publish,published_at:publish?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq('id',row.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setMessage(publish?'Update published to linked parent.':'Update withdrawn from parent view.');await load();
 }
 return <ModulePage product="schoolpro" sections={schoolSections} title="Family Behaviour Updates" description="Prepare separate, parent-safe updates about student behaviour support and positive development. This does not expose the confidential discipline case register." userName={ctx.schoolName} userRole={ctx.role}>
  {!allowed?<Card><p className="text-sm">Access is restricted to authorised school leadership, counselling and discipline staff.</p></Card>:<>
   <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={busy} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
   {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
   <Card><h2 className="font-bold">Create parent-safe update</h2><p className="mt-1 text-sm text-muted">Write only what the parent should know. Do not paste confidential incident reports, witness statements, student responses or internal staff notes.</p>
    <div className="mt-3 space-y-3"><div><p className="text-sm font-semibold">Filter student roster</p><SchoolStudentFilters schoolId={ctx.schoolId} students={students} onChange={handleRosterChange} onActiveChange={setStudentFilterActive}/></div><div className="grid gap-3 md:grid-cols-2"><div><p className="text-sm font-semibold">Student</p><SchoolStudentSelect schoolId={ctx.schoolId} students={visibleStudents} value={student} onChange={setStudent} required/></div><label className="text-sm font-semibold">Category<select className="mt-1 w-full rounded-xl border p-3" value={category} onChange={e=>setCategory(e.target.value)}>{['positive','behaviour','support','follow_up','other'].map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label><label className="text-sm font-semibold md:col-span-2">Title<input className="mt-1 w-full rounded-xl border p-3" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Short parent-facing title"/></label><label className="text-sm font-semibold md:col-span-2">Parent-safe summary<textarea className="mt-1 w-full rounded-xl border p-3" rows={4} maxLength={4000} value={summary} onChange={e=>setSummary(e.target.value)} placeholder="Explain the update in clear, respectful language."/></label><label className="text-sm font-semibold">Suggested support / action<input className="mt-1 w-full rounded-xl border p-3" value={action} onChange={e=>setAction(e.target.value)} placeholder="Optional practical action for the family"/></label><label className="text-sm font-semibold">Follow-up date<input type="date" className="mt-1 w-full rounded-xl border p-3" value={follow} onChange={e=>setFollow(e.target.value)}/></label></div></div>
    <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={busy||!student||title.trim().length<3||summary.trim().length<5} onClick={()=>void create(false)}>Save draft</Button><Button disabled={busy||!student||title.trim().length<3||summary.trim().length<5} leftIcon={<ShieldCheck className="h-4 w-4"/>} onClick={()=>void create(true)}>Publish to parent</Button></div>
   </Card>
   <Card><h2 className="font-bold">Behaviour update register</h2><div className="mt-3 space-y-2">{visibleRows.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div className="min-w-0"><b className="text-sm">{row.title}</b><p className="text-xs text-muted">{full(students.find(s=>s.id===row.student_id))} · {row.category} · {row.published?'Published':'Draft'} · {new Date(row.created_at).toLocaleDateString()}</p>{row.published&&<p className="mt-1 text-xs font-medium text-emerald-700">{ackCounts[row.id]||0} parent acknowledgement(s)</p>}<p className="mt-1 line-clamp-2 text-sm">{row.parent_safe_summary}</p></div><Button size="sm" variant="secondary" disabled={busy} onClick={()=>void toggle(row,!row.published)}>{row.published?'Withdraw':'Publish'}</Button></div>)}{!visibleRows.length&&<p className="py-3 text-sm text-muted">{studentFilterActive?'No family behaviour updates match the selected section, class and arm.':'No family behaviour updates created yet.'}</p>}</div></Card>
  </>}
 </ModulePage>;
}
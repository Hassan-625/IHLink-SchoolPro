import {useCallback,useEffect,useMemo,useState} from 'react';
import {HeartPulse,MessageSquareWarning,RefreshCw,Send,ShieldCheck} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolSections,status} from './schoolShared';
import {SchoolStudentSelect} from '@/components/SchoolStudentSelect';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Student={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string;class_id?:string|null};
type Member={id:string;role:string;profile?:{first_name:string|null;last_name:string|null}[]|null};
type FirstAidLink={id:string;student_id:string|null;incident_at:string;incident_type:string;severity:string;status:string};
type Concern={id:string;student_id:string;parent_user_id:string;reference_code:string;category:string;subject:string;description:string;status:string;assigned_to:string|null;staff_summary:string|null;first_aid_record_id:string|null;created_at:string;updated_at:string};
type Thread={id:string;concern_id:string;author_user_id:string;message:string;parent_visible:boolean;created_at:string};
type Health={id:string;student_id:string;title:string;parent_safe_summary:string;action_required:string|null;follow_up_at:string|null;published:boolean;published_at:string|null;created_at:string};
const roles=['proprietor','administrator','vice_principal','head_teacher','counsellor','discipline_master','nurse'];
const fullName=(s?:Student)=>s?[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' '):'Student';
const stamp=(v:string)=>new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
const label=(v:string)=>v==='sickness'?'Sickness / illness':v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());

export function SchoolProCareManagement(){
 const ctx=useSchoolProContext(),{user}=useAuth();
 const role=ctx.role.toLowerCase().replaceAll(' ','_');const allowed=roles.includes(role);const canManageHealth=['proprietor','administrator','nurse','counsellor'].includes(role);const canLinkFirstAid=['proprietor','administrator','vice_principal','head_teacher','nurse'].includes(role);
 const [students,setStudents]=useState<Student[]>([]),[members,setMembers]=useState<Member[]>([]),[visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const [concerns,setConcerns]=useState<Concern[]>([]),[threads,setThreads]=useState<Thread[]>([]),[health,setHealth]=useState<Health[]>([]),[firstAidRecords,setFirstAidRecords]=useState<FirstAidLink[]>([]);
 const [selected,setSelected]=useState(''),[reply,setReply]=useState(''),[parentVisible,setParentVisible]=useState(true);
 const [nextStatus,setNextStatus]=useState('under_review'),[summary,setSummary]=useState(''),[assignee,setAssignee]=useState(''),[selectedFirstAidId,setSelectedFirstAidId]=useState('');
 const [childId,setChildId]=useState(''),[title,setTitle]=useState(''),[healthSummary,setHealthSummary]=useState(''),[action,setAction]=useState(''),[followUp,setFollowUp]=useState('');
 const [message,setMessage]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!allowed){setLoading(false);return;}
  setLoading(true);setMessage('');
  const [s,c,h,m]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
   supabase.from('schoolpro_parent_concerns').select('id,student_id,parent_user_id,reference_code,category,subject,description,status,assigned_to,staff_summary,first_aid_record_id,created_at,updated_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(300),
   supabase.from('schoolpro_family_health_updates').select('id,student_id,title,parent_safe_summary,action_required,follow_up_at,published,published_at,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(200),
   supabase.from('schoolpro_members').select('id,role,profile:profiles!schoolpro_members_user_id_fkey(first_name,last_name)').eq('school_id',ctx.schoolId).eq('status','active').order('created_at')
  ]);
  const a=canLinkFirstAid?await supabase.from('schoolpro_first_aid_records').select('id,student_id,incident_at,incident_type,severity,status').eq('school_id',ctx.schoolId).eq('person_type','student').order('incident_at',{ascending:false}).limit(500):{data:[],error:null};
  const error=s.error||c.error||h.error||m.error||a.error;
  if(error)setMessage(customerMessage(error.message));
  const studentRows=(s.data||[]) as Student[],concernRows=(c.data||[]) as Concern[];
  setStudents(studentRows);setConcerns(concernRows);setHealth((h.data||[]) as Health[]);setMembers((m.data||[]) as Member[]);setFirstAidRecords((a.data||[]) as FirstAidLink[]);
  setChildId(current=>studentRows.some(x=>x.id===current)?current:studentRows[0]?.id||'');
  setSelected(current=>concernRows.some(x=>x.id===current)?current:concernRows[0]?.id||'');
  if(concernRows.length){const t=await supabase.from('schoolpro_parent_concern_updates').select('id,concern_id,author_user_id,message,parent_visible,created_at').in('concern_id',concernRows.map(x=>x.id)).order('created_at');if(t.error)setMessage(customerMessage(t.error.message));setThreads((t.data||[]) as Thread[]);}else setThreads([]);
  setLoading(false);
 },[ctx.schoolId,allowed,canLinkFirstAid]);
 useEffect(()=>{void load();},[load]);
 const studentMap=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const visibleConcerns=useMemo(()=>studentFilterActive?concerns.filter(c=>visibleStudentIds.includes(c.student_id)):concerns,[concerns,visibleStudentIds,studentFilterActive]);
 const visibleStudents=useMemo(()=>studentFilterActive?students.filter(s=>visibleStudentIds.includes(s.id)):students,[students,visibleStudentIds,studentFilterActive]);
 const visibleHealth=useMemo(()=>studentFilterActive?health.filter(h=>visibleStudentIds.includes(h.student_id)):health,[health,visibleStudentIds,studentFilterActive]);
 const current=visibleConcerns.find(c=>c.id===selected);
 useEffect(()=>{if(studentFilterActive&&childId&&!visibleStudentIds.includes(childId))setChildId('')},[studentFilterActive,visibleStudentIds,childId]);
 const staffName=(id:string)=>{const m=members.find(x=>x.id===id);return m?.profile?.[0]?[m.profile[0].first_name,m.profile[0].last_name].filter(Boolean).join(' '):m?.role||'Staff member';};
 useEffect(()=>{if(current){setNextStatus(current.status);setSummary(current.staff_summary||'');setAssignee(current.assigned_to||'');setSelectedFirstAidId(current.first_aid_record_id||'');}},[selected,current?.updated_at,current?.first_aid_record_id]);
 async function saveConcern(){
  if(!supabase||!current||busy)return;setBusy(true);
  const changes={status:nextStatus,staff_summary:summary.trim()||null,assigned_to:assignee||null,resolved_at:['resolved','closed'].includes(nextStatus)?new Date().toISOString():null,updated_at:new Date().toISOString(),...(canLinkFirstAid&&current.category==='sickness'?{first_aid_record_id:selectedFirstAidId||null}:{})};
  const {error}=await supabase.from('schoolpro_parent_concerns').update(changes).eq('id',current.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setMessage('Concern status and staff summary saved.');await load();
 }
 async function sendUpdate(){
  if(!supabase||!user||!current||!reply.trim()||busy)return;setBusy(true);
  const {error}=await supabase.from('schoolpro_parent_concern_updates').insert({school_id:ctx.schoolId,concern_id:current.id,author_user_id:user.id,message:reply.trim(),parent_visible:parentVisible});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setReply('');setMessage(parentVisible?'Parent-visible response sent.':'Internal staff note saved.');await load();
 }
 async function createHealth(publish:boolean){
  if(!supabase||!user||!childId||title.trim().length<3||healthSummary.trim().length<5||busy||(studentFilterActive&&!visibleStudentIds.includes(childId)))return;setBusy(true);
  const {error}=await supabase.from('schoolpro_family_health_updates').insert({school_id:ctx.schoolId,student_id:childId,title:title.trim(),parent_safe_summary:healthSummary.trim(),action_required:action.trim()||null,follow_up_at:followUp||null,published:publish,published_at:publish?new Date().toISOString():null,created_by:user.id});
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setTitle('');setHealthSummary('');setAction('');setFollowUp('');setMessage(publish?'Health update published to the linked parent account.':'Health update saved as a draft.');await load();
 }
 async function togglePublish(row:Health,publish:boolean){
  if(!supabase||busy)return;setBusy(true);
  const {error}=await supabase.from('schoolpro_family_health_updates').update({published:publish,published_at:publish?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq('id',row.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
  setBusy(false);if(error){setMessage(customerMessage(error.message));return;}setMessage(publish?'Health update published.':'Health update withdrawn from parent view.');await load();
 }
 if(!allowed)return <ModulePage product="schoolpro" sections={schoolSections} title="Student Care & Health" description="Access is restricted to authorised school leadership, counselling, discipline and clinic staff." userName={ctx.schoolName} userRole={ctx.role}><Card><p className="text-sm">Your school role is not authorised to manage parent care reports or family health updates.</p></Card></ModulePage>;
 return <ModulePage product="schoolpro" sections={schoolSections} title="Student Care & Health Management" description="Review parent concerns, coordinate responses and publish carefully prepared health updates. Private clinical records remain in the clinic module." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Open parent concerns',value:String(concerns.filter(c=>!['resolved','closed'].includes(c.status)).length)},...(canManageHealth?[{label:'Published health updates',value:String(health.filter(h=>h.published).length)},{label:'Health drafts',value:String(health.filter(h=>!h.published).length)}]:[])]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {loading?<Card><p className="text-sm text-muted">Loading care records…</p></Card>:<>
   <Card><SchoolStudentFilters schoolId={ctx.schoolId||''} students={students} onChange={setVisibleStudentIds} onActiveChange={setStudentFilterActive}/></Card>
   <Card><div className="flex items-center gap-2"><MessageSquareWarning className="h-5 w-5"/><h2 className="font-bold">Parent-submitted concerns</h2></div><p className="mt-1 text-sm text-muted">Only reports submitted by linked parents appear here. Sickness / illness reports are parent notifications for clinic review; record any examination or treatment separately in the First Aid Register. Staff notes marked internal are not visible to parents.</p>
    <div className="mt-3 grid gap-4 xl:grid-cols-2">
     <div className="max-h-[34rem] space-y-2 overflow-auto">{visibleConcerns.map(c=><button key={c.id} onClick={()=>setSelected(c.id)} className={'w-full rounded-xl border p-3 text-left '+(selected===c.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{c.subject}</b>{status(label(c.status),c.status==='submitted'?'amber':c.status==='action_required'?'rose':c.status==='resolved'?'emerald':'gray')}</div><p className="mt-1 text-xs text-muted">{c.reference_code} · {fullName(studentMap.get(c.student_id))} · {stamp(c.created_at)}</p><p className="mt-2 line-clamp-2 text-sm">{c.description}</p></button>)}{!visibleConcerns.length&&<p className="py-5 text-sm text-muted">{studentFilterActive?'No parent concerns match the selected student filters.':'No parent concerns have been submitted.'}</p>}</div>
     <div className="min-w-0">{current?<><div className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2"><b>{current.reference_code} · {current.subject}</b><span className="text-xs text-muted">{fullName(studentMap.get(current.student_id))}</span></div><p className="mt-2 whitespace-pre-wrap text-sm">{current.description}</p><p className="mt-2 text-xs text-muted">Category: {label(current.category)} · Submitted {stamp(current.created_at)}</p></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Status<select className="mt-1 w-full rounded-xl border p-3" value={nextStatus} onChange={e=>setNextStatus(e.target.value)}>{['submitted','under_review','action_required','resolved','closed'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label><label className="text-sm font-semibold">Assigned staff<select className="mt-1 w-full rounded-xl border p-3" value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Unassigned</option>{members.map(m=><option key={m.id} value={m.id}>{staffName(m.id)}</option>)}</select></label></div>
      {current.category==='sickness'&&<div className="mt-3 rounded-xl border p-3"><p className="text-sm font-semibold">First Aid Register link</p>{canLinkFirstAid?<><select className="mt-1 w-full rounded-xl border p-3 text-sm" value={selectedFirstAidId} onChange={e=>setSelectedFirstAidId(e.target.value)}><option value="">No First Aid record linked</option>{selectedFirstAidId&&!firstAidRecords.some(r=>r.id===selectedFirstAidId)&&<option value={selectedFirstAidId}>Existing linked record</option>}{firstAidRecords.filter(r=>r.student_id===current.student_id).map(r=><option key={r.id} value={r.id}>{stamp(r.incident_at)} · {label(r.incident_type)} · {label(r.severity)} · {label(r.status)}</option>)}</select><p className="mt-1 text-xs text-muted">Link an existing record for this same student. This does not create or expose clinical notes in the parent portal.</p></>:<p className="mt-1 text-sm text-muted">{current.first_aid_record_id?'A clinic First Aid Register record is linked.':'Awaiting clinic review and any required First Aid Register entry.'}</p>}</div>}
      <label className="mt-3 block text-sm font-semibold">Parent-visible staff summary<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={3000} value={summary} onChange={e=>setSummary(e.target.value)} placeholder="A concise progress update for the parent."/></label><Button className="mt-2" disabled={busy} onClick={()=>void saveConcern()}>Save concern status</Button>
      <div className="mt-4 border-t pt-3"><h3 className="font-bold">Conversation and staff notes</h3><div className="mt-2 max-h-52 space-y-2 overflow-auto">{threads.filter(t=>t.concern_id===current.id).map(t=><div key={t.id} className="rounded-xl border p-3"><div className="flex justify-between gap-2"><span className="text-xs font-semibold">{t.author_user_id===user?.id?'You':t.author_user_id===current.parent_user_id?'Parent / Guardian':'Staff member'}</span>{status(t.parent_visible?'Visible to parent':'Internal note',t.parent_visible?'emerald':'gray')}</div><p className="mt-1 whitespace-pre-wrap text-sm">{t.message}</p><p className="mt-1 text-xs text-muted">{stamp(t.created_at)}</p></div>)}</div>
       <textarea className="mt-3 w-full rounded-xl border p-3 text-sm" rows={3} maxLength={4000} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Write a response or internal note…"/><label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={parentVisible} onChange={e=>setParentVisible(e.target.checked)}/> Visible to parent</label><Button className="mt-2" size="sm" disabled={busy||!reply.trim()} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void sendUpdate()}>Send update</Button>
      </div></>:<p className="py-8 text-sm text-muted">Select a concern to review.</p>}</div>
    </div>
   </Card>
   {canManageHealth&&<>
   <Card><div className="flex items-center gap-2"><HeartPulse className="h-5 w-5"/><h2 className="font-bold">Publish family health update</h2></div><p className="mt-1 text-sm text-muted">Enter only information suitable for a parent-facing notice. Do not copy private diagnoses, clinical notes or confidential staff observations into this update.</p>
    <div className="mt-3 grid gap-3 md:grid-cols-2"><div><p className="text-sm font-semibold">Student</p><SchoolStudentSelect schoolId={ctx.schoolId} students={visibleStudents} value={childId} onChange={setChildId} required/></div><label className="text-sm font-semibold">Update title<input className="mt-1 w-full rounded-xl border p-3" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Health follow-up required"/></label><label className="text-sm font-semibold md:col-span-2">Parent-safe summary<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={4000} value={healthSummary} onChange={e=>setHealthSummary(e.target.value)} placeholder="Describe what the parent needs to know in clear, appropriate language."/></label><label className="text-sm font-semibold">Action required<input className="mt-1 w-full rounded-xl border p-3" value={action} onChange={e=>setAction(e.target.value)} placeholder="e.g. Please contact the school clinic"/></label><label className="text-sm font-semibold">Follow-up date<input type="date" className="mt-1 w-full rounded-xl border p-3" value={followUp} onChange={e=>setFollowUp(e.target.value)}/></label></div>
    <div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy||!childId||title.trim().length<3||healthSummary.trim().length<5} variant="secondary" onClick={()=>void createHealth(false)}>Save draft</Button><Button disabled={busy||!childId||title.trim().length<3||healthSummary.trim().length<5} onClick={()=>void createHealth(true)} leftIcon={<ShieldCheck className="h-4 w-4"/>}>Publish to parent</Button></div>
   </Card>
   <Card><h2 className="font-bold">Health update register</h2><div className="mt-3 space-y-2">{visibleHealth.map(h=><div key={h.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div className="min-w-0"><b className="text-sm">{h.title}</b><p className="text-xs text-muted">{fullName(studentMap.get(h.student_id))} · {h.published?'Published':'Draft'} · {stamp(h.created_at)}</p><p className="mt-1 line-clamp-2 text-sm">{h.parent_safe_summary}</p></div><Button size="sm" variant="secondary" disabled={busy} onClick={()=>void togglePublish(h,!h.published)}>{h.published?'Withdraw':'Publish'}</Button></div>)}{!visibleHealth.length&&<p className="py-4 text-sm text-muted">{studentFilterActive?'No health updates match the selected section, class and arm.':'No family health updates created yet.'}</p>}</div></Card>
   </>}

  </>}
 </ModulePage>;
}

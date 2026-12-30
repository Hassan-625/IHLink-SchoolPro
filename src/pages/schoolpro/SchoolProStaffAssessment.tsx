import {useCallback,useEffect,useMemo,useState} from 'react';
import {Award,ClipboardCheck,Plus,RefreshCw,Trash2} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolRoleLabel} from '@/lib/schoolRoles';
import {schoolSections} from './schoolShared';

type Criterion={key:string;label:string;description:string;weight:number;sort_order:number};
type Member={id:string;user_id:string;role:string;status:string;employment_status:string;position_title:string|null;profile:{first_name:string|null;last_name:string|null;email:string}|null};
type Assessment={id:string;member_id:string;session:string;term:string;current_position:string;proposed_position:string|null;recommendation:string;scores:Record<string,number>;criteria_snapshot:Criterion[];overall_score:number;assessor_note:string;status:string;assessed_by:string;review_note:string|null;promotion_applied_at:string|null;created_at:string};
const defaults:Criterion[]=[
 {key:'attendance_punctuality',label:'Attendance and punctuality',description:'Reliability, attendance, punctuality and compliance with work schedules.',weight:15,sort_order:1},
 {key:'role_competence',label:'Role knowledge and competence',description:'Knowledge, skills and effective execution of assigned duties.',weight:20,sort_order:2},
 {key:'quality_of_work',label:'Quality of work',description:'Accuracy, consistency, care and standard of completed work.',weight:20,sort_order:3},
 {key:'productivity_targets',label:'Productivity and targets',description:'Delivery of assigned responsibilities and measurable targets.',weight:15,sort_order:4},
 {key:'professional_conduct',label:'Professional conduct and teamwork',description:'Integrity, communication, collaboration and conduct.',weight:15,sort_order:5},
 {key:'initiative_training',label:'Initiative and professional development',description:'Problem solving, initiative and participation in training.',weight:10,sort_order:6},
 {key:'leadership',label:'Leadership and service',description:'Leadership, mentoring and contribution to school improvement.',weight:5,sort_order:7}
];
const field='mt-1 w-full min-w-0 rounded-xl border bg-white p-3 text-sm';
const roleKey=(v:string)=>v.trim().toLowerCase().replaceAll(' ','_');
const pretty=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const recommendations=[['retain','Retain in current position'],['promote','Recommend promotion'],['training','Training / professional development'],['performance_improvement','Performance improvement plan'],['no_promotion','No promotion at this time']] as const;
export function SchoolProStaffAssessment(){
 const ctx=useSchoolProContext(),{user}=useAuth();const {session:workingSession}=useSchoolSession();
 const role=roleKey(ctx.role);const canAssess=['proprietor','administrator','hr_officer'].includes(role);const canReview=['proprietor','administrator'].includes(role);
 const [members,setMembers]=useState<Member[]>([]),[criteria,setCriteria]=useState<Criterion[]>(defaults),[assessments,setAssessments]=useState<Assessment[]>([]);
 const [selectedMember,setSelectedMember]=useState(''),[term,setTerm]=useState('First Term'),[currentPosition,setCurrentPosition]=useState(''),[proposedPosition,setProposedPosition]=useState('');
 const [recommendation,setRecommendation]=useState('retain'),[scores,setScores]=useState<Record<string,string>>({}),[assessorNote,setAssessorNote]=useState(''),[editingId,setEditingId]=useState('');
 const [newCriterion,setNewCriterion]=useState({label:'',description:'',weight:'5'}),[reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!workingSession){setLoading(false);return;}
  setLoading(true);setError('');
  const [memberResult,contactResult,criteriaResult,assessmentResult]=await Promise.all([
   canAssess?supabase.from('schoolpro_members').select('id,user_id,role,status,employment_status,position_title,profile:profiles!schoolpro_members_user_id_fkey(first_name,last_name,email)').eq('school_id',ctx.schoolId).eq('status','active').eq('employment_status','active').order('created_at'):Promise.resolve({data:[],error:null} as any),
   canAssess?supabase.from('schoolpro_member_school_contacts').select('user_id,first_name,last_name').eq('school_id',ctx.schoolId):Promise.resolve({data:[],error:null} as any),
   canAssess?supabase.from('schoolpro_staff_assessment_criteria').select('criterion_key,label,description,weight,sort_order').eq('school_id',ctx.schoolId).eq('is_active',true).order('sort_order'):Promise.resolve({data:[],error:null} as any),
   supabase.from('schoolpro_staff_assessments').select('*').eq('school_id',ctx.schoolId).eq('session',workingSession).order('created_at',{ascending:false})
  ]);
  const issue=memberResult.error||contactResult.error||criteriaResult.error||assessmentResult.error;
  if(issue){setError(customerMessage(issue.message));setMembers([]);setAssessments([]);setLoading(false);return;}
  const contactByUser=new Map<string,{first_name:string|null;last_name:string|null}>((contactResult.data||[]).map((contact:any)=>[contact.user_id,{first_name:contact.first_name,last_name:contact.last_name}]));
  setMembers((memberResult.data||[]).filter((member:any)=>!['proprietor','board_member'].includes(String(member.role||'').trim().toLowerCase())).map((member:any)=>{const contact=contactByUser.get(member.user_id);const joinedProfile=Array.isArray(member.profile)?member.profile[0]||null:member.profile||null;const profile=joinedProfile||contact?{...(joinedProfile||{}),first_name:contact?.first_name||joinedProfile?.first_name||null,last_name:contact?.last_name||joinedProfile?.last_name||null,email:joinedProfile?.email||null}:null;return {...member,profile};}).sort((a:any,b:any)=>{const name=(m:any)=>[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||schoolRoleLabel(m.role);return name(a).localeCompare(name(b));}) as unknown as Member[]);
  setCriteria(criteriaResult.data?.length?(criteriaResult.data as any[]).map(x=>({key:x.criterion_key,label:x.label,description:x.description||'',weight:Number(x.weight),sort_order:x.sort_order})):defaults);
  setAssessments((assessmentResult.data||[]) as Assessment[]);setLoading(false);
 },[ctx.schoolId,workingSession,canAssess]);
 useEffect(()=>{setMembers([]);setAssessments([]);setSelectedMember('');setEditingId('');void load();},[load]);
 const memberName=(id:string)=>{if(!canAssess)return 'My assessment';const m=members.find(x=>x.id===id);return m?[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||schoolRoleLabel(m.role):'Staff member';};
 const selected=members.find(m=>m.id===selectedMember);
 const totalWeight=criteria.reduce((sum,c)=>sum+Number(c.weight||0),0);
 const weightedScore=useMemo(()=>{if(!criteria.length)return 0;return criteria.reduce((sum,c)=>sum+(Number(scores[c.key]||0)*Number(c.weight||0)),0)/100*20;},[criteria,scores]);
 const visible=assessments.filter(a=>a.term===term);
 function chooseMember(id:string){setSelectedMember(id);const m=members.find(x=>x.id===id);setCurrentPosition(m?.position_title||schoolRoleLabel(m?.role));setProposedPosition('');setRecommendation('retain');setScores(Object.fromEntries(criteria.map(c=>[c.key,'3'])));setAssessorNote('');setEditingId('');}
 function editAssessment(row:Assessment){setSelectedMember(row.member_id);const m=members.find(x=>x.id===row.member_id);setCurrentPosition(row.current_position||m?.position_title||schoolRoleLabel(m?.role));setProposedPosition(row.proposed_position||'');setRecommendation(row.recommendation);setScores(Object.fromEntries((row.criteria_snapshot||criteria).map(c=>[c.key,String(row.scores?.[c.key]??3)])));setAssessorNote(row.assessor_note||'');setEditingId(row.id);}
 async function saveCriteria(){
  if(!supabase||!ctx.schoolId||!canAssess||busy)return;
  if(!criteria.length||criteria.some(c=>!c.label.trim()||!Number.isFinite(Number(c.weight))||Number(c.weight)<=0)||Math.round(totalWeight*100)/100!==100){setError('Criteria must have labels, positive weights and add up to exactly 100%.');return;}
  setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_save_staff_assessment_criteria',{p_school:ctx.schoolId,p_criteria:criteria.map((c,i)=>({key:c.key,label:c.label.trim(),description:c.description.trim(),weight:Number(c.weight),sort_order:i+1}))});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('School assessment criteria saved. Existing assessments retain their original criteria snapshot.');await load();
 }
 function addCriterion(){const label=newCriterion.label.trim();if(!label)return;const key=label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,60);if(!key||criteria.some(c=>c.key===key)||criteria.length>=25){setError('Criterion names must be unique. A school can configure up to 25 criteria.');return;}setCriteria(x=>[...x,{key,label,description:newCriterion.description,weight:Number(newCriterion.weight),sort_order:x.length+1}]);setNewCriterion({label:'',description:'',weight:'5'});}
 async function saveAssessment():Promise<string|null>{
  if(!supabase||!ctx.schoolId||!selectedMember||!workingSession||busy)return null;
  if(!term||!currentPosition.trim()){setError('Select a staff member, academic period and current position.');return null;}
  if(recommendation==='promote'&&proposedPosition.trim().length<2){setError('Enter the proposed position for a promotion recommendation.');return null;}
  if(criteria.some(c=>!scores[c.key]||Number(scores[c.key])<1||Number(scores[c.key])>5)){setError('Score every assessment criterion from 1 to 5.');return null;}
  setBusy(true);setError('');setMessage('');
  try{
   const {data,error:issue}=await supabase.rpc('schoolpro_save_staff_assessment',{p_id:editingId||null,p_school:ctx.schoolId,p_member:selectedMember,p_session:workingSession,p_term:term,p_current_position:currentPosition,p_proposed_position:proposedPosition||null,p_recommendation:recommendation,p_scores:Object.fromEntries(criteria.map(c=>[c.key,Number(scores[c.key])])),p_assessor_note:assessorNote});
   if(issue)throw issue;const id=String(data);setEditingId(id);setMessage('Staff assessment draft saved. Weighted score: '+Number(weightedScore).toFixed(2)+' / 100.');await load();return id;
  }catch(e){setError(customerMessage(e instanceof Error?e.message:'Assessment could not be saved.'));return null;}finally{setBusy(false);}
 }
 async function submitAssessment(){
  const id=await saveAssessment();if(!id||!supabase)return;setBusy(true);const {error:issue}=await supabase.rpc('schoolpro_submit_staff_assessment',{p_id:id});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('Staff assessment submitted for proprietor / administrator review.');setSelectedMember('');setEditingId('');await load();
 }
 async function review(row:Assessment,decision:'approved'|'changes_requested'|'rejected'){
  if(!supabase||busy)return;setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_review_staff_assessment',{p_id:row.id,p_decision:decision,p_note:reviewNotes[row.id]||''});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('Staff assessment review recorded.');setReviewNotes(x=>({...x,[row.id]:''}));await load();
 }
 async function applyPromotion(row:Assessment){
  if(!supabase||busy)return;setBusy(true);setError('');const {error:issue}=await supabase.rpc('schoolpro_apply_staff_promotion',{p_id:row.id});setBusy(false);
  if(issue){setError(customerMessage(issue.message));return;}setMessage('Approved promotion applied to the staff member’s position title. Access permissions were not changed.');await load();
 }
 const statusTone=(s:string)=>s==='approved'||s==='promotion_applied'?'bg-emerald-50 text-emerald-700':s==='submitted'?'bg-blue-50 text-blue-700':s==='changes_requested'?'bg-amber-50 text-amber-800':s==='rejected'?'bg-rose-50 text-rose-700':'bg-slate-100 text-slate-700';
 return <ModulePage product="schoolpro" sections={schoolSections} title="Staff Assessment & Promotion" description="Configure school-specific performance criteria, assess staff and manage approved position promotions." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Assessments this session',value:String(assessments.length)},{label:'Awaiting approval',value:String(assessments.filter(a=>a.status==='submitted').length)},{label:'Approved promotions',value:String(assessments.filter(a=>a.recommendation==='promote'&&['approved','promotion_applied'].includes(a.status)).length)},{label:'Promotions applied',value:String(assessments.filter(a=>a.status==='promotion_applied').length)}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div>
  {canAssess&&<Card><div className="flex items-center justify-between gap-2"><div><h2 className="font-bold">Configure assessment criteria</h2><p className="mt-1 text-xs text-muted">Each school controls its criteria and weights. Active weights must total 100%. Historical assessments keep a snapshot.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">Total: {totalWeight.toFixed(2)}%</span></div>
   <div className="mt-3 space-y-3">{criteria.map((c,i)=><div key={c.key} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_110px_auto]"><div className="min-w-0"><input className={field} value={c.label} onChange={e=>setCriteria(x=>x.map((v,n)=>n===i?{...v,label:e.target.value}:v))}/><input className={field} placeholder="What this criterion measures" value={c.description} onChange={e=>setCriteria(x=>x.map((v,n)=>n===i?{...v,description:e.target.value}:v))}/></div><label className="text-sm font-semibold">Weight %<input type="number" min="0.01" max="100" step="0.01" className={field} value={c.weight} onChange={e=>setCriteria(x=>x.map((v,n)=>n===i?{...v,weight:Number(e.target.value)}:v))}/></label><Button size="sm" variant="danger" onClick={()=>setCriteria(x=>x.filter((_,n)=>n!==i))}><Trash2 className="h-4 w-4"/></Button></div>)}</div>
   <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_110px_auto]"><input className={field} placeholder="New criterion" value={newCriterion.label} onChange={e=>setNewCriterion(x=>({...x,label:e.target.value}))}/><input className={field} placeholder="Description" value={newCriterion.description} onChange={e=>setNewCriterion(x=>({...x,description:e.target.value}))}/><input type="number" min="0.01" step="0.01" className={field} value={newCriterion.weight} onChange={e=>setNewCriterion(x=>({...x,weight:e.target.value}))}/><Button size="sm" variant="secondary" onClick={addCriterion} leftIcon={<Plus className="h-4 w-4"/>}>Add</Button></div>
   <Button className="mt-3" disabled={busy||Math.round(totalWeight*100)/100!==100} onClick={()=>void saveCriteria()}>Save school criteria</Button>
  </Card>}
  {canAssess&&<Card><h2 className="font-bold">{editingId?'Edit assessment draft':'Assess a staff member'}</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">
   <label className="text-sm font-semibold">Staff member<select className={field} value={selectedMember} onChange={e=>chooseMember(e.target.value)}><option value="">Select active staff</option>{members.map(m=><option key={m.id} value={m.id}>{[m.profile?.first_name,m.profile?.last_name].filter(Boolean).join(' ')||m.profile?.email||schoolRoleLabel(m.role)} · {schoolRoleLabel(m.role)}</option>)}</select></label>
   <label className="text-sm font-semibold">Academic session<AcademicPeriodSelect kind="session" label="" value={workingSession} /></label>
   <label className="text-sm font-semibold">Term<AcademicPeriodSelect kind="term" label="" value={term} onChange={e=>setTerm(e.target.value)}/></label>
   <label className="text-sm font-semibold">Current position / role<input className={field} value={currentPosition} onChange={e=>setCurrentPosition(e.target.value)} placeholder="Current position title"/></label>
   <label className="text-sm font-semibold">Recommendation<select className={field} value={recommendation} onChange={e=>setRecommendation(e.target.value)}>{recommendations.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   {recommendation==='promote'&&<label className="text-sm font-semibold">Proposed position title<input className={field} value={proposedPosition} onChange={e=>setProposedPosition(e.target.value)} placeholder="New position title"/></label>}
  </div>
  <div className="mt-4 rounded-xl border"><div className="flex flex-wrap items-center justify-between gap-2 border-b p-3"><h3 className="font-semibold">Performance scores</h3><p className="text-xs text-muted">1 = Needs significant improvement · 5 = Excellent</p></div>
   <div className="divide-y">{criteria.map(c=><div key={c.key} className="grid gap-2 p-3 sm:grid-cols-[1fr_110px]"><div><p className="text-sm font-semibold">{c.label} <span className="text-xs font-normal text-muted">({c.weight}%)</span></p>{c.description&&<p className="mt-1 text-xs text-muted">{c.description}</p>}</div><label className="text-xs font-semibold">Score (1–5)<select className={field} value={scores[c.key]||'3'} onChange={e=>setScores(x=>({...x,[c.key]:e.target.value}))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>)}</div>
  </div>
  <p className="mt-3 text-sm font-semibold">Weighted overall score: {weightedScore.toFixed(2)} / 100</p>
  <label className="mt-3 block text-sm font-semibold">Assessor comments<textarea rows={3} className={field} value={assessorNote} onChange={e=>setAssessorNote(e.target.value)} placeholder="Evidence, strengths, development needs and rationale."/></label>
  <div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy||loading||!selectedMember||!criteria.length} onClick={()=>void saveAssessment()}>{busy?'Saving…':'Save draft'}</Button><Button disabled={busy||loading||!selectedMember||!criteria.length} variant="secondary" onClick={()=>void submitAssessment()}>Submit for approval</Button><Button disabled={busy} variant="secondary" onClick={()=>chooseMember('')}>Clear</Button></div>
  </Card>}
  <Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">Assessment register</h2><AcademicPeriodSelect kind="term" label="Term filter" value={term} onChange={e=>setTerm(e.target.value)}/></div>
   {loading?<p className="mt-3 text-sm">Loading assessments…</p>:!visible.length?<p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-muted">No staff assessments recorded for this session and term.</p>:<div className="mt-3 divide-y">{visible.map(row=><article key={row.id} className="py-4 first:pt-1"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{memberName(row.member_id)}</h3><p className="mt-1 text-xs text-muted">{row.term} {row.session} · {row.current_position} · {pretty(row.recommendation)}</p><p className="mt-1 text-sm">Overall score: <b>{Number(row.overall_score).toFixed(2)} / 100</b>{row.proposed_position?' · Proposed: '+row.proposed_position:''}</p></div><span className={'rounded-full px-3 py-1 text-xs font-semibold '+statusTone(row.status)}>{pretty(row.status)}</span></div>
    {row.assessor_note&&<p className="mt-2 whitespace-pre-wrap text-sm text-muted">{row.assessor_note}</p>}{row.review_note&&<p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm">Review: {row.review_note}</p>}
    <div className="mt-3 flex flex-wrap gap-2">{canAssess&&row.assessed_by===user?.id&&['draft','changes_requested'].includes(row.status)&&<Button size="sm" variant="secondary" onClick={()=>editAssessment(row)}>Edit draft</Button>}{canReview&&row.status==='submitted'&&<><Button size="sm" onClick={()=>void review(row,'approved')}>Approve</Button><Button size="sm" variant="secondary" disabled={busy||(reviewNotes[row.id]||'').trim().length<5} onClick={()=>void review(row,'changes_requested')}>Request changes</Button><Button size="sm" variant="danger" disabled={busy||(reviewNotes[row.id]||'').trim().length<5} onClick={()=>void review(row,'rejected')}>Reject</Button></>}{canReview&&row.status==='approved'&&row.recommendation==='promote'&&!row.promotion_applied_at&&<Button size="sm" onClick={()=>void applyPromotion(row)} leftIcon={<Award className="h-4 w-4"/>}>Apply promotion</Button>}</div>
    {canReview&&row.status==='submitted'&&<label className="mt-3 block text-sm font-semibold">Review note<textarea rows={2} className={field} value={reviewNotes[row.id]||''} onChange={e=>setReviewNotes(x=>({...x,[row.id]:e.target.value}))}/></label>}
    <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">View criterion scores</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{(row.criteria_snapshot||[]).map((c:any)=><div key={c.key} className="rounded-lg bg-slate-50 p-2 text-sm"><b>{c.label}</b><p className="text-xs text-muted">Score {c.score}/5 · Weight {c.weight}%</p></div>)}</div></details>
   </article>)}</div>}
  </Card>
  <p className="text-xs text-muted">Applying an approved promotion updates the staff member’s position title only. It does not silently change their SchoolPro access role or permissions; those remain managed in Staff & Access.</p>
 </ModulePage>;
}

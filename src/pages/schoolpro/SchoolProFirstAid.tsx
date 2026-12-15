import {useCallback,useEffect,useMemo,useState} from 'react';
import {AlertTriangle,ClipboardPlus,HeartPulse,RefreshCw,ShieldCheck} from 'lucide-react';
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

type Student={id:string;first_name:string;middle_name:string|null;last_name:string;class_name:string;class_id?:string|null};
type Incident={id:string;student_id:string;created_by:string;incident_at:string;location:string;incident_type:string;severity:string;description:string;symptoms:string;first_aid_administered:string;guardian_contacted:boolean;guardian_contacted_at:string|null;guardian_contact_notes:string;referral_required:boolean;referral_destination:string;referred_at:string|null;follow_up_required:boolean;follow_up_at:string|null;outcome:string;status:string;created_at:string;updated_at:string};
const field='mt-1 w-full min-w-0 rounded-xl border bg-white p-3 text-sm';
const roles=(v:string)=>v.trim().toLowerCase().replaceAll(' ','_');
const name=(s?:Student)=>s?[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' '):'Student';
const label=(s:string)=>s.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const localDateTime=()=>{const d=new Date(Date.now()-new Date().getTimezoneOffset()*60000);return d.toISOString().slice(0,16)};
const date=(v:string)=>new Date(v).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
const managerRoles=['proprietor','administrator','vice_principal','head_teacher','nurse'];
export function SchoolProFirstAid(){
 const ctx=useSchoolProContext(),{user}=useAuth();const role=roles(ctx.role);
 const canReport=[...managerRoles,'teacher','class_teacher'].includes(role),canManage=managerRoles.includes(role);
 const [students,setStudents]=useState<Student[]>([]),[rows,setRows]=useState<Incident[]>([]),[selected,setSelected]=useState(''),[visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const [studentId,setStudentId]=useState(''),[incidentAt,setIncidentAt]=useState(localDateTime()),[location,setLocation]=useState('');
 const [incidentType,setIncidentType]=useState('Injury'),[severity,setSeverity]=useState('minor'),[description,setDescription]=useState(''),[symptoms,setSymptoms]=useState('');
 const [treatment,setTreatment]=useState(''),[guardianContacted,setGuardianContacted]=useState(false),[guardianContactedAt,setGuardianContactedAt]=useState(localDateTime()),[guardianNotes,setGuardianNotes]=useState('');
 const [referralRequired,setReferralRequired]=useState(false),[referralDestination,setReferralDestination]=useState(''),[referredAt,setReferredAt]=useState(localDateTime());
 const [followUpRequired,setFollowUpRequired]=useState(false),[followUpAt,setFollowUpAt]=useState(''),[outcome,setOutcome]=useState(''),[status,setStatus]=useState('under_care');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!canReport){setLoading(false);return;}
  setLoading(true);setError('');
  const [s,r]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name,class_id').eq('school_id',ctx.schoolId).order('first_name'),
   supabase.from('schoolpro_first_aid_incidents').select('*').eq('school_id',ctx.schoolId).order('incident_at',{ascending:false}).limit(300)
  ]);
  if(s.error||r.error){setError(customerMessage(s.error?.message||r.error?.message||'Could not load First Aid records.'));setStudents([]);setRows([]);}
  else{const roster=(s.data||[]) as Student[],incidents=(r.data||[]) as Incident[];setStudents(roster);setRows(incidents);setStudentId(v=>roster.some(x=>x.id===v)?v:roster[0]?.id||'');setSelected(v=>incidents.some(x=>x.id===v)?v:incidents[0]?.id||'');}
  setLoading(false);
 },[ctx.schoolId,canReport]);
 useEffect(()=>{setRows([]);setStudents([]);setSelected('');setStudentId('');void load();},[load]);
 useEffect(()=>{if(studentId&&studentFilterActive&&!visibleStudentIds.includes(studentId))setStudentId('')},[studentId,studentFilterActive,visibleStudentIds]);
 const studentMap=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const visibleRows=useMemo(()=>rows.filter(r=>!studentFilterActive||visibleStudentIds.includes(r.student_id)),[rows,visibleStudentIds,studentFilterActive]);
 const current=visibleRows.find(r=>r.id===selected);
 useEffect(()=>{if(!current)return;setTreatment(current.first_aid_administered||'');setGuardianContacted(current.guardian_contacted);setGuardianContactedAt(current.guardian_contacted_at?new Date(current.guardian_contacted_at).toISOString().slice(0,16):localDateTime());setGuardianNotes(current.guardian_contact_notes||'');setReferralRequired(current.referral_required);setReferralDestination(current.referral_destination||'');setReferredAt(current.referred_at?new Date(current.referred_at).toISOString().slice(0,16):localDateTime());setFollowUpRequired(current.follow_up_required);setFollowUpAt(current.follow_up_at?current.follow_up_at.slice(0,10):'');setOutcome(current.outcome||'');setStatus(current.status);},[selected,current?.updated_at]);
 async function createIncident(){
  if(!supabase||!ctx.schoolId||!studentId||!description.trim()||busy)return;
  if(!incidentAt||!Number.isFinite(Date.parse(incidentAt))){setError('Enter a valid incident date and time.');return;}
  setBusy(true);setError('');setMessage('');
  const {data,error:issue}=await supabase.rpc('schoolpro_create_first_aid_incident',{p_school:ctx.schoolId,p_student:studentId,p_incident_at:new Date(incidentAt).toISOString(),p_location:location,p_incident_type:incidentType,p_severity:severity,p_description:description.trim(),p_symptoms:symptoms.trim()});
  setBusy(false);if(issue){setError(customerMessage(issue.message));return;}
  setDescription('');setSymptoms('');setLocation('');setIncidentAt(localDateTime());setMessage('First Aid incident recorded. The school clinic and authorised leaders can now update treatment and follow-up.');await load();if(data)setSelected(String(data));
 }
 async function saveCare(){
  if(!supabase||!current||!canManage||busy)return;
  if(guardianContacted&&(!guardianContactedAt||!Number.isFinite(Date.parse(guardianContactedAt)))){setError('Record a valid guardian contact date and time.');return;}
  if(referralRequired&&(!referralDestination.trim()||!referredAt||!Number.isFinite(Date.parse(referredAt)))){setError('Enter the referral destination and date/time.');return;}
  if(followUpRequired&&!followUpAt){setError('Choose a follow-up date.');return;}
  if(status==='closed'&&outcome.trim().length<3){setError('Enter the outcome before closing the incident.');return;}
  setBusy(true);setError('');setMessage('');
  const {error:issue}=await supabase.rpc('schoolpro_update_first_aid_incident',{p_id:current.id,p_first_aid:treatment,p_guardian_contacted:guardianContacted,p_guardian_contacted_at:guardianContacted?new Date(guardianContactedAt).toISOString():null,p_guardian_contact_notes:guardianNotes,p_referral_required:referralRequired,p_referral_destination:referralDestination,p_referred_at:referralRequired?new Date(referredAt).toISOString():null,p_follow_up_required:followUpRequired,p_follow_up_at:followUpRequired?new Date(followUpAt+'T12:00:00').toISOString():null,p_outcome:outcome,p_status:status});
  setBusy(false);if(issue){setError(customerMessage(issue.message));return;}setMessage('Treatment, guardian contact, referral and follow-up details saved to the First Aid record.');await load();
 }
 const tone=(s:string)=>s==='emergency'||s==='serious'?'bg-rose-50 text-rose-700':s==='moderate'||s==='under_care'||s==='follow_up'?'bg-amber-50 text-amber-800':s==='closed'?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-700';
 return <ModulePage product="schoolpro" sections={schoolSections} title="First Aid Register" description="Record student incidents, immediate care, guardian contact, hospital referral and follow-up. Every update is retained in the school audit history." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Incidents',value:String(rows.length)},{label:'Open / under care',value:String(rows.filter(x=>['reported','under_care'].includes(x.status)).length)},{label:'Referrals',value:String(rows.filter(x=>x.referral_required).length)},{label:'Follow-ups due',value:String(rows.filter(x=>x.follow_up_required&&x.status!=='closed').length)}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh register</Button></div>
  {!canReport&&<Card><p className="text-sm">First Aid reporting is available to assigned school staff. Treatment and clinical updates are restricted to the school nurse and authorised school leadership.</p></Card>}
  {canReport&&<div className="grid min-w-0 gap-5 xl:grid-cols-2">
   <Card><div className="flex items-center gap-2"><ClipboardPlus className="h-5 w-5"/><h2 className="text-lg font-bold">Report a student incident</h2></div><p className="mt-1 text-sm text-muted">Record the incident promptly. The school clinic completes the treatment and follow-up section.</p>
    <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
     <div className="sm:col-span-2"><SchoolStudentSelect schoolId={ctx.schoolId} students={students.filter(s=>!studentFilterActive||visibleStudentIds.includes(s.id))} value={studentId} onChange={setStudentId} required/></div>
     <label className="text-sm font-semibold">Date and time<input type="datetime-local" className={field} value={incidentAt} onChange={e=>setIncidentAt(e.target.value)}/></label>
     <label className="text-sm font-semibold">Location<input className={field} maxLength={150} value={location} onChange={e=>setLocation(e.target.value)} placeholder="Classroom, playground, field…"/></label>
     <label className="text-sm font-semibold">Incident type<select className={field} value={incidentType} onChange={e=>setIncidentType(e.target.value)}>{['Injury','Fall','Burn','Cut or wound','Fainting','Breathing difficulty','Allergic reaction','Seizure','Fever or illness','Other'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label className="text-sm font-semibold">Severity<select className={field} value={severity} onChange={e=>setSeverity(e.target.value)}>{[['minor','Minor'],['moderate','Moderate'],['serious','Serious'],['emergency','Emergency']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
     <label className="text-sm font-semibold sm:col-span-2">What happened?<textarea rows={4} className={field} maxLength={3000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Describe the incident and circumstances."/></label>
     <label className="text-sm font-semibold sm:col-span-2">Observed symptoms or injury<textarea rows={3} className={field} value={symptoms} onChange={e=>setSymptoms(e.target.value)} placeholder="Visible injury, pain, symptoms or student condition."/></label>
    </div>
    <Button className="mt-4" disabled={busy||loading||!studentId||description.trim().length<5} onClick={()=>void createIncident()} leftIcon={<AlertTriangle className="h-4 w-4"/>}>{busy?'Saving…':'Record incident'}</Button>
   </Card>
   <Card><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Incident register</h2><HeartPulse className="h-5 w-5 text-muted"/></div>
    <div className="my-3"><SchoolStudentFilters schoolId={ctx.schoolId||''} students={students} onChange={setVisibleStudentIds} onActiveChange={setStudentFilterActive}/></div>
    {loading?<p className="mt-4 text-sm">Loading First Aid register…</p>:!visibleRows.length?<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-muted">No First Aid incidents match the selected section, class and arm.</p>:<div className="mt-3 divide-y">{visibleRows.map(row=><article key={row.id} className="py-3 first:pt-1"><button type="button" onClick={()=>setSelected(row.id)} className={'w-full rounded-xl p-3 text-left '+(selected===row.id?'bg-blue-50 ring-1 ring-blue-200':'hover:bg-slate-50')}><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{name(studentMap.get(row.student_id))}</h3><p className="mt-1 text-xs text-muted">{row.incident_type} · {date(row.incident_at)} · {row.location||'Location not recorded'}</p></div><div className="flex flex-wrap gap-1"><span className={'rounded-full px-2 py-1 text-xs '+tone(row.severity)}>{label(row.severity)}</span><span className={'rounded-full px-2 py-1 text-xs '+tone(row.status)}>{label(row.status)}</span></div></div><p className="mt-2 line-clamp-2 text-sm">{row.description}</p></button></article>)}</div>}
   </Card>
  </div>}
  {canManage&&current&&<Card><div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5"/><h2 className="text-lg font-bold">Clinic treatment and follow-up</h2></div><p className="mt-1 text-sm text-muted">{name(studentMap.get(current.student_id))} · {current.incident_type} · {date(current.incident_at)}</p>
   <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
    <label className="text-sm font-semibold sm:col-span-2">First Aid administered<textarea rows={4} className={field} value={treatment} onChange={e=>setTreatment(e.target.value)} placeholder="Treatment, supplies used, care provided and observations."/></label>
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={guardianContacted} onChange={e=>setGuardianContacted(e.target.checked)}/> Guardian contacted</label>
    {guardianContacted&&<><label className="text-sm font-semibold">Contact date/time<input type="datetime-local" className={field} value={guardianContactedAt} onChange={e=>setGuardianContactedAt(e.target.value)}/></label><label className="text-sm font-semibold sm:col-span-2">Contact notes<textarea rows={2} className={field} value={guardianNotes} onChange={e=>setGuardianNotes(e.target.value)} placeholder="Who was contacted and response received."/></label></>}
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={referralRequired} onChange={e=>setReferralRequired(e.target.checked)}/> Referred to hospital / clinic</label>
    {referralRequired&&<><label className="text-sm font-semibold">Referral destination<input className={field} value={referralDestination} onChange={e=>setReferralDestination(e.target.value)} placeholder="Hospital or clinic name"/></label><label className="text-sm font-semibold">Referral date/time<input type="datetime-local" className={field} value={referredAt} onChange={e=>setReferredAt(e.target.value)}/></label></>}
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={followUpRequired} onChange={e=>setFollowUpRequired(e.target.checked)}/> Follow-up required</label>
    {followUpRequired&&<label className="text-sm font-semibold">Follow-up date<input type="date" className={field} value={followUpAt} onChange={e=>setFollowUpAt(e.target.value)}/></label>}
    <label className="text-sm font-semibold">Incident status<select className={field} value={status} onChange={e=>setStatus(e.target.value)}>{[['reported','Reported'],['under_care','Under care'],['referred','Referred'],['follow_up','Follow-up'],['closed','Closed']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label className="text-sm font-semibold sm:col-span-2">Outcome / clinical notes<textarea rows={3} className={field} value={outcome} onChange={e=>setOutcome(e.target.value)} placeholder="Condition on discharge, parent collection, referral outcome or closure notes."/></label>
   </div>
   <Button className="mt-4" disabled={busy} onClick={()=>void saveCare()}>{busy?'Saving…':'Save clinic update'}</Button>
   <p className="mt-3 text-xs text-muted">Clinical updates are recorded through a protected database action. The register retains an audit event for every report and update.</p>
  </Card>}
 </ModulePage>;
}

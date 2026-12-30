import {customerMessage} from '@/lib/customerMessage';
import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {ModulePage} from '@/components/ModulePage';
import {schoolSections,status} from './schoolShared';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {supabase} from '@/lib/supabase';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {AdmissionsWorkspaceNav} from '@/components/schoolpro/AdmissionsWorkspaceNav';

const initialForm:any={
 first_name:'',middle_name:'',last_name:'',gender:'',date_of_birth:'',guardian_name:'',guardian_contact:'',guardian_email:'',class_id:'',class_applied:'',previous_school:'',notes:'',
 admission_date:'',residential_address:'',city:'',state_of_origin:'',local_government_area:'',nationality:'',
 emergency_contact_name:'',emergency_contact_relationship:'',emergency_contact_phone:'',
 second_guardian_name:'',second_guardian_relationship:'',second_guardian_phone:'',second_guardian_email:'',
 previous_class:'',previous_school_address:'',last_academic_session:'',
 disability_status:'',disability_details:'',disabilities_or_support_needs:'',learning_support_needs:'',
 accessibility_requirements:'',communication_support_needs:'',mobility_support_needs:'',medical_conditions:'',
 current_medications:'',dietary_requirements:'',preferred_language:'',languages_spoken:'',other_support_notes:'',
 allergies:'',blood_group:'',recurrent_illnesses:'',immunization_status:'',emergency_notes:''
};
const identityFields:[string,string,string?][]=[
 ['first_name','First name'],['middle_name','Middle name'],['last_name','Last name'],['gender','Gender'],['date_of_birth','Date of birth','date'],['admission_date','Proposed admission date','date']
];
const guardianFields:[string,string,string?][]=[
 ['guardian_name','Parent / guardian full name'],['guardian_contact','Parent / guardian phone','tel'],['guardian_email','Parent / guardian email','email'],
 ['second_guardian_name','Second parent / guardian name'],['second_guardian_relationship','Second guardian relationship'],['second_guardian_phone','Second guardian phone','tel'],['second_guardian_email','Second guardian email','email']
];
const studentProfileFields:[string,string][]=[
 ['residential_address','Residential address'],['city','City / town'],['state_of_origin','State of origin'],['local_government_area','Local government area'],['nationality','Nationality'],
 ['emergency_contact_name','Emergency contact name'],['emergency_contact_relationship','Emergency contact relationship'],['emergency_contact_phone','Emergency contact phone'],
 ['previous_school','Previous school'],['previous_class','Previous class'],['previous_school_address','Previous school address'],['last_academic_session','Last academic session']
];
const supportFields:[string,string][]=[
 ['disability_details','Disability details'],['disabilities_or_support_needs','Disabilities or support needs'],['learning_support_needs','Learning support needs'],
 ['accessibility_requirements','Accessibility requirements'],['communication_support_needs','Communication support needs'],['mobility_support_needs','Mobility support needs'],
 ['allergies','Known allergies'],['medical_conditions','Medical conditions'],['current_medications','Current medications'],['dietary_requirements','Dietary requirements'],
 ['preferred_language','Preferred language'],['languages_spoken','Languages spoken'],['blood_group','Blood group'],
 ['recurrent_illnesses','Recurrent illnesses'],['immunization_status','Immunisation status'],['emergency_notes','Emergency medical notes'],['other_support_notes','Other relevant support notes']
];
const longFields=new Set(['residential_address','previous_school_address','disability_details','disabilities_or_support_needs','learning_support_needs','accessibility_requirements','communication_support_needs','mobility_support_needs','allergies','medical_conditions','current_medications','dietary_requirements','recurrent_illnesses','emergency_notes','other_support_notes','notes']);

export function SchoolProAdmissions(){
 const ctx=useSchoolProContext();
 const[rows,setRows]=useState<any[]>([]),[classes,setClasses]=useState<any[]>([]),[q,setQ]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState<any>(initialForm);
 async function load(){if(!supabase||!ctx.schoolId)return;const r=await supabase.from('schoolpro_admissions').select('*').eq('school_id',ctx.schoolId).order('created_at',{ascending:false});if(r.error){setNotice(customerMessage(r.error.message));return}setRows(r.data||[])}
 useEffect(()=>{void load();if(supabase&&ctx.schoolId){void supabase.from('schoolpro_classes').select('id,name,arm').eq('school_id',ctx.schoolId).is('archived_at',null).order('name').order('arm').then(({data,error})=>{if(error)setNotice(customerMessage(error.message));else setClasses(data||[])})}},[ctx.schoolId]);
 const filtered=useMemo(()=>rows.filter(x=>!q||JSON.stringify(x).toLowerCase().includes(q.toLowerCase())),[rows,q]);
 function field(key:string,label:string,type='text'){
  const common={value:form[key]||'',onChange:(e:any)=>setForm((current:any)=>({...current,[key]:e.target.value})),placeholder:'Enter '+label.toLowerCase(),className:'min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100'};
  return <label key={key} className="grid min-w-0 gap-1.5 text-sm font-medium text-slate-700"><span>{label}</span>{longFields.has(key)?<textarea {...common} rows={2}/>:<input {...common} type={type}/>}</label>;
 }
 async function submit(){
  if(!supabase||!ctx.schoolId||busy)return;
  if(!form.first_name.trim()||!form.last_name.trim())return setNotice('Enter the applicant’s first and last names.');
  const selectedClass=classes.find((item:any)=>item.id===form.class_id);if(!selectedClass)return setNotice('Select an active class and arm for this applicant.');
  if(form.date_of_birth&&new Date(form.date_of_birth+'T00:00:00')>new Date())return setNotice('Date of birth cannot be in the future.');
  if(form.guardian_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.guardian_email.trim()))return setNotice('Enter a valid parent / guardian email address.');
  setBusy(true);
  try{
   const profile=Object.fromEntries(Object.entries(form).map(([key,value])=>[key,typeof value==='string'?(value.trim()||null):value]));
   const payload={...profile,class_id:selectedClass.id,class_applied:selectedClass.name+(selectedClass.arm?' '+selectedClass.arm:''),school_id:ctx.schoolId,applicant_name:[form.first_name.trim(),form.middle_name.trim(),form.last_name.trim()].filter(Boolean).join(' '),status:'pending'};
   const r=await supabase.from('schoolpro_admissions').insert(payload).select('application_number').single();
   if(r.error)throw r.error;
   const applicationNumber=r.data?.application_number||'Application saved';
   setNotice('Application registered: '+applicationNumber+'. Continue in the Admissions Officer Workspace to review requirements, documents, screening and offers.');
   setForm({...initialForm});
   await load();
  }catch(e:any){setNotice(customerMessage(e?.message||'Application could not be registered.'))}
  finally{setBusy(false)}
 }
 async function queueEmail(row:any,key:string,subject:string){
  if(!supabase||!ctx.schoolId||!row.guardian_email)return;
  const r=await supabase.rpc('queue_schoolpro_email',{p_school:ctx.schoolId,p_email:row.guardian_email,p_name:row.guardian_name||row.applicant_name,p_template:key,p_subject:subject,p_payload:{applicant_name:row.applicant_name,application_number:row.application_number,class_applied:row.class_applied}});
  setNotice(customerMessage(r.error?.message||'Email queued for delivery.'));
 }
 async function reject(id:string){
  if(!supabase)return;
  const r=await supabase.from('schoolpro_admissions').update({status:'rejected',reviewed_at:new Date().toISOString()}).eq('id',id).eq('school_id',ctx.schoolId);
  setNotice(customerMessage(r.error?.message||'Application rejected.'));
  await load();
 }
 return <ModulePage product="schoolpro" sections={schoolSections} title="Admissions Operations" description="Manage the complete admission lifecycle: register applicants, review applications, verify documents, conduct screening, issue offers and finalise enrolment." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'Applications',value:String(rows.length)},{label:'Pending',value:String(rows.filter(x=>x.status==='pending').length)},{label:'Admitted',value:String(rows.filter(x=>x.status==='admitted').length)},{label:'Rejected',value:String(rows.filter(x=>x.status==='rejected').length)}]}>
 <AdmissionsWorkspaceNav active="register"/>
 <Card className="overflow-hidden border-slate-200 shadow-sm">
  <div className="mb-5 -mx-5 -mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-violet-50 via-white to-indigo-50 px-5 py-5"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-violet-700">New application</p><h3 className="mt-1 text-xl font-black tracking-tight text-slate-900">Register an applicant</h3><p className="mt-1 max-w-2xl text-sm text-slate-600">Start a new admission record. You can review documents, screening and offers in the next stage.</p></div><span className="rounded-full border border-violet-100 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700">Stage 1 · Registration</span></div>
  <div className="mt-5 space-y-5">
   <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"><div className="mb-4 flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-violet-100 text-sm font-black text-violet-800">01</span><div><h4 className="text-sm font-bold text-slate-900">Applicant identity and placement</h4><p className="text-xs text-slate-500">Basic identity and intended class</p></div></div><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm font-semibold">Class and arm<select value={form.class_id} onChange={e=>{const selected=classes.find((item:any)=>item.id===e.target.value);setForm({...form,class_id:e.target.value,class_applied:selected?selected.name+(selected.arm?" "+selected.arm:""):""})}} className="rounded-lg border p-2.5"><option value="">Select class and arm</option>{classes.map((item:any)=><option key={item.id} value={item.id}>{item.name}{item.arm?" "+item.arm:""}</option>)}</select></label>{identityFields.map(([key,label,type])=>key==='gender'?<label key={key} className="grid gap-1.5 text-sm font-medium text-slate-700"><span>{label}</span><select value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})} aria-label={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"><option value="">Select gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option></select></label>:field(key,label,type||'text'))}</div></section>
   <section className="rounded-xl border border-slate-200 p-4"><div className="mb-4 flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-100 text-sm font-black text-indigo-800">02</span><div><h4 className="text-sm font-bold text-slate-900">Parent / guardian and emergency contacts</h4><p className="text-xs text-slate-500">Primary contacts and emergency contact</p></div></div><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">{guardianFields.map(([key,label,type])=>field(key,label,type||'text'))}{['emergency_contact_name','emergency_contact_relationship','emergency_contact_phone'].map(key=>field(key,key==='emergency_contact_name'?'Emergency contact name':key==='emergency_contact_relationship'?'Emergency contact relationship':'Emergency contact phone',key==='emergency_contact_phone'?'tel':'text'))}</div></section>
   <section className="rounded-xl border border-slate-200 p-4"><div className="mb-4 flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-sky-100 text-sm font-black text-sky-800">03</span><div><h4 className="text-sm font-bold text-slate-900">Student address and previous school</h4><p className="text-xs text-slate-500">Background and previous education</p></div></div><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">{studentProfileFields.map(([key,label])=>field(key,label))}</div></section>
   <details className="rounded-xl border border-amber-200 bg-amber-50/50 p-4"><summary className="cursor-pointer list-none text-sm font-semibold">Disability, learning support and health information <span className="font-normal text-muted">· optional and confidential · expand when needed</span></summary><p className="mb-3 mt-2 text-xs text-muted">Optional and access-restricted. Do not make these details a condition for considering an application.</p><div className="mb-3 grid gap-3 sm:grid-cols-2"><select value={form.disability_status} onChange={e=>setForm({...form,disability_status:e.target.value})} aria-label="Disability status" className="rounded-lg border p-2.5"><option value="">Disability status (not provided)</option><option value="none_disclosed">No disability disclosed</option><option value="disclosed">Disability disclosed</option><option value="assessment_pending">Assessment pending</option><option value="prefer_not_to_say">Prefer not to say</option></select></div><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">{supportFields.map(([key,label])=>field(key,label))}</div></details>
   <section><h4 className="mb-3 text-sm font-bold">Additional application notes</h4>{field('notes','Additional information or staff notes')}</section>
   <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-5 py-4 backdrop-blur"><p className="text-xs text-slate-500">Required details are checked before the application is saved.</p><Button onClick={()=>void submit()} disabled={busy}>{busy?'Registering…':'Register Application'}</Button>{notice&&<p role="status" className="text-sm text-muted">{notice}</p>}</div>
  </div>
 </Card>
 <Card className="mt-5 min-w-0 overflow-hidden border-slate-200 shadow-sm">
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-slate-900">Registered applicants</h3><p className="text-sm text-slate-500">Search and continue processing existing applications.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{filtered.length} records</span></div><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search applicant, guardian, class or application number…" className="mb-3 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none transition focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-100"/>
  <div className="max-h-[60vh] w-full min-w-0 overflow-auto"><div className="school-table-scroll"><table className="w-full min-w-[900px] text-sm"><thead className="sticky-table-header"><tr><th className="p-3 text-left">Applicant</th><th>Application</th><th>Class</th><th>Status</th><th>Decision</th></tr></thead><tbody>{filtered.map(x=><tr key={x.id} className="border-t"><td className="p-3">{x.applicant_name}<div className="text-xs text-muted">{x.guardian_name} · {x.guardian_contact}</div></td><td>{x.application_number||'—'}</td><td>{x.class_applied||'—'}</td><td>{status(x.status,x.status==='admitted'?'emerald':x.status==='rejected'?'rose':'amber')}</td><td className="space-x-2 whitespace-nowrap">{x.status==='pending'&&<><Link to="/schoolpro/admissions/workspace" className="inline-flex items-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white">Review &amp; issue offer</Link><Button size="sm" variant="secondary" onClick={()=>void reject(x.id)}>Reject</Button></>}{x.guardian_email&&<Button size="sm" variant="secondary" onClick={()=>void queueEmail(x,'application_update','Application Update - '+ctx.schoolName)}>Email</Button>}</td></tr>)}</tbody></table></div></div>
 </Card>
 </ModulePage>;
}

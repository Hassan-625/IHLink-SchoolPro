import {useCallback,useEffect,useMemo,useState} from 'react';
import {useSessionDraftState} from '@/hooks/useSessionDraftState';
import {CalendarDays,Clock3,MapPin,Plus,RefreshCw,Send,Trash2} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {fetchSchoolRows} from '@/lib/schoolDataPaging';
import {customerMessage} from '@/lib/customerMessage';
import {supabase} from '@/lib/supabase';
import {schoolSections,status} from './schoolShared';

type ClassRow={id:string;name:string;arm:string;level?:string|null};
type SubjectRow={id:string;name:string};
type ExamRow={id:string;exam_title:string;exam_type:string;exam_date:string;start_time:string;end_time:string;class_id:string;subject_id:string;venue:string|null;instructions:string|null;status:string;class?:{name?:string;arm?:string}|null;subject?:{name?:string}|null};
const types=[['term','Term Examination'],['mock','Mock Examination'],['common_entrance','Common Entrance'],['jssce','JSSCE'],['waec','WAEC'],['neco','NECO'],['gce','GCE'],['nabteb','NABTEB'],['other','Other Examination']];
const today=new Date().toISOString().slice(0,10);
const dateLabel=(value:string)=>new Date(value+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'});
const roleKey=(value:string)=>value.trim().toLowerCase().replaceAll(' ','_');

export function SchoolProExamTimetable(){
 const {user,profile}=useAuth();
 const ctx=useSchoolProContext();
 const {session}=useSchoolSession();
 const role=roleKey(ctx.role);
 const canManage=profile?.role==='super_admin'||['proprietor','administrator','super_administrator','super_admin','head_teacher','vice_principal','exam_officer'].includes(role);
 const [classes,setClasses]=useState<ClassRow[]>([]);
 const [section,setSection]=useState('all');
 const [className,setClassName]=useState('');
 const [arm,setArm]=useState('');
 const [scheduleClassId,setScheduleClassId]=useState('all');
 const [subjects,setSubjects]=useState<SubjectRow[]>([]);
 const [classSubjectKeys,setClassSubjectKeys]=useState<string[]>([]);
 const [rows,setRows]=useState<ExamRow[]>([]);
 const [examTitle,setExamTitle]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:title`,'Term Examination');
 const [examType,setExamType]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:type`,'term');
 const [classId,setClassId]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:class`,'');
 const [subjectId,setSubjectId]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:subject`,'');
 const [examDate,setExamDate]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:date`,today);
 const [startTime,setStartTime]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:start`,'09:00');
 const [endTime,setEndTime]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:end`,'11:00');
 const [venue,setVenue]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:venue`,'');
 const [instructions,setInstructions]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:instructions`,'');
 const [editingId,setEditingId]=useSessionDraftState(`schoolpro:exam-timetable:${user?.id||'anonymous'}:${ctx.schoolId||'no-school'}:${session||'no-session'}:editing`,'');
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');

 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!session){setRows([]);setClasses([]);setSubjects([]);setClassSubjectKeys([]);return;}
  setLoading(true);setError('');
  const [classResult,subjectResult,assignmentResult,examResult]=await Promise.all([
   supabase.from('schoolpro_classes').select('id,name,arm,level').eq('school_id',ctx.schoolId).is('archived_at',null).order('name'),
   supabase.from('schoolpro_subjects').select('id,name').eq('school_id',ctx.schoolId).order('name'),
   supabase.from('schoolpro_subject_assignments').select('class_id,subject_id').eq('school_id',ctx.schoolId).eq('session',session),
   fetchSchoolRows(supabase.from('schoolpro_exam_timetable_entries').select('id,exam_title,exam_type,exam_date,start_time,end_time,class_id,subject_id,venue,instructions,status,class:schoolpro_classes(name,arm),subject:schoolpro_subjects(name)').eq('school_id',ctx.schoolId).eq('session',session).order('exam_date').order('start_time'))
  ]);
  const issue=classResult.error||subjectResult.error||assignmentResult.error||examResult.error;
  if(issue){setError(customerMessage(issue.message));setRows([]);setClasses([]);setSubjects([]);setClassSubjectKeys([]);setLoading(false);return;}
  setClasses((classResult.data||[]) as ClassRow[]);
  setSubjects((subjectResult.data||[]) as SubjectRow[]);
  setClassSubjectKeys((assignmentResult.data||[]).map((row:any)=>`${row.class_id}:${row.subject_id}`));
  const visible=(examResult.data||[]) as ExamRow[];
  setRows(canManage?visible:visible.filter(row=>row.status==='published'));
  setLoading(false);
 },[ctx.schoolId,session,canManage]);


 const availableSections=useMemo(()=>Array.from(new Set(classes.map(row=>row.level?.trim()||'Unassigned'))).sort((a,b)=>a.localeCompare(b)),[classes]);
 const sectionClasses=useMemo(()=>classes.filter(row=>section==='all'||(row.level?.trim()||'Unassigned')===section),[classes,section]);
 const availableClassNames=useMemo(()=>Array.from(new Set(sectionClasses.map(row=>row.name))).sort((a,b)=>a.localeCompare(b)),[sectionClasses]);
 const selectedNameClasses=useMemo(()=>sectionClasses.filter(row=>!className||row.name===className),[sectionClasses,className]);
 const availableArms=useMemo(()=>Array.from(new Set(selectedNameClasses.map(row=>row.arm?.trim()||'Unassigned'))).sort((a,b)=>a.localeCompare(b)),[selectedNameClasses]);
 const filteredClasses=useMemo(()=>selectedNameClasses.filter(row=>!arm||(row.arm?.trim()||'Unassigned')===arm),[selectedNameClasses,arm]);
 const visibleRows=useMemo(()=>rows.filter(row=>scheduleClassId==='all'||row.class_id===scheduleClassId),[rows,scheduleClassId]);
 useEffect(()=>{if(section!=='all'&&!availableSections.includes(section))setSection('all');},[availableSections,section]);
 useEffect(()=>{if(className&&!availableClassNames.includes(className)){setClassName('');setArm('');setClassId('');setSubjectId('');}},[availableClassNames,className]);
 useEffect(()=>{if(arm&&!availableArms.includes(arm)){setArm('');setClassId('');setSubjectId('');}},[availableArms,arm]);
 useEffect(()=>{if(classId&&!classes.some(row=>row.id===classId)){setClassId('');setSubjectId('');}},[classes,classId]);
 useEffect(()=>{if(scheduleClassId!=='all'&&!classes.some(row=>row.id===scheduleClassId))setScheduleClassId('all');},[classes,scheduleClassId]);
 useEffect(()=>{void load();},[load]);

 function resetForm(){
  setExamTitle('Term Examination');setExamType('term');setSection('all');setClassName('');setArm('');setClassId('');setSubjectId('');
  setExamDate(today);setStartTime('09:00');setEndTime('11:00');setVenue('');setInstructions('');setEditingId('');
 }

 function edit(row:ExamRow){
  setEditingId(row.id);setExamTitle(row.exam_title);setExamType(row.exam_type);const selected=classes.find(item=>item.id===row.class_id);if(selected){setSection(selected.level?.trim()||'Unassigned');setClassName(selected.name);setArm(selected.arm?.trim()||'Unassigned');}setClassId(row.class_id);
  setSubjectId(row.subject_id);setExamDate(row.exam_date);setStartTime(row.start_time.slice(0,5));
  setEndTime(row.end_time.slice(0,5));setVenue(row.venue||'');setInstructions(row.instructions||'');
  setNotice('Editing selected examination entry.');
 }

 async function save(){
  if(!supabase||!user||!ctx.schoolId||!session||!canManage)return;
  if(!examTitle.trim()||!classId||!subjectId||!examDate||!startTime||!endTime){setError('Complete the exam title, class, subject, date and time.');return;}
  if(!classSubjectKeys.includes(`${classId}:${subjectId}`)){setError('Select a subject allocated to this class for the selected academic session.');return;}
  if(endTime<=startTime){setError('The end time must be later than the start time.');return;}
  setSaving(true);setError('');setNotice('');
  const payload={school_id:ctx.schoolId,session,exam_title:examTitle.trim(),exam_type:examType,exam_date:examDate,start_time:startTime,end_time:endTime,class_id:classId,subject_id:subjectId,venue:venue.trim()||null,instructions:instructions.trim()||null,updated_by:user.id,updated_at:new Date().toISOString()};
  const result=editingId
   ? await supabase.from('schoolpro_exam_timetable_entries').update(payload).eq('id',editingId).eq('school_id',ctx.schoolId)
   : await supabase.from('schoolpro_exam_timetable_entries').insert({...payload,created_by:user.id,status:'draft'});
  setSaving(false);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(editingId?'Examination timetable entry updated.':'Draft examination entry saved. Publish it when ready for families.');
  resetForm();await load();
 }

 async function changeStatus(row:ExamRow,next:'published'|'draft'|'cancelled'){
  if(!supabase||!user||!ctx.schoolId||!canManage)return;
  setError('');setNotice('');
  const result=await supabase.from('schoolpro_exam_timetable_entries').update({status:next,published_at:next==='published'?new Date().toISOString():null,updated_by:user.id,updated_at:new Date().toISOString()}).eq('id',row.id).eq('school_id',ctx.schoolId);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(next==='published'?'Exam timetable published to linked parents and students.':next==='draft'?'Exam timetable moved back to draft.':'Exam entry cancelled.');
  if(editingId===row.id)resetForm();
  await load();
 }

 async function removeDraft(row:ExamRow){
  if(!supabase||!ctx.schoolId||!canManage||row.status!=='draft')return;
  const result=await supabase.from('schoolpro_exam_timetable_entries').delete().eq('id',row.id).eq('school_id',ctx.schoolId);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Draft entry deleted.');await load();
 }

 const userName=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:ctx.schoolName;
 return <ModulePage product="schoolpro" sections={schoolSections} title="Examination Timetable" description="Prepare examination dates and subject sessions for each class. Draft entries stay staff-only; publishing makes the schedule visible to linked parents and students." userName={userName} userRole={ctx.role} metrics={[{label:'Scheduled entries',value:String(rows.length)},{label:'Published',value:String(rows.filter(x=>x.status==='published').length)},{label:'Drafts',value:String(rows.filter(x=>x.status==='draft').length)},{label:'Academic session',value:session||'Not selected'}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
  {canManage&&<Card>
   <div className="flex items-center justify-between gap-3"><h2 className="font-bold">{editingId?'Edit examination entry':'Create examination entry'}</h2>{editingId&&<Button size="sm" variant="ghost" onClick={resetForm}>Cancel edit</Button>}</div>
   <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <label className="text-sm font-semibold">Exam title<input className="mt-1 w-full rounded-lg border p-2.5" value={examTitle} onChange={e=>setExamTitle(e.target.value)} maxLength={160} placeholder="e.g. First Term Examination"/></label>
    <label className="text-sm font-semibold">Exam type<select className="mt-1 w-full rounded-lg border p-2.5" value={examType} onChange={e=>setExamType(e.target.value)}>{types.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label className="text-sm font-semibold">Section<select aria-label="Exam timetable section" className="mt-1 w-full rounded-lg border p-2.5" value={section} onChange={e=>{setSection(e.target.value);setClassName('');setArm('');setClassId('');setSubjectId('');}}><option value="all">All sections</option>{availableSections.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label className="text-sm font-semibold">Class<select aria-label="Exam timetable class" className="mt-1 w-full rounded-lg border p-2.5" value={className} onChange={e=>{setClassName(e.target.value);setArm('');setClassId('');setSubjectId('');}} className="mt-1 w-full rounded-lg border p-2.5"><option value="">Select class</option>{availableClassNames.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label className="text-sm font-semibold">Arm<select aria-label="Exam timetable arm" className="mt-1 w-full rounded-lg border p-2.5" value={arm} disabled={!className} onChange={e=>{const next=e.target.value;setArm(next);const selected=selectedNameClasses.find(row=>(row.arm?.trim()||'Unassigned')===next);setClassId(selected?.id||'');setSubjectId('');}}><option value="">Select arm</option>{availableArms.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label className="text-sm font-semibold">Subject<select className="mt-1 w-full rounded-lg border p-2.5" value={subjectId} onChange={e=>setSubjectId(e.target.value)} disabled={!classId||!subjects.some(subject=>classSubjectKeys.includes(`${classId}:${subject.id}`))}><option value="">{!classId?'Select a class first':subjects.some(subject=>classSubjectKeys.includes(`${classId}:${subject.id}`))?'Select allocated subject':'No subjects allocated to this class in this session'}</option>{subjects.filter(subject=>classSubjectKeys.includes(`${classId}:${subject.id}`)).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-sm font-semibold">Exam date<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={examDate} onChange={e=>setExamDate(e.target.value)}/></label>
    <label className="text-sm font-semibold">Venue / hall<input className="mt-1 w-full rounded-lg border p-2.5" value={venue} onChange={e=>setVenue(e.target.value)} maxLength={120} placeholder="e.g. Hall A"/></label>
    <label className="text-sm font-semibold">Start time<input type="time" className="mt-1 w-full rounded-lg border p-2.5" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
    <label className="text-sm font-semibold">End time<input type="time" className="mt-1 w-full rounded-lg border p-2.5" value={endTime} onChange={e=>setEndTime(e.target.value)}/></label>
    <label className="text-sm font-semibold sm:col-span-2 xl:col-span-3">Instructions / notes<textarea className="mt-1 w-full rounded-lg border p-2.5" rows={2} value={instructions} onChange={e=>setInstructions(e.target.value)} maxLength={2000} placeholder="Optional instructions for candidates"/></label>
   </div>
   <div className="mt-4 flex flex-wrap gap-2"><Button disabled={saving} onClick={()=>void save()} leftIcon={<Plus className="h-4 w-4"/>}>{saving?'Saving…':editingId?'Update entry':'Save as draft'}</Button><Button variant="secondary" onClick={resetForm}>Clear</Button></div>
  </Card>}
  <Card padding="none">
   <div className="flex flex-wrap items-end justify-between gap-3 border-b p-4"><div><h2 className="font-bold">Examination schedule</h2><p className="mt-1 text-xs text-muted">Session: {session||'Not selected'} · Drafts are not visible in family portals.</p></div><div className="flex flex-wrap items-end gap-2"><label className="text-xs font-semibold">Filter class<select aria-label="Filter timetable by class" className="mt-1 min-w-48 rounded-lg border p-2.5 text-sm" value={scheduleClassId} onChange={e=>setScheduleClassId(e.target.value)}><option value="all">All classes</option>{classes.map(row=><option key={row.id} value={row.id}>{row.name} {row.arm||''}</option>)}</select></label><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div></div>
   <div className="divide-y">{visibleRows.map(row=><div key={row.id} className="grid gap-3 p-4 lg:grid-cols-[1fr_auto]">
    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{row.exam_title}</h3>{status(row.status==='published'?'Published':row.status==='cancelled'?'Cancelled':'Draft',row.status==='published'?'emerald':row.status==='cancelled'?'rose':'amber')}</div>
     <p className="mt-1 text-sm">{row.subject?.name||'Subject unavailable'} · {[row.class?.name,row.class?.arm].filter(Boolean).join(' ')||'Class unavailable'}</p>
     <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5"/>{dateLabel(row.exam_date)}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{row.start_time.slice(0,5)}–{row.end_time.slice(0,5)}</span>{row.venue&&<span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5"/>{row.venue}</span>}</div>
     {row.instructions&&<p className="mt-2 whitespace-pre-wrap text-sm text-muted">{row.instructions}</p>}
    </div>
    {canManage&&<div className="flex flex-wrap items-start gap-2">{row.status!=='cancelled'&&<Button size="sm" variant="secondary" onClick={()=>edit(row)}>Edit</Button>}{row.status==='draft'?<><Button size="sm" onClick={()=>void changeStatus(row,'published')} leftIcon={<Send className="h-3.5 w-3.5"/>}>Publish</Button><Button size="sm" variant="danger" onClick={()=>void removeDraft(row)} leftIcon={<Trash2 className="h-3.5 w-3.5"/>}>Delete</Button></>:row.status==='published'?<Button size="sm" variant="secondary" onClick={()=>void changeStatus(row,'draft')}>Unpublish</Button>:null}{row.status==='published'&&<Button size="sm" variant="danger" onClick={()=>void changeStatus(row,'cancelled')}>Cancel exam</Button>}</div>}
   </div>)}
   </div>
   {!visibleRows.length&&<div className="p-10 text-center text-sm text-muted">{loading?'Loading examination timetable…':rows.length?'No examination entries match the selected class.':'No examination entries have been scheduled for this session.'}</div>}
  </Card>
  <Card><h2 className="font-bold">Publishing and visibility</h2><p className="mt-2 text-sm text-muted">Only authorised school administrators and Exam Officers can create, edit, publish or cancel entries. Teachers can view published entries. Parents and students see published entries only for the class recorded in their selected academic session.</p></Card>
 </ModulePage>;
}

import {useCallback,useEffect,useMemo,useState} from 'react';
import {CalendarCheck2,RefreshCw,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {fetchSchoolRows} from '@/lib/schoolDataPaging';
import {schoolSessionStudents} from '@/lib/schoolSessionStudents';
import {customerMessage} from '@/lib/customerMessage';
import {supabase} from '@/lib/supabase';
import {schoolSections,status} from './schoolShared';

type Student={id:string;first_name:string;middle_name?:string|null;last_name:string;admission_number:string;class_id:string;class_name:string};
type Attendance={student_id:string;attendance_date:string;status:'present'|'absent'|'late'|'excused';notes?:string|null};
type ClassRow={id:string;name:string;arm:string;form_teacher_id?:string|null};
type Concern={id:string;student_id:string;concern_type:'repeated_lateness'|'frequent_absence'|'unexplained_absence';observed_count:number;threshold:number;lookback_instructional_days:number;window_start:string;window_end:string;status:string;parent_notified_at:string|null;last_triggered_at:string};
type CalendarDaySummary={open_days:number;calendar_source:string;period_start:string;period_end:string;enrollment_start:string;enrollment_end:string;eligible_dates:string[]};
type TermSetting={term:string;term_start_date:string;term_end_date:string};
type CumulativeSummary={id:string;student_id:string;period_start:string;period_end:string;present_days:number;late_days:number;absent_days:number;excused_days:number;open_days:number;attendance_percentage:number;punctuality_percentage:number|null;status:string;revision:number;correction_note:string|null};
type SummaryDraft={present_days:string;late_days:string;absent_days:string;excused_days:string};
const emptySummaryDraft=():SummaryDraft=>({present_days:'',late_days:'',absent_days:'',excused_days:''});
type ConcernSettings={late_threshold:number;late_lookback_instructional_days:number;absence_threshold:number;absence_lookback_instructional_days:number;unexplained_absence_threshold:number;unexplained_absence_lookback_instructional_days:number;guardian_notification_mode:'after_review'|'immediate'};
const today=new Date().toISOString().slice(0,10);
const name=(s:Student)=>[s.first_name,s.middle_name,s.last_name].filter(Boolean).join(' ');
export function SchoolProAttendanceEligibility(){
 const {user,profile}=useAuth(),ctx=useSchoolProContext(),{session}=useSchoolSession();
 const role=ctx.role.trim().toLowerCase().replaceAll(' ','_');
 const admin=profile?.role==='super_admin'||['proprietor','administrator','super_administrator','super_admin'].includes(role);
 const schoolAuthority=admin||['vice_principal','head_teacher','discipline_master'].includes(role);
 const [classes,setClasses]=useState<ClassRow[]>([]),[classId,setClassId]=useState(''),[students,setStudents]=useState<Student[]>([]),[records,setRecords]=useState<Attendance[]>([]);
 const [start,setStart]=useState(today.slice(0,4)+'-01-01'),[end,setEnd]=useState(today),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [threshold,setThreshold]=useState(75),[enforcementEnabled,setEnforcementEnabled]=useState(false);
 const [calendarDays,setCalendarDays]=useState<Record<string,CalendarDaySummary>>({});
 const [termSettings,setTermSettings]=useState<TermSetting[]>([]);
 const [memberId,setMemberId]=useState('');
 const [savedSummaries,setSavedSummaries]=useState<Record<string,CumulativeSummary>>({});
 const [summaryDrafts,setSummaryDrafts]=useState<Record<string,SummaryDraft>>({});
 const [summaryCorrectionNotes,setSummaryCorrectionNotes]=useState<Record<string,string>>({});
 const [summarySaving,setSummarySaving]=useState<Record<string,boolean>>({});
 const [summaryMessage,setSummaryMessage]=useState('');
 const [concerns,setConcerns]=useState<Concern[]>([]);
 const [concernSettings,setConcernSettings]=useState<ConcernSettings>({late_threshold:3,late_lookback_instructional_days:10,absence_threshold:4,absence_lookback_instructional_days:10,unexplained_absence_threshold:2,unexplained_absence_lookback_instructional_days:10,guardian_notification_mode:'after_review'});
 const [settingsSaving,setSettingsSaving]=useState(false),[settingsMessage,setSettingsMessage]=useState('');
 const [resolutionNote,setResolutionNote]=useState(''),[reviewNote,setReviewNote]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!session||!user)return;
  setLoading(true);setError('');
  const [cr,mr,sr,fr,tr]=await Promise.all([
   supabase.from('schoolpro_classes').select('id,name,arm,form_teacher_id').eq('school_id',ctx.schoolId).is('archived_at',null).order('name'),
   supabase.from('schoolpro_members').select('id,role').eq('school_id',ctx.schoolId).eq('user_id',user.id).eq('status','active').maybeSingle(),
   fetchSchoolRows(supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,admission_number,class_id,class_name,status').eq('school_id',ctx.schoolId).order('first_name')),
   supabase.from('schoolpro_finance_settings').select('block_results_for_attendance,minimum_attendance_percent').eq('school_id',ctx.schoolId).maybeSingle(),
   supabase.from('schoolpro_result_term_settings').select('term,term_start_date,term_end_date').eq('school_id',ctx.schoolId).eq('session',session).order('term_start_date'),
  ]);
  const issue=cr.error||mr.error||sr.error||fr.error||tr.error;
  if(issue){setError(customerMessage(issue.message));setClasses([]);setStudents([]);setRecords([]);setLoading(false);return;}
  const [concernSettingsResult,concernsResult]=await Promise.all([
   supabase.from('schoolpro_attendance_concern_settings').select('late_threshold,late_lookback_instructional_days,absence_threshold,absence_lookback_instructional_days,unexplained_absence_threshold,unexplained_absence_lookback_instructional_days,guardian_notification_mode').eq('school_id',ctx.schoolId).maybeSingle(),
   classId?supabase.from('schoolpro_attendance_concerns').select('id,student_id,concern_type,observed_count,threshold,lookback_instructional_days,window_start,window_end,status,parent_notified_at,last_triggered_at').eq('school_id',ctx.schoolId).eq('class_id',classId).eq('session',session).neq('status','resolved').order('last_triggered_at',{ascending:false}):Promise.resolve({data:[],error:null})
  ]);
  if(concernSettingsResult.error||concernsResult.error){setError(customerMessage(concernSettingsResult.error?.message||concernsResult.error?.message||'Attendance concerns could not be loaded.'));setConcerns([]);}
  else{
   const configured=concernSettingsResult.data as ConcernSettings|null;
   if(configured){setConcernSettings(configured);}
   setConcerns((concernsResult.data||[]) as Concern[]);
  }
  setThreshold(Number(fr.data?.minimum_attendance_percent??75));
  setEnforcementEnabled(!!fr.data?.block_results_for_attendance);
  const member=mr.data as {id:string;role:string}|null;
  setMemberId(member?.id||'');
  setTermSettings((tr.data||[]) as TermSetting[]);
  const assigned=member&&['teacher','class_teacher'].includes(member.role)?(cr.data||[]).filter((x:ClassRow)=>x.form_teacher_id===member.id):[];
  const allowed=schoolAuthority?(cr.data||[]):assigned;
  setClasses(allowed as ClassRow[]);
  let roster:Student[];
  try{roster=await schoolSessionStudents(ctx.schoolId,session,(sr.data||[]) as Student[],user.id);}catch(issue){setError(customerMessage(issue instanceof Error?issue.message:'The selected session roster could not be loaded.'));setClasses([]);setStudents([]);setRecords([]);setLoading(false);return;}
  setStudents(roster);
  setClassId(current=>allowed.some((x:any)=>x.id===current)?current:(allowed[0]?.id||''));
  const activeClassId=allowed.some((x:any)=>x.id===classId)?classId:(allowed[0]?.id||'');
  const classRoster=roster.filter(student=>student.class_id===activeClassId);
  const activeTerm=(tr.data||[]).find((t:any)=>t.term_start_date===start&&t.term_end_date===end) as TermSetting|undefined;
  const attendance=await fetchSchoolRows(supabase.from('schoolpro_attendance').select('student_id,attendance_date,status,notes').eq('school_id',ctx.schoolId).eq('session',session).eq('class_id',activeClassId).gte('attendance_date',start).lte('attendance_date',end).order('attendance_date'));
  if(attendance.error){setError(customerMessage(attendance.error.message));setRecords([]);}else setRecords((attendance.data||[]) as Attendance[]);
  if(activeClassId&&classRoster.length){
   const calendar=await (supabase as any).rpc('schoolpro_attendance_class_calendar_summary',{
    p_school:ctx.schoolId,p_session:session,p_class:activeClassId,p_student_ids:classRoster.map(s=>s.id),p_from:start,p_to:end
   });
   if(calendar.error){setCalendarDays({});setError(customerMessage(calendar.error.message));}
   else{
    const rows=(calendar.data||[]) as Array<CalendarDaySummary&{student_id:string}>;
    setCalendarDays(Object.fromEntries(rows.map(row=>[row.student_id,row])));
    if(rows.length!==classRoster.length)setError('The configured academic calendar did not return an eligible-day calculation for every student. Check the term dates and calendar settings.');
   }
  }else setCalendarDays({});
  if(activeClassId&&classRoster.length&&activeTerm){
   const summaries=await supabase.from('schoolpro_attendance_period_summaries')
    .select('id,student_id,period_start,period_end,present_days,late_days,absent_days,excused_days,open_days,attendance_percentage,punctuality_percentage,status,revision,correction_note')
    .eq('school_id',ctx.schoolId).eq('class_id',activeClassId).eq('session',session).eq('term',activeTerm.term).neq('status','voided');
   if(summaries.error){setSavedSummaries({});setError(customerMessage(summaries.error.message));}
   else{
    const summaryMap=Object.fromEntries(((summaries.data||[]) as CumulativeSummary[]).map(row=>[row.student_id,row]));
    setSavedSummaries(summaryMap);
    setSummaryDrafts(current=>{
     const next={...current};
     classRoster.forEach(student=>{
      const saved=summaryMap[student.id];
      if(saved)next[student.id]={present_days:String(saved.present_days),late_days:String(saved.late_days),absent_days:String(saved.absent_days),excused_days:String(saved.excused_days)};
      else if(!next[student.id])next[student.id]=emptySummaryDraft();
     });
     return next;
    });
   }
  }else setSavedSummaries({});
  setLoading(false);
 },[ctx.schoolId,session,user?.id,admin,start,end,classId]);
 useEffect(()=>{if(supabase&&ctx.schoolId&&session)void supabase.from('schoolpro_result_term_settings').select('term_start_date,term_end_date').eq('school_id',ctx.schoolId).eq('session',session).order('term_start_date').then(r=>{const range=(r.data||[]).find((x:any)=>x.term_start_date<=today&&x.term_end_date>=today)||(r.data||[])[0];if(range){setStart(range.term_start_date);setEnd(range.term_end_date);}});},[ctx.schoolId,session]);
 useEffect(()=>{void load();},[load]);
 async function saveCumulativeSummary(student:Student){
  if(!supabase||!ctx.schoolId||!session)return;
  const term=termSettings.find(t=>t.term_start_date===start&&t.term_end_date===end);
  const calendar=calendarDays[student.id];
  if(!term||!calendar||calendar.open_days<=0)return;
  const draft=summaryDrafts[student.id]||emptySummaryDraft();
  const present=Number(draft.present_days||0),late=Number(draft.late_days||0),absent=Number(draft.absent_days||0),excused=Number(draft.excused_days||0);
  if(present+late+absent+excused!==calendar.open_days){
   setSummaryMessage(`The four totals must add up to ${calendar.open_days} eligible open days for ${name(student)}.`);return;
  }
  if(records.some(row=>row.student_id===student.id)){
   setSummaryMessage('Daily attendance already exists for this student in the selected term. Cumulative entry is blocked to prevent double counting.');return;
  }
  const existing=savedSummaries[student.id];
  const correctionNote=summaryCorrectionNotes[student.id]?.trim()||'';
  if(existing&&existing.status!=='submitted'){
   setSummaryMessage('This summary is approved or locked and cannot be edited here.');return;
  }
  if(existing&&!correctionNote){
   setSummaryMessage('Enter a correction note before changing a submitted summary.');return;
  }
  setSummarySaving(v=>({...v,[student.id]:true}));setSummaryMessage('');
  const result=await (supabase as any).rpc('schoolpro_save_attendance_period_summary',{
   p_school:ctx.schoolId,p_class:classId,p_student:student.id,p_session:session,p_term:term.term,
   p_present_days:present,p_late_days:late,p_absent_days:absent,p_excused_days:excused,
   p_correction_note:existing?correctionNote:null
  });
  if(result.error)setSummaryMessage(customerMessage(result.error.message));
  else{
   setSummaryCorrectionNotes(v=>({...v,[student.id]:''}));
   setSummaryMessage(`Final attendance totals saved for ${name(student)}. The percentage was calculated from the eligible instructional days.`);
   await load();
  }
  setSummarySaving(v=>({...v,[student.id]:false}));
 }
 async function saveConcernSettings(){
  if(!supabase||!ctx.schoolId||!admin)return;
  setSettingsSaving(true);setSettingsMessage('');
  const result=await supabase.from('schoolpro_attendance_concern_settings').upsert({
   school_id:ctx.schoolId,
   late_threshold:concernSettings.late_threshold,
   late_lookback_instructional_days:concernSettings.late_lookback_instructional_days,
   absence_threshold:concernSettings.absence_threshold,
   absence_lookback_instructional_days:concernSettings.absence_lookback_instructional_days,
   unexplained_absence_threshold:concernSettings.unexplained_absence_threshold,
   unexplained_absence_lookback_instructional_days:concernSettings.unexplained_absence_lookback_instructional_days,
   guardian_notification_mode:concernSettings.guardian_notification_mode,
   enabled:true
  },{onConflict:'school_id'});
  if(result.error)setSettingsMessage(customerMessage(result.error.message));
  else setSettingsMessage('Attendance concern thresholds saved.');
  setSettingsSaving(false);
 }
 async function reviewConcern(concern:Concern){
  if(!supabase||!reviewNote.trim())return;
  const result=await supabase.rpc('schoolpro_review_attendance_concern',{p_concern:concern.id,p_review_note:reviewNote.trim()});
  if(result.error){setSettingsMessage(customerMessage(result.error.message));return;}
  setReviewNote('');setSettingsMessage('School review recorded. Parent notification can now be sent.');await load();
 }
 async function notifyGuardian(concern:Concern){
  if(!supabase)return;
  const result=await supabase.rpc('schoolpro_notify_attendance_concern_guardians',{p_concern:concern.id});
  if(result.error){setSettingsMessage(customerMessage(result.error.message));return;}
  setSettingsMessage('Parent/guardian notification sent.');
  await load();
 }
 async function resolveConcern(concern:Concern){
  if(!supabase||!resolutionNote.trim())return;
  const result=await supabase.rpc('schoolpro_resolve_attendance_concern',{p_concern:concern.id,p_resolution_note:resolutionNote.trim()});
  if(result.error){setSettingsMessage(customerMessage(result.error.message));return;}
  setResolutionNote('');setSettingsMessage('Attendance concern resolved with an audit note.');await load();
 }
 const report=useMemo(()=>students.filter(s=>s.class_id===classId).map(s=>{
  const own=records.filter(r=>r.student_id===s.id&&calendarDays[s.id]?.eligible_dates?.includes(r.attendance_date));
  const saved=savedSummaries[s.id];
  const present=saved?.present_days??own.filter(r=>r.status==='present').length;
  const late=saved?.late_days??own.filter(r=>r.status==='late').length;
  const absent=saved?.absent_days??own.filter(r=>r.status==='absent').length;
  const excused=saved?.excused_days??own.filter(r=>r.status==='excused').length;
  const unexplainedAbsent=saved?null:own.filter(r=>r.status==='absent'&&!r.notes?.trim()).length;
  const calendar=calendarDays[s.id];
  const summaryCurrent=!saved||(!!calendar&&saved.open_days===calendar.open_days&&saved.period_start===calendar.enrollment_start&&saved.period_end===calendar.enrollment_end);
  const expectedDays=calendar?.open_days??saved?.open_days??null;
  const rate=saved?(summaryCurrent?saved.attendance_percentage:null):(expectedDays!==null&&expectedDays>0?((present+late)/expectedDays)*100:null);
  return {student:s,present,late,absent,excused,unexplainedAbsent,expectedDays,rate,below:rate!==null&&rate<threshold};
 }),[students,classId,records,calendarDays,savedSummaries,threshold]);
 const below=report.filter(x=>x.below).length,eligible=report.filter(x=>x.rate!==null&&!x.below).length,notCalculable=report.filter(x=>x.rate===null).length,withUnexplained=report.filter(x=>x.unexplainedAbsent!==null&&x.unexplainedAbsent>0).length;
 const calendarSources=[...new Set(Object.values(calendarDays).map(x=>x.calendar_source))].join(', ');
 const selectedTerm=termSettings.find(t=>t.term_start_date===start&&t.term_end_date===end);
 const canSubmitSummary=admin||['vice_principal','head_teacher'].includes(role)||classes.some(c=>c.id===classId&&c.form_teacher_id===memberId);
 const userName=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:'School User';
 return <ModulePage product="schoolpro" sections={schoolSections} title={`Attendance Eligibility (${threshold}%)`} description={`Monitor attendance against the school's configured ${threshold}% threshold. Result-release enforcement is ${enforcementEnabled?'enabled':'disabled'} in Fees & Finance; this report does not block examinations or promotion.`} userName={userName} userRole="School Educator" metrics={[{label:'Class size',value:String(report.length)},{label:`At / above ${threshold}%`,value:String(eligible)},{label:`Below ${threshold}%`,value:String(below),tone:below?'text-rose-600':undefined},{label:'Not calculable',value:String(notCalculable)},{label:'Unexplained absence cases',value:String(withUnexplained),tone:withUnexplained?'text-rose-600':undefined}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  <Card><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <label className="text-sm font-semibold">Class<select className="mt-1 w-full rounded-lg border p-2.5" value={classId} onChange={e=>setClassId(e.target.value)}>{classes.map(c=><option key={c.id} value={c.id}>{c.name} {c.arm}</option>)}</select></label>
   <label className="text-sm font-semibold">From<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={start} max={end} onChange={e=>setStart(e.target.value)}/></label>
   <label className="text-sm font-semibold">To<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={end} min={start} max={today} onChange={e=>setEnd(e.target.value)}/></label>
   <div className="flex items-end"><Button className="w-full" variant="secondary" disabled={loading||!classId||!start||!end} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>{loading?'Refreshing…':'Refresh report'}</Button></div>
  </div><p className="mt-3 text-xs text-muted">Session: {session||'Not selected'}. Present and Late count as attended days. Late arrivals remain separately visible. An Absent entry without a note is flagged as unexplained. Excused days remain within the eligible instructional-day denominator. Eligible open days are calculated from the timetable, configured weekdays, calendar events and dated exceptions. Use the cumulative Form Master entry below only when daily attendance was not recorded for that term.</p></Card>
  {canSubmitSummary&&<Card>
   <h2 className="font-bold">Form Master: final term attendance totals</h2>
   <p className="mt-1 text-sm text-muted">Use this cumulative form when daily attendance was not recorded for the selected term. Enter the final Present, Late, Absent and Excused totals. The eligible open-day count is calculated by the school calendar, and the attendance percentage is calculated automatically. The four totals must reconcile exactly; no daily attendance rows are created.</p>
   {summaryMessage&&<p role="status" className="mt-3 rounded-lg border p-3 text-sm">{summaryMessage}</p>}
   {!selectedTerm?<p className="mt-3 text-sm text-amber-700">Select the exact configured start and end dates of one term above to submit its final cumulative totals.</p>:
    <div className="mt-3 overflow-x-auto">
     <table className="w-full min-w-[1120px] text-left text-sm">
      <thead className="bg-gray-50"><tr>{['Student','Open days','Present','Late','Absent','Excused','Entered / required','Attendance %','Correction note','Action'].map(label=><th key={label} className="p-2 text-xs uppercase text-muted">{label}</th>)}</tr></thead>
      <tbody>{report.map(row=>{
       const id=row.student.id,draft=summaryDrafts[id]||emptySummaryDraft(),saved=savedSummaries[id],openDays=calendarDays[id]?.open_days??0;
       const present=Number(draft.present_days||0),late=Number(draft.late_days||0),absent=Number(draft.absent_days||0),excused=Number(draft.excused_days||0),total=present+late+absent+excused;
       const percentage=openDays>0?((present+late)/openDays)*100:null;
       const dailyExists=records.some(record=>record.student_id===id);
       const canSave=openDays>0&&total===openDays&&!dailyExists&&(!saved||(saved.status==='submitted'&&!!summaryCorrectionNotes[id]?.trim()));
       const updateDraft=(key:keyof SummaryDraft,value:string)=>setSummaryDrafts(v=>({...v,[id]:{...(v[id]||emptySummaryDraft()),[key]:value}}));
       return <tr key={id} className="border-t">
        <td className="p-2 font-medium">{name(row.student)}<p className="text-xs text-muted">{saved?'Saved · revision '+saved.revision:'Not yet submitted'}</p></td>
        <td className="p-2 tabular-nums">{openDays||'—'}</td>
        <td className="p-2"><input aria-label={'Present days for '+name(row.student)} type="number" min="0" step="1" className="w-20 rounded border p-2" value={draft.present_days} onChange={e=>updateDraft('present_days',e.target.value)} disabled={dailyExists||!!saved&&saved.status!=='submitted'}/></td>
        <td className="p-2"><input aria-label={'Late days for '+name(row.student)} type="number" min="0" step="1" className="w-20 rounded border p-2" value={draft.late_days} onChange={e=>updateDraft('late_days',e.target.value)} disabled={dailyExists||!!saved&&saved.status!=='submitted'}/></td>
        <td className="p-2"><input aria-label={'Absent days for '+name(row.student)} type="number" min="0" step="1" className="w-20 rounded border p-2" value={draft.absent_days} onChange={e=>updateDraft('absent_days',e.target.value)} disabled={dailyExists||!!saved&&saved.status!=='submitted'}/></td>
        <td className="p-2"><input aria-label={'Excused days for '+name(row.student)} type="number" min="0" step="1" className="w-20 rounded border p-2" value={draft.excused_days} onChange={e=>updateDraft('excused_days',e.target.value)} disabled={dailyExists||!!saved&&saved.status!=='submitted'}/></td>
        <td className="p-2 tabular-nums">{total} / {openDays||'—'}{total!==openDays&&openDays>0&&<p className="text-xs text-amber-700">{total<openDays?(openDays-total)+' remaining':(total-openDays)+' over'}</p>}</td>
        <td className="p-2 font-semibold tabular-nums">{percentage===null?'—':percentage.toFixed(1)+'%'}</td>
        <td className="p-2">{saved&&<input aria-label={'Correction note for '+name(row.student)} className="w-44 rounded border p-2" placeholder="Required for correction" value={summaryCorrectionNotes[id]||''} onChange={e=>setSummaryCorrectionNotes(v=>({...v,[id]:e.target.value}))}/>}</td>
        <td className="p-2"><Button size="sm" disabled={!canSubmitSummary||!canSave||!!summarySaving[id]} onClick={()=>void saveCumulativeSummary(row.student)}>{summarySaving[id]?'Saving…':saved?'Save correction':'Save final totals'}</Button>{dailyExists&&<p className="mt-1 text-xs text-rose-700">Daily register already used</p>}{saved&&saved.status!=='submitted'&&<p className="mt-1 text-xs text-muted">Approved or locked</p>}</td>
       </tr>;
      })}</tbody>
     </table>
    </div>}
  </Card>}
  {admin&&<Card>
   <h2 className="font-bold">Attendance concern settings</h2>
   <p className="mt-1 text-sm text-muted">Set school-wide triggers. Lookback windows count actual eligible instructional days, not weekends, holidays or emergency closures.</p>
   <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <label className="text-sm">Late arrivals to trigger concern<input type="number" min="1" max="100" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.late_threshold} onChange={e=>setConcernSettings(v=>({...v,late_threshold:Number(e.target.value)}))}/></label>
    <label className="text-sm">Late-arrival lookback (instructional days)<input type="number" min="1" max="180" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.late_lookback_instructional_days} onChange={e=>setConcernSettings(v=>({...v,late_lookback_instructional_days:Number(e.target.value)}))}/></label>
    <label className="text-sm">Absences to trigger frequent-absence concern<input type="number" min="1" max="100" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.absence_threshold} onChange={e=>setConcernSettings(v=>({...v,absence_threshold:Number(e.target.value)}))}/></label>
    <label className="text-sm">Frequent-absence lookback (instructional days)<input type="number" min="1" max="180" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.absence_lookback_instructional_days} onChange={e=>setConcernSettings(v=>({...v,absence_lookback_instructional_days:Number(e.target.value)}))}/></label>
    <label className="text-sm">Unexplained absences to trigger concern<input type="number" min="1" max="100" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.unexplained_absence_threshold} onChange={e=>setConcernSettings(v=>({...v,unexplained_absence_threshold:Number(e.target.value)}))}/></label>
    <label className="text-sm">Absence lookback (instructional days)<input type="number" min="1" max="180" className="mt-1 w-full rounded-lg border p-2" value={concernSettings.unexplained_absence_lookback_instructional_days} onChange={e=>setConcernSettings(v=>({...v,unexplained_absence_lookback_instructional_days:Number(e.target.value)}))}/></label>
    <label className="text-sm">Parent/guardian notification<select className="mt-1 w-full rounded-lg border p-2" value={concernSettings.guardian_notification_mode} onChange={e=>setConcernSettings(v=>({...v,guardian_notification_mode:e.target.value as ConcernSettings['guardian_notification_mode']}))}><option value="after_review">After school review (recommended)</option><option value="immediate">Immediately when threshold is reached</option></select></label>
   </div>
   <div className="mt-3 flex flex-wrap items-center gap-3"><Button disabled={settingsSaving} onClick={()=>void saveConcernSettings()}>{settingsSaving?'Saving…':'Save concern settings'}</Button>{settingsMessage&&<span role="status" className="text-sm text-muted">{settingsMessage}</span>}</div>
  </Card>}
  <Card>
   <h2 className="font-bold">Active attendance concerns</h2>
   <p className="mt-1 text-sm text-muted">Repeated lateness, frequent absences (with or without reasons), and unexplained absences are tracked as separate concerns. Form Masters and designated school authorities can review concerns; parent notifications follow the school's configured policy.</p>
   {concerns.length? <div className="mt-3 space-y-3">{concerns.map(concern=>{
    const student=students.find(s=>s.id===concern.student_id);
    return <div key={concern.id} className="rounded-lg border p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><strong>{student?name(student):'Student record'}</strong>{status(concern.status==='parent_notified'?'Parent notified':concern.status==='under_review'?'Under review':'Needs review',concern.status==='parent_notified'?'emerald':'amber')}</div>
     <p className="mt-1 text-sm">{concern.concern_type==='repeated_lateness'?'Repeated late arrivals':concern.concern_type==='frequent_absence'?'Frequent absences':'Unexplained absences'}: {concern.observed_count} of {concern.threshold} required in the last {concern.lookback_instructional_days} instructional days.</p>
     <p className="text-xs text-muted">Dates: {concern.window_start} to {concern.window_end} · Parent notification: {concern.parent_notified_at?'sent':'pending'}</p>
     <div className="mt-2 flex flex-wrap gap-2">
      {concern.status==='open'&&!concern.parent_notified_at&&<><input aria-label="School review note" className="min-w-48 flex-1 rounded border p-2 text-sm" placeholder="Record the school review" value={reviewNote} onChange={e=>setReviewNote(e.target.value)}/><Button size="sm" variant="secondary" disabled={!reviewNote.trim()} onClick={()=>void reviewConcern(concern)}>Complete school review</Button></>}
      {concern.status==='under_review'&&!concern.parent_notified_at&&<Button size="sm" variant="secondary" onClick={()=>void notifyGuardian(concern)}>Notify parent after review</Button>}
      {admin&&<><input aria-label="Resolution note" className="min-w-48 flex-1 rounded border p-2 text-sm" placeholder="Required resolution note" value={resolutionNote} onChange={e=>setResolutionNote(e.target.value)}/><Button size="sm" disabled={!resolutionNote.trim()} onClick={()=>void resolveConcern(concern)}>Resolve concern</Button></>}
     </div>
    </div>;
   })}</div>:<p className="mt-3 text-sm text-muted">No active attendance concerns for this class and session.</p>}
  </Card>
  <Card padding="none" className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div className="flex items-center gap-2"><CalendarCheck2 className="h-5 w-5"/><h2 className="font-bold">Student attendance eligibility</h2></div>{status(`Threshold: ${threshold}%`,'amber')}</div>
   <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Student','Admission No.','Present','Late','Absent','Unexplained absent','Excused','Attendance (days / %)','Assessment'].map(x=><th key={x} className="p-3 text-xs uppercase text-muted">{x}</th>)}</tr></thead><tbody>{report.map(x=><tr key={x.student.id} className="border-t"><td className="p-3 font-semibold">{name(x.student)}</td><td className="p-3">{x.student.admission_number}</td><td className="p-3 tabular-nums">{x.present}</td><td className="p-3 tabular-nums">{x.late}</td><td className="p-3 tabular-nums">{x.absent}</td><td className="p-3 tabular-nums">{x.unexplainedAbsent===null?'—':x.unexplainedAbsent}</td><td className="p-3 tabular-nums">{x.excused}</td><td className="p-3 font-semibold tabular-nums">{x.expectedDays===null?'—':`${x.present+x.late}/${x.expectedDays} · ${x.rate===null?'N/A':x.rate.toFixed(1)+'%'}`}</td><td className="p-3">{savedSummaries[x.student.id]&&calendarDays[x.student.id]&&(savedSummaries[x.student.id].open_days!==calendarDays[x.student.id].open_days||savedSummaries[x.student.id].period_start!==calendarDays[x.student.id].enrollment_start||savedSummaries[x.student.id].period_end!==calendarDays[x.student.id].enrollment_end)?status('Summary needs reconciliation','amber'):x.rate===null?status(x.expectedDays===0?'No eligible days':'Calendar unavailable','gray'):x.below?status(`Below ${threshold}%`,'rose'):status('Meets threshold','emerald')}</td></tr>)}</tbody></table></div>
   {!report.length&&<div className="p-10 text-center text-sm text-muted"><Users className="mx-auto mb-2 h-8 w-8"/>{classes.length?'No active students are enrolled in this class for the selected session.':'No classes are assigned to your account.'}</div>}
  </Card>
  <Card><h2 className="font-bold">How the threshold is calculated</h2><p className="mt-2 text-sm text-muted">Attendance rate = (Present + Late) ÷ calendar-derived eligible open days. The server uses the class timetable when configured, then the school timetable, then the school's configured weekday pattern. Holidays, emergency closures and make-up instructional days override the normal schedule. Each student's admission and transfer dates limit their denominator. Excused absences remain in the denominator; Late counts as attendance.</p>{calendarSources&&<p className="mt-2 text-xs text-muted">Calendar basis: {calendarSources.replaceAll('class_timetable','Class timetable').replaceAll('school_timetable','School-wide timetable').replaceAll('configured_weekdays','Configured weekday pattern')}.</p>}</Card>
 </ModulePage>;
}

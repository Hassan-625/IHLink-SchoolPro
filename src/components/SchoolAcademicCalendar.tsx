import {useCallback,useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Button} from '@/components/ui/Button';
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {SchoolAcademicSessionManager} from '@/components/SchoolAcademicSessionManager';

type ExceptionType='public_holiday'|'school_holiday'|'emergency_closure'|'make_up_instructional';
type CalendarException={id:string;calendar_date:string;exception_type:ExceptionType;title:string;notes:string|null};
type AttendanceImpact='ordinary'|'instructional_activity'|'school_closure'|'make_up_instructional_day';
type CalendarEvent={id:string;title:string;event_date:string;end_date:string|null;event_type:string|null;details:string|null;class_id:string|null;attendance_impact:AttendanceImpact};
const WEEKDAY_LABELS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const exceptionLabels:Record<ExceptionType,string>={
 public_holiday:'Public holiday',
 school_holiday:'School holiday',
 emergency_closure:'Emergency closure',
 make_up_instructional:'Make-up instructional day'
};
function dateRange(start:string,end:string){
 const dates:string[]=[];
 const cursor=new Date(start+'T00:00:00Z'),last=new Date(end+'T00:00:00Z');
 while(cursor<=last&&dates.length<=366){dates.push(cursor.toISOString().slice(0,10));cursor.setUTCDate(cursor.getUTCDate()+1);}
 return dates;
}
export function SchoolAcademicCalendar({schoolId,canEdit=true,selectedSession}:{schoolId:string;canEdit?:boolean;selectedSession?:string}){
 const [rows,setRows]=useState<any[]>([]),[period,setPeriod]=useState<any>(null);
 const [form,setForm]=useState({session:'',term:'First Term',start:'',end:''});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [exceptions,setExceptions]=useState<CalendarException[]>([]),[events,setEvents]=useState<CalendarEvent[]>([]),[eventImpacts,setEventImpacts]=useState<Record<string,AttendanceImpact>>({});
 const [instructionalWeekdays,setInstructionalWeekdays]=useState<boolean[]>([true,true,true,true,true,false,false]),[weekdaysConfigured,setWeekdaysConfigured]=useState(false),[weekdaysPatternExists,setWeekdaysPatternExists]=useState(false);
 const [exceptionForm,setExceptionForm]=useState<{type:ExceptionType;title:string;notes:string;start:string;end:string}>({type:'school_holiday',title:'',notes:'',start:'',end:''});
 const activeSession=form.session||selectedSession;
 const load=useCallback(async()=>{
  if(!supabase||!schoolId)return;
  if(!activeSession){setRows([]);setExceptions([]);setEvents([]);setWeekdaysConfigured(false);setWeekdaysPatternExists(false);return;}
  const [a,b,c,d,e,f]=await Promise.all([
   supabase.from('schoolpro_result_term_settings').select('id,session,term,term_start_date,term_end_date').eq('school_id',schoolId).eq('session',activeSession).order('term_start_date'),
   supabase.rpc('schoolpro_current_academic_period',{p_school:schoolId}),
   supabase.from('schoolpro_instructional_calendar_exceptions').select('id,calendar_date,exception_type,title,notes').eq('school_id',schoolId).eq('session',activeSession).order('calendar_date'),
   supabase.from('schoolpro_calendar_events').select('id,title,event_date,end_date,event_type,details,class_id,attendance_impact').eq('school_id',schoolId).or('session.is.null,session.eq.'+activeSession).order('event_date'),
   supabase.from('schoolpro_instructional_calendar_settings').select('is_configured').eq('school_id',schoolId).eq('session',activeSession).maybeSingle(),
   supabase.from('schoolpro_instructional_weekdays').select('iso_weekday,is_instructional').eq('school_id',schoolId).eq('session',activeSession).order('iso_weekday')
  ]);
  if(a.error||b.error||c.error||d.error||e.error||f.error){setMessage('The academic calendar could not be loaded. Check calendar access and migration status.');return;}
  setRows(a.data||[]);setPeriod(b.data);setExceptions((c.data||[]) as CalendarException[]);setEvents((d.data||[]) as CalendarEvent[]);setEventImpacts({});
  const weekdayRows=(f.data||[]) as Array<{iso_weekday:number;is_instructional:boolean}>;
  setWeekdaysPatternExists(weekdayRows.length>0);setWeekdaysConfigured(!!e.data?.is_configured&&weekdayRows.length===7);
  setInstructionalWeekdays(weekdayRows.length===7?Array.from({length:7},(_,i)=>!!weekdayRows.find(w=>w.iso_weekday===i+1)?.is_instructional):[true,true,true,true,true,false,false]);
 },[schoolId,selectedSession,form.session]);
 useEffect(()=>{if(selectedSession)setForm({session:selectedSession,term:'First Term',start:'',end:''});},[selectedSession]);
 useEffect(()=>{setRows([]);setPeriod(null);void load();},[load]);
 async function save(){
  if(!supabase||busy)return;
  setBusy(true);setMessage('');
  try{const r=await supabase.rpc('schoolpro_save_academic_calendar',{p_school:schoolId,p_session:form.session,p_term:form.term,p_start:form.start,p_end:form.end});
   if(r.error){setMessage('Check the session and dates. Academic terms must not overlap.');return;}
   setMessage('Academic calendar saved. Current periods will change automatically on these dates.');await load();
  }catch{setMessage('The calendar could not be saved. Try again.');}finally{setBusy(false);}
 }
 async function saveInstructionalWeekdays(){
  if(!supabase||busy||!canEdit||!activeSession)return;
  const selected=instructionalWeekdays.map((enabled,index)=>enabled?index+1:null).filter((day):day is number=>day!==null);
  if(!selected.length){setMessage('Select at least one instructional weekday.');return;}
  setBusy(true);setMessage('');
  try{
   const result=await (supabase as any).rpc('schoolpro_save_instructional_weekdays',{
    p_school:schoolId,p_session:activeSession,p_instructional_days:selected
   });
   if(result.error){setMessage(result.error.message||'The weekly instructional pattern could not be saved.');return;}
   setMessage('Weekly instructional pattern saved for this session.');await load();
  }catch{setMessage('The weekly instructional pattern could not be saved.');}finally{setBusy(false);}
 }
 async function saveException(){
  if(!supabase||busy||!form.session||!exceptionForm.title.trim()||!exceptionForm.start||!exceptionForm.end)return;
  const dates=dateRange(exceptionForm.start,exceptionForm.end);
  if(exceptionForm.end<exceptionForm.start||dates.length>366){setMessage('Enter a valid date range of no more than 366 days.');return;}
  setBusy(true);setMessage('');
  try{
   const payload=dates.map(calendar_date=>({school_id:schoolId,session:form.session||selectedSession!,calendar_date,exception_type:exceptionForm.type,title:exceptionForm.title.trim(),notes:exceptionForm.notes.trim()||null}));
   const result=await supabase.from('schoolpro_instructional_calendar_exceptions').upsert(payload,{onConflict:'school_id,session,calendar_date'});
   if(result.error){setMessage(result.error.message||'Calendar exception could not be saved.');return;}
   setMessage(`${exceptionLabels[exceptionForm.type]} saved for ${dates.length} date${dates.length===1?'':'s'}.`);
   setExceptionForm(v=>({...v,title:'',notes:'',start:'',end:''}));await load();
  }catch{setMessage('Calendar exception could not be saved.');}finally{setBusy(false);}
 }
 async function saveEventImpact(row:CalendarEvent){
  if(!supabase||busy||!canEdit)return;
  const attendance_impact=eventImpacts[row.id]??row.attendance_impact;
  setBusy(true);setMessage('');
  try{
   const result=await supabase.from('schoolpro_calendar_events').update({attendance_impact}).eq('id',row.id).eq('school_id',schoolId).select('id').maybeSingle();
   if(result.error||!result.data){setMessage(result.error?.message||'The event classification could not be saved.');return;}
   setMessage('Event attendance impact saved. Attendance reports will use this classification.');await load();
  }catch{setMessage('The event classification could not be saved.');}finally{setBusy(false);}
 }
 async function removeException(row:CalendarException){
  if(!supabase||busy)return;
  setBusy(true);setMessage('');
  try{const result=await supabase.from('schoolpro_instructional_calendar_exceptions').delete().eq('id',row.id).eq('school_id',schoolId);
   if(result.error){setMessage(result.error.message||'Calendar exception could not be removed.');return;}
   setMessage('Calendar exception removed.');await load();
  }catch{setMessage('Calendar exception could not be removed.');}finally{setBusy(false);}
 }
 return <><SchoolAcademicSessionManager schoolId={schoolId} canEdit={canEdit} selectedSession={selectedSession}/>
 <section className="mb-5 min-w-0 rounded-xl border p-4">
  <h2 className="text-lg font-bold">Academic session calendar</h2>
  <p className="mt-2 text-sm">{period?.current?`${period.current.session} · ${period.current.term} is current.`:'No current term dates have been set.'}{period?.upcoming&&` Next: ${period.upcoming.session} · ${period.upcoming.term}, beginning ${period.upcoming.starts}.`}</p>
  <p className="mt-2 text-sm">The calendar advances the current period and enrolment session. Promotions, payments and result publication still require their approval steps. Existing academic records keep their original session.</p>
  {canEdit&&<><div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
   <label className="min-w-0 text-sm">Session<AcademicPeriodSelect kind="session" value={form.session} updateWorkingSession={false} onChange={e=>setForm({...form,session:e.target.value})}/></label>
   <label className="min-w-0 text-sm">Term<AcademicPeriodSelect kind="term" value={form.term} onChange={e=>setForm({...form,term:e.target.value})}/></label>
   <label className="text-sm">Term begins<input type="date" className="mt-1 w-full min-w-0 rounded border p-2" value={form.start} onChange={e=>setForm({...form,start:e.target.value})}/></label>
   <label className="text-sm">Term ends<input type="date" className="mt-1 w-full min-w-0 rounded border p-2" value={form.end} onChange={e=>setForm({...form,end:e.target.value})}/></label>
  </div><Button className="mt-3" disabled={busy||!form.session||!form.start||!form.end} onClick={()=>void save()}>{busy?'Saving…':'Save academic dates'}</Button></>}
  {message&&<p role="status" className="mt-2 text-sm">{message}</p>}
  <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead><tr>{['Session','Term','Beginning','Ending',''].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-t"><td className="p-2">{r.session}</td><td className="p-2">{r.term}</td><td className="p-2">{r.term_start_date||'Not set'}</td><td className="p-2">{r.term_end_date||'Not set'}</td><td className="p-2">{canEdit&&<Button size="sm" variant="secondary" onClick={()=>setForm({session:r.session,term:r.term,start:r.term_start_date||'',end:r.term_end_date||''})}>Edit dates</Button>}</td></tr>)}</tbody></table></div>
 </section>
 <section className="mb-5 min-w-0 rounded-xl border p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Weekly instructional days</h2><span className="text-xs text-slate-500">{weekdaysConfigured?'School override saved':weekdaysPatternExists?'Incomplete configuration':'Platform default'}</span></div>
  <p className="mt-1 text-sm text-slate-600">Every school automatically uses Monday–Friday as its instructional baseline. Class-specific timetable entries take priority, followed by a school-wide timetable; a complete school-saved weekday pattern is used when neither timetable applies. Administrators can override the default for this session. Holidays, emergency closures and make-up days take precedence over the weekly schedule.</p>
  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
   {WEEKDAY_LABELS.map((day,index)=><label key={day} className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" disabled={!canEdit||busy} checked={instructionalWeekdays[index]} onChange={e=>setInstructionalWeekdays(v=>v.map((value,i)=>i===index?e.target.checked:value))}/>{day}</label>)}
  </div>
  {canEdit&&<div className="mt-3 flex flex-wrap items-center gap-3"><Button disabled={busy||!instructionalWeekdays.some(Boolean)} onClick={()=>void saveInstructionalWeekdays()}>{busy?'Saving…':'Save weekly pattern'}</Button><span className="text-xs text-slate-500">{weekdaysConfigured?'Saved school pattern':'Selected pattern'}: {instructionalWeekdays.filter(Boolean).length} instructional days per week.</span></div>}
 </section>
 <section className="mb-5 min-w-0 rounded-xl border p-4">
  <h2 className="text-lg font-bold">Holidays, emergency closures and make-up days</h2>
  <p className="mt-1 text-sm text-slate-600">These exceptions override the normal instructional weekday pattern for attendance. An emergency closure can be added after the session has started. Each date is audited against the selected school and session.</p>
  {canEdit&&<div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
   <label className="text-sm">Session<AcademicPeriodSelect kind="session" value={activeSession} updateWorkingSession={false} onChange={e=>setForm(v=>({...v,session:e.target.value}))}/></label>
   <label className="text-sm">Calendar action<select className="mt-1 w-full rounded border p-2" value={exceptionForm.type} onChange={e=>setExceptionForm(v=>({...v,type:e.target.value as ExceptionType}))}>{Object.entries(exceptionLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label className="text-sm sm:col-span-2">Title / reason<input maxLength={160} className="mt-1 w-full rounded border p-2" value={exceptionForm.title} onChange={e=>setExceptionForm(v=>({...v,title:e.target.value}))} placeholder="e.g. Emergency school closure — severe weather"/></label>
   <label className="text-sm">From<input type="date" className="mt-1 w-full rounded border p-2" value={exceptionForm.start} onChange={e=>setExceptionForm(v=>({...v,start:e.target.value,end:v.end&&v.end<e.target.value?e.target.value:v.end}))}/></label>
   <label className="text-sm">To<input type="date" min={exceptionForm.start||undefined} className="mt-1 w-full rounded border p-2" value={exceptionForm.end} onChange={e=>setExceptionForm(v=>({...v,end:e.target.value}))}/></label>
   <label className="text-sm sm:col-span-2">Additional notes (optional)<textarea maxLength={1000} rows={2} className="mt-1 w-full rounded border p-2" value={exceptionForm.notes} onChange={e=>setExceptionForm(v=>({...v,notes:e.target.value}))}/></label>
   <div className="sm:col-span-2"><Button disabled={busy||!activeSession||!exceptionForm.title.trim()||!exceptionForm.start||!exceptionForm.end} onClick={()=>void saveException()}>{busy?'Saving…':'Save calendar exception'}</Button></div>
  </div>}
  <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b"><th className="p-2">Date</th><th className="p-2">Type</th><th className="p-2">Title / reason</th><th className="p-2">Notes</th><th className="p-2">Action</th></tr></thead><tbody>{exceptions.map(row=><tr key={row.id} className="border-b"><td className="p-2 whitespace-nowrap">{row.calendar_date}</td><td className="p-2">{exceptionLabels[row.exception_type]}</td><td className="p-2">{row.title}</td><td className="p-2">{row.notes||'—'}</td><td className="p-2">{canEdit&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>void removeException(row)}>Remove</Button>}</td></tr>)}</tbody></table>{!exceptions.length&&<p className="p-3 text-sm text-slate-500">No holiday or make-up-day exceptions are configured for this session.</p>}</div>
 </section>
 <section className="mb-5 min-w-0 rounded-xl border p-4">
  <h2 className="text-lg font-bold">Events and instructional-day impact</h2>
  <p className="mt-1 text-sm text-slate-600">Recurring weekly school days come from the class timetable or configured weekday pattern. Ordinary events such as PTA, sports, assembly and parent meetings do not change the denominator unless an authorized administrator explicitly classifies their attendance impact.</p>
  <div className="mt-3 space-y-3">
   {events.map(row=><div key={row.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
    <div className="min-w-48 flex-1"><p className="font-medium">{row.title}</p><p className="text-xs text-slate-500">{row.event_date} · {row.class_id?'Class event':'School-wide event'}</p></div>
    <label className="min-w-52 text-sm">Attendance impact<select disabled={!canEdit||busy} className="mt-1 w-full rounded border p-2" value={eventImpacts[row.id]??row.attendance_impact??'ordinary'} onChange={e=>setEventImpacts(v=>({...v,[row.id]:e.target.value as AttendanceImpact}))}>
     <option value="ordinary">Ordinary event — no calendar change</option>
     <option value="instructional_activity">Instructional activity — counts as open</option>
     <option value="school_closure">School closure — exclude date</option>
     <option value="make_up_instructional_day">Make-up instructional day — count date</option>
    </select></label>
    {canEdit&&<Button size="sm" variant="secondary" disabled={busy||(eventImpacts[row.id]??row.attendance_impact)===(row.attendance_impact??'ordinary')} onClick={()=>void saveEventImpact(row)}>Save impact</Button>}
   </div>)}
   {!events.length&&<p className="text-sm text-slate-500">No dated calendar events are recorded for this session. The Monday–Friday platform default applies unless a timetable or saved school pattern overrides it. Add one-off closures and make-up days in the calendar exceptions above.</p>}
  </div>
 </section>
 </>;
}

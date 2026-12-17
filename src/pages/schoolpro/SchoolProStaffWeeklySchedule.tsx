import {useCallback,useEffect,useMemo,useState} from 'react';
import {CalendarDays,RefreshCw,Clock3,ClipboardList} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {schoolSections} from './schoolShared';
type Staff={id:string;user_id:string;role:string;position_title:string|null};
type Entry={id:string;session:string;week_start:string;week_end:string;staff_member_id:string;work_date:string;day_of_week:number;start_time:string;end_time:string;task_title:string;task_details:string;department:string;work_location:string;status:'scheduled'|'completed'|'cancelled';created_by:string};
const input='mt-1 w-full min-w-0 rounded-xl border bg-white p-3 text-sm';
const dayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const dayNumber=(date:string)=>{const d=new Date(date+'T12:00:00').getDay();return d===0?7:d;};
const weekBounds=(date:string)=>{const d=new Date(date+'T12:00:00');const day=d.getDay()||7;d.setDate(d.getDate()-day+1);const start=d.toISOString().slice(0,10);d.setDate(d.getDate()+6);return {start,end:d.toISOString().slice(0,10)};};
const roleKey=(v:string)=>v.trim().toLowerCase().replaceAll(' ','_');
export function SchoolProStaffWeeklySchedule(){
 const {session}=useSchoolSession();const ctx=useSchoolProContext();const {user}=useAuth();
 const role=roleKey(ctx.role);const canManage=['proprietor','administrator','super_administrator','head_teacher','headmistress','principal','vice_principal'].includes(role);
 const [staff,setStaff]=useState<Staff[]>([]);const [rows,setRows]=useState<Entry[]>([]);
 const [week,setWeek]=useState(weekBounds(new Date().toISOString().slice(0,10)).start);
 const [staffId,setStaffId]=useState('');const [workDate,setWorkDate]=useState('');const [startTime,setStartTime]=useState('08:00');const [endTime,setEndTime]=useState('16:00');
 const [title,setTitle]=useState('');const [details,setDetails]=useState('');const [department,setDepartment]=useState('');const [location,setLocation]=useState('');
 const [editing,setEditing]=useState('');const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');
 const bounds=useMemo(()=>weekBounds(week),[week]);
 const reload=useCallback(async()=>{if(!supabase||!ctx.schoolId||!session||!user){setRows([]);setLoading(false);return;}setLoading(true);
  const r=await supabase.from('schoolpro_staff_weekly_work_schedules').select('*').eq('school_id',ctx.schoolId).eq('session',session).eq('week_start',bounds.start).order('work_date').order('start_time');
  setLoading(false);if(r.error){setError(customerMessage(r.error.message));setRows([]);}else setRows((r.data||[]) as Entry[]);
 },[ctx.schoolId,session,user,bounds.start]);
 useEffect(()=>{let active=true;if(!supabase||!ctx.schoolId){setLoading(false);return()=>{active=false};}
  void supabase.from('schoolpro_members').select('id,user_id,role,position_title').eq('school_id',ctx.schoolId).eq('status','active').order('role').then(r=>{if(!active)return;if(r.error)setError(customerMessage(r.error.message));setStaff((r.data||[]) as Staff[]);});
  return()=>{active=false};
 },[ctx.schoolId]);
 useEffect(()=>{void reload();},[reload]);
 const staffLabel=(id:string)=>{const m=staff.find(x=>x.id===id);return m?(m.position_title||m.role.replaceAll('_',' '))+' · '+m.user_id.slice(0,8):'Staff member';};
 const visible=rows;
 function reset(){setEditing('');setStaffId('');setWorkDate('');setStartTime('08:00');setEndTime('16:00');setTitle('');setDetails('');setDepartment('');setLocation('');}
 async function save(){if(!supabase||!ctx.schoolId||!session||busy)return;if(!staffId||!workDate||!title.trim()||!bounds.start||workDate<bounds.start||workDate>bounds.end||endTime<=startTime){setError('Choose a staff member and a date within this week, enter a task, and ensure the end time is later than the start time.');return;}
  setBusy(true);setError('');setMessage('');
  const payload={school_id:ctx.schoolId,session,week_start:bounds.start,week_end:bounds.end,staff_member_id:staffId,work_date:workDate,day_of_week:dayNumber(workDate),start_time:startTime,end_time:endTime,task_title:title.trim(),task_details:details.trim(),department:department.trim(),work_location:location.trim(),updated_by:user?.id};
  const result=editing?await supabase.from('schoolpro_staff_weekly_work_schedules').update(payload).eq('id',editing).select('id').maybeSingle():await supabase.from('schoolpro_staff_weekly_work_schedules').insert({...payload,created_by:user?.id,status:'scheduled'}).select('id').maybeSingle();
  setBusy(false);if(result.error||!result.data){setError(customerMessage(result.error?.message||'Schedule could not be saved.'));return;}setMessage(editing?'Staff work schedule updated.':'Staff work schedule assigned.');reset();await reload();
 }
 function edit(row:Entry){setEditing(row.id);setStaffId(row.staff_member_id);setWorkDate(row.work_date);setStartTime(row.start_time.slice(0,5));setEndTime(row.end_time.slice(0,5));setTitle(row.task_title);setDetails(row.task_details);setDepartment(row.department);setLocation(row.work_location);}
 async function setStatus(row:Entry,status:Entry['status']){if(!supabase||busy)return;setBusy(true);const r=await supabase.from('schoolpro_staff_weekly_work_schedules').update({status,updated_by:user?.id}).eq('id',row.id);setBusy(false);if(r.error)setError(customerMessage(r.error.message));else{setMessage('Schedule status updated.');await reload();}}
 async function remove(row:Entry){if(!supabase||busy||!canManage)return;setBusy(true);const r=await supabase.from('schoolpro_staff_weekly_work_schedules').delete().eq('id',row.id);setBusy(false);if(r.error)setError(customerMessage(r.error.message));else{setMessage('Schedule entry deleted.');await reload();}}
 return <ModulePage product="schoolpro" sections={schoolSections} title="Weekly Staff Work Schedule" description="Assign and review staff duties, work periods and weekly responsibilities. This is separate from teachers’ academic Scheme of Work." userName={ctx.schoolName} userRole={ctx.role} metrics={[{label:'This week',value:String(rows.length)},{label:'Scheduled',value:String(rows.filter(x=>x.status==='scheduled').length)},{label:'Completed',value:String(rows.filter(x=>x.status==='completed').length)},{label:'Staff assigned',value:String(new Set(rows.map(x=>x.staff_member_id)).size)}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">Work week</h2><p className="text-sm text-muted">{bounds.start} to {bounds.end}</p></div><div className="flex gap-2"><input aria-label="Choose week" type="date" className={input+' mt-0'} value={week} onChange={e=>setWeek(weekBounds(e.target.value).start)}/><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void reload()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div></div></Card>
  {canManage&&<Card><h2 className="font-bold">{editing?'Edit work assignment':'Assign weekly work'}</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   <label className="text-sm font-semibold">Staff member<select className={input} value={staffId} onChange={e=>setStaffId(e.target.value)}><option value="">Select staff</option>{staff.map(m=><option key={m.id} value={m.id}>{m.position_title||m.role.replaceAll('_',' ')} · {m.user_id.slice(0,8)}</option>)}</select></label>
   <label className="text-sm font-semibold">Work date<input type="date" className={input} min={bounds.start} max={bounds.end} value={workDate} onChange={e=>setWorkDate(e.target.value)}/></label>
   <label className="text-sm font-semibold">Department / unit<input className={input} value={department} onChange={e=>setDepartment(e.target.value)} placeholder="e.g. Administration"/></label>
   <label className="text-sm font-semibold">Start time<input type="time" className={input} value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
   <label className="text-sm font-semibold">End time<input type="time" className={input} value={endTime} onChange={e=>setEndTime(e.target.value)}/></label>
   <label className="text-sm font-semibold">Work location<input className={input} value={location} onChange={e=>setLocation(e.target.value)} placeholder="Office, classroom, duty post…"/></label>
   <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">Task / responsibility<input maxLength={160} className={input} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Describe the assigned duty"/></label>
   <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">Instructions / notes<textarea rows={3} className={input} value={details} onChange={e=>setDetails(e.target.value)}/></label>
  </div><div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy||loading} onClick={()=>void save()}>{busy?'Saving…':editing?'Update assignment':'Assign work'}</Button><Button variant="secondary" disabled={busy} onClick={reset}>Clear</Button></div></Card>}
  <Card><div className="flex items-center gap-2"><CalendarDays className="h-5 w-5"/><h2 className="font-bold">Weekly duty register</h2></div>{loading?<p className="mt-3 text-sm">Loading schedule…</p>:!visible.length?<p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-muted">No work assignments are scheduled for this week.</p>:<div className="mt-3 divide-y">{visible.map(row=><article key={row.id} className="py-4"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold">{row.task_title}</h3><p className="text-sm text-muted">{staffLabel(row.staff_member_id)} · {dayNames[row.day_of_week-1]}, {row.work_date}</p><p className="text-sm text-muted"><Clock3 className="mr-1 inline h-4 w-4"/>{row.start_time.slice(0,5)}–{row.end_time.slice(0,5)} · {row.department||'General'} · {row.work_location||'Location not specified'}</p>{row.task_details&&<p className="mt-2 whitespace-pre-wrap text-sm">{row.task_details}</p>}</div><span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{row.status.replaceAll('_',' ')}</span></div><div className="mt-3 flex flex-wrap gap-2">{canManage&&<><Button size="sm" variant="secondary" onClick={()=>edit(row)}>Edit</Button><Button size="sm" variant="secondary" onClick={()=>void remove(row)}>Delete</Button></>}{!canManage&&row.status==='scheduled'&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>void setStatus(row,'completed')}>Mark completed</Button>}{!canManage&&row.status==='completed'&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>void setStatus(row,'scheduled')}>Reopen</Button>}</div></article>)}</div>}</Card>
 </ModulePage>;
}

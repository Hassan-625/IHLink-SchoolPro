import {useCallback,useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Button} from '@/components/ui/Button';
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {academicSessionStatus} from '@/lib/academicSessions';

type SessionRow={id:string;session:string;start_date:string;end_date:string;status:string;notes:string|null};
type HistoryRow={id:number;session:string;term:string|null;change_type:string;before_state:Record<string,unknown>|null;after_state:Record<string,unknown>;changed_at:string};
const calendarStateSummary=(state:Record<string,unknown>|null)=>{if(!state)return '—';const fields:[string,string][]=[['start_date','Session begins'],['end_date','Session ends'],['term_start_date','Term begins'],['term_end_date','Term ends'],['status','Status'],['notes','Notes']];const values=fields.filter(([key])=>state[key]!==null&&state[key]!==undefined&&state[key]!=='').map(([key,label])=>`${label}: ${String(state[key])}`);return values.join(' · ')||'Calendar details updated';};

export function SchoolAcademicSessionManager({schoolId,canEdit=true,selectedSession}:{schoolId:string;canEdit?:boolean;selectedSession?:string}){
  const [rows,setRows]=useState<SessionRow[]>([]);
  const [history,setHistory]=useState<HistoryRow[]>([]);
  const [form,setForm]=useState({session:selectedSession||'',start:'',end:'',notes:''});
  const [busy,setBusy]=useState(false);
  const [editingSession,setEditingSession]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  const load=useCallback(async()=>{
    if(!supabase||!schoolId)return;
    const [sessions,changes]=await Promise.all([
      supabase.from('schoolpro_academic_sessions').select('id,session,start_date,end_date,status,notes').eq('school_id',schoolId).order('start_date',{ascending:false}),
      supabase.from('schoolpro_academic_calendar_history').select('id,session,term,change_type,before_state,after_state,changed_at').eq('school_id',schoolId).order('changed_at',{ascending:false}).limit(30)
    ]);
    if(sessions.error||changes.error){setMessage('Session details or calendar history could not be loaded. Check your calendar access and database migration status.');return;}
    setRows((sessions.data||[]) as SessionRow[]);
    setHistory((changes.data||[]) as HistoryRow[]);
  },[schoolId]);
  useEffect(()=>{if(selectedSession)setForm(v=>({...v,session:selectedSession}));},[selectedSession]);
  useEffect(()=>{void load();},[load]);
  function editSession(row:SessionRow){
    setEditingSession(row.session);
    setForm({session:row.session,start:row.start_date,end:row.end_date,notes:row.notes||''});
    setMessage('Editing '+row.session+'. Save to record the updated dates, or cancel to discard your changes.');
  }
  function cancelEdit(){
    setEditingSession(null);
    setForm({session:selectedSession||'',start:'',end:'',notes:''});
    setMessage('Session edit cancelled.');
  }
  async function save(){
    if(!supabase||busy)return;
    if(!form.session.trim()||!form.start||!form.end||form.end<form.start){setMessage('Enter a session and a valid date range. The ending date must not be before the beginning date.');return;}
    setBusy(true);setMessage('');
    try{
      const result=await supabase.rpc('schoolpro_save_academic_session',{p_school:schoolId,p_session:form.session,p_start:form.start,p_end:form.end,p_notes:form.notes||null});
      if(result.error){setMessage(result.error.message||'The academic session could not be saved.');return;}
      setMessage((editingSession?'Academic session updated.':'Academic session dates saved.')+' Previous values are retained in calendar history.');
      setEditingSession(null);
      setForm({session:selectedSession||'',start:'',end:'',notes:''});
      await load();
    }catch{setMessage('The academic session could not be saved.');}
    finally{setBusy(false);}
  }
  async function archive(session:string){
    if(!supabase||busy)return;
    setBusy(true);setMessage('');
    try{
      const result=await supabase.rpc('schoolpro_archive_academic_session',{p_school:schoolId,p_session:session});
      if(result.error){setMessage(result.error.message||'Only a completed session can be archived.');return;}
      setMessage(session+' archived. Its calendar history remains available.');
      await load();
    }catch{setMessage('The academic session could not be archived.');}
    finally{setBusy(false);}
  }
  const now=new Date();
  const today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
  return <section className="mb-5 rounded-xl border p-4">
    <h2 className="text-lg font-bold">Academic sessions</h2>
    <p className="mt-1 text-sm text-slate-600">Set the official beginning and ending dates for each school session. Session selection never changes student enrolment. Editing dates preserves the previous calendar version.</p>
    {canEdit&&<div className="mt-4 grid gap-3 sm:grid-cols-2">
      <AcademicPeriodSelect kind="session" value={form.session} label="Session" updateWorkingSession={false} disabled={Boolean(editingSession)} onChange={e=>setForm(v=>({...v,session:e.target.value}))}/>
      <label className="text-sm font-semibold">Session begins<input aria-label="Session begins" type="date" className="mt-1 w-full rounded-xl border p-3" value={form.start} onChange={e=>setForm(v=>({...v,start:e.target.value}))}/></label>
      <label className="text-sm font-semibold">Session ends<input aria-label="Session ends" type="date" className="mt-1 w-full rounded-xl border p-3" value={form.end} onChange={e=>setForm(v=>({...v,end:e.target.value}))}/></label>
      <label className="text-sm font-semibold">Notes (optional)<input aria-label="Session notes" className="mt-1 w-full rounded-xl border p-3" value={form.notes} maxLength={500} onChange={e=>setForm(v=>({...v,notes:e.target.value}))} placeholder="e.g. approved school calendar"/></label>
      <div className="sm:col-span-2 flex flex-wrap gap-2"><Button disabled={busy||!form.session||!form.start||!form.end} onClick={()=>void save()}>{busy?'Saving…':editingSession?'Update session dates':'Save session dates'}</Button>{editingSession&&<Button type="button" variant="secondary" disabled={busy} onClick={cancelEdit}>Cancel edit</Button>}</div>
    </div>}
    {message&&<p role="status" className="mt-3 text-sm">{message}</p>}
    <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Session</th><th className="p-2">Begins</th><th className="p-2">Ends</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-b"><td className="p-2">{row.session}</td><td className="p-2">{row.start_date}</td><td className="p-2">{row.end_date}</td><td className="p-2 capitalize">{academicSessionStatus(row.start_date,row.end_date,today,row.status==='archived')}</td><td className="p-2"><div className="flex flex-wrap gap-2">{canEdit&&row.status!=='archived'&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>editSession(row)}>{editingSession===row.session?'Editing':'Edit'}</Button>}{canEdit&&row.status!=='archived'&&academicSessionStatus(row.start_date,row.end_date,today)==='completed'&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>void archive(row.session)}>Archive</Button>}</div></td></tr>)}</tbody></table>{!rows.length&&<p className="p-3 text-sm text-slate-500">No session date ranges have been configured yet.</p>}</div>
    <h3 className="mt-5 font-semibold">Calendar change history</h3>
    <p className="mt-1 text-xs text-slate-500">Latest 30 recorded changes, including previous and new calendar values.</p>
    <div className="mt-2 max-h-64 overflow-auto"><table className="w-full table-auto text-left text-xs"><thead><tr className="border-b"><th className="p-2">Changed</th><th className="p-2">Session / term</th><th className="p-2">Change</th><th className="p-2">Calendar dates</th></tr></thead><tbody>{history.map(item=><tr key={item.id} className="border-b align-top"><td className="p-2 whitespace-nowrap">{new Date(item.changed_at).toLocaleString()}</td><td className="p-2">{item.session}{item.term?' · '+item.term:''}</td><td className="p-2 capitalize">{item.change_type.replaceAll('_',' ')}</td><td className="p-2"><span className="block text-slate-500">Previous: {calendarStateSummary(item.before_state)}</span><span className="mt-1 block">Updated: {calendarStateSummary(item.after_state)}</span></td></tr>)}</tbody></table>{!history.length&&<p className="p-3 text-sm text-slate-500">No calendar changes have been recorded yet.</p>}</div>
  </section>;
}

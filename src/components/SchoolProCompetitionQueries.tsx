import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Card} from '@/components/ui/Card';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/lib/supabase';

type QueryRow={id:string;event_title:string;request_type:string;subject:string;message:string;class_id:string|null;house_id:string|null;class_label:string|null;house_name:string|null;created_by_member_id:string;status:string;response:string|null;created_at:string;responded_at:string|null;created_by_name:string};
type ClassOption={id:string;name:string;arm:string|null};

export function SchoolProCompetitionQueries({schoolId,scope,houseId,mode='submit'}:{schoolId:string|null|undefined;scope?:'class'|'house';houseId?:string|null;mode?:'submit'|'inbox'}){
 const {user}=useAuth();
 const [memberId,setMemberId]=useState('');
 const [classes,setClasses]=useState<ClassOption[]>([]);
 const [classId,setClassId]=useState('');
 const [rows,setRows]=useState<QueryRow[]>([]);
 const [eventTitle,setEventTitle]=useState('');
 const [requestType,setRequestType]=useState('query');
 const [subject,setSubject]=useState('');
 const [message,setMessage]=useState('');
 const [replyId,setReplyId]=useState('');
 const [reply,setReply]=useState('');
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');

 const loadRows=useCallback(async()=>{
  if(!supabase||!schoolId)return;
  setLoading(true);
  const {data,error:loadError}=await supabase.rpc('schoolpro_competition_queries_for_viewer',{p_school:schoolId});
  if(loadError){setError('Games & Events requests could not be loaded.');setRows([]);}
  else{
   let staffNames=new Map<string,string>();
   if(mode==='inbox'){
    const directory=await supabase.rpc('schoolpro_class_staff_directory',{p_school:schoolId});
    if(!directory.error)staffNames=new Map((directory.data||[]).map((m:any)=>[m.id,m.name]));
   }
   setError('');
   setRows(((data||[]) as QueryRow[]).map(row=>({...row,created_by_name:staffNames.get(row.created_by_member_id)||row.created_by_name})));
  }
  setLoading(false);
 },[schoolId,mode]);
 useEffect(()=>{let active=true;
  if(!supabase||!schoolId||!user?.id){setRows([]);return()=>{active=false};}
  void (async()=>{
   if(mode==='submit'&&scope==='class'){
    const member=await supabase!.from('schoolpro_members').select('id').eq('school_id',schoolId).eq('user_id',user.id).eq('status','active').eq('employment_status','active').maybeSingle();
    if(!active)return;
    if(member.error||!member.data){setError('Your active staff appointment could not be verified.');return;}
    setMemberId(member.data.id);
    const cls=await supabase!.from('schoolpro_classes').select('id,name,arm').eq('school_id',schoolId).eq('form_teacher_id',member.data.id).is('archived_at',null).order('name');
    if(!active)return;
    if(cls.error){setError('Your assigned Form Master classes could not be loaded.');return;}
    setClasses((cls.data||[]) as ClassOption[]);
    if(cls.data?.length===1)setClassId(cls.data[0].id);
   }
   await loadRows();
  })();
  return()=>{active=false};
 },[schoolId,user?.id,scope,mode,loadRows]);

 async function submit(e:FormEvent){
  e.preventDefault();if(!supabase||!schoolId)return;
  const chosenClass=scope==='class'?(classId||null):null;
  if(scope==='class'&&!chosenClass){setError('Select one of your assigned classes.');return;}
  if(scope==='house'&&!houseId){setError('Your active House Master assignment is not available.');return;}
  setBusy(true);setError('');setNotice('');
  const {error:saveError}=await supabase.rpc('schoolpro_submit_competition_query',{
   p_school:schoolId,p_scope:scope||'class',p_class:chosenClass,p_house:scope==='house'?houseId:null,
   p_event_title:eventTitle,p_request_type:requestType,p_subject:subject,p_message:message
  });
  if(saveError){setError(saveError.message||'Your request could not be submitted.');}
  else{setEventTitle('');setSubject('');setMessage('');setRequestType('query');setNotice('Your request has been sent to the Game Master. You can track its status below.');await loadRows();}
  setBusy(false);
 }
 async function respond(e:React.FormEvent){
  e.preventDefault();if(!supabase||!schoolId||!replyId||!reply.trim())return;
  setBusy(true);setError('');setNotice('');
  const {error:saveError}=await supabase.rpc('schoolpro_respond_competition_query',{
   p_school:schoolId,p_request:replyId,p_status:'responded',p_response:reply
  });
  if(saveError)setError(saveError.message||'The response could not be saved.');
  else{setReply('');setReplyId('');setNotice('Response sent. The requester can now see it in their portal.');await loadRows();}
  setBusy(false);
 }
 const label=(value:string)=>value.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
 if(mode==='inbox')return <Card>
  <div className="flex items-center justify-between gap-2"><div><h3 className="font-bold">Form Master & House Master Requests</h3><p className="mt-1 text-xs text-muted">Private Game Master inbox for event queries, complaints and correction requests.</p></div><button type="button" className="rounded-lg border px-3 py-2 text-xs" onClick={()=>void loadRows()}>Refresh</button></div>
  {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
  {loading?<p className="mt-3 text-sm text-muted">Loading requests…</p>:!rows.length?<p className="mt-3 text-sm text-muted">No Form Master or House Master requests have been submitted.</p>:<div className="mt-3 space-y-3">{rows.map(row=><article key={row.id} className="rounded-xl border p-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><b>{row.subject}</b><span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{label(row.status)}</span></div>
   <p className="mt-1 text-xs text-muted">{row.event_title} · {label(row.request_type)} · {row.class_label||row.house_name||'School'} · {row.created_by_name} · {new Date(row.created_at).toLocaleString('en-NG')}</p>
   <p className="mt-2 whitespace-pre-wrap text-sm">{row.message}</p>
   {row.response&&<p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm"><b>Previous response:</b> {row.response}</p>}
   {row.status!=='closed'&&<form onSubmit={respond} className="mt-3 space-y-2"><textarea required maxLength={5000} rows={2} className="w-full rounded-lg border bg-transparent p-2 text-sm" placeholder="Write a response or instructions for the requester…" value={replyId===row.id?reply:''} onFocus={()=>setReplyId(row.id)} onChange={e=>{setReplyId(row.id);setReply(e.target.value);}}/><button disabled={busy||replyId!==row.id||!reply.trim()} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">Send response</button></form>}
  </article>)}</div>}
  {notice&&<p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
 </Card>;

 return <Card>
  <div><h3 className="font-bold">Contact the Game Master</h3><p className="mt-1 text-xs text-muted">Raise an event query, complaint or correction request. Only your assigned class or house can be selected, and the Game Master is the only role that can respond or change official results.</p></div>
  {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
  <form onSubmit={submit} className="mt-3 grid gap-3">
   {scope==='class'&&<label className="grid gap-1 text-sm"><span className="font-medium">Your Form Master class</span><select required value={classId} onChange={e=>setClassId(e.target.value)} className="rounded-lg border bg-transparent p-2"><option value="">Select assigned class</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name} {c.arm||''}</option>)}</select></label>}
   <label className="grid gap-1 text-sm"><span className="font-medium">Event name</span><input required maxLength={180} value={eventTitle} onChange={e=>setEventTitle(e.target.value)} className="rounded-lg border bg-transparent p-2" placeholder="e.g. Inter-house football final"/></label>
   <label className="grid gap-1 text-sm"><span className="font-medium">Request type</span><select value={requestType} onChange={e=>setRequestType(e.target.value)} className="rounded-lg border bg-transparent p-2"><option value="query">General query</option><option value="complaint">Complaint</option><option value="correction_request">Score / result correction request</option></select></label>
   <label className="grid gap-1 text-sm"><span className="font-medium">Subject</span><input required maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)} className="rounded-lg border bg-transparent p-2" placeholder="Briefly describe the issue"/></label>
   <label className="grid gap-1 text-sm"><span className="font-medium">Details</span><textarea required maxLength={5000} rows={3} value={message} onChange={e=>setMessage(e.target.value)} className="rounded-lg border bg-transparent p-2" placeholder="Include the event, affected student or house, score/result reference and reason…"/></label>
   <div><button disabled={busy||!eventTitle.trim()||!subject.trim()||!message.trim()||(scope==='class'&&!classId)||(scope==='house'&&!houseId)} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy?'Submitting…':'Send to Game Master'}</button></div>
  </form>
  {notice&&<p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
  <div className="mt-4 border-t pt-3"><div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold">Your submitted requests</h4><button type="button" onClick={()=>void loadRows()} className="text-xs underline">Refresh</button></div>
   {loading?<p className="mt-2 text-xs text-muted">Loading request history…</p>:!rows.length?<p className="mt-2 text-xs text-muted">You have not submitted any Games & Events requests.</p>:<div className="mt-2 space-y-2">{rows.map(row=><div key={row.id} className="rounded-lg border p-2"><div className="flex flex-wrap justify-between gap-2 text-sm"><b>{row.subject}</b><span className="text-xs text-muted">{label(row.status)}</span></div><p className="text-xs text-muted">{row.event_title} · {label(row.request_type)} · {row.class_label||row.house_name||'School'}</p><p className="mt-1 whitespace-pre-wrap text-sm">{row.message}</p>{row.response&&<p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm"><b>Game Master response:</b> {row.response}</p>}</div>)}</div>}
  </div>
 </Card>;
}

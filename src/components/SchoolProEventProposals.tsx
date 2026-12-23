import {useCallback,useEffect,useState} from 'react';
import {CalendarDays,RefreshCw,Send,ShieldCheck} from 'lucide-react';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';

type OfficialEvent={id:string;title:string;event_type:string;status:string;starts_at:string;ends_at:string|null};
type Proposal={
 id:string;session:string;week_start:string;week_end:string;proposed_date:string;start_time:string|null;end_time:string|null;
 title:string;event_type:string;description:string;rationale:string;suggested_audience:string;suggested_section:string;
 suggested_class:string;suggested_house:string;suggested_venue:string;requested_resources:string;status:string;
 game_master_notes:string;final_description:string;final_rules:Record<string,unknown>;final_eligibility:Record<string,unknown>;
 final_judging_guidelines:string;final_starts_at:string|null;final_ends_at:string|null;approval_notes:string;
 converted_event_id:string|null;created_at:string;
};
const input='mt-1 w-full min-w-0 rounded-xl border border-border bg-white p-3 text-sm';
const roleKey=(value:string)=>value.trim().toLowerCase().replaceAll(' ','_');
const statusLabel=(value:string)=>value.replaceAll('_',' ');
const localDateTime=(value:string)=>{const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export function SchoolProEventProposals({mode,session,weekStart,weekEnd,onConverted}:{mode:'weekly'|'games';session:string|null;weekStart?:string;weekEnd?:string;onConverted?:(eventId:string)=>void}){
 const ctx=useSchoolProContext();const role=roleKey(ctx.role);
 const isGameMaster=role==='game_master';const isApprover=['proprietor','administrator','head_teacher','vice_principal','super_administrator','super_admin'].includes(role);
 const isStaff=!['parent','student',''].includes(role);
 const [rows,setRows]=useState<Proposal[]>([]);const [officialEvents,setOfficialEvents]=useState<OfficialEvent[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');const [message,setMessage]=useState('');
 const [title,setTitle]=useState('');const [eventType,setEventType]=useState('sports');const [date,setDate]=useState(weekStart||'');
 const [startTime,setStartTime]=useState('10:00');const [endTime,setEndTime]=useState('12:00');
 const [audience,setAudience]=useState('school');const [section,setSection]=useState('');const [className,setClassName]=useState('');
 const [house,setHouse]=useState('');const [venue,setVenue]=useState('');const [description,setDescription]=useState('');
 const [rationale,setRationale]=useState('');const [resources,setResources]=useState('');
 const [selectedId,setSelectedId]=useState('');const [gmNotes,setGmNotes]=useState('');const [finalDescription,setFinalDescription]=useState('');
 const [rules,setRules]=useState('{}');const [eligibility,setEligibility]=useState('{}');const [guidelines,setGuidelines]=useState('');
 const [decisionComment,setDecisionComment]=useState('');const [finalStartsAt,setFinalStartsAt]=useState('');const [finalEndsAt,setFinalEndsAt]=useState('');
 const reload=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!session){setRows([]);setOfficialEvents([]);setLoading(false);return;}
  setLoading(true);
  let q=supabase.from('schoolpro_event_proposals').select('*').eq('school_id',ctx.schoolId).eq('session',session).order('proposed_date').order('created_at',{ascending:false});
  if(mode==='weekly'&&weekStart)q=q.eq('week_start',weekStart);
  const r=await q;
  if(r.error){setError(customerMessage(r.error.message));setRows([]);}else setRows((r.data||[]) as Proposal[]);
  if(mode==='weekly'&&weekStart&&weekEnd){
   const starts=new Date(weekStart+'T00:00:00').toISOString();const ends=new Date(weekEnd+'T23:59:59').toISOString();
   const schedule=await supabase.rpc('schoolpro_weekly_competition_schedule',{p_school:ctx.schoolId,p_session:session,p_starts_at:starts,p_ends_at:ends});
   if(schedule.error){setError(customerMessage(schedule.error.message));setOfficialEvents([]);}else setOfficialEvents((schedule.data||[]) as OfficialEvent[]);
  }else setOfficialEvents([]);
  setLoading(false);
 },[ctx.schoolId,session,mode,weekStart,weekEnd]);
 useEffect(()=>{void reload();},[reload]);
 useEffect(()=>{if(weekStart&&(!date||date<weekStart||date>(weekEnd||weekStart)))setDate(weekStart);},[weekStart,weekEnd,date]);
 const selected=rows.find(x=>x.id===selectedId)||null;
 async function submitSuggestion(){
  if(!supabase||!ctx.schoolId||!session||!weekStart||!weekEnd||busy)return;
  if(!title.trim()||!date||date<weekStart||date>weekEnd){setError('Enter an event title and a date within the selected week.');return;}
  setBusy(true);setError('');setMessage('');
  const r=await supabase.rpc('schoolpro_submit_event_proposal',{p_school:ctx.schoolId,p_session:session,p_week_start:weekStart,p_week_end:weekEnd,p_proposed_date:date,p_start_time:startTime||null,p_end_time:endTime||null,p_title:title.trim(),p_event_type:eventType,p_description:description.trim(),p_rationale:rationale.trim(),p_audience:audience,p_section:section.trim(),p_class:className.trim(),p_house:house.trim(),p_venue:venue.trim(),p_resources:resources.trim()});
  setBusy(false);if(r.error){setError(customerMessage(r.error.message));return;}
  setMessage('Event suggestion submitted to the Game Master for review.');setTitle('');setDescription('');setRationale('');setResources('');await reload();
 }
 function beginReview(row:Proposal){
  setSelectedId(row.id);setGmNotes(row.game_master_notes||'');setFinalDescription(row.final_description||row.description||'');
  setRules(JSON.stringify(row.final_rules||{},null,2));setEligibility(JSON.stringify(row.final_eligibility||{},null,2));
  setGuidelines(row.final_judging_guidelines||'');setFinalStartsAt(row.final_starts_at?localDateTime(row.final_starts_at):row.proposed_date+'T'+(row.start_time||'10:00').slice(0,5));setFinalEndsAt(row.final_ends_at?localDateTime(row.final_ends_at):row.proposed_date+'T'+(row.end_time||'12:00').slice(0,5));
 }
 async function sendForApproval(){
  if(!supabase||!ctx.schoolId||!selected||busy)return;
  let parsedRules:Record<string,unknown>,parsedEligibility:Record<string,unknown>;
  try{parsedRules=JSON.parse(rules||'{}');parsedEligibility=JSON.parse(eligibility||'{}');if(!parsedRules||Array.isArray(parsedRules)||typeof parsedRules!=='object'||!parsedEligibility||Array.isArray(parsedEligibility)||typeof parsedEligibility!=='object')throw new Error();}catch{setError('Rules and eligibility must each be valid JSON objects.');return;}
  if(!finalStartsAt||!finalEndsAt||new Date(finalEndsAt)<=new Date(finalStartsAt)){setError('Set a valid final event start and end time.');return;}
  const starts=new Date(finalStartsAt).toISOString();const ends=new Date(finalEndsAt).toISOString();
  setBusy(true);setError('');setMessage('');
  const r=await supabase.rpc('schoolpro_game_master_submit_event_proposal',{p_school:ctx.schoolId,p_proposal:selected.id,p_notes:gmNotes,p_description:finalDescription,p_rules:parsedRules,p_eligibility:parsedEligibility,p_guidelines:guidelines,p_starts_at:starts,p_ends_at:ends});
  setBusy(false);if(r.error){setError(customerMessage(r.error.message));return;}setMessage('Final event proposal submitted to the School Section Head / authorised school administrator.');setSelectedId('');await reload();
 }
 async function decide(approve:boolean){
  if(!supabase||!ctx.schoolId||!selected||busy)return;setBusy(true);setError('');setMessage('');
  const r=await supabase.rpc('schoolpro_decide_event_proposal',{p_school:ctx.schoolId,p_proposal:selected.id,p_approve:approve,p_comment:decisionComment.trim()});
  setBusy(false);if(r.error){setError(customerMessage(r.error.message));return;}
  setMessage(approve?'Event proposal approved. It is now returned to the Game Master for competition setup.':'Event proposal rejected with the recorded decision.');setSelectedId('');setDecisionComment('');await reload();
 }
 async function convert(row:Proposal){
  if(!supabase||!ctx.schoolId||busy)return;setBusy(true);setError('');setMessage('');
  const r=await supabase.rpc('schoolpro_convert_approved_event_proposal',{p_school:ctx.schoolId,p_proposal:row.id});
  setBusy(false);if(r.error){setError(customerMessage(r.error.message));return;}
  setMessage('Approved proposal converted into a draft in Games & Competitions. Configure its rubric, eligibility, entries, judges and scoring there.');await reload();if(typeof r.data==='string')onConverted?.(r.data);
 }
 const visible=mode==='weekly'?rows:rows.filter(r=>isGameMaster?true:isApprover?r.status==='submitted_for_approval':false);
 const counts={suggested:rows.filter(r=>r.status==='submitted').length,approval:rows.filter(r=>r.status==='submitted_for_approval').length,approved:rows.filter(r=>r.status==='approved'||r.status==='converted').length};
 if(mode==='weekly'&&!isStaff)return null;
 if(mode==='games'&&!isGameMaster&&!isApprover)return null;
 return <Card className="min-w-0">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><CalendarDays className="h-5 w-5"/><h3 className="font-bold">{mode==='weekly'?'Weekly Activities & Event Suggestions':'Event Proposal Approval & Setup'}</h3></div><p className="mt-1 text-xs text-muted">{mode==='weekly'?'Staff can suggest events for the selected week. Suggestions are not official events until approved and configured.':'Controlled hand-off: Game Master review → School Section Head / authorised administrator decision → Game Master competition setup.'}</p></div><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void reload()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div>
  {error&&<p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{message&&<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-lg bg-slate-50 p-3"><b className="block text-lg tabular-nums">{rows.length}</b><span className="text-xs text-muted">Suggestions</span></div><div className="rounded-lg bg-slate-50 p-3"><b className="block text-lg tabular-nums">{counts.approval}</b><span className="text-xs text-muted">Awaiting approval</span></div><div className="rounded-lg bg-slate-50 p-3"><b className="block text-lg tabular-nums">{counts.approved}</b><span className="text-xs text-muted">Approved / configured</span></div><div className="rounded-lg bg-slate-50 p-3"><b className="block text-lg tabular-nums">{officialEvents.length}</b><span className="text-xs text-muted">Official events this week</span></div></div>
  {mode==='weekly'&&<div className="mt-4 border-t pt-4"><h4 className="font-semibold">Suggest an event for this week</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   <label className="text-sm font-medium sm:col-span-2 lg:col-span-2">Event title<input className={input} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Inter-house debate"/></label>
   <label className="text-sm font-medium">Event type<select className={input} value={eventType} onChange={e=>setEventType(e.target.value)}>{['sports','athletics','debate','quiz','cultural','academic','custom'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select></label>
   <label className="text-sm font-medium">Proposed date<input className={input} type="date" min={weekStart} max={weekEnd} value={date} onChange={e=>setDate(e.target.value)}/></label>
   <label className="text-sm font-medium">Start time<input className={input} type="time" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
   <label className="text-sm font-medium">End time<input className={input} type="time" value={endTime} onChange={e=>setEndTime(e.target.value)}/></label>
   <label className="text-sm font-medium">Who should participate?<select className={input} value={audience} onChange={e=>setAudience(e.target.value)}>{['school','section','class','house','staff','students'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select></label>
   <label className="text-sm font-medium">Section (required for Section Head approval)<select className={input} value={section} onChange={e=>setSection(e.target.value)}><option value="">Select section</option>{[['nursery','Nursery'],['primary','Primary'],['junior_secondary','Junior Secondary'],['senior_secondary','Senior Secondary'],['other','Other']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label className="text-sm font-medium">Class (if applicable)<input className={input} value={className} onChange={e=>setClassName(e.target.value)} placeholder="e.g. Primary 5"/></label>
   <label className="text-sm font-medium">House (if applicable)<input className={input} value={house} onChange={e=>setHouse(e.target.value)} placeholder="e.g. Red House"/></label>
   <label className="text-sm font-medium">Proposed venue<input className={input} value={venue} onChange={e=>setVenue(e.target.value)}/></label>
   <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Description<textarea className={input} rows={2} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What is the event about?"/></label>
   <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Reason / expected benefit<textarea className={input} rows={2} value={rationale} onChange={e=>setRationale(e.target.value)}/></label>
   <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Resources / preparation needed<textarea className={input} rows={2} value={resources} onChange={e=>setResources(e.target.value)}/></label>
  </div><Button className="mt-3" disabled={busy||!title.trim()||!date} onClick={()=>void submitSuggestion()} leftIcon={<Send className="h-4 w-4"/>}>{busy?'Submitting…':'Submit event suggestion'}</Button></div>}
  {mode==='weekly'&&<div className="mt-4 border-t pt-4"><h4 className="font-semibold">Official events this week</h4>{!officialEvents.length?<p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-muted">No approved and opened Games events are scheduled for this week.</p>:<div className="mt-3 space-y-2">{officialEvents.map(event=><article key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div><b>{event.title}</b><p className="text-xs text-muted">{event.event_type} · {new Date(event.starts_at).toLocaleString()} – {event.ends_at?new Date(event.ends_at).toLocaleTimeString():'End time not set'}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize">{statusLabel(event.status)}</span></article>)}</div>}</div>}
  <div className="mt-4 border-t pt-4"><h4 className="font-semibold">{mode==='weekly'?'Suggestions for this week':'Proposal work queue'}</h4>{loading?<p className="mt-3 text-sm text-muted">Loading proposals…</p>:!visible.length?<p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-muted">No event proposals in this queue.</p>:<div className="mt-3 space-y-3">{visible.map(row=><article key={row.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h5 className="font-semibold">{row.title}</h5><p className="text-xs text-muted">{row.event_type} · {row.proposed_date} · {row.start_time?.slice(0,5)||'Time TBD'}–{row.end_time?.slice(0,5)||'Time TBD'} · {row.suggested_audience}</p><p className="mt-1 text-sm">{row.description||'No description supplied.'}</p>{(row.suggested_section||row.suggested_class||row.suggested_house)&&<p className="text-xs text-muted">Scope: {[row.suggested_section,row.suggested_class,row.suggested_house].filter(Boolean).join(' · ')}</p>}{row.suggested_venue&&<p className="text-xs text-muted">Venue: {row.suggested_venue}</p>}{row.rationale&&<p className="mt-1 text-xs text-muted">Purpose: {row.rationale}</p>}</div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize">{statusLabel(row.status)}</span></div>
   {row.approval_notes&&<p className="mt-2 text-xs text-muted">School decision: {row.approval_notes}</p>}
   {mode==='games'&&isGameMaster&&row.status==='submitted'&&<Button size="sm" className="mt-3" variant="secondary" onClick={()=>beginReview(row)}>Review and prepare final proposal</Button>}
   {mode==='games'&&isGameMaster&&row.status==='approved'&&<Button size="sm" className="mt-3" onClick={()=>void convert(row)} disabled={busy}>Create draft competition event</Button>}
   {mode==='games'&&isApprover&&row.status==='submitted_for_approval'&&<Button size="sm" className="mt-3" variant="secondary" onClick={()=>{setSelectedId(row.id);setDecisionComment('');}}>Review decision</Button>}
   {mode==='games'&&selectedId===row.id&&isGameMaster&&row.status==='submitted'&&<div className="mt-3 space-y-2 border-t pt-3"><label className="block text-sm font-medium">Game Master notes<textarea className={input} rows={2} value={gmNotes} onChange={e=>setGmNotes(e.target.value)}/></label><label className="block text-sm font-medium">Final event description<textarea className={input} rows={3} value={finalDescription} onChange={e=>setFinalDescription(e.target.value)}/></label><label className="block text-sm font-medium">Final start<input className={input} type="datetime-local" value={finalStartsAt} onChange={e=>setFinalStartsAt(e.target.value)}/></label><label className="block text-sm font-medium">Final end<input className={input} type="datetime-local" value={finalEndsAt} onChange={e=>setFinalEndsAt(e.target.value)}/></label><label className="block text-sm font-medium">Proposed event rules (JSON)<textarea className={input} rows={3} value={rules} onChange={e=>setRules(e.target.value)}/></label><label className="block text-sm font-medium">Eligibility (JSON)<textarea className={input} rows={3} value={eligibility} onChange={e=>setEligibility(e.target.value)}/></label><label className="block text-sm font-medium">Judging guidelines<textarea className={input} rows={2} value={guidelines} onChange={e=>setGuidelines(e.target.value)}/></label><Button disabled={busy} onClick={()=>void sendForApproval()}>Submit final proposal for school approval</Button></div>}
   {mode==='games'&&selectedId===row.id&&isApprover&&row.status==='submitted_for_approval'&&<div className="mt-3 space-y-2 border-t pt-3"><div className="space-y-1 text-xs text-muted"><p>Final description: {row.final_description||row.description||'Not supplied.'}</p><p>Rules: {JSON.stringify(row.final_rules)} · Eligibility: {JSON.stringify(row.final_eligibility)}</p><p>Judging guidelines: {row.final_judging_guidelines||'Not supplied.'}</p><p>Scheduled: {row.final_starts_at?new Date(row.final_starts_at).toLocaleString():'Not set'} – {row.final_ends_at?new Date(row.final_ends_at).toLocaleString():'Not set'}</p></div><label className="block text-sm font-medium">Approval / rejection comment<textarea className={input} rows={2} value={decisionComment} onChange={e=>setDecisionComment(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void decide(true)} leftIcon={<ShieldCheck className="h-4 w-4"/>}>Approve event</Button><Button disabled={busy} variant="secondary" onClick={()=>void decide(false)}>Reject proposal</Button></div></div>}
   {row.status==='converted'&&<p className="mt-2 text-xs text-muted">Converted to competition event: {row.converted_event_id}</p>}
  </article>)}</div>}</div>
 </Card>;
}

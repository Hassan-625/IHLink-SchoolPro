import {useEffect,useMemo,useState} from 'react';
import {Card} from '@/components/ui/Card';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';

type EventRow={id:string;title:string;event_date:string;end_date?:string|null;class_id?:string|null};
type ResponseRow={event_id:string;attending:number;not_attending:number};
export function SchoolProCalendarRSVPRegister({schoolId,session,events}:{schoolId:string;session:string;events:EventRow[]}){
 const [responses,setResponses]=useState<ResponseRow[]>([]);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(false);
 useEffect(()=>{let active=true;async function load(){if(!supabase||!schoolId||!session){setResponses([]);return;}setLoading(true);setError('');const ids=events.map(e=>e.id);if(!ids.length){setResponses([]);setLoading(false);return;}const result=await supabase.rpc('schoolpro_calendar_parent_response_totals',{p_school_id:schoolId,p_session:session});if(!active)return;if(result.error){setError(customerMessage(result.error.message));setResponses([]);}else setResponses(((result.data||[]) as ResponseRow[]).filter(row=>ids.includes(row.event_id)));setLoading(false);}void load();return()=>{active=false};},[schoolId,session,events.map(e=>e.id).join('|')]);
 const counts=useMemo(()=>{const out:Record<string,{attending:number;not_attending:number}>={};for(const r of responses){out[r.event_id]={attending:Number(r.attending)||0,not_attending:Number(r.not_attending)||0};}return out;},[responses]);
 return <Card className="mt-5"><h2 className="text-lg font-black">Parent / Guardian Event Responses</h2><p className="mt-1 text-sm text-muted">School-scoped RSVP totals for calendar events in {session}. Individual family responses are not exposed in this register.</p>{loading&&<p className="mt-3 text-sm text-muted">Loading response totals…</p>}{error&&<p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}{!loading&&!error&&<div className="mt-4 space-y-2">{events.map(event=>{const count=counts[event.id]||{attending:0,not_attending:0};return <div key={event.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{event.title}</p><p className="text-xs text-muted">{new Date(event.event_date+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p></div><div className="flex gap-4 text-sm"><span><b>{count.attending}</b> Attending</span><span><b>{count.not_attending}</b> Not attending</span><span><b>{count.attending+count.not_attending}</b> Responded</span></div></div>})}{!events.length&&<p className="text-sm text-muted">No calendar events are available for this session.</p>}</div>}</Card>;
}

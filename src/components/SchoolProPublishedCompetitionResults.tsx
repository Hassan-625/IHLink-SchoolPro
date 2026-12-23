import {useEffect,useState} from 'react';
import {Card} from '@/components/ui/Card';
import {supabase} from '@/lib/supabase';

type CompetitionResultRow={
 event_id:string;event_title:string;event_type:string;academic_session:string|null;term:string|null;
 result_run_id:string;version:number;published_at:string|null;entry_id:string;entry_name:string;
 house_name:string|null;score_percent:number|null;result_position:number|null;
 student_id:string|null;student_name:string|null;class_id:string|null;class_name:string|null;
};

export function SchoolProPublishedCompetitionResults({schoolId,studentId,title='Published Games & Events Results',emptyMessage='No published Games or Events results are available yet.'}:{schoolId:string|null|undefined;studentId?:string|null;title?:string;emptyMessage?:string}){
 const [rows,setRows]=useState<CompetitionResultRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  setRows([]);setError('');
  if(!supabase||!schoolId){setLoading(false);return()=>{active=false};}
  setLoading(true);
  void supabase.rpc('schoolpro_competition_results_for_viewer',{p_school:schoolId,p_student:studentId||null})
   .then(({data,error:queryError})=>{
    if(!active)return;
    if(queryError){setError('Published event results could not be loaded. Check your school access and try again.');setRows([]);}
    else setRows((data||[]) as CompetitionResultRow[]);
    setLoading(false);
   });
  return()=>{active=false};
 },[schoolId,studentId]);
 const eventGroups=Array.from(rows.reduce((groups,row)=>{
  const current=groups.get(row.result_run_id)||[];
  current.push(row);groups.set(row.result_run_id,current);return groups;
 },new Map<string,CompetitionResultRow[]>()).values());
 return <Card>
  <div className="flex flex-wrap items-start justify-between gap-2">
   <div><h3 className="font-bold">{title}</h3><p className="mt-1 text-xs text-muted">Only results formally published by the Game Master appear here.</p></div>
   <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{rows.length} result rows</span>
  </div>
  {loading?<p className="mt-3 text-sm text-muted">Loading published event results…</p>:error?<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>:!rows.length?<p className="mt-3 text-sm text-muted">{emptyMessage}</p>:<div className="mt-4 space-y-4">
   {eventGroups.map(group=><section key={group[0].result_run_id} className="rounded-xl border p-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
     <div><h4 className="font-semibold">{group[0].event_title}</h4><p className="text-xs text-muted">{group[0].event_type.replaceAll('_',' ')} · {group[0].term||'No term'} · {group[0].academic_session||'No session'} · Version {group[0].version}</p></div>
     <span className="text-xs text-muted">Published {group[0].published_at?new Date(group[0].published_at).toLocaleDateString('en-NG'):'—'}</span>
    </div>
    <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
     <thead><tr className="border-b text-left text-xs text-muted"><th className="py-2 pr-3">Position</th><th className="py-2 pr-3">Entry / House</th>{!studentId&&<th className="py-2 pr-3">Student / Class</th>}<th className="py-2">Score</th></tr></thead>
     <tbody>{group.map((row,index)=><tr key={row.entry_id+':'+(row.student_id||'all')+':'+index} className="border-b last:border-0">
      <td className="py-2 pr-3">{row.result_position??'—'}</td>
      <td className="py-2 pr-3"><b>{row.entry_name}</b>{row.house_name&&<span className="block text-xs text-muted">{row.house_name}</span>}</td>
      {!studentId&&<td className="py-2 pr-3">{row.student_name||'All event entries'}{row.class_name&&<span className="block text-xs text-muted">{row.class_name}</span>}</td>}
      <td className="py-2 font-semibold">{row.score_percent==null?'—':row.score_percent+'%'}</td>
     </tr>)}</tbody>
    </table></div>
   </section>)}
  </div>}
 </Card>;
}

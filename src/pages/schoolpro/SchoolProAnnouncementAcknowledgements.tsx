import {useEffect,useState} from 'react';
import {CheckCircle2,RefreshCw} from 'lucide-react';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';

type Announcement={id:string;title:string;audience?:string|null;published?:boolean|null};
type Ack={announcement_id:string;guardian_user_id:string;acknowledged_at:string};

export function SchoolProAnnouncementAcknowledgements({schoolId,announcements}:{schoolId:string;announcements:Announcement[]}){
 const [rows,setRows]=useState<Ack[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 async function load(){
  if(!supabase||!schoolId){setRows([]);return;}
  const ids=announcements.filter(a=>a.published&&['all','everyone','parents','parent','parent/guardian','parent/guardians','parents/guardians','parent_guardians','parents & guardians','students and parents','students & parents','families'].includes(String(a.audience||'').trim().toLowerCase())).map(a=>a.id);
  if(!ids.length){setRows([]);setError('');return;}
  setLoading(true);setError('');
  const result=await supabase.from('schoolpro_parent_announcement_acknowledgements').select('announcement_id,guardian_user_id,acknowledged_at').eq('school_id',schoolId).in('announcement_id',ids).order('acknowledged_at',{ascending:false});
  setLoading(false);
  if(result.error){setError(customerMessage(result.error.message));setRows([]);return;}
  setRows((result.data||[]) as Ack[]);
 }
 useEffect(()=>{void load()},[schoolId,announcements.map(a=>a.id+':'+a.published+':'+a.audience).join('|')]);
 const eligible=announcements.filter(a=>a.published&&['all','everyone','parents','parent','parent/guardian','parent/guardians','parents/guardians','parent_guardians','parents & guardians','students and parents','students & parents','families'].includes(String(a.audience||'').trim().toLowerCase()));
 return <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Parent announcement acknowledgements</h3><p className="mt-1 text-sm text-muted">Guardian acknowledgement totals for published family announcements.</p></div><Button size="sm" variant="secondary" onClick={()=>void load()} disabled={loading}><RefreshCw className="mr-2 h-4 w-4"/>{loading?'Refreshing…':'Refresh'}</Button></div>
 {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
 {!eligible.length?<p className="py-6 text-center text-sm text-muted">No published family announcements in the current session.</p>:<div className="mt-3 divide-y">{eligible.map(a=>{const matched=rows.filter(r=>r.announcement_id===a.id);const unique=new Set(matched.map(r=>r.guardian_user_id));const latest=matched[0]?.acknowledged_at;return <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="font-semibold">{a.title}</p>{latest&&<p className="mt-1 text-xs text-muted">Latest acknowledgement: {new Date(latest).toLocaleString('en-NG')}</p>}</div><div className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600"/><span className="font-semibold tabular-nums">{unique.size}</span><span className="text-muted">guardian account{unique.size===1?'':'s'} acknowledged</span></div></div>})}</div>}
 </Card>;
}

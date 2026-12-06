import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {SchoolTranscripts} from './SchoolTranscripts';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {supabase} from '@/lib/supabase';
import {Button} from './ui/Button';

type Period={term:string;session:string;allowed:boolean;reason:string|null};
type Enrollment={session:string;class_name:string;arm:string|null;section:string;status:string;graduation_year:number|null};
/** Shows a score-free historical manifest; each report checks access again when opened. */
export function PublishedSchoolResults({studentId}:{studentId:string}){
 const ctx=useSchoolProContext();
 const [periods,setPeriods]=useState<Period[]>([]),[enrollments,setEnrollments]=useState<Enrollment[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[historyError,setHistoryError]=useState('');
 useEffect(()=>{
  let active=true;
  setPeriods([]);setEnrollments([]);setLoading(true);setError('');setHistoryError('');
  if(!supabase||!ctx.schoolId||!studentId){setLoading(false);return()=>{active=false};}
  void Promise.all([
   (supabase as any).rpc('schoolpro_family_result_periods',{p_student:studentId}),
   supabase.from('schoolpro_enrollment_history').select('session,class_name,arm,section,status,graduation_year').eq('school_id',ctx.schoolId).eq('student_id',studentId).order('session',{ascending:true})
  ]).then(([result,history])=>{
   if(!active)return;
   setLoading(false);
   if(result.error)setError('Your academic results could not be loaded. Please try again.');
   else setPeriods((result.data||[]) as Period[]);
   if(history.error)setHistoryError('Class progression history could not be loaded.');
   else setEnrollments((history.data||[]) as Enrollment[]);
  }).catch(()=>{if(!active)return;setLoading(false);setError('Your academic history could not be loaded. Please try again.');});
  return()=>{active=false};
 },[studentId,ctx.schoolId]);
 return <section className="min-w-0 space-y-4" aria-label="Academic history">
  <div><h3 className="font-bold">Academic history</h3><p className="mt-1 text-xs text-muted">Historical class placements and officially published report cards across academic sessions.</p></div>
  {loading?<p className="text-sm text-muted">Loading academic history…</p>:error?<p role="alert" className="text-sm text-rose-700">{error}</p>:null}
  {!loading&&!error&&<div className="space-y-3">
   <section aria-label="Class progression" className="space-y-2"><h4 className="text-sm font-semibold">Class progression</h4>
    {historyError?<p role="alert" className="text-sm text-amber-700">{historyError}</p>:!enrollments.length?<p className="text-sm text-muted">No archived class progression is available yet.</p>:enrollments.map(row=><div key={row.session} className="rounded-xl border p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{row.session}</p><span className="rounded-full bg-surface-secondary px-2 py-1 text-xs capitalize">{row.status}</span></div>
     <p className="mt-1 text-sm">{[row.class_name,row.arm].filter(Boolean).join(' ')}</p><p className="text-xs text-muted">{row.section}{row.graduation_year?' · Graduated '+row.graduation_year:''}</p>
    </div>)}
   </section>
   <section aria-label="Published report cards" className="space-y-2"><h4 className="text-sm font-semibold">Published report cards</h4>
    {!periods.length?<p className="text-sm text-muted">Your school has not published a report card yet.</p>:periods.map(p=><div key={p.term+'|'+p.session} className="rounded-xl border p-3">
     <p className="font-semibold">{p.term} · {p.session}</p>
     {p.allowed?<><p className="mt-1 text-xs text-muted">View scores, behaviour, attendance and the complete report.</p><Link to={'/schoolpro/report-card?student='+encodeURIComponent(studentId)+'&term='+encodeURIComponent(p.term)+'&session='+encodeURIComponent(p.session)}><Button size="sm" className="mt-3">View / print report card</Button></Link></>:<p className="mt-2 text-sm text-amber-700">{p.reason||'Please contact your school about access to this report.'}</p>}
    </div>)}
   </section>
  </div>}
  <SchoolTranscripts studentId={studentId}/>
 </section>;
}
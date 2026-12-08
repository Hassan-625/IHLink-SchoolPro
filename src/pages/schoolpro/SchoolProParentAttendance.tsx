import {useCallback,useEffect,useMemo,useState} from 'react';
import {CalendarDays,RefreshCw,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;admission_number:string;class_name:string};
type Attendance={id:string;student_id:string;attendance_date:string;status:string;notes?:string|null};
const childName=(child:Child)=>[child.first_name,child.middle_name,child.last_name].filter(Boolean).join(' ');

export function SchoolProParentAttendance(){
 const ctx=useSchoolProContext();const {user,profile}=useAuth();const {session}=useSchoolSession();const [selectedChild,setSelectedChild]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [children,setChildren]=useState<Child[]>([]),[records,setRecords]=useState<Attendance[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const userName=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:'Parent / Guardian';
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setChildren([]);setRecords([]);setLoading(false);return;}
  setLoading(true);setError('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setError(customerMessage(links.error.message));setChildren([]);setRecords([]);setLoading(false);return;}
  const ids=(links.data||[]).map(x=>x.student_id);
  if(!ids.length){setChildren([]);setRecords([]);setSelectedChild('');setLoading(false);return;}
  const [studentResult,attendanceResult]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,admission_number,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   session?supabase.from('schoolpro_attendance').select('id,student_id,attendance_date,status,notes').eq('school_id',ctx.schoolId).in('student_id',ids).eq('session',session).order('attendance_date',{ascending:false}).limit(500):Promise.resolve({data:[],error:null})
  ]);
  const issue=studentResult.error||attendanceResult.error;
  if(issue)setError(customerMessage(issue.message));
  const linkedChildren=(studentResult.data||[]) as Child[];
  setChildren(linkedChildren);setSelectedChild(current=>linkedChildren.some(child=>child.id===current)?current:'');
  setRecords((attendanceResult.data||[]) as Attendance[]);setLoading(false);
 },[user?.id,ctx.schoolId,session]);
 useEffect(()=>{void load();},[load]);
 const visibleChildren=useMemo(()=>children.filter(child=>!selectedChild||child.id===selectedChild),[children,selectedChild]);
 const visibleIds=new Set(visibleChildren.map(child=>child.id));
 const visibleRecords=records.filter(record=>visibleIds.has(record.student_id));
 const counts=useMemo(()=>({present:visibleRecords.filter(x=>x.status==='present').length,late:visibleRecords.filter(x=>x.status==='late').length,absent:visibleRecords.filter(x=>x.status==='absent').length,excused:visibleRecords.filter(x=>x.status==='excused').length}),[visibleRecords]);
 const rate=visibleRecords.length?((counts.present+counts.late)/visibleRecords.length)*100:0;
 const childById=new Map(children.map(child=>[child.id,child]));
 return <ModulePage product="schoolpro" sections={parentSections} title="Children's Attendance" description="Review attendance recorded by the school for your linked children. Attendance is read-only in the Parent Portal." userName={userName} userRole="Parent / Guardian" metrics={[{label:'Records',value:String(visibleRecords.length)},{label:'Present',value:String(counts.present)},{label:'Absent',value:String(counts.absent),tone:'text-rose-600'},{label:'Attendance rate',value:visibleRecords.length?rate.toFixed(1)+'%':'—'}]}>
  <div className="flex justify-end"><Button variant="secondary" size="sm" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh attendance</Button></div>
  {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
  {loading?<Card><p className="text-sm text-muted">Loading attendance records…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   <Card><label className="block text-sm font-semibold">Child<select value={selectedChild} onChange={e=>setSelectedChild(e.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">All linked children</option>{children.map(child=><option key={child.id} value={child.id}>{childName(child)} · {child.class_name}</option>)}</select></label><p className="mt-2 text-xs text-muted">{session?'Academic session: '+session:'Select an academic session to view attendance records.'}</p></Card>
   {!visibleRecords.length?<Card><div className="py-8 text-center"><CalendarDays className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No attendance records yet</h2><p className="mt-2 text-sm text-muted">The school has not published attendance entries for this session.</p></div></Card>:<Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h2 className="font-bold">Attendance history</h2><p className="mt-1 text-xs text-muted">Latest records appear first. Late arrivals are included in the attendance rate.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Date','Child','Class','Status','School note'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{visibleRecords.map(record=>{const child=childById.get(record.student_id);const tone=record.status==='present'||record.status==='late'?'emerald':record.status==='absent'?'rose':'amber';return <tr key={record.id} className="border-t"><td className="p-3 whitespace-nowrap">{new Date(record.attendance_date+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</td><td className="p-3 font-semibold">{child?childName(child):'Linked child'}</td><td className="p-3">{child?.class_name||'—'}</td><td className="p-3">{status(record.status.charAt(0).toUpperCase()+record.status.slice(1),tone)}</td><td className="p-3">{record.notes||'—'}</td></tr>})}</tbody></table></div></Card>}
  </>}
 </ModulePage>;
}

import {SchoolNoticeComposer} from '@/components/SchoolNoticeComposer';
import {customerMessage} from '@/lib/customerMessage';
import {ManagedPlatformFeatures} from '@/components/ManagedPlatformFeatures';
import {useEffect,useState} from 'react';
import {Bell,CheckCheck,ExternalLink} from 'lucide-react';
import {Link} from 'react-router-dom';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {supabase} from '@/lib/supabase';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {schoolSections,parentSections,studentSections,teacherSections} from './schoolShared';

export function SchoolProNotifications(){
 const {user}=useAuth(),ctx=useSchoolProContext();
 const [rows,setRows]=useState<any[]>([]),[error,setError]=useState('');
 const role=String(ctx.role||'').toLowerCase();
 const isParent=role.includes('parent')||role.includes('guardian');
 const isStudent=role.includes('student');
 const isFamily=isParent||isStudent;
 const sections=isParent?parentSections:isStudent?studentSections:role.includes('teacher')?teacherSections:schoolSections;
 async function load(){
  if(!supabase||!user||!ctx.schoolId){setRows([]);return;}
  const {data,error}=await supabase.from('schoolpro_notifications').select('*').eq('school_id',ctx.schoolId).eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
  setRows(data||[]);setError(customerMessage(error?.message||''));
 }
 useEffect(()=>{void load();},[user?.id,ctx.schoolId]);
 async function read(id:string){
  if(!supabase||!user||!ctx.schoolId)return;
  const {error}=await supabase.from('schoolpro_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id).eq('school_id',ctx.schoolId);
  if(error)setError(customerMessage(error.message));
  await load();
 }
 const safeHref=(href:string|null|undefined)=>typeof href==='string'&&href.startsWith('/schoolpro/')&&!href.startsWith('//')?href:null;
 return <ModulePage product="schoolpro" sections={sections} title="Notifications" description={isFamily?'School updates and published result alerts for your selected school.':'SchoolPro alerts for results, fees, admissions, CBT, documents and school operations.'} userName={ctx.schoolName} userRole={ctx.role} primaryAction="Notification Centre">
  {!isFamily&&<><SchoolNoticeComposer/><ManagedPlatformFeatures moduleKey="notifications"/></>}
  <div className="space-y-3">
   {error&&<Card><p role="alert" className="text-sm text-rose-700">{customerMessage(error)}</p></Card>}
   {rows.map(n=>{const href=safeHref(n.href);return <Card key={n.id}><div className="flex gap-3"><Bell className="h-5 w-5 shrink-0"/><div className="min-w-0 flex-1">
    {href?<Link className="font-semibold text-primary hover:underline" to={href} onClick={()=>{if(!n.read_at)void read(n.id);}}>{n.title||'School notification'} <ExternalLink className="inline h-3 w-3"/></Link>:<b>{n.title||'School notification'}</b>}
    <p className="mt-1 text-sm text-muted">{n.message}</p>
    <p className="mt-2 text-xs text-muted">{new Date(n.created_at).toLocaleString('en-NG')}</p>
   </div>{!n.read_at&&<Button size="sm" variant="secondary" leftIcon={<CheckCheck className="h-4 w-4"/>} onClick={()=>void read(n.id)}>Mark read</Button>}</div></Card>})}
   {!rows.length&&<Card><p className="text-sm text-muted">No notifications yet.</p></Card>}
  </div>
 </ModulePage>;
}
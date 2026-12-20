import {useCallback,useEffect,useMemo,useState} from 'react';
import {CalendarDays,RefreshCw,Send,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections,schoolSections,status} from './schoolShared';
import {SchoolStudentFilters} from '@/components/SchoolStudentFilters';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string};
type Request={id:string;student_id:string;parent_user_id:string;request_type:string;start_date:string;end_date:string;reason:string;status:string;staff_response:string|null;created_at:string};
const fullName=(c?:Child)=>c?[c.first_name,c.middle_name,c.last_name].filter(Boolean).join(' '):'Linked child';
const dateLabel=(d:string)=>new Date(d+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'});
const pretty=(s:string)=>s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const tone:Record<string,string>={submitted:'amber',under_review:'gray',acknowledged:'emerald',approved:'emerald',declined:'rose',cancelled:'gray'};
export function SchoolProParentAbsence({staff=false}:{staff?:boolean}){
 const {user,profile}=useAuth(),ctx=useSchoolProContext();
 const [children,setChildren]=useState<Child[]>([]),[rows,setRows]=useState<Request[]>([]),[visibleStudentIds,setVisibleStudentIds]=useState<string[]>([]),[studentFilterActive,setStudentFilterActive]=useState(false);
 const [childId,setChildId]=useParentPortalSelection(ctx.schoolId,user?.id);
 const [kind,setKind]=useState('absence_report'),[start,setStart]=useState(''),[end,setEnd]=useState(''),[reason,setReason]=useState('');
 const [selected,setSelected]=useState(''),[nextStatus,setNextStatus]=useState('under_review'),[response,setResponse]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setLoading(false);return;}
  setLoading(true);setNotice('');
  try{
   if(staff){
    const [s,q]=await Promise.all([
     supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).order('first_name'),
     supabase.from('schoolpro_parent_absence_requests').select('id,student_id,parent_user_id,request_type,start_date,end_date,reason,status,staff_response,created_at').eq('school_id',ctx.schoolId).order('created_at',{ascending:false}).limit(300)
    ]);
    if(s.error||q.error){setNotice(customerMessage(s.error?.message||q.error?.message||'Could not load requests.'));return;}
    setChildren((s.data||[]) as Child[]);const list=(q.data||[]) as Request[];setRows(list);setSelected(current=>list.some(x=>x.id===current)?current:list[0]?.id||'');
   }else{
    const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
    if(links.error){setNotice(customerMessage(links.error.message));return;}
    const ids=(links.data||[]).map(x=>x.student_id);
    if(!ids.length){setChildren([]);setRows([]);setChildId('');return;}
    const [s,q]=await Promise.all([
     supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
     supabase.from('schoolpro_parent_absence_requests').select('id,student_id,parent_user_id,request_type,start_date,end_date,reason,status,staff_response,created_at').eq('school_id',ctx.schoolId).eq('parent_user_id',user.id).order('created_at',{ascending:false})
    ]);
    if(s.error||q.error){setNotice(customerMessage(s.error?.message||q.error?.message||'Could not load requests.'));return;}
    const linked=(s.data||[]) as Child[],list=(q.data||[]) as Request[];
    setChildren(linked);setRows(list);setChildId(current=>ids.includes(current)?current:ids[0]||'');setSelected(current=>list.some(x=>x.id===current)?current:list[0]?.id||'');
   }
  }catch(error){
   setNotice(customerMessage(error instanceof Error?error.message:'Could not load absence requests. Please try again.'));
  }finally{
   setLoading(false);
  }
 },[user?.id,ctx.schoolId,staff]);
 useEffect(()=>{void load();},[load]);
 const childById=useMemo(()=>new Map(children.map(c=>[c.id,c])),[children]);
 const visibleRows=staff?rows.filter(r=>!studentFilterActive||visibleStudentIds.includes(r.student_id)):rows.filter(r=>!childId||r.student_id===childId);
 const current=visibleRows.find(r=>r.id===selected);
 async function submit(){
  if(!supabase||!user||!ctx.schoolId||!childId||!start||!end||end<start||reason.trim().length<8||busy)return;
  setBusy(true);setNotice('');
  try{
   const {error}=await supabase.from('schoolpro_parent_absence_requests').insert({school_id:ctx.schoolId,student_id:childId,parent_user_id:user.id,request_type:kind,start_date:start,end_date:end,reason:reason.trim()});
   if(error){setNotice(customerMessage(error.message));return;}
   setReason('');setStart('');setEnd('');setNotice('Your absence notice has been sent to the school.');await load();
  }catch(error){
   setNotice(customerMessage(error instanceof Error?error.message:'Could not send the absence notice. Please try again.'));
  }finally{
   setBusy(false);
  }
 }
 async function save(){
  if(!supabase||!user||!current||busy)return;
  setBusy(true);setNotice('');
  try{
   const {data,error}=await supabase.from('schoolpro_parent_absence_requests').update({status:nextStatus,staff_response:response.trim()||null,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',current.id).eq('school_id',ctx.schoolId).select('id').maybeSingle();
   if(error){setNotice(customerMessage(error.message));return;}
   if(!data){setNotice('The request was not updated. Check your attendance-module access.');return;}
   setNotice('Parent request updated.');await load();
  }catch(error){
   setNotice(customerMessage(error instanceof Error?error.message:'Could not update the parent request. Please try again.'));
  }finally{
   setBusy(false);
  }
 }
 useEffect(()=>{if(current){setNextStatus(current.status);setResponse(current.staff_response||'');}},[current?.id,current?.status,current?.staff_response]);
 const pending=visibleRows.filter(r=>['submitted','under_review'].includes(r.status)).length;
 return <ModulePage product="schoolpro" sections={staff?schoolSections:parentSections} title={staff?'Student Absence Reports':'Report Student Absence'} description={staff?'Review absence reports and planned leave requests submitted by parents or guardians for their children.':'Report when your child is absent or request leave in advance. The school will review your notice; submitting it does not automatically change the official attendance register.'} userName={profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:ctx.schoolName} userRole={staff?ctx.role:'Parent / Guardian'} metrics={[{label:staff?'Awaiting review':'Requests submitted',value:String(pending)},{label:'Approved / acknowledged',value:String(visibleRows.filter(r=>['approved','acknowledged'].includes(r.status)).length)}]}>
  <div className="flex justify-end"><Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4"/>} disabled={loading} onClick={()=>void load()}>Refresh</Button></div>
  {notice&&<p role="status" className="rounded-xl border p-3 text-sm">{notice}</p>}
  {loading?<Card><p className="text-sm text-muted">Loading requests…</p></Card>:!staff&&!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:<>
   {!staff&&<Card><div className="flex items-center gap-2"><CalendarDays className="h-5 w-5"/><h2 className="font-bold">Submit an absence notice</h2></div><div className="mt-3 grid gap-3 md:grid-cols-2">
    <label className="text-sm font-semibold">Child<select className="mt-1 w-full rounded-xl border p-3" value={childId} onChange={e=>setChildId(e.target.value)}>{children.map(c=><option key={c.id} value={c.id}>{fullName(c)} · {c.class_name}</option>)}</select></label>
    <label className="text-sm font-semibold">Notice type<select className="mt-1 w-full rounded-xl border p-3" value={kind} onChange={e=>setKind(e.target.value)}><option value="absence_report">Report an absence</option><option value="planned_leave">Request planned leave</option></select></label>
    <label className="text-sm font-semibold">Start date<input type="date" className="mt-1 w-full rounded-xl border p-3" value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label className="text-sm font-semibold">End date<input type="date" className="mt-1 w-full rounded-xl border p-3" min={start||undefined} value={end} onChange={e=>setEnd(e.target.value)}/></label>
    <label className="text-sm font-semibold md:col-span-2">Reason / details<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={3000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain the reason and any information the school should know."/></label>
   </div><Button className="mt-3" disabled={busy||!childId||!start||!end||end<start||reason.trim().length<8} leftIcon={<Send className="h-4 w-4"/>} onClick={()=>void submit()}>{busy?'Sending…':'Send notice'}</Button></Card>}
   {staff&&<Card><SchoolStudentFilters schoolId={ctx.schoolId||''} students={children} onChange={setVisibleStudentIds} onActiveChange={setStudentFilterActive}/><p className="mt-2 text-xs text-muted">The selected section, class and arm limit the parent absence requests shown for staff review.</p></Card>}
   <div className="grid gap-4 xl:grid-cols-2"><Card><h2 className="font-bold">{staff?'Parent requests':'My absence notices'}</h2><div className="mt-3 space-y-2">{visibleRows.map(row=><button key={row.id} onClick={()=>setSelected(row.id)} className={'w-full rounded-xl border p-3 text-left '+(selected===row.id?'border-blue-500 bg-blue-50/50':'')}><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{fullName(childById.get(row.student_id))}</b>{status(pretty(row.status),tone[row.status]||'gray')}</div><p className="mt-1 text-xs text-muted">{pretty(row.request_type)} · {dateLabel(row.start_date)} – {dateLabel(row.end_date)}</p></button>)}{!visibleRows.length&&<p className="py-5 text-sm text-muted">No absence notices for this child.</p>}</div></Card>
    <Card><h2 className="font-bold">{staff?'Review notice':'Notice details'}</h2>{current?<><p className="mt-2 text-sm font-semibold">{fullName(childById.get(current.student_id))}</p><p className="mt-1 text-xs text-muted">{pretty(current.request_type)} · {dateLabel(current.start_date)} – {dateLabel(current.end_date)}</p><p className="mt-3 whitespace-pre-wrap text-sm">{current.reason}</p>{staff?<><label className="mt-3 block text-sm font-semibold">Decision<select className="mt-1 w-full rounded-xl border p-3" value={nextStatus} onChange={e=>setNextStatus(e.target.value)}>{['under_review','acknowledged','approved','declined'].map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select></label><label className="mt-3 block text-sm font-semibold">Response to parent<textarea className="mt-1 w-full rounded-xl border p-3" rows={3} maxLength={2000} value={response} onChange={e=>setResponse(e.target.value)} placeholder="Provide a parent-visible response."/></label><Button className="mt-3" disabled={busy} onClick={()=>void save()}>Save response</Button></>:<p className="mt-3 text-sm"><b>School response:</b> {current.staff_response||'Awaiting school response.'}</p>}</>:<p className="mt-3 text-sm text-muted">Select a notice to view details.</p>}</Card></div>
  </>}
 </ModulePage>;
}

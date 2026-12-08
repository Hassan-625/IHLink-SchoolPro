import {useCallback,useEffect,useState} from 'react';
import {useParentPortalSelection} from '@/hooks/useParentPortalSelection';
import {Download,FileText,RefreshCw,Users} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {customerMessage} from '@/lib/customerMessage';
import {saveSchoolFile,schoolFileName} from '@/lib/schoolDownloads';
import {parentSections,status} from './schoolShared';

type Child={id:string;first_name:string;middle_name?:string|null;last_name:string;class_name:string};
type DocumentIssue={id:string;student_id:string;document_type:string;title:string;serial_number:string|null;status:string;issued_at:string|null;output_storage_path:string|null;created_at:string};
const fullName=(c?:Child)=>c?[c.first_name,c.middle_name,c.last_name].filter(Boolean).join(' '):'Student';
const label=(v:string)=>v.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const stamp=(v?:string|null)=>v?new Date(v).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
export function SchoolProParentDocuments(){
 const {user}=useAuth();const ctx=useSchoolProContext();
 const [children,setChildren]=useState<Child[]>([]),[documents,setDocuments]=useState<DocumentIssue[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
 const [selectedChild,setSelectedChild]=useParentPortalSelection(ctx.schoolId,user?.id);
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setChildren([]);setDocuments([]);setLoading(false);return;}
  setLoading(true);setMessage('');
  const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
  if(links.error){setMessage(customerMessage(links.error.message));setChildren([]);setDocuments([]);setLoading(false);return;}
  const ids=(links.data||[]).map(x=>x.student_id);
  if(!ids.length){setChildren([]);setDocuments([]);setSelectedChild('');setLoading(false);return;}
  const [s,d]=await Promise.all([
   supabase.from('schoolpro_students').select('id,first_name,middle_name,last_name,class_name').eq('school_id',ctx.schoolId).in('id',ids).order('first_name'),
   supabase.from('schoolpro_document_issues').select('id,student_id,document_type,title,serial_number,status,issued_at,output_storage_path,created_at').eq('school_id',ctx.schoolId).in('student_id',ids).in('status',['issued','revoked']).order('issued_at',{ascending:false})
  ]);
  const error=s.error||d.error;if(error)setMessage(customerMessage(error.message));
  setChildren((s.data||[]) as Child[]);setDocuments((d.data||[]) as DocumentIssue[]);
  setSelectedChild(current=>ids.includes(current)?current:'');setLoading(false);
 },[user?.id,ctx.schoolId]);
 useEffect(()=>{void load();},[load]);
 const childMap=new Map(children.map(c=>[c.id,c]));
 const visible=documents.filter(d=>!selectedChild||d.student_id===selectedChild);
 const selectedDocuments=documents.filter(d=>!selectedChild||d.student_id===selectedChild);
 async function download(row:DocumentIssue){
  if(!supabase||row.status!=='issued'||!row.output_storage_path||busy)return;
  setBusy(row.id);setMessage('');
  const result=await supabase.storage.from('schoolpro-document-outputs').download(row.output_storage_path);
  if(result.error||!result.data){setMessage(customerMessage(result.error?.message||'This issued document could not be downloaded.'));setBusy('');return;}
  const child=childMap.get(row.student_id);
  const saved=await saveSchoolFile(result.data,schoolFileName([ctx.schoolName,child?fullName(child):'Student',row.title,row.serial_number],'pdf'));
  setMessage(saved?'Issued document saved.':'Download cancelled.');setBusy('');
 }
 return <ModulePage product="schoolpro" sections={parentSections} title="My Children’s Documents" description="Download official documents issued by the school for your linked children. Draft documents and private school templates are never shown here." userName={ctx.schoolName} userRole="Parent / Guardian" metrics={[{label:'Linked children',value:String(children.length)},{label:'Issued documents',value:String(selectedDocuments.filter(d=>d.status==='issued').length)},{label:'Revoked records',value:String(selectedDocuments.filter(d=>d.status==='revoked').length)}]}>
  <div className="flex flex-wrap items-center justify-between gap-3"><label className="text-sm font-semibold">Filter by child<select aria-label="Filter documents by child" className="ml-2 rounded-xl border p-2" value={selectedChild} onChange={e=>setSelectedChild(e.target.value)}><option value="">All linked children</option>{children.map(c=><option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></label><Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>
  {message&&<p role="status" className="rounded-xl border p-3 text-sm">{message}</p>}
  {loading?<Card><p className="text-sm text-muted">Loading issued documents…</p></Card>:!children.length?<Card><div className="py-8 text-center"><Users className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No linked children found</h2><p className="mt-2 text-sm text-muted">Ask the school administrator to confirm your guardian link.</p></div></Card>:!visible.length?<Card><div className="py-8 text-center"><FileText className="mx-auto h-9 w-9 text-muted"/><h2 className="mt-3 font-bold">No issued documents available</h2><p className="mt-2 text-sm text-muted">When the school officially issues a certificate, letter or other document for your child, it will appear here.</p></div></Card>:<div className="grid gap-3 md:grid-cols-2">{visible.map(row=><Card key={row.id}><div className="flex items-start gap-3"><FileText className="mt-1 h-5 w-5 shrink-0 text-muted"/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{row.title}</h2>{status(label(row.status),row.status==='issued'?'emerald':'rose')}</div><p className="mt-1 text-sm">{fullName(childMap.get(row.student_id))}</p><p className="mt-1 text-xs text-muted">{label(row.document_type)} · {row.serial_number||'Serial pending'} · Issued {stamp(row.issued_at)}</p>{row.status==='issued'?<Button className="mt-3" size="sm" disabled={busy===row.id||!!busy} leftIcon={<Download className="h-4 w-4"/>} onClick={()=>void download(row)}>{busy===row.id?'Preparing…':'Download official PDF'}</Button>:<p className="mt-3 text-xs text-rose-700">This document was revoked by the school and is not available for download.</p>}</div></div></Card>)}</div>}
 </ModulePage>;
}

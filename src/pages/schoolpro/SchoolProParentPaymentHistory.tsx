import {useCallback,useEffect,useMemo,useState} from 'react';
import {Download,RefreshCw} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {saveSchoolFile,schoolFileName} from '@/lib/schoolDownloads';
import {customerMessage} from '@/lib/customerMessage';
import {parentSections} from './schoolShared';

type Student={id:string;first_name:string;last_name:string;admission_number:string;class_name:string};
type Invoice={id:string;student_id:string;title:string;term:string;session:string;amount_due:number;amount_paid:number;due_date:string|null;status:string};
type Payment={id:string;student_id:string;invoice_id:string;amount:number;method:string;reference:string|null;paid_at:string};
type Submission={id:string;school_id:string;total_amount:number;payment_date:string;payer_name:string|null;bank_reference:string|null;receipt_path:string;status:string;review_note:string|null;created_at:string};
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);
const date=(v:string|null|undefined)=>v?new Date(v).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';
const invoiceBalance=(invoice:Pick<Invoice,'amount_due'|'amount_paid'|'status'>)=>['paid','waived'].includes(String(invoice.status||'').toLowerCase())?0:Math.max(0,Number(invoice.amount_due||0)-Number(invoice.amount_paid||0));
export function SchoolProParentPaymentHistory(){
 const {user,profile}=useAuth();const ctx=useSchoolProContext();
 const [students,setStudents]=useState<Student[]>([]);
 const [invoices,setInvoices]=useState<Invoice[]>([]);
 const [payments,setPayments]=useState<Payment[]>([]);
 const [submissions,setSubmissions]=useState<Submission[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [filter,setFilter]=useState('all');
 const [downloading,setDownloading]=useState('');
 const load=useCallback(async()=>{
  if(!supabase||!user||!ctx.schoolId){setStudents([]);setInvoices([]);setPayments([]);setSubmissions([]);setBusy(false);return;}
  setBusy(true);setMessage('');
  setStudents([]);setInvoices([]);setPayments([]);setSubmissions([]);
  try{
   const links=await supabase.from('schoolpro_guardian_links').select('student_id').eq('school_id',ctx.schoolId).eq('guardian_user_id',user.id).eq('status','active');
   if(links.error)throw links.error;
   const ids=[...new Set((links.data||[]).map(x=>x.student_id))];
   if(!ids.length){setStudents([]);setInvoices([]);setPayments([]);setSubmissions([]);return;}
   const [s,i,p,sub]=await Promise.all([
    supabase.from('schoolpro_students').select('id,first_name,last_name,admission_number,class_name').eq('school_id',ctx.schoolId).in('id',ids),
    supabase.from('schoolpro_invoices').select('id,student_id,title,term,session,amount_due,amount_paid,due_date,status').eq('school_id',ctx.schoolId).in('student_id',ids).order('created_at',{ascending:false}),
    supabase.from('schoolpro_fee_payments').select('id,student_id,invoice_id,amount,method,reference,paid_at').eq('school_id',ctx.schoolId).in('student_id',ids).order('paid_at',{ascending:false}),
    supabase.from('schoolpro_payment_submissions').select('id,school_id,total_amount,payment_date,payer_name,bank_reference,receipt_path,status,review_note,created_at').eq('school_id',ctx.schoolId).eq('submitted_by',user.id).order('created_at',{ascending:false})
   ]);
   const problem=s.error||i.error||p.error||sub.error;if(problem)throw problem;
   setStudents((s.data||[]) as Student[]);
   setInvoices((i.data||[]) as Invoice[]);
   setPayments((p.data||[]) as Payment[]);
   setSubmissions((sub.data||[]) as Submission[]);
  }catch(e:any){setMessage(customerMessage(e?.message||'Unable to load payment history.'));}
  finally{setBusy(false);}
 },[user?.id,ctx.schoolId]);
 useEffect(()=>{void load();},[load]);
 const studentMap=useMemo(()=>new Map(students.map(s=>[s.id,s])),[students]);
 const outstanding=invoices.reduce((n,x)=>n+invoiceBalance(x),0);
 const paid=invoices.reduce((n,x)=>n+Number(x.amount_paid||0),0);
 const visibleInvoices=invoices.filter(x=>filter==='all'||(filter==='outstanding'&&invoiceBalance(x)>0)||(filter==='paid'&&String(x.status||'').toLowerCase()!=='waived'&&invoiceBalance(x)===0)||(filter==='waived'&&String(x.status||'').toLowerCase()==='waived'));
 async function receipt(row:Submission){
  if(!supabase||!row.receipt_path)return;
  setDownloading(row.id);setMessage('');
  try{
   const signed=await supabase.storage.from('schoolpro-payment-receipts').createSignedUrl(row.receipt_path,90);
   if(signed.error)throw signed.error;
   const response=await fetch(signed.data.signedUrl);if(!response.ok)throw new Error('Receipt could not be downloaded.');
   const blob=await response.blob();
   await saveSchoolFile(blob,schoolFileName(['Payment receipt',row.payment_date,row.bank_reference||row.id.slice(0,8)],row.receipt_path.split('.').pop()||'pdf'));
  }catch(e:any){setMessage(customerMessage(e?.message||'Receipt download failed.'));}
  finally{setDownloading('');}
 }
 return <ModulePage product="schoolpro" sections={parentSections} title="Payment History & Statements" description="Review your linked children's invoices, confirmed payments and submitted transfer receipts for this school." userName={profile?.first_name||'Parent'} userRole="Parent / Guardian" metrics={[{label:'Linked Children',value:String(students.length)},{label:'Recorded Paid',value:money(paid)},{label:'Outstanding',value:money(outstanding)},{label:'Transfer Receipts',value:String(submissions.length)}]}><div className="mb-4 flex justify-end"><Button size="sm" variant="secondary" disabled={busy} leftIcon={<RefreshCw className="h-4 w-4"/>} onClick={()=>void load()}>Refresh</Button></div>{message&&<div role="status" className="mb-4 rounded-xl border p-3 text-sm">{message}</div>}<Card><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Child fee statements</h3><p className="text-sm text-muted">Invoice balances and payments recorded by the school.</p></div><select aria-label="Filter invoices" className="rounded-lg border px-3 py-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All invoices</option><option value="outstanding">Outstanding</option><option value="paid">Fully paid</option><option value="waived">Waived</option></select></div><div className="mt-4 space-y-3">{visibleInvoices.map(row=>{const child=studentMap.get(row.student_id);const balance=invoiceBalance(row);return <div key={row.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{child?child.first_name+' '+child.last_name:'Linked child'}</b><p className="text-sm">{row.title} · {row.term} · {row.session}</p><p className="text-xs text-muted">{child?.admission_number} · {child?.class_name} · Due {date(row.due_date)}</p></div><span className="rounded-full border px-2 py-1 text-xs">{String(row.status||'').toLowerCase()==='waived'?'Waived':balance===0?'Paid':Number(row.amount_paid)>0?'Part-paid':'Unpaid'}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-sm"><div><span className="text-muted">Billed</span><p className="font-semibold">{money(Number(row.amount_due))}</p></div><div><span className="text-muted">Paid</span><p className="font-semibold">{money(Number(row.amount_paid))}</p></div><div><span className="text-muted">Balance</span><p className="font-semibold">{money(balance)}</p></div></div></div>})}{!visibleInvoices.length&&<p className="py-4 text-sm text-muted">No invoices in this view.</p>}</div></Card><Card><h3 className="font-bold">Confirmed payments</h3><p className="text-sm text-muted">Payments officially recorded against your children's invoices.</p><div className="mt-4 space-y-2">{payments.map(row=>{const child=studentMap.get(row.student_id),invoice=invoices.find(x=>x.id===row.invoice_id);return <div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><div><b>{child?.first_name} {child?.last_name}</b><p>{invoice?.title||'School payment'} · {row.method||'—'}</p><p className="text-xs text-muted">{date(row.paid_at)} · {row.reference||'No reference'}</p></div><b>{money(Number(row.amount))}</b></div>})}{!payments.length&&<p className="py-3 text-sm text-muted">No confirmed payments recorded yet.</p>}</div></Card><Card><h3 className="font-bold">Submitted transfer receipts</h3><p className="text-sm text-muted">Track receipts you submitted for school finance review.</p><div className="mt-4 space-y-2">{submissions.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><b>{money(Number(row.total_amount))}</b><p className="text-sm">{date(row.payment_date)} · {row.payer_name||'Parent'} · {row.bank_reference||'No bank reference'}</p><p className="text-xs text-muted">Status: {row.status.replaceAll('_',' ')}{row.review_note?' · '+row.review_note:''}</p></div><Button size="sm" variant="secondary" disabled={downloading===row.id} leftIcon={<Download className="h-4 w-4"/>} onClick={()=>void receipt(row)}>{downloading===row.id?'Preparing…':'Download receipt'}</Button></div>)}{!submissions.length&&<p className="py-3 text-sm text-muted">No transfer receipts submitted from this account yet.</p>}</div></Card></ModulePage>;
}

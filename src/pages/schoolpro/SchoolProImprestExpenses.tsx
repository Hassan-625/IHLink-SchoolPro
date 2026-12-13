import {useCallback,useEffect,useMemo,useState} from 'react';
import {Banknote,ClipboardList,RefreshCw,WalletCards} from 'lucide-react';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useAuth} from '@/context/AuthContext';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {fetchSchoolRows} from '@/lib/schoolDataPaging';
import {customerMessage} from '@/lib/customerMessage';
import {supabase} from '@/lib/supabase';
import {schoolSections,status} from './schoolShared';

type ImprestRow={id:string;session:string;category:string;purpose:string;requested_amount:number;required_by:string;status:string;approved_amount:number|null;disbursed_amount:number|null;returned_amount:number;requested_by:string;review_note:string|null;reconciliation_note:string|null;created_at:string};
type ExpenseRow={id:string;imprest_id:string|null;category:string;description:string;payee:string|null;expense_date:string;amount:number;receipt_reference:string|null;status:string;submitted_by:string;review_note:string|null;imprest?:{id:string;purpose:string;status:string}|null};
const categories=[['stationery','Stationery'],['maintenance','Repairs & Maintenance'],['utilities','Utilities'],['transport','Transport'],['events','Events'],['welfare','Staff / Student Welfare'],['equipment','Equipment'],['other','Other']];
const dateLabel=(value:string)=>value?new Date(value+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
const money=(value:number|null|undefined)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(value||0));
const roleKey=(value:string)=>value.trim().toLowerCase().replaceAll(' ','_');

export function SchoolProImprestExpenses(){
 const {user,profile}=useAuth();
 const ctx=useSchoolProContext();
 const {session}=useSchoolSession();
 const role=roleKey(ctx.role);
 const canManage=profile?.role==='super_admin'||['proprietor','administrator','accountant','bursar','super_administrator','super_admin'].includes(role);
 const [imprests,setImprests]=useState<ImprestRow[]>([]);
 const [expenses,setExpenses]=useState<ExpenseRow[]>([]);
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [requestCategory,setRequestCategory]=useState('stationery');
 const [requestPurpose,setRequestPurpose]=useState('');
 const [requestAmount,setRequestAmount]=useState('');
 const [requiredBy,setRequiredBy]=useState(new Date().toISOString().slice(0,10));
 const [expenseImprest,setExpenseImprest]=useState('');
 const [expenseCategory,setExpenseCategory]=useState('other');
 const [expenseDescription,setExpenseDescription]=useState('');
 const [expensePayee,setExpensePayee]=useState('');
 const [expenseDate,setExpenseDate]=useState(new Date().toISOString().slice(0,10));
 const [expenseAmount,setExpenseAmount]=useState('');
 const [receiptReference,setReceiptReference]=useState('');
 const [returnedAmounts,setReturnedAmounts]=useState<Record<string,string>>({});
 const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});

 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!session){setImprests([]);setExpenses([]);setLoading(false);return;}
  setLoading(true);setError('');
  const [requestResult,expenseResult]=await Promise.all([
   fetchSchoolRows(supabase.from('schoolpro_imprest_requests').select('*').eq('school_id',ctx.schoolId).eq('session',session).order('created_at',{ascending:false})),
   fetchSchoolRows(supabase.from('schoolpro_expense_entries').select('*,imprest:schoolpro_imprest_requests(id,purpose,status)').eq('school_id',ctx.schoolId).eq('session',session).order('expense_date',{ascending:false}))
  ]);
  const issue=requestResult.error||expenseResult.error;
  if(issue){setError(customerMessage(issue.message));setImprests([]);setExpenses([]);setLoading(false);return;}
  setImprests((requestResult.data||[]) as ImprestRow[]);
  setExpenses((expenseResult.data||[]) as ExpenseRow[]);
  setLoading(false);
 },[ctx.schoolId,session]);

 useEffect(()=>{void load();},[load]);

 const disbursedRequests=useMemo(()=>imprests.filter(row=>row.status==='disbursed'&&(row.requested_by===user?.id||canManage)),[imprests,user?.id,canManage]);
 const approvedExpenseTotal=(id:string)=>expenses.filter(row=>row.imprest_id===id&&row.status==='approved').reduce((sum,row)=>sum+Number(row.amount),0);

 function clearRequest(){setRequestCategory('stationery');setRequestPurpose('');setRequestAmount('');setRequiredBy(new Date().toISOString().slice(0,10));}
 function clearExpense(){setExpenseImprest('');setExpenseCategory('other');setExpenseDescription('');setExpensePayee('');setExpenseDate(new Date().toISOString().slice(0,10));setExpenseAmount('');setReceiptReference('');}

 async function submitRequest(){
  if(!supabase||!user||!ctx.schoolId||!session||!canManage)return;
  const amount=Number(requestAmount);
  if(requestPurpose.trim().length<3||!Number.isFinite(amount)||amount<=0||!requiredBy){setError('Enter a purpose, a valid requested amount and the required date.');return;}
  setSaving(true);setError('');setNotice('');
  const result=await supabase.from('schoolpro_imprest_requests').insert({school_id:ctx.schoolId,session,category:requestCategory,purpose:requestPurpose.trim(),requested_amount:amount,required_by:requiredBy,requested_by:user.id,status:'pending'});
  setSaving(false);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest request submitted for finance review.');clearRequest();await load();
 }

 async function submitExpense(){
  if(!supabase||!user||!ctx.schoolId||!session||!canManage)return;
  const amount=Number(expenseAmount);
  if(expenseDescription.trim().length<3||!Number.isFinite(amount)||amount<=0||!expenseDate){setError('Enter an expense description, valid amount and expense date.');return;}
  setSaving(true);setError('');setNotice('');
  const result=await supabase.from('schoolpro_expense_entries').insert({school_id:ctx.schoolId,session,imprest_id:expenseImprest||null,category:expenseCategory,description:expenseDescription.trim(),payee:expensePayee.trim()||null,expense_date:expenseDate,amount,receipt_reference:receiptReference.trim()||null,submitted_by:user.id,status:'submitted'});
  setSaving(false);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Expense submitted for finance review.');clearExpense();await load();
 }

 async function reviewRequest(row:ImprestRow,decision:'approve'|'reject'){
  if(!supabase||!canManage)return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_review_imprest_request',{p_request:row.id,p_decision:decision,p_approved_amount:decision==='approve'?Number(row.requested_amount):null,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(decision==='approve'?'Imprest request approved.':'Imprest request rejected.');await load();
 }

 async function disburse(row:ImprestRow){
  if(!supabase||!canManage||!row.approved_amount)return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_disburse_imprest',{p_request:row.id,p_disbursed_amount:Number(row.approved_amount)});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest disbursement recorded.');await load();
 }

 async function reconcile(row:ImprestRow){
  if(!supabase)return;
  const returned=Number(returnedAmounts[row.id]||0);
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_reconcile_imprest',{p_request:row.id,p_returned_amount:returned,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest successfully reconciled.');await load();
 }

 async function reviewExpense(row:ExpenseRow,decision:'approve'|'reject'){
  if(!supabase||!canManage)return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_review_expense_entry',{p_expense:row.id,p_decision:decision,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(decision==='approve'?'Expense approved.':'Expense rejected.');await load();
 }

 const name=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:ctx.schoolName;
 return <ModulePage product="schoolpro" sections={schoolSections} title="Imprest & Expenses" description="Submit imprest requests, record school expenses, review supporting references and reconcile disbursed funds." userName={name} userRole={ctx.role} metrics={[{label:'Imprest requests',value:String(imprests.length)},{label:'Awaiting review',value:String(imprests.filter(x=>x.status==='pending').length)},{label:'Expenses submitted',value:String(expenses.filter(x=>x.status==='submitted').length)},{label:'Approved expenses',value:money(expenses.filter(x=>x.status==='approved').reduce((sum,x)=>sum+Number(x.amount),0))}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div>

  {canManage&&<div className="grid gap-4 xl:grid-cols-2">
   <Card>
    <h2 className="flex items-center gap-2 font-bold"><Banknote className="h-5 w-5"/>New imprest request</h2>
    <p className="mt-1 text-xs text-muted">Request funds for a defined school purpose. Requests must be approved before disbursement.</p>
    <div className="mt-4 grid gap-3">
     <label className="text-sm font-semibold">Expense category<select className="mt-1 w-full rounded-lg border p-2.5" value={requestCategory} onChange={e=>setRequestCategory(e.target.value)}>{categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="text-sm font-semibold">Purpose<textarea className="mt-1 w-full rounded-lg border p-2.5" rows={3} value={requestPurpose} onChange={e=>setRequestPurpose(e.target.value)} maxLength={1500} placeholder="Explain what the funds will be used for."/></label>
     <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Amount requested (₦)<input type="number" min="0.01" step="0.01" className="mt-1 w-full rounded-lg border p-2.5" value={requestAmount} onChange={e=>setRequestAmount(e.target.value)} placeholder="0.00"/></label><label className="text-sm font-semibold">Required by<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={requiredBy} onChange={e=>setRequiredBy(e.target.value)}/></label></div>
     <Button disabled={saving} onClick={()=>void submitRequest()}>Submit imprest request</Button>
    </div>
   </Card>
   <Card>
    <h2 className="flex items-center gap-2 font-bold"><ClipboardList className="h-5 w-5"/>Record an expense</h2>
    <p className="mt-1 text-xs text-muted">Record a direct school expense or an expense paid from an already disbursed imprest.</p>
    <div className="mt-4 grid gap-3">
     <label className="text-sm font-semibold">Link to disbursed imprest (optional)<select className="mt-1 w-full rounded-lg border p-2.5" value={expenseImprest} onChange={e=>setExpenseImprest(e.target.value)}><option value="">Direct school expense</option>{disbursedRequests.map(row=><option key={row.id} value={row.id}>{row.purpose.slice(0,70)} · {money(row.disbursed_amount)}</option>)}</select></label>
     <label className="text-sm font-semibold">Expense category<select className="mt-1 w-full rounded-lg border p-2.5" value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}>{categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="text-sm font-semibold">Description<textarea className="mt-1 w-full rounded-lg border p-2.5" rows={2} value={expenseDescription} onChange={e=>setExpenseDescription(e.target.value)} maxLength={1500} placeholder="What was purchased or paid for?"/></label>
     <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Amount (₦)<input type="number" min="0.01" step="0.01" className="mt-1 w-full rounded-lg border p-2.5" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} placeholder="0.00"/></label><label className="text-sm font-semibold">Expense date<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label></div>
     <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Payee / supplier<input className="mt-1 w-full rounded-lg border p-2.5" value={expensePayee} onChange={e=>setExpensePayee(e.target.value)} maxLength={160} placeholder="Optional"/></label><label className="text-sm font-semibold">Receipt / voucher reference<input className="mt-1 w-full rounded-lg border p-2.5" value={receiptReference} onChange={e=>setReceiptReference(e.target.value)} maxLength={120} placeholder="Optional reference number"/></label></div>
     <Button disabled={saving} onClick={()=>void submitExpense()}>Submit expense</Button>
    </div>
   </Card>
  </div>}

  <Card>
   <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold">Imprest requests & reconciliation</h2><p className="mt-1 text-xs text-muted">Approval → disbursement → approved expenses + returned balance = disbursed amount.</p></div><WalletCards className="h-5 w-5 text-muted"/></div>
   <div className="mt-3 divide-y">{imprests.map(row=>{
    const spent=approvedExpenseTotal(row.id);const remaining=Number(row.disbursed_amount||0)-spent;
    return <div key={row.id} className="py-4 first:pt-1">
     <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold">{row.purpose}</h3><p className="mt-1 text-xs text-muted">{row.category.replaceAll('_',' ')} · Requested {dateLabel(row.required_by)} · Ref {row.id.slice(0,8).toUpperCase()}</p></div>{status(row.status.replaceAll('_',' '),row.status==='rejected'?'rose':row.status==='reconciled'?'emerald':row.status==='pending'?'amber':'gray')}</div>
     <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4"><p><b>Requested:</b> {money(row.requested_amount)}</p><p><b>Approved:</b> {money(row.approved_amount)}</p><p><b>Disbursed:</b> {money(row.disbursed_amount)}</p><p><b>Approved expenses:</b> {money(spent)}</p></div>
     {row.review_note&&<p className="mt-2 text-xs text-muted"><b>Finance review:</b> {row.review_note}</p>}
     {row.status==='disbursed'&&<div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-sm"><b>Balance to account for:</b> {money(remaining)} · <b>Returned so far:</b> {money(row.returned_amount)}</p><div className="mt-2 flex flex-wrap items-end gap-2"><label className="text-xs font-semibold">Returned amount (₦)<input type="number" min="0" step="0.01" className="mt-1 block w-44 rounded-lg border p-2 text-sm" value={returnedAmounts[row.id]??String(row.returned_amount||0)} onChange={e=>setReturnedAmounts(x=>({...x,[row.id]:e.target.value}))}/></label><Button size="sm" onClick={()=>void reconcile(row)}>Reconcile</Button></div></div>}
     {canManage&&<div className="mt-3 flex flex-wrap items-center gap-2">{row.status==='pending'&&<><Button size="sm" onClick={()=>void reviewRequest(row,'approve')}>Approve full request</Button><Button size="sm" variant="danger" onClick={()=>void reviewRequest(row,'reject')}>Reject</Button></>}{row.status==='approved'&&<Button size="sm" onClick={()=>void disburse(row)}>Record disbursement</Button>}{row.status==='pending'&&<input className="min-w-0 flex-1 rounded-lg border p-2 text-xs" placeholder="Optional review note" value={reviewNotes[row.id]||''} onChange={e=>setReviewNotes(x=>({...x,[row.id]:e.target.value}))}/>}</div>}
    </div>;
   })}{!imprests.length&&<p className="py-8 text-center text-sm text-muted">{loading?'Loading imprest requests…':'No imprest requests recorded for this session.'}</p>}</div>
  </Card>

  <Card>
   <h2 className="font-bold">Expense register & review</h2>
   <div className="mt-3 divide-y">{expenses.map(row=><div key={row.id} className="py-4 first:pt-1">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold">{row.description}</h3><p className="mt-1 text-xs text-muted">{row.category.replaceAll('_',' ')} · {dateLabel(row.expense_date)}{row.payee?' · '+row.payee:''}</p></div><div className="text-right"><p className="font-semibold tabular-nums">{money(row.amount)}</p>{status(row.status,row.status==='approved'?'emerald':row.status==='rejected'?'rose':'amber')}</div></div>
    <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted"><span>{row.imprest?.purpose?'Imprest: '+row.imprest.purpose:'Direct expense'}</span>{row.receipt_reference&&<span>Receipt / voucher: {row.receipt_reference}</span>}</div>
    {row.review_note&&<p className="mt-2 text-xs text-muted"><b>Review note:</b> {row.review_note}</p>}
    {canManage&&row.status==='submitted'&&<div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={()=>void reviewExpense(row,'approve')}>Approve expense</Button><Button size="sm" variant="danger" onClick={()=>void reviewExpense(row,'reject')}>Reject</Button><input className="min-w-0 flex-1 rounded-lg border p-2 text-xs" placeholder="Optional review note" value={reviewNotes[row.id]||''} onChange={e=>setReviewNotes(x=>({...x,[row.id]:e.target.value}))}/></div>}
   </div>)}
   {!expenses.length&&<p className="py-8 text-center text-sm text-muted">{loading?'Loading expenses…':'No expenses recorded for this session.'}</p>}</div>
  </Card>
  <p className="text-xs text-muted">This register records requests, disbursements, expense approvals and reconciliation. It does not initiate bank transfers or replace the school’s external accounting records.</p>
 </ModulePage>;
}

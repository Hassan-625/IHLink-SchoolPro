import {useCallback,useEffect,useMemo,useState} from 'react';
import {Banknote,ClipboardList,RefreshCw,WalletCards,FileSpreadsheet,Settings2,Plus,Trash2} from 'lucide-react';
import ExcelJS from 'exceljs';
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
type ExpenseRow={id:string;imprest_id:string|null;category:string;description:string;payee:string|null;expense_date:string;amount:number;receipt_reference:string|null;status:string;submitted_by:string;review_note:string|null;custom_fields?:Record<string,unknown>;imprest?:{id:string;purpose:string;status:string}|null};
type VoucherItem={description:string;quantity:string;unitPrice:string};
type FinanceField={key:string;label:string;type:'text'|'number'|'date'|'textarea'|'checkbox';required:boolean};
type FormConfig={form_kind:'imprest'|'expense';title:string;instructions:string|null;fields:FinanceField[]};
const financeAccessOptions=[['view_finance','View finance records'],['submit_imprest','Submit imprest requests'],['approve_imprest','Approve/reject imprest'],['disburse_imprest','Record disbursement'],['submit_expense','Submit expenses'],['review_expense','Review expenses'],['reconcile_imprest','Reconcile imprest'],['configure_forms','Configure forms'],['export_reports','Export Excel reports'] ] as const;
const categories=[['stationery','Stationery'],['maintenance','Repairs & Maintenance'],['utilities','Utilities'],['transport','Transport'],['events','Events'],['welfare','Staff / Student Welfare'],['equipment','Equipment'],['other','Other']];
const dateLabel=(value:string)=>value?new Date(value+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'—';
const money=(value:number|null|undefined)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(value||0));
const roleKey=(value:string)=>value.trim().toLowerCase().replaceAll(' ','_');

export function SchoolProImprestExpenses(){
 const {user,profile}=useAuth();
 const ctx=useSchoolProContext();
 const {session}=useSchoolSession();
 const role=roleKey(ctx.role);
 const canManageAccess=profile?.role==='super_admin'||['proprietor','administrator','super_administrator','super_admin'].includes(role);
 const [imprests,setImprests]=useState<ImprestRow[]>([]);
 const [expenses,setExpenses]=useState<ExpenseRow[]>([]);
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [requestCategory,setRequestCategory]=useState('stationery');
 const [requestPurpose,setRequestPurpose]=useState('');
 const [requestAmount,setRequestAmount]=useState('');
 const [imprestItems,setImprestItems]=useState<VoucherItem[]>([{description:'',quantity:'1',unitPrice:''}]);
 const [requiredBy,setRequiredBy]=useState(new Date().toISOString().slice(0,10));
 const [expenseImprest,setExpenseImprest]=useState('');
 const [expenseCategory,setExpenseCategory]=useState('other');
 const [expenseDescription,setExpenseDescription]=useState('');
 const [expensePayee,setExpensePayee]=useState('');
 const [expenseDate,setExpenseDate]=useState(new Date().toISOString().slice(0,10));
 const [expenseAmount,setExpenseAmount]=useState('');
 const [expenseItems,setExpenseItems]=useState<VoucherItem[]>([{description:'',quantity:'1',unitPrice:''}]);
 const [receiptReference,setReceiptReference]=useState('');
 const [returnedAmounts,setReturnedAmounts]=useState<Record<string,string>>({});
 const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
 const [configs,setConfigs]=useState<Record<string,FormConfig>>({});
 const [customValues,setCustomValues]=useState<Record<string,string|boolean>>({});
 const [draftField,setDraftField]=useState({kind:'imprest' as 'imprest'|'expense',label:'',type:'text' as FinanceField['type'],required:false});
 const [formInstructions,setFormInstructions]=useState<Record<string,string>>({});
 const [exporting,setExporting]=useState(false);
 const [financeMembers,setFinanceMembers]=useState<any[]>([]);
 const [financeGrants,setFinanceGrants]=useState<Record<string,boolean>>({});
 const [accessMember,setAccessMember]=useState('');
 const [accessBusy,setAccessBusy]=useState(false);
 const [myFinancePermissions,setMyFinancePermissions]=useState<string[]>([]);
 const canDefaultFinance=profile?.role==='super_admin'||['proprietor','administrator','accountant','bursar','super_administrator','super_admin'].includes(role);
 const canManage=canDefaultFinance||myFinancePermissions.some(p=>financeAccessOptions.some(([key])=>key===p));
 const canConfigureForms=canManageAccess||myFinancePermissions.includes('configure_forms');
 const canExport=canDefaultFinance||myFinancePermissions.includes('export_reports');

 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!session){setImprests([]);setExpenses([]);setLoading(false);return;}
  setLoading(true);setError('');
  const [requestResult,expenseResult,configResult,membersResult,grantsResult,myGrantsResult]=await Promise.all([
   fetchSchoolRows(supabase.from('schoolpro_imprest_requests').select('*').eq('school_id',ctx.schoolId).eq('session',session).order('created_at',{ascending:false})),
   fetchSchoolRows(supabase.from('schoolpro_expense_entries').select('*,imprest:schoolpro_imprest_requests(id,purpose,status)').eq('school_id',ctx.schoolId).eq('session',session).order('expense_date',{ascending:false})),
   supabase.from('schoolpro_finance_form_configs').select('*').eq('school_id',ctx.schoolId),
   canManageAccess?supabase.from('schoolpro_members').select('id,user_id,role,profiles:user_id(first_name,last_name,email)').eq('school_id',ctx.schoolId):Promise.resolve({data:[],error:null} as any),
   canManageAccess?supabase.from('schoolpro_finance_user_permissions').select('user_id,permission,allowed').eq('school_id',ctx.schoolId):Promise.resolve({data:[],error:null} as any),
   user?.id?supabase.from('schoolpro_finance_user_permissions').select('permission,allowed').eq('school_id',ctx.schoolId).eq('user_id',user.id):Promise.resolve({data:[],error:null} as any)
  ]);
  const issue=requestResult.error||expenseResult.error||configResult.error||membersResult.error||grantsResult.error||myGrantsResult.error;
  if(issue){setError(customerMessage(issue.message));setImprests([]);setExpenses([]);setLoading(false);return;}
  setImprests((requestResult.data||[]) as ImprestRow[]);
  setExpenses((expenseResult.data||[]) as ExpenseRow[]);
  setConfigs(Object.fromEntries((configResult.data||[]).map((row:any)=>[row.form_kind,{form_kind:row.form_kind,title:row.title,instructions:row.instructions,fields:Array.isArray(row.fields)?row.fields:[]}])));
  setFinanceMembers((membersResult.data||[]) as any[]);setFinanceGrants(Object.fromEntries((grantsResult.data||[]).map((g:any)=>[`${g.user_id}:${g.permission}`,g.allowed])));setMyFinancePermissions((myGrantsResult.data||[]).filter((g:any)=>g.allowed).map((g:any)=>g.permission));
  setLoading(false);
 },[ctx.schoolId,session,user?.id,canManageAccess]);

 useEffect(()=>{void load();},[load]);

 const disbursedRequests=useMemo(()=>imprests.filter(row=>row.status==='disbursed'&&(row.requested_by===user?.id||canManage)),[imprests,user?.id,canManage]);
 const approvedExpenseTotal=(id:string)=>expenses.filter(row=>row.imprest_id===id&&row.status==='approved').reduce((sum,row)=>sum+Number(row.amount),0);

 function itemTotal(items:VoucherItem[]){return items.reduce((sum,item)=>sum+(Number(item.quantity)>0&&Number(item.unitPrice)>=0?Number(item.quantity)*Number(item.unitPrice):0),0);}
 function validItems(items:VoucherItem[]){return items.length>0&&items.every(item=>item.description.trim().length>0&&item.quantity.trim()!==''&&Number.isFinite(Number(item.quantity))&&Number(item.quantity)>0&&item.unitPrice.trim()!==''&&Number.isFinite(Number(item.unitPrice))&&Number(item.unitPrice)>=0)&&itemTotal(items)>0;}
 function clearRequest(){setRequestCategory('stationery');setRequestPurpose('');setRequestAmount('');setImprestItems([{description:'',quantity:'1',unitPrice:''}]);setRequiredBy(new Date().toISOString().slice(0,10));}
 function clearExpense(){setExpenseImprest('');setExpenseCategory('other');setExpenseDescription('');setExpensePayee('');setExpenseDate(new Date().toISOString().slice(0,10));setExpenseAmount('');setExpenseItems([{description:'',quantity:'1',unitPrice:''}]);setReceiptReference('');}

 async function saveFormConfig(kind:'imprest'|'expense'){
  if(!supabase||!ctx.schoolId||!user||!canConfigureForms)return;
  const current=configs[kind]||{form_kind:kind,title:kind==='imprest'?'Imprest Request':'Expense Entry',instructions:'',fields:[]};
  const result=await supabase.from('schoolpro_finance_form_configs').upsert({school_id:ctx.schoolId,form_kind:kind,title:current.title.trim()|| (kind==='imprest'?'Imprest Request':'Expense Entry'),instructions:formInstructions[kind]??current.instructions,fields:current.fields,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:'school_id,form_kind'});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(`${kind==='imprest'?'Imprest':'Expense'} form configuration saved.`);await load();
 }
 function addCustomField(){
  const label=draftField.label.trim();if(!label)return;
  const kind=draftField.kind;const key=label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
  const current=configs[kind]||{form_kind:kind,title:kind==='imprest'?'Imprest Request':'Expense Entry',instructions:'',fields:[]};
  if(current.fields.length>=30||current.fields.some(f=>f.key===key)){setError('Maximum 30 fields; field names must be unique.');return;}
  setConfigs(x=>({...x,[kind]:{...current,fields:[...current.fields,{key,label,type:draftField.type,required:draftField.required}]}}));setDraftField(x=>({...x,label:''}));
 }
 async function updateFinanceAccess(permission:string,allowed:boolean){
  if(!supabase||!ctx.schoolId||!accessMember||!canManageAccess)return;setAccessBusy(true);setError('');
  const {error:grantError}=await supabase.rpc('schoolpro_set_finance_user_permission',{p_school:ctx.schoolId,p_user:accessMember,p_permission:permission,p_allowed:allowed});
  setAccessBusy(false);if(grantError){setError(customerMessage(grantError.message));return;}
  setFinanceGrants(x=>({...x,[`${accessMember}:${permission}`]:allowed}));setNotice('Personnel finance permission updated.');
 }
 async function exportWorkbook(){
  if(!canExport)return;setExporting(true);setError('');
  try{
   const workbook=new ExcelJS.Workbook();workbook.creator='SchoolPro';workbook.created=new Date();
   const addSheet=(name:string,rows:Record<string,unknown>[])=>{const sheet=workbook.addWorksheet(name);sheet.columns=rows.length?Object.keys(rows[0]).map(key=>({header:key.replaceAll('_',' ').toUpperCase(),key,width:Math.min(34,Math.max(14,key.length+5))})): [{header:'No records',key:'empty',width:24}];if(rows.length)sheet.addRows(rows);sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter=rows.length?{from:'A1',to:{row:1,column:sheet.columns.length}}:undefined;};
   const addVoucherSheet=(name:string,kind:'IMPREST REQUEST'|'EXPENSE VOUCHER',ref:string,date:string,description:string,amount:number,statusText:string,items:any[],meta:Array<[string,string]>)=>{
    const sheet=workbook.addWorksheet(name.slice(0,31));sheet.columns=[{width:7},{width:38},{width:14},{width:20},{width:20}];
    sheet.mergeCells('A1:E1');sheet.getCell('A1').value=String(ctx.schoolName||'SCHOOL').toUpperCase();sheet.getCell('A1').font={bold:true,size:16};sheet.getCell('A1').alignment={horizontal:'center'};
    sheet.mergeCells('A2:E2');sheet.getCell('A2').value=kind;sheet.getCell('A2').font={bold:true,size:13};sheet.getCell('A2').alignment={horizontal:'center'};
    sheet.addRow([]);sheet.addRow(['Voucher reference',ref,'Date',dateLabel(date),'']);sheet.addRow(['Session',session,'Status',statusText,'']);sheet.addRow(['Purpose / Description',description,'','','']);sheet.mergeCells('B6:E6');sheet.getRow(6).height=32;sheet.getCell('B6').alignment={wrapText:true,vertical:'top'};
    let row=7;for(const [label,value] of meta){sheet.getCell(row,1).value=label;sheet.mergeCells(row,2,row,5);sheet.getCell(row,2).value=value;row++;}
    row++;sheet.getCell(row,1).value='S/N';sheet.getCell(row,2).value='ITEM DESCRIPTION';sheet.getCell(row,3).value='QUANTITY';sheet.getCell(row,4).value='UNIT PRICE (NGN)';sheet.getCell(row,5).value='LINE TOTAL (NGN)';
    const head=sheet.getRow(row);head.font={bold:true};head.alignment={horizontal:'center',vertical:'middle',wrapText:true};head.height=30;for(let c=1;c<=5;c++)head.getCell(c).border={top:{style:'thin'},bottom:{style:'thin'},left:{style:'thin'},right:{style:'thin'}};
    row++;const safeItems=Array.isArray(items)?items:[];for(let i=0;i<Math.max(safeItems.length,5);i++){const item=safeItems[i];sheet.getRow(row).values=[i+1,item?.description||'',item?.quantity??'',item?.unit_price??'',item?.line_total??''];for(let c=1;c<=5;c++)sheet.getCell(row,c).border={top:{style:'thin'},bottom:{style:'thin'},left:{style:'thin'},right:{style:'thin'}};row++;}
    sheet.mergeCells(row,1,row,4);sheet.getCell(row,1).value='TOTAL';sheet.getCell(row,1).font={bold:true};sheet.getCell(row,5).value=amount;sheet.getCell(row,5).numFmt='₦#,##0.00';sheet.getRow(row).font={bold:true};row+=2;
    for(const label of ['Prepared by / Signature','Checked by / Signature','Approved by / Signature','Received by / Signature']){sheet.mergeCells(row,1,row,2);sheet.getCell(row,1).value=label;sheet.mergeCells(row,3,row,4);sheet.getCell(row,3).value='Name / Signature';sheet.getCell(row,5).value='Date';sheet.getRow(row).height=30;row++;}
    sheet.getColumn(4).numFmt='₦#,##0.00';sheet.getColumn(5).numFmt='₦#,##0.00';sheet.getColumn(3).numFmt='0.##';sheet.pageSetup={paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:1,printArea:`A1:E${row}`};sheet.pageSetup.margins={left:0.25,right:0.25,top:0.4,bottom:0.4,header:0.2,footer:0.2};sheet.views=[{state:'normal'}];
   };
   addSheet('Imprest Requests',imprests.map(r=>({reference:r.id,session:r.session,category:r.category,purpose:r.purpose,requested_amount:r.requested_amount,itemised_items:JSON.stringify(((r as any).custom_fields as any)?.line_items||[]),required_by:r.required_by,status:r.status,approved_amount:r.approved_amount,disbursed_amount:r.disbursed_amount,returned_amount:r.returned_amount,requested_by:r.requested_by,created_at:r.created_at,custom_fields:JSON.stringify((r as any).custom_fields||{})})));
   addSheet('Disbursements',imprests.filter(r=>r.disbursed_amount!==null).map(r=>({imprest_reference:r.id,session:r.session,purpose:r.purpose,approved_amount:r.approved_amount,disbursed_amount:r.disbursed_amount,disbursed_by:(r as any).disbursed_by,disbursed_at:(r as any).disbursed_at,status:r.status})));
   addSheet('Expenses',expenses.map(r=>({reference:r.id,session,imprest_reference:r.imprest_id,category:r.category,description:r.description,payee:r.payee,expense_date:r.expense_date,amount:r.amount,itemised_items:JSON.stringify((r.custom_fields as any)?.line_items||[]),receipt_reference:r.receipt_reference,status:r.status,submitted_by:r.submitted_by,review_note:r.review_note,custom_fields:JSON.stringify(r.custom_fields||{})})));
   addSheet('Reconciliation',imprests.filter(r=>r.status==='reconciled').map(r=>({imprest_reference:r.id,session:r.session,purpose:r.purpose,disbursed_amount:r.disbursed_amount,approved_expenses:approvedExpenseTotal(r.id),returned_amount:r.returned_amount,reconciliation_note:r.reconciliation_note,reconciled_by:(r as any).reconciled_by,reconciled_at:(r as any).reconciled_at,status:r.status})));
   addSheet('Summary',[{school:ctx.schoolName,session,imprest_count:imprests.length,requested_total:imprests.reduce((s,r)=>s+Number(r.requested_amount||0),0),approved_total:imprests.reduce((s,r)=>s+Number(r.approved_amount||0),0),disbursed_total:imprests.reduce((s,r)=>s+Number(r.disbursed_amount||0),0),returned_total:imprests.reduce((s,r)=>s+Number(r.returned_amount||0),0),expense_count:expenses.length,approved_expenses:expenses.filter(r=>r.status==='approved').reduce((s,r)=>s+Number(r.amount||0),0)}]);
   imprests.forEach((r,index)=>addVoucherSheet(`Imprest-${index+1}`,'IMPREST REQUEST',r.id.slice(0,8).toUpperCase(),r.created_at?.slice(0,10)||r.required_by,r.purpose,Number(r.requested_amount||0),r.status,((r as any).custom_fields as any)?.line_items||[],[['Category',r.category],['Required by',dateLabel(r.required_by)],['Requested by',r.requested_by]]));
   expenses.forEach((r,index)=>addVoucherSheet(`Expense-${index+1}`,'EXPENSE VOUCHER',r.id.slice(0,8).toUpperCase(),r.expense_date,r.description,Number(r.amount||0),r.status,(r.custom_fields as any)?.line_items||[],[['Category',r.category],['Payee / Supplier',r.payee||'—'],['Receipt / Voucher reference',r.receipt_reference||'—'],['Submitted by',r.submitted_by]]));
   const buffer=await workbook.xlsx.writeBuffer();const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${(ctx.schoolName||'School').replace(/[^a-z0-9]+/gi,'-')}-finance-${session}.xlsx`;a.click();URL.revokeObjectURL(url);setNotice('Excel workbook exported.');
  }catch(e){setError(customerMessage(e instanceof Error?e.message:'Could not create Excel workbook.'));}finally{setExporting(false);}
 }
 async function submitRequest(){
  if(!supabase||!user||!ctx.schoolId||!session||!(canDefaultFinance||myFinancePermissions.includes('submit_imprest')))return;
  const fields=configs.imprest?.fields||[];if(fields.some(f=>f.required&&(f.type==='checkbox'?!Boolean(customValues['imprest:'+f.key]):!String(customValues['imprest:'+f.key]??'').trim()))){setError('Complete all required custom imprest fields.');return;}
  const extra=Object.fromEntries(fields.map(f=>[f.key,customValues['imprest:'+f.key]??'']));
  const amount=itemTotal(imprestItems);
  if(requestPurpose.trim().length<3||!validItems(imprestItems)||!requiredBy){setError('Enter a purpose, a valid requested amount and the required date.');return;}
  setSaving(true);setError('');setNotice('');
  const result=await supabase.from('schoolpro_imprest_requests').insert({school_id:ctx.schoolId,session,category:requestCategory,purpose:requestPurpose.trim(),requested_amount:amount,required_by:requiredBy,requested_by:user.id,status:'pending',custom_fields:{...extra,line_items:imprestItems.map(item=>({description:item.description.trim(),quantity:Number(item.quantity),unit_price:Number(item.unitPrice),line_total:Number(item.quantity)*Number(item.unitPrice)}))}});
  setSaving(false);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest request submitted for finance review.');clearRequest();await load();
 }

 async function submitExpense(){
  if(!supabase||!user||!ctx.schoolId||!session||!(canDefaultFinance||myFinancePermissions.includes('submit_expense')))return;
  const fields=configs.expense?.fields||[];if(fields.some(f=>f.required&&(f.type==='checkbox'?!Boolean(customValues['expense:'+f.key]):!String(customValues['expense:'+f.key]??'').trim()))){setError('Complete all required custom expense fields.');return;}
  const extra=Object.fromEntries(fields.map(f=>[f.key,customValues['expense:'+f.key]??'']));
  const amount=itemTotal(expenseItems);
  const itemDescription=expenseItems.map(item=>item.description.trim()).filter(Boolean).join('; ');
  if(!validItems(expenseItems)||!expenseDate){setError('Enter an expense description, valid amount and expense date.');return;}
  setSaving(true);setError('');setNotice('');
  const result=await supabase.from('schoolpro_expense_entries').insert({school_id:ctx.schoolId,session,imprest_id:expenseImprest||null,category:expenseCategory,description:itemDescription.slice(0,1500),payee:expensePayee.trim()||null,expense_date:expenseDate,amount,receipt_reference:receiptReference.trim()||null,submitted_by:user.id,status:'submitted',custom_fields:{...extra,line_items:expenseItems.map(item=>({description:item.description.trim(),quantity:Number(item.quantity),unit_price:Number(item.unitPrice),line_total:Number(item.quantity)*Number(item.unitPrice)}))}});
  setSaving(false);
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Expense submitted for finance review.');clearExpense();await load();
 }

 async function reviewRequest(row:ImprestRow,decision:'approve'|'reject'){
  if(!supabase||!(canDefaultFinance||myFinancePermissions.includes('approve_imprest')))return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_review_imprest_request',{p_request:row.id,p_decision:decision,p_approved_amount:decision==='approve'?Number(row.requested_amount):null,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(decision==='approve'?'Imprest request approved.':'Imprest request rejected.');await load();
 }

 async function disburse(row:ImprestRow){
  if(!supabase||!(canDefaultFinance||myFinancePermissions.includes('disburse_imprest'))||!row.approved_amount)return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_disburse_imprest',{p_request:row.id,p_disbursed_amount:Number(row.approved_amount)});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest disbursement recorded.');await load();
 }

 async function reconcile(row:ImprestRow){
  if(!supabase||!(canDefaultFinance||myFinancePermissions.includes('reconcile_imprest')))return;
  const returned=Number(returnedAmounts[row.id]||0);
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_reconcile_imprest',{p_request:row.id,p_returned_amount:returned,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice('Imprest successfully reconciled.');await load();
 }

 async function reviewExpense(row:ExpenseRow,decision:'approve'|'reject'){
  if(!supabase||!(canDefaultFinance||myFinancePermissions.includes('review_expense')))return;
  setError('');setNotice('');
  const result=await supabase.rpc('schoolpro_review_expense_entry',{p_expense:row.id,p_decision:decision,p_note:reviewNotes[row.id]||null});
  if(result.error){setError(customerMessage(result.error.message));return;}
  setNotice(decision==='approve'?'Expense approved.':'Expense rejected.');await load();
 }

 const name=profile?[profile.first_name,profile.last_name].filter(Boolean).join(' ')||profile.email:ctx.schoolName;
 return <ModulePage product="schoolpro" sections={schoolSections} title="Imprest & Expenses" description="School-configurable imprest and expense forms, controlled review and reconciliation, with Excel registers." userName={name} userRole={ctx.role} metrics={[{label:'Imprest requests',value:String(imprests.length)},{label:'Awaiting review',value:String(imprests.filter(x=>x.status==='pending').length)},{label:'Expenses submitted',value:String(expenses.filter(x=>x.status==='submitted').length)},{label:'Approved expenses',value:money(expenses.filter(x=>x.status==='approved').reduce((sum,x)=>sum+Number(x.amount),0))}]}>
  {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
  <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={loading} onClick={()=>void load()} leftIcon={<RefreshCw className="h-4 w-4"/>}>Refresh</Button></div>

  {canExport&&<div className="flex flex-wrap justify-end gap-2"><Button size="sm" variant="secondary" disabled={!canExport||exporting||loading} onClick={()=>void exportWorkbook()} leftIcon={<FileSpreadsheet className="h-4 w-4"/>}>{exporting?'Preparing Excel…':'Download Excel workbook'}</Button></div>}
  {canConfigureForms&&<Card><h2 className="flex items-center gap-2 font-bold"><Settings2 className="h-5 w-5"/>Configure school forms</h2><p className="mt-1 text-xs text-muted">Add school-specific fields to imprest and expense submissions. Core financial fields and approval controls remain protected.</p><div className="mt-4 grid gap-4 lg:grid-cols-2">{(['imprest','expense'] as const).map(kind=>{const config=configs[kind]||{form_kind:kind,title:kind==='imprest'?'Imprest Request':'Expense Entry',instructions:'',fields:[]};return <section key={kind} className="rounded-xl border p-3"><h3 className="font-semibold">{kind==='imprest'?'Imprest request form':'Expense entry form'}</h3><label className="mt-2 block text-sm">Form title<input className="mt-1 w-full rounded-lg border p-2" value={config.title} onChange={e=>setConfigs(x=>({...x,[kind]:{...config,title:e.target.value}}))}/></label><label className="mt-3 block text-sm">Form instructions<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} value={formInstructions[kind]??config.instructions??''} onChange={e=>setFormInstructions(x=>({...x,[kind]:e.target.value}))}/></label><div className="mt-3 space-y-2">{config.fields.map(field=><div key={field.key} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-sm"><span>{field.label} · {field.type}{field.required?' · required':''}</span><Button size="sm" variant="danger" onClick={()=>setConfigs(x=>({...x,[kind]:{...config,fields:config.fields.filter(f=>f.key!==field.key)}}))}><Trash2 className="h-4 w-4"/></Button></div>)}</div><div className="mt-3 grid gap-2 sm:grid-cols-2"><input className="rounded-lg border p-2 text-sm" placeholder="New field label" value={draftField.kind===kind?draftField.label:''} onChange={e=>setDraftField(x=>({...x,kind,label:e.target.value}))}/><select className="rounded-lg border p-2 text-sm" value={draftField.kind===kind?draftField.type:'text'} onChange={e=>setDraftField(x=>({...x,kind,type:e.target.value as FinanceField['type']}))}><option value="text">Short text</option><option value="number">Number</option><option value="date">Date</option><option value="textarea">Long text</option><option value="checkbox">Yes / No</option></select></div><label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={draftField.kind===kind?draftField.required:false} onChange={e=>setDraftField(x=>({...x,kind,required:e.target.checked}))}/>Required field</label><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={addCustomField} leftIcon={<Plus className="h-4 w-4"/>}>Add field</Button><Button size="sm" onClick={()=>void saveFormConfig(kind)}>Save {kind} form</Button></div></section>})}</div></Card>}

  {canManageAccess&&<Card><h2 className="font-bold">Personnel finance access</h2><p className="mt-1 text-xs text-muted">Assign finance responsibilities to individual members of this school. Permissions are checked by database policies and finance approval functions.</p><select className="mt-3 w-full rounded-lg border p-3" value={accessMember} onChange={e=>setAccessMember(e.target.value)}><option value="">Select school personnel</option>{financeMembers.map(m=><option key={m.id} value={m.user_id}>{[m.profiles?.first_name,m.profiles?.last_name].filter(Boolean).join(' ')||m.profiles?.email||m.user_id} · {m.role}</option>)}</select>{accessMember&&<div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{financeAccessOptions.map(([permission,label])=><label key={permission} className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" disabled={accessBusy} checked={financeGrants[`${accessMember}:${permission}`]===true} onChange={e=>void updateFinanceAccess(permission,e.target.checked)}/><span>{label}</span></label>)}</div>}</Card>}
  {canManage&&<div className="grid gap-4 xl:grid-cols-2">
   <Card>
    <h2 className="flex items-center gap-2 font-bold"><Banknote className="h-5 w-5"/>New imprest request</h2>
    <p className="mt-1 text-xs text-muted">Request funds for a defined school purpose. Requests must be approved before disbursement.</p>
    <div className="mt-4 grid gap-3">
     <label className="text-sm font-semibold">Expense category<select className="mt-1 w-full rounded-lg border p-2.5" value={requestCategory} onChange={e=>setRequestCategory(e.target.value)}>{categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     {(configs.imprest?.instructions)&&<p className="text-sm text-muted">{configs.imprest.instructions}</p>}
     <label className="text-sm font-semibold">Purpose<textarea className="mt-1 w-full rounded-lg border p-2.5" rows={3} value={requestPurpose} onChange={e=>setRequestPurpose(e.target.value)} maxLength={1500} placeholder="Explain what the funds will be used for."/></label>
     <section className="rounded-xl border p-3"><div className="flex items-center justify-between"><h3 className="text-sm font-bold">Requested items</h3><Button size="sm" variant="secondary" onClick={()=>setImprestItems(x=>[...x,{description:"",quantity:"1",unitPrice:""}])}><Plus className="h-4 w-4"/> Add item</Button></div><div className="mt-2 space-y-2">{imprestItems.map((item,index)=><div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_8rem_auto]"><input aria-label="Item description" className="rounded-lg border p-2 text-sm" placeholder="Item / purpose" value={item.description} onChange={e=>setImprestItems(x=>x.map((v,i)=>i===index?{...v,description:e.target.value}:v))}/><input aria-label="Quantity" type="number" min="0.01" step="any" className="rounded-lg border p-2 text-sm" placeholder="Qty" value={item.quantity} onChange={e=>setImprestItems(x=>x.map((v,i)=>i===index?{...v,quantity:e.target.value}:v))}/><input aria-label="Unit price" type="number" min="0" step="0.01" className="rounded-lg border p-2 text-sm" placeholder="Unit price ₦" value={item.unitPrice} onChange={e=>setImprestItems(x=>x.map((v,i)=>i===index?{...v,unitPrice:e.target.value}:v))}/><Button size="sm" variant="danger" disabled={imprestItems.length===1} onClick={()=>setImprestItems(x=>x.filter((_,i)=>i!==index))}><Trash2 className="h-4 w-4"/></Button></div>)}</div><p className="mt-3 text-right text-sm font-bold">Total requested: {money(itemTotal(imprestItems))}</p></section><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Required by<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={requiredBy} onChange={e=>setRequiredBy(e.target.value)}/></label><div className="text-sm font-semibold">Amount requested<input readOnly className="mt-1 w-full rounded-lg border bg-slate-50 p-2.5" value={itemTotal(imprestItems).toFixed(2)}/></div></div>
     {(configs.imprest?.fields||[]).map(field=><label key={field.key} className="text-sm font-semibold">{field.label}{field.required?' *':''}{field.type==='textarea'?<textarea required={field.required} rows={2} className="mt-1 w-full rounded-lg border p-2.5" value={String(customValues['imprest:'+field.key]??'')} onChange={e=>setCustomValues(x=>({...x,['imprest:'+field.key]:e.target.value}))}/>:field.type==='checkbox'?<input type="checkbox" className="ml-2" checked={Boolean(customValues['imprest:'+field.key])} onChange={e=>setCustomValues(x=>({...x,['imprest:'+field.key]:e.target.checked}))}/>:<input required={field.required} type={field.type} className="mt-1 w-full rounded-lg border p-2.5" value={String(customValues['imprest:'+field.key]??'')} onChange={e=>setCustomValues(x=>({...x,['imprest:'+field.key]:e.target.value}))}/>}</label>)}
     <Button disabled={saving||!(canDefaultFinance||myFinancePermissions.includes('submit_imprest'))} onClick={()=>void submitRequest()}>Submit imprest request</Button>
    </div>
   </Card>
   <Card>
    <h2 className="flex items-center gap-2 font-bold"><ClipboardList className="h-5 w-5"/>Record an expense</h2>
    <p className="mt-1 text-xs text-muted">Record a direct school expense or an expense paid from an already disbursed imprest.</p>
    <div className="mt-4 grid gap-3">
     <label className="text-sm font-semibold">Link to disbursed imprest (optional)<select className="mt-1 w-full rounded-lg border p-2.5" value={expenseImprest} onChange={e=>setExpenseImprest(e.target.value)}><option value="">Direct school expense</option>{disbursedRequests.map(row=><option key={row.id} value={row.id}>{row.purpose.slice(0,70)} · {money(row.disbursed_amount)}</option>)}</select></label>
     <label className="text-sm font-semibold">Expense category<select className="mt-1 w-full rounded-lg border p-2.5" value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}>{categories.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <section className="rounded-xl border p-3"><div className="flex items-center justify-between"><h3 className="text-sm font-bold">Itemised expenditure</h3><Button size="sm" variant="secondary" onClick={()=>setExpenseItems(x=>[...x,{description:"",quantity:"1",unitPrice:""}])}><Plus className="h-4 w-4"/> Add item</Button></div><div className="mt-2 space-y-2">{expenseItems.map((item,index)=><div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_8rem_auto]"><input aria-label="Item description" className="rounded-lg border p-2 text-sm" placeholder="Item description" value={item.description} onChange={e=>setExpenseItems(x=>x.map((v,i)=>i===index?{...v,description:e.target.value}:v))}/><input aria-label="Quantity" type="number" min="0.01" step="any" className="rounded-lg border p-2 text-sm" placeholder="Qty" value={item.quantity} onChange={e=>setExpenseItems(x=>x.map((v,i)=>i===index?{...v,quantity:e.target.value}:v))}/><input aria-label="Unit price" type="number" min="0" step="0.01" className="rounded-lg border p-2 text-sm" placeholder="Unit price ₦" value={item.unitPrice} onChange={e=>setExpenseItems(x=>x.map((v,i)=>i===index?{...v,unitPrice:e.target.value}:v))}/><Button size="sm" variant="danger" disabled={expenseItems.length===1} onClick={()=>setExpenseItems(x=>x.filter((_,i)=>i!==index))}><Trash2 className="h-4 w-4"/></Button></div>)}</div><p className="mt-3 text-right text-sm font-bold">Total expenditure: {money(itemTotal(expenseItems))}</p></section><div className="grid gap-3 sm:grid-cols-2"><div className="text-sm font-semibold">Total amount<input readOnly className="mt-1 w-full rounded-lg border bg-slate-50 p-2.5" value={itemTotal(expenseItems).toFixed(2)}/></div><label className="text-sm font-semibold">Expense date<input type="date" className="mt-1 w-full rounded-lg border p-2.5" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label></div>
     <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Payee / supplier<input className="mt-1 w-full rounded-lg border p-2.5" value={expensePayee} onChange={e=>setExpensePayee(e.target.value)} maxLength={160} placeholder="Optional"/></label><label className="text-sm font-semibold">Receipt / voucher reference<input className="mt-1 w-full rounded-lg border p-2.5" value={receiptReference} onChange={e=>setReceiptReference(e.target.value)} maxLength={120} placeholder="Optional reference number"/></label></div>
     {(configs.expense?.fields||[]).map(field=><label key={field.key} className="text-sm font-semibold">{field.label}{field.required?' *':''}{field.type==='textarea'?<textarea required={field.required} rows={2} className="mt-1 w-full rounded-lg border p-2.5" value={String(customValues['expense:'+field.key]??'')} onChange={e=>setCustomValues(x=>({...x,['expense:'+field.key]:e.target.value}))}/>:field.type==='checkbox'?<input type="checkbox" className="ml-2" checked={Boolean(customValues['expense:'+field.key])} onChange={e=>setCustomValues(x=>({...x,['expense:'+field.key]:e.target.checked}))}/>:<input required={field.required} type={field.type} className="mt-1 w-full rounded-lg border p-2.5" value={String(customValues['expense:'+field.key]??'')} onChange={e=>setCustomValues(x=>({...x,['expense:'+field.key]:e.target.value}))}/>}</label>)}
     <Button disabled={saving||!(canDefaultFinance||myFinancePermissions.includes('submit_expense'))} onClick={()=>void submitExpense()}>Submit expense</Button>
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
     {row.status==='disbursed'&&(canDefaultFinance||myFinancePermissions.includes('reconcile_imprest'))&&<div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-sm"><b>Balance to account for:</b> {money(remaining)} · <b>Returned so far:</b> {money(row.returned_amount)}</p><div className="mt-2 flex flex-wrap items-end gap-2"><label className="text-xs font-semibold">Returned amount (₦)<input type="number" min="0" step="0.01" className="mt-1 block w-44 rounded-lg border p-2 text-sm" value={returnedAmounts[row.id]??String(row.returned_amount||0)} onChange={e=>setReturnedAmounts(x=>({...x,[row.id]:e.target.value}))}/></label><Button size="sm" onClick={()=>void reconcile(row)}>Reconcile</Button></div></div>}
     {(canDefaultFinance||myFinancePermissions.includes('approve_imprest')||myFinancePermissions.includes('disburse_imprest'))&&<div className="mt-3 flex flex-wrap items-center gap-2">{row.status==='pending'&&(canDefaultFinance||myFinancePermissions.includes('approve_imprest'))&&<><Button size="sm" onClick={()=>void reviewRequest(row,'approve')}>Approve full request</Button><Button size="sm" variant="danger" onClick={()=>void reviewRequest(row,'reject')}>Reject</Button><input className="min-w-0 flex-1 rounded-lg border p-2 text-xs" placeholder="Optional review note" value={reviewNotes[row.id]||''} onChange={e=>setReviewNotes(x=>({...x,[row.id]:e.target.value}))}/></>}{row.status==='approved'&&(canDefaultFinance||myFinancePermissions.includes('disburse_imprest'))&&<Button size="sm" onClick={()=>void disburse(row)}>Record disbursement</Button>}</div>}
    </div>;
   })}{!imprests.length&&<p className="py-8 text-center text-sm text-muted">{loading?'Loading imprest requests…':'No imprest requests recorded for this session.'}</p>}</div>
  </Card>

  <Card>
   <h2 className="font-bold">Expense register & review</h2>
   <div className="mt-3 divide-y">{expenses.map(row=><div key={row.id} className="py-4 first:pt-1">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold">{row.description}</h3><p className="mt-1 text-xs text-muted">{row.category.replaceAll('_',' ')} · {dateLabel(row.expense_date)}{row.payee?' · '+row.payee:''}</p></div><div className="text-right"><p className="font-semibold tabular-nums">{money(row.amount)}</p>{status(row.status,row.status==='approved'?'emerald':row.status==='rejected'?'rose':'amber')}</div></div>
    <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted"><span>{row.imprest?.purpose?'Imprest: '+row.imprest.purpose:'Direct expense'}</span>{row.receipt_reference&&<span>Receipt / voucher: {row.receipt_reference}</span>}</div>
    {row.review_note&&<p className="mt-2 text-xs text-muted"><b>Review note:</b> {row.review_note}</p>}
    {(canDefaultFinance||myFinancePermissions.includes('review_expense'))&&row.status==='submitted'&&<div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={()=>void reviewExpense(row,'approve')}>Approve expense</Button><Button size="sm" variant="danger" onClick={()=>void reviewExpense(row,'reject')}>Reject</Button><input className="min-w-0 flex-1 rounded-lg border p-2 text-xs" placeholder="Optional review note" value={reviewNotes[row.id]||''} onChange={e=>setReviewNotes(x=>({...x,[row.id]:e.target.value}))}/></div>}
   </div>)}
   {!expenses.length&&<p className="py-8 text-center text-sm text-muted">{loading?'Loading expenses…':'No expenses recorded for this session.'}</p>}</div>
  </Card>
  <p className="text-xs text-muted">This register records requests, disbursements, expense approvals and reconciliation. It does not initiate bank transfers or replace the school’s external accounting records.</p>
 </ModulePage>;
}

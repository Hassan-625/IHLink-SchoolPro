import {Link} from 'react-router-dom';
import {CheckCircle2,ShieldCheck,Sparkles} from 'lucide-react';
import {canManageSchoolBilling,schoolDashboard} from '@/lib/schoolAccess';
import {BankTransferPayments} from '@/components/BankTransferPayments';
import {useEffect,useRef,useState} from "react";
import {ModulePage} from "@/components/ModulePage";
import {Card} from "@/components/ui/Card";
import {Button} from "@/components/ui/Button";
import {supabase} from "@/lib/supabase";
import {useAuth} from "@/context/AuthContext";
import {useSchoolProContext} from "@/hooks/useSchoolProContext";
import {schoolProPlanFeatures} from "@/lib/schoolProPlanFeatures";
const money=(n:number)=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(n);
export function SchoolProSubscription(){
 const ctx=useSchoolProContext(),{profile}=useAuth();
 if(ctx.loading)return <p role="status" className="p-6">Checking school access…</p>;
 if(ctx.error)return <p role="alert" className="p-6">School access could not be checked. Please try again.</p>;
 if(profile?.role!=='super_admin'&&!canManageSchoolBilling(ctx.role))return <main className="mx-auto max-w-lg space-y-4 p-6"><h1 className="text-xl font-bold">School subscription</h1><p>Your school administrator manages this subscription. Please contact them for help.</p><Link to={schoolDashboard(ctx.role)} className="inline-block rounded-xl border px-4 py-3">Back to your dashboard</Link></main>;
 return <SchoolBillingWorkspace/>;
}
function SchoolBillingWorkspace(){
 const {profile,user}=useAuth(),ctx=useSchoolProContext();
 const [intents,setIntents]=useState<any[]>([]);const [plans,setPlans]=useState<any[]>([]),[sub,setSub]=useState<any>(null),[upgrades,setUpgrades]=useState<any[]>([]),[msg,setMsg]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState("");
 const schoolRef=useRef(ctx.schoolId);schoolRef.current=ctx.schoolId;
 useEffect(()=>{
  let current=true;setPlans([]);setIntents([]);setSub(null);setUpgrades([]);setMsg("");setError("");setBusy("");setLoading(true);
  if(ctx.loading)return()=>{current=false;};
  if(!supabase||!ctx.schoolId||!user){setError(ctx.error||(!supabase?"School billing is temporarily unavailable.":"Register or select your school to manage its subscription."));setLoading(false);return()=>{current=false;};}
  const db=supabase,school=ctx.schoolId;
  void Promise.all([
   db.from("schoolpro_subscription_catalog").select("*").eq("active",true).order("annual_price"),
   db.from("schoolpro_plan_catalog").select("tier,features"),
   db.from("schoolpro_subscriptions").select("*").eq("school_id",school).maybeSingle(),
   db.from("schoolpro_subscription_intents").select("*").eq("school_id",school).eq("payer_user_id",user!.id).eq("payment_method","bank_transfer").order("created_at",{ascending:false}),
   db.from("schoolpro_upgrade_requests").select("id,source_tier,target_tier,credit_amount,outstanding_amount,status,review_note,created_at,version").eq("school_id",school).order("created_at",{ascending:false})
  ]).then(([p,matrix,s,i,u])=>{
   if(!current)return;
   setPlans((p.data||[]).map(plan=>({...plan,planFeatures:matrix.data?.find(row=>row.tier===plan.code)?.features||{}})));setSub(s.data);setIntents(i.data||[]);setUpgrades(u.data||[]);
   setError(p.error||matrix.error||s.error||i.error||u.error?"Subscription details could not be loaded. Please try again.":"");setLoading(false);
  }).catch(e=>{if(current){setError("Subscription details could not be loaded. Please try again.");setLoading(false);}});
  return()=>{current=false;};
 },[ctx.schoolId,ctx.loading,ctx.error,user?.id]);
 async function requestUpgrade(planId:string){
  if(!supabase||!ctx.schoolId||busy||loading)return;
  setBusy(planId);setMsg("");setError("");
  try{
   const {data,error:requestError}=await supabase.rpc("request_schoolpro_upgrade",{p_school_id:ctx.schoolId,p_target_catalog_id:planId});
   if(requestError||!data)throw requestError||new Error("Upgrade request was not created.");
   const {data:rows,error:readError}=await supabase.from("schoolpro_upgrade_requests").select("id,source_tier,target_tier,credit_amount,outstanding_amount,status,review_note,created_at,version").eq("school_id",ctx.schoolId).order("created_at",{ascending:false});
   if(readError)throw readError;
   setUpgrades(rows||[]);
   setMsg("Upgrade request submitted for IHLink Finance review. The unused-term credit and amount due were calculated by the server. You will receive the bank-transfer invoice after approval.");
  }catch(e:any){setError(e?.message||"The upgrade request could not be submitted. Please try again.");}
  finally{setBusy("");}
 }
 async function cancelUpgrade(id:string){
  if(!supabase||busy||loading)return;
  setBusy(id);setMsg("");setError("");
  try{
   const {error:cancelError}=await supabase.rpc("cancel_schoolpro_upgrade",{p_request_id:id,p_note:"Cancelled by school billing administrator"});
   if(cancelError)throw cancelError;
   const {data:rows,error:readError}=await supabase.from("schoolpro_upgrade_requests").select("id,source_tier,target_tier,credit_amount,outstanding_amount,status,review_note,created_at,version").eq("school_id",ctx.schoolId).order("created_at",{ascending:false});
   if(readError)throw readError;
   setUpgrades(rows||[]);
   setMsg("Upgrade request cancelled.");
  }catch(e:any){setError(e?.message||"The upgrade request could not be cancelled.");}
  finally{setBusy("");}
 }
 async function pay(id:string){
  if(isDemo){setMsg("Annual billing is unavailable while your term Demo is active. You can subscribe after the Demo end date shown above.");return;}
  if(!supabase||!ctx.schoolId||busy||loading)return;
  const school=ctx.schoolId;setBusy(id);setMsg("");
  try{
   const {data,error:requestError}=await supabase.rpc("prepare_schoolpro_bank_subscription",{p_school:school,p_catalog:id});
   if(requestError||!data)throw requestError||new Error("No subscription instruction was created.");
   if(schoolRef.current===school){setIntents(current=>[data,...current.filter(x=>x.id!==data.id)]);setMsg("Annual subscription instruction ready. Transfer the exact amount to either company bank below, then submit your receipt. Finance verification activates or renews the subscription.");}

  }catch(e){if(schoolRef.current===school)setMsg("Payment instructions could not be prepared. Please try again or contact support.");}
  finally{if(schoolRef.current===school)setBusy("");}
 }
 const unavailable=Boolean(error);
 const paidAnnual=Boolean(sub?.status==="active"&&Number(sub?.amount)>0&&sub?.billing_cycle==="annual"&&sub?.renews_at&&new Date(sub.renews_at).getTime()>Date.now());
 const tierRank:Record<string,number>={starter:1,professional:2,enterprise:3};
 const openUpgrade=upgrades.some(r=>["pending_review","approved"].includes(r.status));
 const inGrace=sub?.status==='active'&&Number(sub?.amount)>0&&sub?.billing_cycle==='annual'&&new Date(sub.renews_at).getTime()<=Date.now()&&Date.now()<new Date(sub.renews_at).getTime()+14*86400000;
 const isDemo=sub?.status==='active' && Number(sub?.amount)===0;
 return <ModulePage product="schoolpro" sections={[]} eyebrow="IHLink billing & plan management" title="SchoolPro Subscription" description="Manage your school’s IHLink service plan, renewals and upgrade requests. Student fees and other school charges remain separate and use the school’s own bank accounts." userName={profile?.first_name||"School Administrator"} userRole="School Management" primaryAction="Bank transfer subscription" metrics={[
  {label:"Current plan",value:loading?"…":unavailable?"Unavailable":isDemo?`Demo · ${sub.tier}`:sub?.tier||"None"},
  {label:"Status",value:loading?"…":unavailable?"Unavailable":inGrace?"Renewal grace period":sub?.status||"Inactive"},
  {label:isDemo?"Demo ends":"Renewal",value:loading?"…":unavailable?"Unavailable":sub?.renews_at?new Date(sub.renews_at).toLocaleDateString("en-NG"):"—"}
 ]}>
  {error&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">{error}</div>}
  {msg&&<div role="status" className="rounded-xl border p-3 text-sm">{msg}</div>}
  {isDemo&&<Card><p className="font-bold">Your term Demo is active</p><p className="mt-1 text-sm text-muted">Your school has free access until the Demo end date shown above. Annual subscription invoices and receipt submission become available after that date; no payment is due during the active Demo.</p></Card>}
  <Card className="overflow-hidden border border-border"><div className="flex flex-wrap items-start gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><ShieldCheck className="h-5 w-5"/></span><div className="min-w-0 flex-1"><h2 className="font-bold text-ink">Annual billing & renewal protection</h2><p className="mt-1 text-sm leading-6 text-muted">Paid yearly plans include a 14-day renewal grace period after expiry before access is paused. Complete any pending payment before requesting another plan change.</p></div></div></Card>
  <section className="space-y-5"><div className="relative overflow-hidden rounded-2xl border border-royal-100 bg-gradient-to-br from-slate-950 via-slate-900 to-royal-950 p-5 text-white shadow-sm sm:p-7"><div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-royal-500/20 blur-3xl"/><div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-200">Find the right fit</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">A clearer plan for every stage of your school</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Compare what is included, choose an annual plan and manage renewals securely. Your school’s own fee collection remains separate.</p></div><span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-blue-100"><ShieldCheck className="h-4 w-4"/> Secure bank-transfer billing</span></div></div><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-extrabold text-ink">Compare annual plans</h2><p className="mt-1 text-sm text-muted">Select the service level that matches your school’s needs.</p></div></div><div className="grid items-stretch gap-5 md:grid-cols-3">{loading&&Array.from({length:3},(_,index)=><Card key={`plan-skeleton-${index}`} aria-hidden="true" className="flex h-full min-h-[28rem] animate-pulse flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3"><span className="h-11 w-11 rounded-xl bg-slate-200"/><div className="flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-slate-200"/><div className="h-3 w-1/2 rounded bg-slate-100"/></div></div><div className="mt-5 h-20 rounded-xl bg-slate-100"/><div className="my-4 h-px bg-slate-100"/><div className="mb-4 h-3 w-1/3 rounded bg-slate-200"/><div className="flex-1 space-y-3">{Array.from({length:5},(_,row)=><div key={row} className="h-3 rounded bg-slate-100"/>)}</div><div className="mt-5 h-11 rounded-xl bg-slate-200"/></Card>)}{plans.map(p=>{
   const price=Number(p.annual_price||0),valid=Number.isFinite(price)&&price>0;
   return <Card key={p.id} className={`relative flex h-full flex-col overflow-hidden rounded-2xl transition-shadow hover:shadow-lg ${String(sub?.tier||"").toLowerCase()===String(p.code||"").toLowerCase()?"border-2 border-royal-500 bg-royal-50/20 shadow-md":"border border-slate-200 bg-white shadow-sm"}`}>{String(sub?.tier||"").toLowerCase()===String(p.code||"").toLowerCase()&&<div className="absolute right-0 top-0 rounded-bl-xl bg-royal-600 px-3 py-1.5 text-xs font-bold text-white">Current plan</div>}<div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-royal-50 text-royal-700"><Sparkles className="h-5 w-5"/></span><div className="min-w-0"><h3 className="text-base font-extrabold text-ink">{p.name}</h3><p className="text-xs text-muted">Annual school subscription</p></div></div>{String(sub?.tier||"").toLowerCase()===String(p.code||"").toLowerCase()&&<span className="shrink-0 rounded-full bg-royal-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-royal-800">Your plan</span>}</div><div className="mt-5 rounded-xl bg-slate-50 px-4 py-4"><p className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{valid?money(price):"Not priced"}</p><p className="mt-1 text-xs font-medium text-muted">Billed annually · per school</p></div><div className="my-4 h-px bg-border"/><p className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-muted">What’s included</p><ul className="flex-1 space-y-3 text-sm leading-5">{schoolProPlanFeatures(p.planFeatures||{}).map((feature,index)=><li key={index} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><span>{feature}</span></li>)}</ul>{paidAnnual?(
    tierRank[p.code]>tierRank[String(sub.tier||"").toLowerCase()]?
     <Button className="mt-5 w-full" disabled={!valid||Boolean(busy)||loading||!ctx.schoolId||openUpgrade} onClick={()=>void requestUpgrade(p.id)}>{busy===p.id?"Submitting request…":openUpgrade?"Upgrade request pending":"Request upgrade"}</Button>:
     <p className="mt-4 rounded-lg border p-3 text-sm">{tierRank[p.code]===tierRank[String(sub.tier||"").toLowerCase()]?"Current plan":"Downgrade is not available here"}</p>
   ):<Button className="mt-5 w-full" disabled={isDemo||!valid||Boolean(busy)||loading||!ctx.schoolId} onClick={()=>void pay(p.id)}>{isDemo?"Available after Demo":busy===p.id?"Preparing payment…":"Subscribe / Renew"}</Button>}</Card>;
  })}{!loading&&!error&&!plans.length&&<Card><p className="text-sm text-muted">No SchoolPro subscription plan has been published by IHLink yet.</p></Card>}</div></section>
 {paidAnnual&&<Card><h3 className="font-bold">Annual plan upgrade</h3><p className="mt-1 text-sm text-muted">Choose a higher plan above to request an upgrade. IHLink reviews the request and, if approved, issues a bank-transfer invoice for the remaining difference after the unused-term credit. The current plan remains active until Finance verifies payment.</p></Card>}
  {upgrades.length>0&&<Card><h3 className="font-bold">Upgrade request history</h3><div className="mt-3 space-y-3">{upgrades.map(r=><div key={r.id} className="rounded-lg border p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><b>{String(r.source_tier).toUpperCase()} → {String(r.target_tier).toUpperCase()}</b><span className="rounded-full border px-2 py-1">{r.status.replaceAll("_"," ")}</span></div><p className="mt-2">Unused-term credit: {money(Number(r.credit_amount))}</p><p>Amount due after approval: {money(Number(r.outstanding_amount))}</p>{r.review_note&&<p className="mt-1 text-muted">Review note: {r.review_note}</p>}{r.status==="pending_review"&&<Button className="mt-2" variant="secondary" disabled={Boolean(busy)} onClick={()=>void cancelUpgrade(r.id)}>Cancel request</Button>}</div>)}</div></Card>}
 <BankTransferPayments key={ctx.schoolId||"no-school"} platform="schoolpro_subscription" instructions={intents}/></ModulePage>;
}

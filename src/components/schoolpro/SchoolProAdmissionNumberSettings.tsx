import {useEffect,useState} from "react";
import {Button} from "@/components/ui/Button";
import {Card} from "@/components/ui/Card";
import {supabase} from "@/lib/supabase";
import {customerMessage} from "@/lib/customerMessage";

type Props={schoolId:string;schoolName:string;onGenerated:(value:string)=>void};
type Settings={number_template:string;sequence_width:number;next_sequence:number};

export function SchoolProAdmissionNumberSettings({schoolId,schoolName,onGenerated}:Props){
 const [template,setTemplate]=useState("{PREFIX}/{YYYY}/{SEQ}");
 const [width,setWidth]=useState("4");
 const [next,setNext]=useState<number|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [applicationTemplate,setApplicationTemplate]=useState("{PREFIX}/{YYYY}/{SEQ}");
 const [applicationWidth,setApplicationWidth]=useState("4");
 const [applicationNext,setApplicationNext]=useState<number|null>(null);
 async function load(){
  if(!supabase||!schoolId)return;
  const {data,error}=await supabase.from("schoolpro_admission_number_settings").select("number_template,sequence_width,next_sequence").eq("school_id",schoolId).maybeSingle();
  if(error){setError(customerMessage(error.message));return;}
  if(data){const settings=data as Settings;setTemplate(settings.number_template);setWidth(String(settings.sequence_width));setNext(Number(settings.next_sequence));}
  else{setTemplate("{PREFIX}/{YYYY}/{SEQ}");setWidth("4");setNext(null);}
 }
 useEffect(()=>{void load();},[schoolId]);
 async function loadApplication(){if(!supabase||!schoolId)return;const {data,error}=await supabase.from("schoolpro_application_number_settings").select("number_template,sequence_width,next_sequence").eq("school_id",schoolId).maybeSingle();if(error){setError(customerMessage(error.message));return;}if(data){const s=data as Settings;setApplicationTemplate(s.number_template);setApplicationWidth(String(s.sequence_width));setApplicationNext(Number(s.next_sequence));}else{setApplicationTemplate("{PREFIX}/{YYYY}/{SEQ}");setApplicationWidth("4");setApplicationNext(null);}}
 useEffect(()=>{void loadApplication();},[schoolId]);
 const prefix=schoolName.replace(/[^A-Za-z0-9]+/g,"").toUpperCase()||"SCHOOL";
 const preview=template.replace("{PREFIX}",prefix).replace("{YYYY}",String(new Date().getFullYear())).replace("{YY}",String(new Date().getFullYear()).slice(-2)).replace("{SEQ}",String(next??1).padStart(Math.max(1,Math.min(12,Number(width)||4)),"0"));
 async function save(){
  if(!supabase||!schoolId||busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("schoolpro_save_admission_number_template",{p_school_id:schoolId,p_template:template.trim(),p_sequence_width:Number(width)});
   if(error)throw error;
   setNotice("Admission-number template saved. SchoolPro has continued the sequence from existing admission numbers.");
   await load();
  }catch(e){setError(customerMessage(e instanceof Error?e.message:String(e)));}
  finally{setBusy(false);}
 }
 const applicationPreview=applicationTemplate.replace("{PREFIX}",prefix).replace("{YYYY}",String(new Date().getFullYear())).replace("{YY}",String(new Date().getFullYear()).slice(-2)).replace("{SEQ}",String(applicationNext??1).padStart(Math.max(1,Math.min(12,Number(applicationWidth)||4)),"0"));
 async function saveApplication(){if(!supabase||!schoolId||busy)return;setBusy(true);setError("");setNotice("");try{const {error}=await supabase.rpc("schoolpro_save_application_number_template",{p_school_id:schoolId,p_template:applicationTemplate.trim(),p_sequence_width:Number(applicationWidth)});if(error)throw error;setNotice("Application-number settings saved. Existing application references are retained and the next sequence continues from existing records.");await loadApplication();}catch(e){setError(customerMessage(e instanceof Error?e.message:String(e)));}finally{setBusy(false);}}
 async function generate(){
  if(!supabase||!schoolId||busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   const {data,error}=await supabase.rpc("schoolpro_generate_admission_number",{p_school_id:schoolId});
   if(error)throw error;
   if(typeof data!=="string"||!data.trim())throw new Error("The database did not return an admission number.");
   onGenerated(data);setNotice("Generated admission number: "+data);
   await load();
  }catch(e){setError(customerMessage(e instanceof Error?e.message:String(e)));}
  finally{setBusy(false);}
 }
 return <Card className="col-span-full border-dashed">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-bold">Admission &amp; application number settings</h4><p className="mt-1 text-xs text-muted">Configure separate school-specific admission and application numbering formats. Imported and manually entered admission numbers advance the next sequence when they end in digits.</p></div><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">School-specific</span></div>
  <label className="mt-3 block text-sm font-medium">Number template<input value={template} onChange={e=>setTemplate(e.target.value)} maxLength={100} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm" placeholder="e.g. HA/{YYYY}/{SEQ}"/></label>
  <p className="mt-1 text-xs text-muted">Use {"{PREFIX}"} for the school name, {"{YYYY}"} for the year, {"{YY}"} for the two-digit year and {"{SEQ}"} for the running number. Include {"{SEQ}"} exactly once.</p>
  <label className="mt-3 block text-sm font-medium">Serial number digits<input type="number" min="1" max="12" value={width} onChange={e=>setWidth(e.target.value)} className="mt-1 w-28 rounded-lg border p-2.5 text-sm"/></label>
  <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-muted">FORMAT PREVIEW</p><p className="mt-1 break-all font-mono text-lg font-bold">{preview}</p><p className="mt-1 text-xs text-muted">Next sequence: {next??"will be detected from existing student records when you save"}</p></div>
  <div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={()=>void save()}>{busy?"Saving…":"Save number template"}</Button><Button type="button" disabled={busy||next===null} onClick={()=>void generate()}>Generate next number</Button></div>
  <div className="mt-6 border-t pt-5"><h4 className="font-bold">Application number template</h4><p className="mt-1 text-xs text-muted">Separate school-specific applicant reference. Existing application numbers are preserved and carried onto the student record when an application is enrolled.</p><label className="mt-3 block text-sm font-medium">Application number format<input value={applicationTemplate} onChange={e=>setApplicationTemplate(e.target.value)} maxLength={100} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm" placeholder="e.g. HA/APP/{YYYY}/{SEQ}"/></label><p className="mt-1 text-xs text-muted">Use { "{PREFIX}" } for school name, { "{YYYY}" } or { "{YY}" } for year and { "{SEQ}" } exactly once.</p><label className="mt-3 block text-sm font-medium">Application serial digits<input type="number" min="1" max="12" value={applicationWidth} onChange={e=>setApplicationWidth(e.target.value)} className="mt-1 w-28 rounded-lg border p-2.5 text-sm"/></label><div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-muted">APPLICATION FORMAT PREVIEW</p><p className="mt-1 break-all font-mono text-lg font-bold">{applicationPreview}</p><p className="mt-1 text-xs text-muted">Next application sequence: {applicationNext??"will be detected from existing application records when saved"}</p></div><Button type="button" className="mt-3" variant="secondary" disabled={busy} onClick={()=>void saveApplication()}>{busy?"Saving…":"Save application number settings"}</Button></div>
  {error&&<p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}{notice&&<p role="status" className="mt-2 text-sm text-emerald-700">{notice}</p>}
 </Card>;
}

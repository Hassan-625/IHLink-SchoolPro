import {type ReactNode} from "react";
function InlineReport({children}:{children:ReactNode;product?:string;showFooter?:boolean}){return <>{children}</>}
import {schoolFileName} from '@/lib/schoolDownloads';
import {findSchoolProGradeBand,schoolProGradeLabel} from '@/lib/schoolproGradeScale';
import {customerMessage} from '@/lib/customerMessage';
import {printSchoolDocument} from '@/lib/nativePrint';
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Printer } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/Button";
import { supabase } from "@/lib/supabase";
import { useSchoolProContext } from "@/hooks/useSchoolProContext";

type Component={key:string;label:string;maxScore:number};
type Row={subject_id:string;id:string;assessment_scores:Record<string,number>;assessment_scheme_id:string|null;total_score:number;status:string;teacher_comment?:string;head_teacher_comment?:string;subject:{name:string}|null};
type RawRow=Omit<Row,"total_score"> & {total_score:number|string};
type Student={id:string;first_name:string;last_name:string;admission_number:string;class_name:string;school_id:string};
type School={name:string;address:string|null;phone?:string|null;email?:string|null;website?:string|null;motto?:string|null;logo_url?:string|null};
export function SchoolProReportCard({selection,embedded=false,onReady}:{selection?:{student:string;term:string;session:string};embedded?:boolean;onReady?:(id:string,success:boolean)=>void}={}){
 const Wrapper=embedded?InlineReport:PageShell;
 const [ready,setReady]=useState(false); const [archiving,setArchiving]=useState(false); const [auditNotice,setAuditNotice]=useState('');
 const [details,setDetails]=useState<any>(null);const [subjectStats,setSubjectStats]=useState<Record<string,any>>({});const [calendarNextTerm,setCalendarNextTerm]=useState<string|null>(null); const [images,setImages]=useState<Record<string,string>>({});
 const [params]=useSearchParams(); const ctx=useSchoolProContext(); const recordedViewRef=useRef(new Set<string>()); const [student,setStudent]=useState<Student|null>(null); const [school,setSchool]=useState<School|null>(null); const [rows,setRows]=useState<Row[]>([]); const [components,setComponents]=useState<Component[]>([]); const [componentsByScheme,setComponentsByScheme]=useState<Record<string,Component[]>>({}); const [error,setError]=useState<string|null>(null); const [access,setAccess]=useState<{allowed:boolean;outstanding:number;reason:string|null}|null>(null);
 const term=selection?.term||params.get("term")||"First Term",session=selection?.session||params.get("session")||"",studentId=selection?.student||params.get("student");
 // @ts-expect-error The RPC response type becomes available after the new database migration is generated.
 useEffect(()=>{let current=true;async function load(){setReady(false);setStudent(null);setSchool(null);setRows([]);setComponents([]);setComponentsByScheme({});setAccess(null);setDetails(null);setSubjectStats({});setCalendarNextTerm(null);setImages({});setError(null);setAuditNotice('');if(ctx.loading)return;if(!ctx.schoolId){setError("Select a school workspace to open this report.");return;}if(!supabase||!studentId)return;const {data:s,error:e}=await supabase.from("schoolpro_students").select("id,first_name,last_name,admission_number,class_name,school_id").eq("id",studentId).eq("school_id",ctx.schoolId).maybeSingle();if(!current)return;if(e||!s){setError(customerMessage(e?.message||"Student not found"));return;}setStudent(s as Student);const accessResult=await supabase.rpc("schoolpro_result_access",{target_student:studentId,target_term:term,target_session:session}).maybeSingle();if(!current)return;if(accessResult.error||!accessResult.data){setError("Your report is not available. Please contact your school.");return;}setAccess({allowed:Boolean(accessResult.data.allowed),outstanding:Number(accessResult.data.outstanding),reason:accessResult.data.reason});if(!accessResult.data.allowed)return;const [schoolResult,resultResult,brandingResult,siteResult]=await Promise.all([supabase.from("schoolpro_schools").select("name,address").eq("id",s.school_id).maybeSingle(),supabase.rpc("schoolpro_printable_result",{p_student:studentId,p_term:term,p_session:session}),supabase.from("schoolpro_branding").select("*").eq("school_id",s.school_id).maybeSingle(),supabase.from("schoolpro_site_settings").select("*").eq("school_id",s.school_id).maybeSingle()]);if(!current)return;if(schoolResult.error||resultResult.error){setError("Your report could not be loaded. Please try again.");return;}const rawBase=(resultResult.data||[]) as any[];const subjectIds=[...new Set(rawBase.map(r=>r.subject_id).filter(Boolean))];const subjectMap:Record<string,string>={};if(subjectIds.length){const q=await supabase.from("schoolpro_subjects").select("id,name").eq("school_id",s.school_id).in("id",subjectIds);(q.data||[]).forEach(x=>subjectMap[x.id]=x.name);}const rawRows=rawBase.map(r=>({...r,subject:{name:subjectMap[r.subject_id]||"Subject"}})) as unknown as RawRow[];const resultRows=rawRows.map(r=>({...r,total_score:Number(r.total_score),assessment_scores:r.assessment_scores||{}}));const branding=brandingResult.data||{},site=siteResult.data||{};const schoolProfile:School={name:branding.display_name||schoolResult.data?.name||site.hero_title||"IHLink SchoolPro",address:site.address||schoolResult.data?.address||null,phone:site.phone||null,email:site.school_email||null,website:site.custom_domain||site.site_slug||null,motto:site.motto||null,logo_url:branding.logo_url||site.logo_url||null};setSchool(schoolProfile);setRows(resultRows);const schemeIds=[...new Set(resultRows.map(r=>r.assessment_scheme_id).filter((id):id is string=>Boolean(id)))];const schemeMap:Record<string,Component[]>={};if(schemeIds.length){const {data:schemes}=await supabase.from("schoolpro_assessment_schemes").select("id,components").eq("school_id",s.school_id).in("id",schemeIds);if(!current)return;(schemes||[]).forEach(s=>schemeMap[s.id]=(s.components||[]) as Component[]);}setComponentsByScheme(schemeMap);const componentUnion:Component[]=[];for(const list of Object.values(schemeMap))for(const component of list)if(!componentUnion.some(existing=>existing.key===component.key))componentUnion.push(component);setComponents(componentUnion);const detailResult=await (supabase as any).rpc("schoolpro_report_details",{p_student:studentId,p_term:term,p_session:session});if(!current)return;if(detailResult.error){setError("Full report details could not be loaded. Please try again.");return;}const stats=await (supabase as any).rpc("schoolpro_subject_statistics",{p_student:studentId,p_term:term,p_session:session});if(!current)return;if(stats.error){setError("Subject positions and term history could not be loaded. Please try again.");return;}setCalendarNextTerm(detailResult.data?.settings?.next_term_begins||null);setSubjectStats(stats.data||{});setDetails(detailResult.data);setStudent({...s,class_name:detailResult.data?.class_name||s.class_name} as Student);setRows(resultRows.map(r=>({...r,subject:{name:detailResult.data?.subject_names?.[(r as any).subject_id]||r.subject?.name||"Subject"}})));const d=detailResult.data||{},paths={logo:d.logo_storage_path,photo:d.photo_storage_path,teacher:d.settings?.form_teacher_signature_path,principal:d.settings?.principal_signature_path};const imageEntries=await Promise.all(Object.entries(paths).filter(([,path])=>path).map(async([key,path])=>{const r=await supabase!.storage.from("school-result-templates").createSignedUrl(String(path),900);return [key,r.data?.signedUrl||""] as const;}));if(current){const reportImages=Object.fromEntries(imageEntries);if(schoolProfile.logo_url)reportImages.logo=schoolProfile.logo_url;setImages(reportImages);setReady(true);const viewKey=[ctx.schoolId,studentId,term,session].join("|");if(!recordedViewRef.current.has(viewKey)){const eventId=crypto.randomUUID();const viewAudit=await supabase.rpc("schoolpro_record_family_report_view",{p_event_id:eventId,p_school:ctx.schoolId,p_student:studentId,p_term:term,p_session:session});if(!current)return;if(viewAudit.error||viewAudit.data!==true){setAuditNotice("This report opened successfully, but its access event could not be recorded. Refresh the report to retry, or ask the school administrator to check the audit history permissions.");}else{recordedViewRef.current.add(viewKey);}}}}void load();return()=>{current=false};},[studentId,term,session,ctx.schoolId,ctx.loading]);
 useEffect(()=>{if(studentId&&(ready||error||access?.allowed===false))onReady?.(studentId,ready&&!error&&access?.allowed===true)},[studentId,ready,error,access?.allowed,onReady]);
 async function downloadArchivedPdf(){if(!student||!ctx.schoolId||!access?.allowed||archiving)return;setArchiving(true);try{const {data,error}=await supabase.functions.invoke("schoolpro-family-report-pdf",{body:{student_id:student.id,school_id:ctx.schoolId,term,session}});if(error)throw error;if(!(data instanceof Blob)||data.type!=="application/octet-stream")throw new Error("The report PDF could not be generated. Please refresh and try again.");const objectUrl=URL.createObjectURL(data);const link=document.createElement("a");link.href=objectUrl;link.download=[student.first_name,student.last_name,term,session,"Report.pdf"].filter(Boolean).join("-").replace(/[^a-zA-Z0-9._-]/g,"-");link.rel="noopener";document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);}catch(e){setError(customerMessage(e instanceof Error?e.message:"The report PDF could not be generated."));}finally{setArchiving(false);}}
 const display=(value:any)=>value===null||value===undefined||value===""?"":String(value);
 const band=(score:number)=>findSchoolProGradeBand(score,details?.grade_scale||[]);
 const activeComponents=useMemo(()=>components.filter(component=>Number(component.maxScore)>0),[components]);
 const historyTerms=term==="Third Term"?[{key:"first_term",label:"First term"},{key:"second_term",label:"Second term"}]:term==="Second Term"?[{key:"first_term",label:"First term"}]:[];
 const assessmentLabel=(label:string)=>{const normalized=label.trim().replace(/\s+/g," ");if(/^(assignment|assign(?:ment)?)\s*1$/i.test(normalized))return "ASS. 1";if(/^(assignment|assign(?:ment)?)\s*2$/i.test(normalized))return "ASS. 2";if(/^ca\s*1$/i.test(normalized))return "ASS. 1";if(/^ca\s*2$/i.test(normalized))return "ASS. 2";if(/^(exam|examination)$/i.test(normalized))return "Exam";if(/^test$/i.test(normalized))return "Test";return normalized;};
 const rowMaximum=(r:Row)=>(componentsByScheme[r.assessment_scheme_id||'']||[]).reduce((sum,component)=>sum+Number(component.maxScore||0),0);const maximumTotal=useMemo(()=>rows.reduce((sum,r)=>sum+rowMaximum(r),0),[rows,componentsByScheme]);const totalScore=useMemo(()=>rows.reduce((sum,r)=>sum+r.total_score,0),[rows]);const average=useMemo(()=>maximumTotal>0?totalScore/maximumTotal*100:0,[maximumTotal,totalScore]);
 if(student&&access?.allowed===false)return <Wrapper product="schoolpro" showFooter={false}><div className={embedded?"result-print-wrapper bg-white":"school-report-host min-h-screen bg-surface p-4 md:p-8"}><div className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center shadow-float"><h1 className="text-2xl font-black text-amber-900">Report card access paused</h1><p className="mt-2 text-amber-800">{access.reason}</p><p className="mt-4 font-bold text-amber-900">Outstanding balance: {new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN"}).format(access.outstanding)}</p><p className="mt-2 text-sm text-amber-700">Please contact the school bursary after payment.</p></div></div></Wrapper>;
 return <Wrapper product="schoolpro" showFooter={false}><style>{`

@page {
  size: A4 portrait;
  margin: 5mm;
}

@media print {
  html,
  body {
    width: 100% !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  body {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .school-report-host,
  .result-print-wrapper,
  .print-document {
    background: #fff !important;
    box-shadow: none !important;
  }

  .school-report-host,
  .result-print-wrapper {
    min-height: 0 !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
  }

  .school-report {
  display: block !important;
  box-sizing: border-box !important;
  width: 100% !important;
  max-width: none !important;
  min-height: 0 !important;
  height: auto !important;
  margin: 0 !important;
  padding: 2mm !important;
  box-shadow: none !important;
  font-size: 8px !important;
  line-height: 1.1 !important;
  break-before: avoid !important;
  break-after: avoid !important;
  page-break-before: avoid !important;
  page-break-after: avoid !important;
}

  .school-report header {
    padding-bottom: 6px !important;
    margin-bottom: 8px !important;
    border-bottom-width: 2px !important;
  }

  .school-report header > div:first-child,
  .school-report header > div:last-child {
    width: 40px !important;
    height: 40px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    font-size: 11px !important;
  }

  .school-report header img {
    max-width: 36px !important;
    max-height: 32px !important;
    object-fit: contain !important;
  }

  .school-report h1 {
    margin-top: 2px !important;
    font-size: 16px !important;
    line-height: 1.15 !important;
  }

  .school-report h2 {
    margin-top: 3px !important;
    font-size: 9px !important;
    line-height: 1.15 !important;
  }

  .school-report h3 {
    font-size: 9px !important;
    line-height: 1.2 !important;
  }

  .school-report p,
  .school-report footer {
    font-size: 7.5px !important;
    line-height: 1.2 !important;
    margin-top: 3px !important;
  }

  .school-report section {
  margin-top: 3px !important;
  margin-bottom: 3px !important;
  font-size: 8px !important;
  line-height: 1.1 !important;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}

  .school-report section > div,
  .school-report section.rounded-xl {
    padding: 4px !important;
  }

  .school-report section[aria-label="Student information"] {
    margin: 6px 0 !important;
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    gap: 4px 6px !important;
  }

  .school-report table {
    width: 100% !important;
    table-layout: fixed !important;
    font-size: 8px !important;
    line-height: 1.15 !important;
    border-collapse: collapse !important;
  }

 .school-report section > div,
.school-report section.rounded-xl {
  padding: 3px !important;
}

  .school-report tr {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }

  .school-report section[aria-label="Attendance"] > div {
    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
    gap: 4px !important;
  }

  .school-report section[aria-label="Behaviour and practical skills"],
  .school-report section[aria-label="Remarks and signatures"] {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 6px !important;
  }

  .school-report section[aria-label="Behaviour and practical skills"] td {
    padding: 3px !important;
  }

  .school-report section[aria-label="Remarks and signatures"] img {
    max-height: 24px !important;
    margin-top: 3px !important;
    object-fit: contain !important;
  }

  .school-report footer {
    padding-top: 3px !important;
    margin-top: 5px !important;
  }

  .school-table-scroll,
  .overflow-x-auto {
    overflow: visible !important;
  }

    
  .school-report button {
    display: none !important;
  }

  /* Remove unnecessary space below the printed report */
  .school-report-host,
  .result-print-wrapper,
  .print-document,
  .school-report {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    margin-bottom: 0 !important;
  }

  .school-report {
    padding-bottom: 2mm !important;
  }
}
`}</style><div className={embedded?"result-print-wrapper bg-white":"school-report-host min-h-screen bg-surface p-4 md:p-8"}>{!embedded&&<div className="mx-auto mb-4 flex max-w-6xl justify-end gap-2"><Button variant="secondary" leftIcon={<Download className="h-4 w-4"/>} disabled={!student||!rows.length||access?.allowed!==true||!!error||archiving} onClick={()=>void downloadArchivedPdf()}>{archiving?"Preparing PDF…":"Download PDF"}</Button><Button variant="secondary" leftIcon={<Printer className="h-4 w-4"/>} disabled={!student||!rows.length||access?.allowed!==true||!!error} onClick={()=>void printSchoolDocument({name:schoolFileName([school?.name,student?.class_name,student?[student.first_name,student.last_name].join(" "):null,term,session,"Result"],"pdf")})}>Print / Save PDF</Button></div>}<article className={"school-report print-document mx-auto max-w-6xl bg-white p-6 shadow-float md:p-10"+(embedded?" result-print-page":"")}>{auditNotice&&<p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{auditNotice}</p>}{error&&<p className="text-rose-600">{customerMessage(error)}</p>}{!studentId&&<p className="text-center text-muted">Open a result to view its report card.</p>}{student&&rows.length>0&&<><header className="grid grid-cols-[56px_minmax(0,1fr)_48px] items-center gap-2 border-b-4 border-purple-600 pb-2 text-center"><div className="flex justify-start">{images.logo?<img src={images.logo} alt="School logo" className="h-12 w-12 object-contain"/>:<div className="grid h-12 w-12 place-items-center rounded-lg bg-purple-700 text-sm font-black text-white">{school?.name?.slice(0,2)||"SP"}</div>}</div><div><h1 className="text-xl font-black leading-tight text-navy-900">{school?.name||"IHLink SchoolPro"}</h1><p className="text-xs text-muted">{school?.address||"Nigeria"}</p>{school?.motto&&<p className="text-xs italic text-muted">{school.motto}</p>}<p className="text-xs text-muted">{[school?.phone,school?.email,school?.website].filter(Boolean).join(" · ")}</p><p className="mt-1 text-xs font-bold text-purple-700">{term.toUpperCase()} REPORT • {session} SESSION</p></div><div className="flex justify-end">{images.photo&&<img src={images.photo} alt="Student photograph" className="h-12 w-10 object-cover"/>}</div></header><section aria-label="Student information" className="my-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3"><div><b>Student:</b> {student.first_name} {student.last_name}</div><div><b>Gender:</b> {display(details?.gender)}</div><div><b>Admission No:</b> {student.admission_number}</div><div><b>DOB:</b> {display(details?.date_of_birth)}</div><div><b>Class:</b> {student.class_name}</div><div><b>Session / Term:</b> {session} · {term}</div></section><div className="overflow-x-auto"><div className="school-table-scroll"><table className="w-full border-collapse text-sm"><thead><tr className="bg-purple-700 text-white"><th className="border border-purple-500 p-1">Subject</th>{activeComponents.map(c=>{const maxima=[...new Set(Object.values(componentsByScheme).flat().filter(item=>item.key===c.key&&Number(item.maxScore)>0).map(item=>Number(item.maxScore)))];return <th key={c.key} className="border border-purple-500 p-1">{assessmentLabel(c.label)}<br/>({maxima.length===1?maxima[0]:'Varies'})</th>;})}<th className="border border-purple-500 p-1">Term Total<br/>(100)</th>{historyTerms.map(t=><th key={t.key} className="border border-purple-500 p-1">{t.label}</th>)}{term!=="First Term"&&<th className="border border-purple-500 p-1">Cum. avg.</th>}<th className="border border-purple-500 p-1">Class avg.</th><th className="border border-purple-500 p-1">Grade</th><th className="border border-purple-500 p-1">Subj. pos.</th><th className="border border-purple-500 p-1">Remark</th></tr></thead><tbody>{rows.map(r=>{const stats=subjectStats[r.subject_id]||{};const cumulativeScore=stats.cumulative_average==null?null:Number(stats.cumulative_average);const gradeScore=term==="First Term"?r.total_score/Math.max(1,rowMaximum(r))*100:(cumulativeScore??(r.total_score/Math.max(1,rowMaximum(r))*100));const gradeBand=band(gradeScore);return <tr key={r.id}><td className="border p-1 font-semibold">{r.subject?.name||"Subject"}</td>{activeComponents.map(component=>{const schemeComponent=(componentsByScheme[r.assessment_scheme_id||'']||[]).find(item=>item.key===component.key&&Number(item.maxScore)>0);return <td key={component.key} className="border p-1 text-center">{schemeComponent?(r.assessment_scores[component.key]??'—'):'—'}</td>;})}<td className="border p-1 text-center font-bold">{r.total_score}</td>{historyTerms.map(t=><td key={t.key} className="border p-1 text-center">{display(stats[t.key])}</td>)}{term!=="First Term"&&<td className="border p-1 text-center font-semibold">{cumulativeScore==null?"":cumulativeScore.toFixed(2)}</td>}<td className="border p-1 text-center">{display(stats.current_class_average)}</td><td className="border p-1 text-center font-bold">{gradeBand?.label||schoolProGradeLabel(gradeScore,details?.grade_scale||[])}</td><td className="border p-1 text-center">{display(stats.current_position)}</td><td className="border p-1">{display(gradeBand?.remark||gradeBand?.overall_remark)}</td></tr>})}</tbody></table></div></div>{!rows.length&&<p className="py-8 text-center text-sm text-muted">No result records for this term and session.</p>}<section aria-label="Overall result" className="my-4 grid grid-cols-2 gap-2 rounded-xl border p-3 text-sm sm:grid-cols-4"><div><b>Total:</b> {totalScore.toFixed(1)} / {maximumTotal.toFixed(1)}</div><div><b>Average:</b> {average.toFixed(1)}%</div><div><b>Grade:</b> {schoolProGradeLabel(average,details?.grade_scale||[])}</div><div><b>Position:</b> {display(details?.rank?.class_position)} / {display(details?.rank?.class_population)}</div></section>
<section aria-label="Attendance" className="my-4 rounded-xl border p-3 text-sm"><h3 className="font-bold">Attendance and term dates</h3><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"><span>School days: {display(details?.settings?.class_days)}</span><span>Present: {details?.attendance?.recorded?display(details.attendance.present):''}</span><span>Absent: {details?.attendance?.recorded?display(details.attendance.absent):''}</span><span>Leave: {details?.attendance?.recorded?display(details.attendance.leave):''}</span><span>Term begins: {display(details?.settings?.term_start_date)}</span><span>Term ends: {display(details?.settings?.term_end_date)}</span><span>Next term: {display(calendarNextTerm||details?.settings?.next_term_begins)}</span></div></section>
<section aria-label="Behaviour and practical skills" className="my-4 grid gap-4 sm:grid-cols-2">{['affective','psychomotor'].map(type=><div key={type} className="rounded-xl border p-3"><h3 className="font-bold">{type==='affective'?'Behaviour and attitudes':'Practical skills'}</h3><table className="mt-2 w-full text-sm"><thead><tr><th className="text-left">Area</th><th className="text-right">Rating</th></tr></thead><tbody>{(details?.domains||[]).filter((d:any)=>d.type===type).map((d:any)=><tr key={d.name} className="border-t"><td className="py-1">{d.name}</td><td className="text-right">{display(d.rating)}</td></tr>)}</tbody></table></div>)}</section>
<p className="text-xs text-muted">Rating guide: {((details?.domains||[]).some((d:any)=>/^[A-F]$/.test(String(d.rating)))?"ABCDEF".split("").map((rating,i)=>({rating,description:["Excellent","Very good","Good","Satisfactory","Fair","Needs improvement"][i]})):details?.rating_scale||[]).map((r:any)=>r.rating+' — '+r.description).join('; ')||''}</p>
<section aria-label="Remarks and signatures" className="mt-4 grid gap-4 text-sm sm:grid-cols-2"><div className="rounded-xl border p-3"><h3 className="font-bold">Class teacher’s remark</h3><p className="mt-2">{display(rows.find(r=>r.teacher_comment)?.teacher_comment||details?.settings?.form_master_remark_template)}</p>{images.teacher&&<img src={images.teacher} alt="Class teacher signature" className="mt-3 h-12 max-w-full object-contain"/>}<p className="mt-3 border-t pt-2">Class teacher</p></div><div className="rounded-xl border p-3"><h3 className="font-bold">School head’s remark</h3><p className="mt-2">{display(rows.find(r=>r.head_teacher_comment)?.head_teacher_comment||details?.settings?.principal_remark_template||band(average)?.overall_remark)}</p>{images.principal&&<img src={images.principal} alt="School head signature" className="mt-3 h-12 max-w-full object-contain"/>}<p className="mt-3 border-t pt-2">{display(details?.settings?.principal_name)} · School head</p></div></section><footer className="mt-4 border-t pt-3 text-center text-xs text-muted">Generated by IHLink SchoolPro</footer></>}</article></div></Wrapper>;
}

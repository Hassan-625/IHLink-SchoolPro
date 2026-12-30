import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import ExcelJS from "exceljs";
import {saveSchoolFile,schoolFileName,XLSX_MIME} from "@/lib/schoolDownloads";
import {AcademicPeriodSelect} from '@/components/AcademicPeriodSelect';
import {ModulePage} from '@/components/ModulePage';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {supabase} from '@/lib/supabase';
import {schoolSections} from './schoolShared';
import {customerMessage} from '@/lib/customerMessage';

type ClassMetric={classId:string;className:string;arm:string|null;level:string|null;rosterCount:number;assessedCount:number;publishedSubjectRecords:number;averageScore:number|null;passedCount:number;passRate:number|null};
type SubjectMetric={subjectId:string;subjectName:string;assessedStudents:number;publishedRecords:number;averageScore:number|null;highestScore:number|null;lowestScore:number|null;classCount:number};
type GradeMetric={label:string;remark:string|null;minScore:number;maxScore:number;studentCount:number};
type ClassSubjectMetric={classId:string;className:string;level:string|null;arm:string|null;subjectId:string;subjectName:string;assessedStudents:number;publishedRecords:number;averageScore:number|null;highestScore:number|null;lowestScore:number|null};
type Analytics={schoolId:string;term:string;session:string;gradeScaleConfigured:boolean;passThreshold:number|null;summary:{rosterStudents:number;assessedStudents:number;publishedSubjectRecords:number;schoolAverage:number|null;passedStudents:number;passRate:number|null;classCount:number};classes:ClassMetric[];subjects:SubjectMetric[];classSubjects:ClassSubjectMetric[];gradeDistribution:GradeMetric[]};

const number=(value:unknown)=>Number.isFinite(Number(value))?Number(value):0;
const percent=(value:number|null|undefined)=>value===null||value===undefined?'—':`${value.toFixed(1)}%`;

export function SchoolProAcademicAnalytics(){
 const ctx=useSchoolProContext();
 const {session:workingSession}=useSchoolSession();
 const [section,setSection]=useState('all');
 const [className,setClassName]=useState('all');
 const [arm,setArm]=useState('all');
 const [term,setTerm]=useState('First Term');
 const [session,setSession]=useState('');
 const [data,setData]=useState<Analytics|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [loadedAt,setLoadedAt]=useState('');
 const requestVersion=useRef(0);

 useEffect(()=>{if(workingSession&&!session)setSession(workingSession)},[workingSession,session]);
 useEffect(()=>{requestVersion.current+=1;setBusy(false);setData(null);setNotice('');setLoadedAt('')},[ctx.schoolId,term,session]);

 const load=useCallback(async()=>{
  if(!supabase||!ctx.schoolId||!term||!session||busy)return;
  const requestId=++requestVersion.current;
  setBusy(true);setNotice('');setData(null);
  const [result,detailResult]=await Promise.all([
   supabase.rpc('schoolpro_school_academic_analytics',{p_school:ctx.schoolId,p_term:term,p_session:session}),
   supabase.rpc('schoolpro_school_academic_class_subject_analytics',{p_school:ctx.schoolId,p_term:term,p_session:session})
  ]);
  if(requestId!==requestVersion.current)return;
  setBusy(false);
  if(result.error||detailResult.error){setNotice(customerMessage(result.error?.message||detailResult.error?.message||'Academic analytics could not be loaded.'));return}
  const value=result.data as Analytics|null;
  if(!value||value.schoolId!==ctx.schoolId||value.term!==term||value.session!==session){setNotice('The analytics response did not match the selected school and academic period. Refresh and try again.');return}
  const classSubjects=Array.isArray(detailResult.data)?detailResult.data as ClassSubjectMetric[]:[];
  setData({...value,classSubjects});
  setLoadedAt(new Date().toLocaleString());
 },[ctx.schoolId,term,session,busy]);

 const availableSections=useMemo(()=>Array.from(new Set((data?.classes||[]).map(item=>item.level||'Unassigned'))).sort((a,b)=>a.localeCompare(b)),[data]);
 const sectionClasses=useMemo(()=>(data?.classes||[]).filter(item=>section==='all'||(item.level||'Unassigned')===section),[data,section]);
 const availableClassNames=useMemo(()=>Array.from(new Set(sectionClasses.map(item=>item.className))).sort((a,b)=>a.localeCompare(b)),[sectionClasses]);
 const selectedNameClasses=useMemo(()=>sectionClasses.filter(item=>className==='all'||item.className===className),[sectionClasses,className]);
 const availableArms=useMemo(()=>Array.from(new Set(selectedNameClasses.map(item=>item.arm||'Unassigned'))).sort((a,b)=>a.localeCompare(b)),[selectedNameClasses]);
 const armClasses=useMemo(()=>selectedNameClasses.filter(item=>arm==='all'||(item.arm||'Unassigned')===arm),[selectedNameClasses,arm]);
 const classId=armClasses.length===1?armClasses[0].classId:'all';
 const scopedClasses=armClasses;
 const scopeActive=section!=='all'||className!=='all'||arm!=='all';
 const scopedClassIds=useMemo(()=>new Set(scopedClasses.map(item=>item.classId)),[scopedClasses]);
 const scopedClassSubjects=useMemo(()=>(data?.classSubjects||[]).filter(item=>scopedClassIds.has(item.classId)),[data,scopedClassIds]);
 const scopedSubjects=useMemo(()=>{const grouped=new Map<string,ClassSubjectMetric[]>();for(const item of scopedClassSubjects){const rows=grouped.get(item.subjectId)||[];rows.push(item);grouped.set(item.subjectId,rows)}return Array.from(grouped.entries()).map(([subjectId,rows])=>{const assessedStudents=rows.reduce((sum,row)=>sum+number(row.assessedStudents),0);const weighted=rows.reduce((sum,row)=>sum+number(row.averageScore)*number(row.assessedStudents),0);return {subjectId,subjectName:rows[0].subjectName,assessedStudents,publishedRecords:rows.reduce((sum,row)=>sum+number(row.publishedRecords),0),averageScore:assessedStudents?weighted/assessedStudents:null,highestScore:rows.reduce<number|null>((value,row)=>row.highestScore===null?value:value===null?number(row.highestScore):Math.max(value,number(row.highestScore)),null),lowestScore:rows.reduce<number|null>((value,row)=>row.lowestScore===null?value:value===null?number(row.lowestScore):Math.min(value,number(row.lowestScore)),null),classCount:rows.filter(row=>number(row.assessedStudents)>0).length}}).sort((a,b)=>number(b.averageScore)-number(a.averageScore))},[scopedClassSubjects]);
 const scopedSummary=useMemo(()=>{const rosterStudents=scopedClasses.reduce((sum,row)=>sum+number(row.rosterCount),0);const assessedStudents=scopedClasses.reduce((sum,row)=>sum+number(row.assessedCount),0);const publishedSubjectRecords=scopedClasses.reduce((sum,row)=>sum+number(row.publishedSubjectRecords),0);const weighted=scopedClasses.reduce((sum,row)=>sum+number(row.averageScore)*number(row.assessedCount),0);const passedStudents=scopedClasses.reduce((sum,row)=>sum+number(row.passedCount),0);return {rosterStudents,assessedStudents,publishedSubjectRecords,schoolAverage:assessedStudents?weighted/assessedStudents:null,passedStudents,passRate:assessedStudents&&data?.passThreshold!==null?passedStudents/assessedStudents*100:null,classCount:scopedClasses.length}},[scopedClasses,data]);
 const scopedGradeKey=useMemo(()=>JSON.stringify({section,className,arm,classIds:scopedClasses.map(item=>item.classId).sort()}),[section,className,arm,scopedClasses]);
 const [scopedGradeResult,setScopedGradeResult]=useState<{key:string;rows:GradeMetric[]}>({key:'',rows:[]});
 const [gradeDistributionLoading,setGradeDistributionLoading]=useState(false);
 const scopedGradeDistribution=useMemo(()=>scopedGradeResult.key===scopedGradeKey?scopedGradeResult.rows:[],[scopedGradeResult,scopedGradeKey]);
 useEffect(()=>{
  if(!data||!supabase||!ctx.schoolId){setScopedGradeResult({key:scopedGradeKey,rows:[]});setGradeDistributionLoading(false);return}
  let active=true;
  setScopedGradeResult({key:scopedGradeKey,rows:[]});
  setGradeDistributionLoading(true);
  const loadGrades=async()=>{
   const targets=className==='all'?[null,...[]]:scopedClasses.map(item=>item.classId);
   if(!targets.length){setGradeDistributionLoading(false);setScopedGradeResult({key:scopedGradeKey,rows:[]});return}
   const results=await Promise.all(targets.map(pClass=>supabase.rpc('schoolpro_school_academic_grade_distribution',{p_school:ctx.schoolId,p_term:term,p_session:session,p_section:section,p_arm:arm,p_class:pClass})));
   if(!active)return;
   setGradeDistributionLoading(false);
   const issue=results.find(result=>result.error)?.error;
   if(issue){setScopedGradeResult({key:scopedGradeKey,rows:[]});setNotice(customerMessage(issue.message));return}
   if(targets.length===1&&targets[0]===null){const rows=results[0].data;setScopedGradeResult({key:scopedGradeKey,rows:Array.isArray(rows)?rows as GradeMetric[]:[]});return}
   const grouped=new Map<string,GradeMetric>();
   for(const result of results){for(const row of (Array.isArray(result.data)?result.data:[]) as GradeMetric[]){const key=row.label;const current=grouped.get(key);grouped.set(key,current?{...current,studentCount:number(current.studentCount)+number(row.studentCount)}:{...row})}}
   setScopedGradeResult({key:scopedGradeKey,rows:Array.from(grouped.values()).sort((x,y)=>x.minScore-y.minScore)});
  };
  void loadGrades();
  return()=>{active=false};
 },[data,ctx.schoolId,term,session,scopedGradeKey,section,arm,classId]);
 const scopedData=useMemo(()=>data?{...data,summary:scopedSummary,classes:scopedClasses,subjects:scopedSubjects,classSubjects:scopedClassSubjects,gradeDistribution:scopedGradeDistribution}:null,[data,scopedSummary,scopedClasses,scopedSubjects,scopedClassSubjects,scopedGradeDistribution]);
 useEffect(()=>{if(section!=='all'&&!availableSections.includes(section))setSection('all')},[availableSections,section]);
 useEffect(()=>{if(className!=='all'&&!availableClassNames.includes(className))setClassName('all')},[availableClassNames,className]);
 useEffect(()=>{if(arm!=='all'&&!availableArms.includes(arm))setArm('all')},[availableArms,arm]);
 const coverage=useMemo(()=>scopedSummary.rosterStudents?scopedSummary.assessedStudents/scopedSummary.rosterStudents*100:0,[scopedSummary]);
 const gradeTotal=useMemo(()=>scopedData?.gradeDistribution.reduce((sum,grade)=>sum+number(grade.studentCount),0)||0,[scopedData]);

 async function downloadWorkbook(){
  const exportData=data;
  const exportScopedData=scopedData;
  if(!exportScopedData||!exportData)return;
  try{
   const book=new ExcelJS.Workbook();
   book.creator='SchoolPro';
   const summary=book.addWorksheet('Overview');
   summary.addRows([
    [ctx.schoolName||'School','Academic Analytics'],
    ['Academic session',session],['Term',term],['Section filter',section],['Class filter',className],['Arm filter',arm],
    ['Roster students',exportScopedData.summary.rosterStudents],
    ['Students assessed',exportScopedData.summary.assessedStudents],
    ['Roster coverage (%)',Number(coverage.toFixed(1))],
    ['School average',exportScopedData.summary.schoolAverage??''],
    ['Passed students',exportData.gradeScaleConfigured?exportScopedData.summary.passedStudents:''],
    ['Pass rate (%)',exportData.gradeScaleConfigured?exportScopedData.summary.passRate??'':''],
    ['Published subject records',exportScopedData.summary.publishedSubjectRecords],
    ['Classes in scope',exportScopedData.summary.classCount],
    ['Grade scale configured',exportData.gradeScaleConfigured?'Yes':'No'],
    ['Pass threshold',exportData.passThreshold??'']
   ]);
   const classes=book.addWorksheet('Class Comparison');
   classes.addRow(['Class','Section','Arm','Roster','Assessed','Published records','Average','Passed','Pass rate']);
   for(const row of exportScopedData.classes)classes.addRow([row.className,row.level||'',row.arm||'',row.rosterCount,row.assessedCount,row.publishedSubjectRecords,row.averageScore??'',row.passedCount,row.passRate??'']);
   const subjects=book.addWorksheet('Subject Comparison');
   subjects.addRow(['Subject','Students assessed','Published records','Average','Highest','Lowest','Classes']);
   for(const row of exportScopedData.subjects)subjects.addRow([row.subjectName,row.assessedStudents,row.publishedRecords,row.averageScore??'',row.highestScore??'',row.lowestScore??'',row.classCount]);
   const grades=book.addWorksheet('Grade Distribution');
   grades.addRow(['Grade','Remark','Minimum score','Maximum score','Students']);
   for(const row of exportScopedData.gradeDistribution)grades.addRow([row.label,row.remark||'',row.minScore,row.maxScore,row.studentCount]);
   const classSubjects=book.addWorksheet('Class Subject Detail');
   classSubjects.addRow(['Class','Section','Arm','Subject','Students assessed','Published records','Average','Highest','Lowest']);
   for(const row of exportScopedData.classSubjects)classSubjects.addRow([row.className,row.level||'',row.arm||'',row.subjectName,row.assessedStudents,row.publishedRecords,row.averageScore??'',row.highestScore??'',row.lowestScore??'']);
   for(const sheet of book.worksheets){sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach((column:any,index:number)=>column.width=index===0?30:20);}
   const saved=await saveSchoolFile(new Blob([await book.xlsx.writeBuffer()],{type:XLSX_MIME}),schoolFileName([ctx.schoolName,term,session,'Academic Analytics'],'xlsx'));
   if(!saved)setNotice('Workbook download was cancelled.');
  }catch{setNotice('The academic analytics workbook could not be generated. Please try again.')}
 }
 const topSubjects=useMemo(()=>[...(scopedData?.subjects||[])].sort((a,b)=>number(b.averageScore)-number(a.averageScore)),[scopedData]);

 return <ModulePage product="schoolpro" sections={schoolSections} title="Academic Analytics" description="Review aggregated school, class, section and subject performance for an explicitly selected academic session and term. Only published and locked results are included." userName={ctx.schoolName||'SchoolPro'} userRole={ctx.role} metrics={[
  {label:'Students assessed',value:scopedData?String(scopedData.summary.assessedStudents):'—'},
  {label:'School average',value:scopedData?percent(scopedData.summary.schoolAverage):'—'},
  {label:'Pass rate',value:scopedData?percent(scopedData.summary.passRate):'—'},
  {label:'Published score records',value:scopedData?String(scopedData.summary.publishedSubjectRecords):'—'}
 ]}>
  <Card>
   <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-5">
    <label className="min-w-0 text-sm font-semibold">Section<select aria-label="Analytics section" value={section} onChange={e=>{setSection(e.target.value);setClassName('all');setArm('all')}} className="mt-1 w-full rounded-lg border bg-white p-3 text-sm"><option value="all">All sections</option>{availableSections.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label className="min-w-0 text-sm font-semibold">Class<select aria-label="Analytics class" value={className} onChange={e=>{setClassName(e.target.value);setArm('all')}} className="mt-1 w-full rounded-lg border bg-white p-3 text-sm"><option value="all">All classes</option>{availableClassNames.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label className="min-w-0 text-sm font-semibold">Arm<select aria-label="Analytics arm" value={arm} onChange={e=>setArm(e.target.value)} disabled={className==='all'} className="mt-1 w-full rounded-lg border bg-white p-3 text-sm disabled:opacity-50"><option value="all">All arms</option>{availableArms.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <AcademicPeriodSelect kind="term" label="Term" value={term} onChange={e=>setTerm(e.target.value)} updateWorkingSession={false}/>
    <AcademicPeriodSelect kind="session" label="Academic session" value={session} onChange={e=>setSession(e.target.value)}/>
   </div>
   <div className="mt-3"><Button className="w-full" disabled={busy||!ctx.schoolId||!term||!session} onClick={()=>void load()}>{busy?'Loading analytics…':'Generate analytics'}</Button></div>
   {notice&&<p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{notice}</p>}
   {!ctx.schoolId&&<p className="mt-3 text-sm text-muted">Select a school workspace to continue.</p>}
  </Card>

  {data&&scopedData&&<><style>{`@media print{@page{size:landscape;margin:12mm}body *{visibility:hidden!important}.schoolpro-academic-analytics-print,.schoolpro-academic-analytics-print *{visibility:visible!important}.schoolpro-academic-analytics-print{position:absolute!important;inset:0!important;width:100%!important;padding:0!important;color:#111!important;background:#fff!important}.schoolpro-academic-analytics-print button{display:none!important}.schoolpro-academic-analytics-print .overflow-x-auto{overflow:visible!important}.schoolpro-academic-analytics-print table{width:100%!important;min-width:0!important;border-collapse:collapse!important;font-size:8pt!important}.schoolpro-academic-analytics-print th,.schoolpro-academic-analytics-print td{padding:4px!important;border:1px solid #999!important;white-space:normal!important}.schoolpro-academic-analytics-print thead{display:table-header-group}.schoolpro-academic-analytics-print tr{break-inside:avoid;page-break-inside:avoid}.schoolpro-academic-analytics-print [class*=grid]{break-inside:avoid}.schoolpro-academic-analytics-print .rounded-xl{box-shadow:none!important;background:#fff!important}}`}</style><div className="schoolpro-academic-analytics-print space-y-5"><header className="border-b pb-3"><h1 className="text-xl font-bold">{ctx.schoolName||'School'} — Academic Analytics</h1><p className="text-sm">{term} · {session}</p><p className="text-xs">Generated {loadedAt} · Published and locked results only</p></header>
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">{term} · {session}</h2><p className="text-xs text-muted">Scope: {[section==='all'?'All sections':section,className==='all'?'All classes':className,arm==='all'?'All arms':arm].join(' · ')}</p><p className="text-xs text-muted">Generated {loadedAt}. Only published, locked result rows are counted.</p></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border px-3 py-1 text-xs">{scopedData.summary.classCount} classes in scope</span><Button variant="secondary" onClick={()=>window.print()}>Print / Save PDF</Button><Button variant="secondary" disabled={gradeDistributionLoading} onClick={()=>void downloadWorkbook()}>{gradeDistributionLoading?'Preparing workbook…':'Download Excel workbook'}</Button></div></div>
   <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <Card><p className="text-xs text-muted">Roster coverage</p><p className="mt-1 text-2xl font-bold tabular-nums">{coverage.toFixed(1)}%</p><p className="mt-1 text-xs text-muted">{scopedData.summary.assessedStudents} of {scopedData.summary.rosterStudents} rostered students</p></Card>
    <Card><p className="text-xs text-muted">Passed students</p><p className="mt-1 text-2xl font-bold tabular-nums">{data.gradeScaleConfigured?scopedData.summary.passedStudents:'—'}</p><p className="mt-1 text-xs text-muted">{data.passThreshold===null?'Pass threshold unavailable':`Pass threshold: ${data.passThreshold}%`}</p></Card>
    <Card><p className="text-xs text-muted">Classes with published results</p><p className="mt-1 text-2xl font-bold tabular-nums">{scopedData.classes.filter(item=>item.assessedCount>0).length}</p><p className="mt-1 text-xs text-muted">Of {scopedData.summary.classCount} classes in scope</p></Card>
    <Card><p className="text-xs text-muted">Subjects with published results</p><p className="mt-1 text-2xl font-bold tabular-nums">{scopedData.subjects.length}</p><p className="mt-1 text-xs text-muted">Across {scopedData.summary.classCount} classes</p></Card>
   </div>
   {scopedData.summary.assessedStudents<scopedData.summary.rosterStudents&&<p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Incomplete result coverage: {scopedData.summary.rosterStudents-scopedData.summary.assessedStudents} rostered students do not yet have published, locked results for this period. They are excluded from averages and pass-rate denominators.</p>}
   {!data.gradeScaleConfigured&&<p role="status" className="rounded-lg border p-3 text-sm">No active school grade scale is configured. Grade distribution and pass-rate are withheld rather than applying a default scale.</p>}
   {data.gradeScaleConfigured&&gradeTotal<scopedData.summary.assessedStudents&&<p role="status" className="rounded-lg border p-3 text-sm">Grade coverage is incomplete: {scopedData.summary.assessedStudents-gradeTotal} assessed students in the selected scope fall outside the active grade bands and are shown as ungraded.</p>}
   <div className="grid gap-5 xl:grid-cols-2">
    {data.gradeScaleConfigured&&<Card><h3 className="font-bold">Grade distribution</h3><p className="mt-1 text-xs text-muted">Student averages classified with the active school grade scale.</p><div className="mt-4 space-y-3">{scopedData.gradeDistribution.map(grade=><div key={grade.label} className="grid grid-cols-[52px_1fr_44px] items-center gap-3 text-sm"><span className="font-semibold">{grade.label}</span><div className="h-3 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-indigo-500" style={{width:gradeTotal?number(grade.studentCount)/gradeTotal*100+'%':'0%'}}/></div><span className="text-right tabular-nums">{grade.studentCount}</span></div>)}{!scopedData.gradeDistribution.length&&<p className="text-sm text-muted">No active grade bands are available.</p>}</div></Card>
     }
    <Card><h3 className="font-bold">Subject performance</h3><p className="mt-1 text-xs text-muted">Averages use official published marks only.</p><div className="mt-4 space-y-4">{topSubjects.map(subject=><div key={subject.subjectId}><div className="mb-1 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{subject.subjectName}</span><span className="tabular-nums">{percent(subject.averageScore)} · {subject.assessedStudents} assessed</span></div><div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-blue-600" style={{width:Math.max(0,Math.min(100,number(subject.averageScore)))+'%'}}/></div></div>)}{!topSubjects.length&&<p className="text-sm text-muted">No published subject results are available for this period.</p>}</div></Card>
   </div>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Class and section comparison</h3><p className="mt-1 text-xs text-muted">No student names, admission numbers or individual marks are returned in this view.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Class','Section','Roster','Assessed','Published records','Average','Pass rate'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{scopedData.classes.map(item=><tr key={item.classId} className="border-t"><td className="p-3 font-medium">{item.className}</td><td className="p-3">{item.level||'—'} {item.arm||''}</td><td className="p-3 tabular-nums">{item.rosterCount}</td><td className="p-3 tabular-nums">{item.assessedCount}</td><td className="p-3 tabular-nums">{item.publishedSubjectRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.passRate)}</td></tr>)}</tbody></table>{!scopedData.classes.length&&<p className="p-8 text-center text-sm text-muted">No classes are available for this school.</p>}</div></Card>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Subject comparison</h3></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Subject','Students assessed','Published records','Average','Highest','Lowest','Classes'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{scopedData.subjects.map(item=><tr key={item.subjectId} className="border-t"><td className="p-3 font-medium">{item.subjectName}</td><td className="p-3 tabular-nums">{item.assessedStudents}</td><td className="p-3 tabular-nums">{item.publishedRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.highestScore)}</td><td className="p-3 tabular-nums">{percent(item.lowestScore)}</td><td className="p-3 tabular-nums">{item.classCount}</td></tr>)}</tbody></table>{!scopedData.subjects.length&&<p className="p-8 text-center text-sm text-muted">No subject results are available for this period.</p>}</div></Card>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Subject performance by class and arm</h3><p className="mt-1 text-xs text-muted">Compare each subject across the historical class and arm in the selected session. Only published, locked marks are included.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Class','Section','Arm','Subject','Assessed','Published records','Average','Highest','Lowest'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{scopedData.classSubjects.map(item=><tr key={item.classId+'-'+item.subjectId} className="border-t"><td className="p-3 font-medium">{item.className}</td><td className="p-3">{item.level||'—'}</td><td className="p-3">{item.arm||'—'}</td><td className="p-3">{item.subjectName}</td><td className="p-3 tabular-nums">{item.assessedStudents}</td><td className="p-3 tabular-nums">{item.publishedRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.highestScore)}</td><td className="p-3 tabular-nums">{percent(item.lowestScore)}</td></tr>)}</tbody></table>{!scopedData.classSubjects.length&&<p className="p-8 text-center text-sm text-muted">No class-by-subject results are available for this period.</p>}</div></Card>

  </div></>}
 </ModulePage>;
}

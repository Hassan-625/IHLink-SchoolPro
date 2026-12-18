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

 const coverage=useMemo(()=>data?.summary.rosterStudents?data.summary.assessedStudents/data.summary.rosterStudents*100:0,[data]);
 const gradeTotal=useMemo(()=>data?.gradeDistribution.reduce((sum,grade)=>sum+number(grade.studentCount),0)||0,[data]);

 async function downloadWorkbook(){
  if(!data)return;
  try{
   const book=new ExcelJS.Workbook();
   book.creator='SchoolPro';
   const summary=book.addWorksheet('Overview');
   summary.addRows([
    [ctx.schoolName||'School','Academic Analytics'],
    ['Academic session',session],['Term',term],
    ['Roster students',data.summary.rosterStudents],
    ['Students assessed',data.summary.assessedStudents],
    ['Roster coverage (%)',Number(coverage.toFixed(1))],
    ['School average',data.summary.schoolAverage??''],
    ['Passed students',data.gradeScaleConfigured?data.summary.passedStudents:''],
    ['Pass rate (%)',data.gradeScaleConfigured?data.summary.passRate??'':''],
    ['Published subject records',data.summary.publishedSubjectRecords],
    ['Classes in scope',data.summary.classCount],
    ['Grade scale configured',data.gradeScaleConfigured?'Yes':'No'],
    ['Pass threshold',data.passThreshold??'']
   ]);
   const classes=book.addWorksheet('Class Comparison');
   classes.addRow(['Class','Section','Arm','Roster','Assessed','Published records','Average','Passed','Pass rate']);
   for(const row of data.classes)classes.addRow([row.className,row.level||'',row.arm||'',row.rosterCount,row.assessedCount,row.publishedSubjectRecords,row.averageScore??'',row.passedCount,row.passRate??'']);
   const subjects=book.addWorksheet('Subject Comparison');
   subjects.addRow(['Subject','Students assessed','Published records','Average','Highest','Lowest','Classes']);
   for(const row of data.subjects)subjects.addRow([row.subjectName,row.assessedStudents,row.publishedRecords,row.averageScore??'',row.highestScore??'',row.lowestScore??'',row.classCount]);
   const grades=book.addWorksheet('Grade Distribution');
   grades.addRow(['Grade','Remark','Minimum score','Maximum score','Students']);
   for(const row of data.gradeDistribution)grades.addRow([row.label,row.remark||'',row.minScore,row.maxScore,row.studentCount]);
   const classSubjects=book.addWorksheet('Class Subject Detail');
   classSubjects.addRow(['Class','Section','Arm','Subject','Students assessed','Published records','Average','Highest','Lowest']);
   for(const row of data.classSubjects)classSubjects.addRow([row.className,row.level||'',row.arm||'',row.subjectName,row.assessedStudents,row.publishedRecords,row.averageScore??'',row.highestScore??'',row.lowestScore??'']);
   for(const sheet of book.worksheets){sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach((column:any,index:number)=>column.width=index===0?30:20);}
   const saved=await saveSchoolFile(new Blob([await book.xlsx.writeBuffer()],{type:XLSX_MIME}),schoolFileName([ctx.schoolName,term,session,'Academic Analytics'],'xlsx'));
   if(!saved)setNotice('Workbook download was cancelled.');
  }catch{setNotice('The academic analytics workbook could not be generated. Please try again.')}
 }
 const topSubjects=useMemo(()=>[...(data?.subjects||[])].sort((a,b)=>number(b.averageScore)-number(a.averageScore)),[data]);

 return <ModulePage product="schoolpro" sections={schoolSections} title="Academic Analytics" description="Review aggregated school, class, section and subject performance for an explicitly selected academic session and term. Only published and locked results are included." userName={ctx.schoolName||'SchoolPro'} userRole={ctx.role} metrics={[
  {label:'Students assessed',value:data?String(data.summary.assessedStudents):'—'},
  {label:'School average',value:data?percent(data.summary.schoolAverage):'—'},
  {label:'Pass rate',value:data?percent(data.summary.passRate):'—'},
  {label:'Published score records',value:data?String(data.summary.publishedSubjectRecords):'—'}
 ]}>
  <Card>
   <div className="grid min-w-0 gap-3 md:grid-cols-3">
    <AcademicPeriodSelect kind="term" label="Term" value={term} onChange={e=>setTerm(e.target.value)} updateWorkingSession={false}/>
    <AcademicPeriodSelect kind="session" label="Academic session" value={session} onChange={e=>setSession(e.target.value)}/>
    <div className="flex items-end"><Button className="w-full" disabled={busy||!ctx.schoolId||!term||!session} onClick={()=>void load()}>{busy?'Loading analytics…':'Generate analytics'}</Button></div>
   </div>
   {notice&&<p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{notice}</p>}
   {!ctx.schoolId&&<p className="mt-3 text-sm text-muted">Select a school workspace to continue.</p>}
  </Card>

  {data&&<><style>{`@media print{@page{size:landscape;margin:12mm}body *{visibility:hidden!important}.schoolpro-academic-analytics-print,.schoolpro-academic-analytics-print *{visibility:visible!important}.schoolpro-academic-analytics-print{position:absolute!important;inset:0!important;width:100%!important;padding:0!important;color:#111!important;background:#fff!important}.schoolpro-academic-analytics-print button{display:none!important}.schoolpro-academic-analytics-print .overflow-x-auto{overflow:visible!important}.schoolpro-academic-analytics-print table{width:100%!important;min-width:0!important;border-collapse:collapse!important;font-size:8pt!important}.schoolpro-academic-analytics-print th,.schoolpro-academic-analytics-print td{padding:4px!important;border:1px solid #999!important;white-space:normal!important}.schoolpro-academic-analytics-print thead{display:table-header-group}.schoolpro-academic-analytics-print tr{break-inside:avoid;page-break-inside:avoid}.schoolpro-academic-analytics-print [class*=grid]{break-inside:avoid}.schoolpro-academic-analytics-print .rounded-xl{box-shadow:none!important;background:#fff!important}}`}</style><div className="schoolpro-academic-analytics-print space-y-5"><header className="border-b pb-3"><h1 className="text-xl font-bold">{ctx.schoolName||'School'} — Academic Analytics</h1><p className="text-sm">{term} · {session}</p><p className="text-xs">Generated {loadedAt} · Published and locked results only</p></header>
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">{term} · {session}</h2><p className="text-xs text-muted">Generated {loadedAt}. Only published, locked result rows are counted.</p></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border px-3 py-1 text-xs">{data.summary.classCount} classes in scope</span><Button variant="secondary" onClick={()=>window.print()}>Print / Save PDF</Button><Button variant="secondary" onClick={()=>void downloadWorkbook()}>Download Excel workbook</Button></div></div>
   <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <Card><p className="text-xs text-muted">Roster coverage</p><p className="mt-1 text-2xl font-bold tabular-nums">{coverage.toFixed(1)}%</p><p className="mt-1 text-xs text-muted">{data.summary.assessedStudents} of {data.summary.rosterStudents} rostered students</p></Card>
    <Card><p className="text-xs text-muted">Passed students</p><p className="mt-1 text-2xl font-bold tabular-nums">{data.gradeScaleConfigured?data.summary.passedStudents:'—'}</p><p className="mt-1 text-xs text-muted">{data.passThreshold===null?'Pass threshold unavailable':`Pass threshold: ${data.passThreshold}%`}</p></Card>
    <Card><p className="text-xs text-muted">Classes with published results</p><p className="mt-1 text-2xl font-bold tabular-nums">{data.classes.filter(item=>item.assessedCount>0).length}</p><p className="mt-1 text-xs text-muted">Of {data.summary.classCount} classes in scope</p></Card>
    <Card><p className="text-xs text-muted">Subjects with published results</p><p className="mt-1 text-2xl font-bold tabular-nums">{data.subjects.length}</p><p className="mt-1 text-xs text-muted">Across {data.summary.classCount} classes</p></Card>
   </div>
   {data.summary.assessedStudents<data.summary.rosterStudents&&<p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Incomplete result coverage: {data.summary.rosterStudents-data.summary.assessedStudents} rostered students do not yet have published, locked results for this period. They are excluded from averages and pass-rate denominators.</p>}
   {!data.gradeScaleConfigured&&<p role="status" className="rounded-lg border p-3 text-sm">No active school grade scale is configured. Grade distribution and pass-rate are withheld rather than applying a default scale.</p>}
   {data.gradeScaleConfigured&&gradeTotal<data.summary.assessedStudents&&<p role="status" className="rounded-lg border p-3 text-sm">Grade coverage is incomplete: {data.summary.assessedStudents-gradeTotal} assessed students fall outside the active grade bands and are shown as ungraded.</p>}
   <div className="grid gap-5 xl:grid-cols-2">
    <Card><h3 className="font-bold">Grade distribution</h3><p className="mt-1 text-xs text-muted">Student averages classified with the active school grade scale.</p><div className="mt-4 space-y-3">{data.gradeDistribution.map(grade=><div key={grade.label} className="grid grid-cols-[52px_1fr_44px] items-center gap-3 text-sm"><span className="font-semibold">{grade.label}</span><div className="h-3 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-indigo-500" style={{width:gradeTotal?number(grade.studentCount)/gradeTotal*100+'%':'0%'}}/></div><span className="text-right tabular-nums">{grade.studentCount}</span></div>)}{!data.gradeDistribution.length&&<p className="text-sm text-muted">No active grade bands are available.</p>}</div></Card>
    <Card><h3 className="font-bold">Subject performance</h3><p className="mt-1 text-xs text-muted">Averages use official published marks only.</p><div className="mt-4 space-y-4">{topSubjects.map(subject=><div key={subject.subjectId}><div className="mb-1 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{subject.subjectName}</span><span className="tabular-nums">{percent(subject.averageScore)} · {subject.assessedStudents} assessed</span></div><div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-blue-600" style={{width:Math.max(0,Math.min(100,number(subject.averageScore)))+'%'}}/></div></div>)}{!topSubjects.length&&<p className="text-sm text-muted">No published subject results are available for this period.</p>}</div></Card>
   </div>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Class and section comparison</h3><p className="mt-1 text-xs text-muted">No student names, admission numbers or individual marks are returned in this view.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Class','Section','Roster','Assessed','Published records','Average','Pass rate'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{data.classes.map(item=><tr key={item.classId} className="border-t"><td className="p-3 font-medium">{item.className}</td><td className="p-3">{item.level||'—'} {item.arm||''}</td><td className="p-3 tabular-nums">{item.rosterCount}</td><td className="p-3 tabular-nums">{item.assessedCount}</td><td className="p-3 tabular-nums">{item.publishedSubjectRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.passRate)}</td></tr>)}</tbody></table>{!data.classes.length&&<p className="p-8 text-center text-sm text-muted">No classes are available for this school.</p>}</div></Card>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Subject comparison</h3></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Subject','Students assessed','Published records','Average','Highest','Lowest','Classes'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{data.subjects.map(item=><tr key={item.subjectId} className="border-t"><td className="p-3 font-medium">{item.subjectName}</td><td className="p-3 tabular-nums">{item.assessedStudents}</td><td className="p-3 tabular-nums">{item.publishedRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.highestScore)}</td><td className="p-3 tabular-nums">{percent(item.lowestScore)}</td><td className="p-3 tabular-nums">{item.classCount}</td></tr>)}</tbody></table>{!data.subjects.length&&<p className="p-8 text-center text-sm text-muted">No subject results are available for this period.</p>}</div></Card>
   <Card padding="none" className="overflow-hidden"><div className="border-b p-4"><h3 className="font-bold">Subject performance by class and arm</h3><p className="mt-1 text-xs text-muted">Compare each subject across the historical class and arm in the selected session. Only published, locked marks are included.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-gray-50"><tr>{['Class','Section','Arm','Subject','Assessed','Published records','Average','Highest','Lowest'].map(label=><th key={label} className="p-3 text-xs uppercase text-muted">{label}</th>)}</tr></thead><tbody>{data.classSubjects.map(item=><tr key={item.classId+'-'+item.subjectId} className="border-t"><td className="p-3 font-medium">{item.className}</td><td className="p-3">{item.level||'—'}</td><td className="p-3">{item.arm||'—'}</td><td className="p-3">{item.subjectName}</td><td className="p-3 tabular-nums">{item.assessedStudents}</td><td className="p-3 tabular-nums">{item.publishedRecords}</td><td className="p-3 tabular-nums">{percent(item.averageScore)}</td><td className="p-3 tabular-nums">{percent(item.highestScore)}</td><td className="p-3 tabular-nums">{percent(item.lowestScore)}</td></tr>)}</tbody></table>{!data.classSubjects.length&&<p className="p-8 text-center text-sm text-muted">No class-by-subject results are available for this period.</p>}</div></Card>

  </div></>}
 </ModulePage>;
}

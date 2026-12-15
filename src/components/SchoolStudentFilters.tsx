import {useEffect,useMemo,useState} from 'react';
import {schoolSessionStudents} from '@/lib/schoolSessionStudents';
import {supabase} from '@/lib/supabase';
import {schoolSection,studentClass,filterSchoolStudents,type SchoolClass} from '@/lib/schoolClassFilters';
const EMPTY:FilterStudent[]=[];
export type FilterStudent={id:string;class_id?:string|null;class_name?:string|null;class_level?:string|null};
export function SchoolStudentFilters({schoolId,students,onChange,onActiveChange,requireClass=false,session,allowedClassIds}:{schoolId:string|null;students:FilterStudent[];onChange:(ids:string[])=>void;onActiveChange?:(active:boolean)=>void;requireClass?:boolean;session?:string;allowedClassIds?:string[]|null}){
 const scopedStudents=useMemo(()=>allowedClassIds==null?students:students.filter(s=>s.class_id&&allowedClassIds.includes(s.class_id)),[students,allowedClassIds]);
 const [sessionRows,setSessionRows]=useState<FilterStudent[]|null>(null),[historyError,setHistoryError]=useState('');
 useEffect(()=>{let active=true;setSessionRows(null);setHistoryError('');if(session!==undefined&&schoolId)void schoolSessionStudents(schoolId,session,scopedStudents).then(rows=>{if(active)setSessionRows(rows)}).catch(()=>{if(active){setSessionRows([]);setHistoryError('The selected session could not be loaded. Please try again.')}});return()=>{active=false}},[schoolId,session,scopedStudents]);
 const roster=session===undefined?scopedStudents:sessionRows||EMPTY;
 const [classes,setClasses]=useState<SchoolClass[]>([]),[section,setSection]=useState(''),[classId,setClassId]=useState(''),[arm,setArm]=useState('');
 useEffect(()=>{let active=true;setClasses([]);setSection('');setClassId('');setArm('');if(schoolId&&supabase){let query=supabase.from('schoolpro_classes').select('id,name,arm,level').eq('school_id',schoolId);if(allowedClassIds!=null){if(!allowedClassIds.length){setClasses([]);return()=>{active=false}}query=query.in('id',allowedClassIds);}void query.order('name').then(r=>{if(active)setClasses(r.data||[])});}return()=>{active=false}},[schoolId,allowedClassIds]);
 const scopedClasses=classes;
 const scopedRoster=roster;
 const options=useMemo(()=>{const map=new Map<string,{id:string;name:string;section:string}>();for(const c of scopedClasses)map.set(c.id,{id:c.id,name:[c.name,c.arm].filter(Boolean).join(' '),section:schoolSection(c.level,c.name)});for(const s of scopedRoster){const c=studentClass(s,scopedClasses),id=c?.id||s.class_name||'';if(id)map.set(id,{id,name:c?[c.name,c.arm].filter(Boolean).join(' '):s.class_name||'',section:schoolSection(c?.level||s.class_level,c?.name||s.class_name||'')})}return [...map.values()]},[scopedClasses,scopedRoster]);
 const groups=useMemo(()=>[...new Set(options.filter(c=>!section||c.section===section).map(c=>scopedClasses.find(x=>x.id===c.id)?.name||c.name))],[options,scopedClasses,section]);
 const arms=useMemo(()=>options.filter(c=>c.section===section&&(scopedClasses.find(x=>x.id===c.id)?.name||c.name)===classId).map(c=>({id:c.id,arm:scopedClasses.find(x=>x.id===c.id)?.arm||''})),[options,scopedClasses,section,classId]);
 const hasArms=arms.some(c=>c.arm);
 const visible=useMemo(()=>filterSchoolStudents(scopedRoster,scopedClasses,{section,className:classId,armId:arm,requireClass}).map(s=>s.id),[scopedRoster,scopedClasses,section,classId,arm,requireClass]);
 useEffect(()=>{onChange(visible)},[visible,onChange]);
 return <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
  {historyError&&<p role="alert" className="text-sm sm:col-span-3">{historyError}</p>}<label className="min-w-0 text-xs font-semibold">Section<select aria-label="School section" className="mt-1 w-full min-w-0 rounded-lg border p-2.5 text-sm" value={section} onChange={e=>{const next=e.target.value;setSection(next);setClassId('');setArm('');onActiveChange?.(Boolean(next||requireClass));onChange([])}}><option value="">{requireClass?'Select section':'All sections'}</option>{[...new Set(options.map(c=>c.section))].map(x=><option key={x}>{x}</option>)}</select></label>
  <label className="min-w-0 text-xs font-semibold">Class<select aria-label="School class" disabled={!section} className="mt-1 w-full min-w-0 rounded-lg border p-2.5 text-sm disabled:opacity-50" value={classId} onChange={e=>{const next=e.target.value;setClassId(next);setArm('');onActiveChange?.(Boolean(section||next||requireClass));onChange([])}}><option value="">{requireClass?'Select class':'All classes'}</option>{groups.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
  {hasArms&&<label className="min-w-0 text-xs font-semibold">Class arm<select aria-label="School class arm" className="mt-1 w-full min-w-0 rounded-lg border p-2.5 text-sm" value={arm} onChange={e=>{const next=e.target.value;setArm(next);onActiveChange?.(Boolean(section||classId||next||requireClass));onChange([])}}><option value="">{requireClass?'Select arm':'All arms'}</option>{arms.map(c=><option key={c.id} value={c.id}>{c.arm||'Main class'}</option>)}</select></label>}
 </div>
}

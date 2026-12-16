import {useMemo,useState} from 'react';
import {schoolSection,type SchoolClass} from '@/lib/schoolClassFilters';

export function SchoolClassNameSelect({classes,value,onChange}:{classes:SchoolClass[];value:string;onChange:(name:string)=>void}){
 const [section,setSection]=useState('');
 const sections=useMemo(()=>Array.from(new Set(classes.map(c=>schoolSection(c.level,c.name)))),[classes]);
 const names=useMemo(()=>Array.from(new Set(classes.filter(c=>!section||schoolSection(c.level,c.name)===section).map(c=>c.name))).sort(),[classes,section]);
 return <div className="grid min-w-0 gap-2">
  <label className="text-xs font-semibold">Section<select aria-label="Candidate section" className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm" value={section} onChange={e=>{setSection(e.target.value);onChange('')}}><option value="">All eligible sections</option>{sections.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
  <label className="text-xs font-semibold">Class<select aria-label="Candidate class" className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm" value={value} onChange={e=>onChange(e.target.value)}><option value="">Select class</option>{names.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
  <p className="text-xs text-muted">Candidate selection includes every arm of this class.</p>
 </div>;
}

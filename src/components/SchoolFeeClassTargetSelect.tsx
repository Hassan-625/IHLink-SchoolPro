import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {schoolSection,type SchoolClass} from '@/lib/schoolClassFilters';

/** Selects a class level/name once; fee schedules apply to every arm of that class. */
export function SchoolFeeClassTargetSelect({schoolId,value,onChange,onTargetsChange}:{schoolId:string;value:string;onChange:(name:string)=>void;onTargetsChange?:(names:string[])=>void}){
 const [section,setSection]=useState('');const [className,setClassName]=useState('');const [classes,setClasses]=useState<SchoolClass[]>([]);
 useEffect(()=>{let active=true;setClasses([]);setSection('');setClassName('');onChange('');onTargetsChange?.([]);if(supabase&&schoolId)void supabase.from('schoolpro_classes').select('id,name,arm,level').eq('school_id',schoolId).order('name').then(r=>{if(active)setClasses((r.data||[]) as SchoolClass[])});return()=>{active=false}},[schoolId]);
 const sections=useMemo(()=>Array.from(new Set(classes.map(c=>schoolSection(c.level,c.name)))),[classes]);
 const names=useMemo(()=>Array.from(new Set(classes.filter(c=>!section||schoolSection(c.level,c.name)===section).map(c=>c.name))).sort(),[classes,section]);
 const selectSection=(next:string)=>{setSection(next);setClassName('');onChange('');const targets=Array.from(new Set(classes.filter(c=>!next||schoolSection(c.level,c.name)===next).map(c=>c.name)));onTargetsChange?.(targets)};
 const selectClass=(next:string)=>{setClassName(next);onChange(next);onTargetsChange?.(next?[next]:[])};
 return <div className="grid min-w-0 gap-2"><label className="text-xs font-semibold">Section<select aria-label="Fee structure section" className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm" value={section} onChange={e=>selectSection(e.target.value)}><option value="">Select section</option>{sections.map(s=><option key={s} value={s}>{s}</option>)}</select></label><label className="text-xs font-semibold">Class<select aria-label="Fee structure class" className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm" value={className} onChange={e=>selectClass(e.target.value)}><option value="">{section?'All classes in selected section':'Select a class'}</option>{names.map(name=><option key={name} value={name}>{name}</option>)}</select></label><p className="text-xs text-muted">One fee structure covers every arm of the selected class. You do not need to create separate schedules for A, B or other arms.</p></div>;
}

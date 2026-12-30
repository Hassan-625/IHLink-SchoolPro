import {Link} from 'react-router-dom';
import {ArrowRight,ClipboardList,FileCheck2,GraduationCap} from 'lucide-react';

const stages=[
 {key:'register',number:'01',title:'Applicant registration',description:'Capture applicant and guardian details.',to:'/schoolpro/admissions',icon:ClipboardList},
 {key:'review',number:'02',title:'Review & offers',description:'Verify documents, screen and issue offers.',to:'/schoolpro/admissions/workspace',icon:FileCheck2},
 {key:'enrol',number:'03',title:'Enrolment',description:'Complete accepted offers and create student records.',to:'/schoolpro/admission-operations',icon:GraduationCap},
];
export function AdmissionsWorkspaceNav({active}:{active:'register'|'review'|'enrol'}){
 const activeIndex=stages.findIndex(stage=>stage.key===active);
 return <nav aria-label="Admissions workflow" className="mb-6 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
  <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-violet-700">Admissions workflow</p><p className="mt-1 text-sm text-slate-500">One workspace, three connected stages</p></div><span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">Stage {activeIndex+1} of 3</span></div>
  <div className="grid gap-2 md:grid-cols-3">{stages.map((stage,index)=>{const Icon=stage.icon;const selected=stage.key===active;return <Link key={stage.key} to={stage.to} aria-current={selected?'step':undefined} className={`group flex min-w-0 items-start gap-3 rounded-xl border p-3 transition hover:-translate-y-0.5 hover:shadow-sm ${selected?'border-violet-300 bg-violet-50 ring-1 ring-violet-100':'border-slate-200 bg-slate-50/70 hover:border-violet-200 hover:bg-white'}`}><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${selected?'bg-violet-700 text-white':'bg-white text-slate-500 shadow-sm'}`}><Icon className="h-5 w-5"/></span><span className="min-w-0 flex-1"><span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Step {stage.number}{selected&&<span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] text-violet-700">Current</span>}</span><span className={`mt-1 block text-sm font-bold ${selected?'text-violet-950':'text-slate-800'}`}>{stage.title}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{stage.description}</span></span><ArrowRight className={`mt-1 h-4 w-4 shrink-0 transition group-hover:translate-x-0.5 ${selected?'text-violet-700':'text-slate-400'}`}/></Link>})}</div>
 </nav>;
}

const modules:Record<string,string>={
  'admin-dashboard':'dashboard','proprietor-dashboard':'dashboard','teacher-dashboard':'dashboard','exam-officer-dashboard':'dashboard',
  'student-dashboard':'dashboard','parent-dashboard':'dashboard','students':'students',
  'former-students':'results','transcript':'results','results':'results','result-templates':'results','report-card':'results','broadsheet':'reports','section-head-dashboard':'reports','academic-analytics':'reports',
  'class-results-print':'reports','reports':'reports','fees':'finance','payments':'finance',
  'receipts':'finance','invoices':'finance','invoice-design':'finance','subscription':'finance','imprest-expenses':'finance-personnel','examination-fees':'finance','levies':'finance',
  'classes':'classes','subjects':'subjects','attendance':'attendance','attendance-eligibility':'attendance','absence-requests':'attendance','timetable':'timetable','exam-timetable':'results',
  'assignments':'assignments','remedial-learning':'assignments','admissions':'admissions','admission-operations':'admissions','question-bank':'cbt','cbt':'cbt',
  'library':'library','staff':'staff','parents':'parents','transport':'transport','hostel':'hostel',
  'inventory':'inventory','discipline':'discipline','family-behaviour-management':'family-behaviour','care-management':'care-management','meeting-requests':'parent-meetings','consent-management':'parents','audit-logs':'roles','workspace-deletion':'dashboard','medical':'medical','first-aid':'first-aid-report','sickness-reports':'sickness-review','documents':'documents',
  'announcements':'announcements','roles-permissions':'roles','user-permissions':'roles',
  'settings':'branding','judge':'dashboard','staff-discipline':'dashboard','house-dashboard':'dashboard','notifications':'notifications','payroll':'payroll','calendar':'calendar',
  'lesson-notes':'lesson-notes','scheme-of-work':'lesson-notes','staff-weekly-schedule':'dashboard','staff-assessment':'staff-assessment-self','leave':'leave','promotions':'promotions','operations':'operations','games':'games','sports':'games',
};
export function permissionForSchoolPath(href:string){
 const page=href.split(/[?#]/)[0].replace(/^\/schoolpro\//,'').split('/')[0];
 if(page.startsWith('student-')&&page!=='student-dashboard')return modules[page.slice(8)]||null;
 return modules[page]||null;
}
export const studentReadPermissions=['dashboard','results','finance','attendance','timetable','assignments','announcements','library','cbt','notifications'];
export const parentReadPermissions=['dashboard','results','finance','attendance','announcements','notifications'];

export function permissionPlanFeature(permission:string):'cbt'|'custom_branding'|null{
 const features:Record<string,'cbt'|'custom_branding'>={cbt:'cbt',branding:'custom_branding'};
 return features[permission]||null;
}

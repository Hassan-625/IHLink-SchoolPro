import {WalletCards,BookOpen,CalendarDays,ClipboardCheck,CreditCard,ClipboardList,Award,FileSpreadsheet,Bell,GraduationCap,LayoutDashboard,Settings,UserCog,Users,Library,Bus,Home,MessageSquare,HeartPulse,MessageSquareWarning,FileText,ReceiptText,ShieldCheck,CalendarClock} from 'lucide-react';import type {SidebarSection} from '@/components/Sidebar';
export const studentSections:SidebarSection[]=[{items:[{label:'My Dashboard',href:'/schoolpro/student-dashboard',icon:<LayoutDashboard className="w-4 h-4"/>},{label:'My Fees',href:'/schoolpro/student-fees',icon:<CreditCard className="w-4 h-4"/>},{label:'Notifications',href:'/schoolpro/notifications',icon:<Bell className="w-4 h-4"/>},{label:'My profile',href:'/schoolpro/profile',icon:<UserCog className="w-4 h-4"/>},{label:'My Results',href:'/schoolpro/student-results',icon:<GraduationCap className="w-4 h-4"/>},{label:'Assignments',href:'/schoolpro/student-assignments',icon:<BookOpen className="w-4 h-4"/>},{label:'CBT & Tests',href:'/schoolpro/student-cbt',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Attendance',href:'/schoolpro/student-attendance',icon:<CalendarDays className="w-4 h-4"/>},{label:'Timetable',href:'/schoolpro/student-timetable',icon:<CalendarDays className="w-4 h-4"/>},{label:'Examination Timetable',href:'/schoolpro/student-exam-timetable',icon:<CalendarDays className="w-4 h-4"/>},{label:'Library',href:'/schoolpro/student-library',icon:<Library className="w-4 h-4"/>},{label:'Announcements',href:'/schoolpro/student-announcements',icon:<MessageSquare className="w-4 h-4"/>}]}];
export const teacherSections:SidebarSection[]=[{items:[{label:'Teacher Dashboard',href:'/schoolpro/teacher-dashboard',icon:<LayoutDashboard className="w-4 h-4"/>},{label:'My Classes',href:'/schoolpro/subjects',icon:<Users className="w-4 h-4"/>},{label:'Attendance',href:'/schoolpro/attendance',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Attendance Eligibility (75%)',href:'/schoolpro/attendance-eligibility',icon:<CalendarDays className="w-4 h-4"/>},{label:'Student Absence Reports',href:'/schoolpro/absence-requests',icon:<CalendarDays className="w-4 h-4"/>},{label:'Class Result Review',href:'/schoolpro/broadsheet',icon:<FileSpreadsheet className="w-4 h-4"/>},{label:'Class Result Templates',href:'/schoolpro/result-templates',icon:<FileSpreadsheet className="w-4 h-4"/>},{label:'Former Students & Transcripts',href:'/schoolpro/former-students',icon:<GraduationCap className="w-4 h-4"/>},{label:'Results',href:'/schoolpro/results',icon:<GraduationCap className="w-4 h-4"/>},{label:'Assignments',href:'/schoolpro/assignments',icon:<BookOpen className="w-4 h-4"/>},{label:'Question Bank',href:'/schoolpro/question-bank',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'CBT',href:'/schoolpro/cbt',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Timetable',href:'/schoolpro/timetable',icon:<CalendarDays className="w-4 h-4"/>},{label:'Examination Timetable',href:'/schoolpro/exam-timetable',icon:<CalendarDays className="w-4 h-4"/>},{label:'Leave & Absence',href:'/schoolpro/leave',icon:<CalendarDays className="w-4 h-4"/>},{label:'My Staff Disciplinary Cases',href:'/schoolpro/staff-discipline',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Report Student Concern',href:'/schoolpro/discipline',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Weekly Scheme of Work',href:'/schoolpro/scheme-of-work',icon:<ClipboardList className="w-4 h-4"/>},
  {label:'Weekly Staff Work Schedule',href:'/schoolpro/staff-weekly-schedule',icon:<CalendarDays className="w-4 h-4"/>},{label:'Lesson Notes',href:'/schoolpro/lesson-notes',icon:<BookOpen className="w-4 h-4"/>},{label:'Announcements',href:'/schoolpro/announcements',icon:<MessageSquare className="w-4 h-4"/>},{label:'My House & Students',href:'/schoolpro/house-dashboard',icon:<Home className="w-4 h-4"/>},{label:'My Judging Panel',href:'/schoolpro/judge',icon:<ClipboardCheck className="w-4 h-4"/>},{label:'Sports Teams & Fixtures',href:'/schoolpro/sports',icon:<GraduationCap className="w-4 h-4"/>}]}];
export const schoolSections:SidebarSection[]=[
 {title:'Overview',items:[
  {label:'Dashboard',href:'/schoolpro/admin-dashboard',icon:<LayoutDashboard className="w-4 h-4"/>},
  {label:'Notifications',href:'/schoolpro/notifications',icon:<Bell className="w-4 h-4"/>}
 ]},
 {title:'Admissions & Student Records',items:[
  {label:'Admissions',href:'/schoolpro/admissions',icon:<Users className="w-4 h-4"/>},
  {label:'Admissions Workspace',href:'/schoolpro/admissions/workspace',icon:<Users className="w-4 h-4"/>},
  {label:'Admission Operations',href:'/schoolpro/admission-operations',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Students & Enrolment',href:'/schoolpro/students',icon:<Users className="w-4 h-4"/>},
  {label:'Former Students & Transcripts',href:'/schoolpro/former-students',icon:<GraduationCap className="w-4 h-4"/>},
  {label:'Parents & Guardians',href:'/schoolpro/parents',icon:<Users className="w-4 h-4"/>}
 ]},
 {title:'Academics & Teaching',items:[
  {label:'Classes & Arms',href:'/schoolpro/classes',icon:<Users className="w-4 h-4"/>},
  {label:'Subjects & Teachers',href:'/schoolpro/subjects',icon:<BookOpen className="w-4 h-4"/>},
  {label:'Attendance',href:'/schoolpro/attendance',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Student Absence Requests',href:'/schoolpro/absence-requests',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Timetable',href:'/schoolpro/timetable',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Examination Timetable',href:'/schoolpro/exam-timetable',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Assignments',href:'/schoolpro/assignments',icon:<BookOpen className="w-4 h-4"/>},
  {label:'Remedial Learning',href:'/schoolpro/remedial-learning',icon:<BookOpen className="w-4 h-4"/>},
  {label:'Weekly Scheme of Work',href:'/schoolpro/scheme-of-work',icon:<ClipboardList className="w-4 h-4"/>},
  {label:'Lesson Notes',href:'/schoolpro/lesson-notes',icon:<BookOpen className="w-4 h-4"/>}
 ]},
 {title:'Examinations & Reports',items:[
  {label:'Results',href:'/schoolpro/results',icon:<GraduationCap className="w-4 h-4"/>},
  {label:'Broadsheet & Positions',href:'/schoolpro/broadsheet',icon:<FileSpreadsheet className="w-4 h-4"/>},
  {label:'Section Head Dashboard',href:'/schoolpro/section-head-dashboard',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Academic Analytics',href:'/schoolpro/academic-analytics',icon:<FileSpreadsheet className="w-4 h-4"/>},
  {label:'Advanced Reports',href:'/schoolpro/reports',icon:<FileSpreadsheet className="w-4 h-4"/>},
  {label:'Result Design Studio',href:'/schoolpro/result-templates',icon:<FileSpreadsheet className="w-4 h-4"/>},
  {label:'Question Bank',href:'/schoolpro/question-bank',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Computer-Based Testing',href:'/schoolpro/cbt',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Examination Fees & Candidates',href:'/schoolpro/examination-fees',icon:<ClipboardList className="w-4 h-4"/>}
 ]},
 {title:'Finance & Accounts',items:[
  {label:'Fees & Finance',href:'/schoolpro/fees',icon:<CreditCard className="w-4 h-4"/>},
  {label:'Imprest & Expenses',href:'/schoolpro/imprest-expenses',icon:<WalletCards className="w-4 h-4"/>},
  {label:'School Levies',href:'/schoolpro/levies',icon:<ReceiptText className="w-4 h-4"/>},
  {label:'Invoice Design Studio',href:'/schoolpro/invoice-design',icon:<FileSpreadsheet className="w-4 h-4"/>},
  {label:'Plans & Subscription',href:'/schoolpro/subscription',icon:<CreditCard className="w-4 h-4"/>}
 ]},
 {title:'People & Administration',items:[
  {label:'Staff & Access',href:'/schoolpro/staff',icon:<UserCog className="w-4 h-4"/>},
  {label:'Weekly Staff Work Schedule',href:'/schoolpro/staff-weekly-schedule',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Staff Assessment & Promotion',href:'/schoolpro/staff-assessment',icon:<Award className="w-4 h-4"/>},
  {label:'Staff Disciplinary Cases',href:'/schoolpro/staff-discipline',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Payroll',href:'/schoolpro/payroll',icon:<CreditCard className="w-4 h-4"/>},
  {label:'Leave Management',href:'/schoolpro/leave',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Student Promotion',href:'/schoolpro/promotions',icon:<GraduationCap className="w-4 h-4"/>},
  {label:'Roles & Permissions',href:'/schoolpro/roles-permissions',icon:<UserCog className="w-4 h-4"/>},
  {label:'Audit Logs',href:'/schoolpro/audit-logs',icon:<ClipboardCheck className="w-4 h-4"/>}
 ]},
 {title:'Student Welfare & Care',items:[
  {label:'Student Concerns & Discipline',href:'/schoolpro/discipline',icon:<MessageSquareWarning className="w-4 h-4"/>},
  {label:'Family Behaviour Updates',href:'/schoolpro/family-behaviour-management',icon:<ShieldCheck className="w-4 h-4"/>},
  {label:'Student Health Management',href:'/schoolpro/medical',icon:<HeartPulse className="w-4 h-4"/>},
  {label:'First Aid Register',href:'/schoolpro/first-aid',icon:<HeartPulse className="w-4 h-4"/>},
  {label:'Student Sickness Reports & Health Profiles',href:'/schoolpro/sickness-reports',icon:<HeartPulse className="w-4 h-4"/>},
  {label:'Student Health Updates & Parent Responses',href:'/schoolpro/care-management',icon:<HeartPulse className="w-4 h-4"/>},
  {label:'Parent Consent Forms',href:'/schoolpro/consent-management',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Student Documents & Certificates',href:'/schoolpro/documents',icon:<FileText className="w-4 h-4"/>},
 ]},
 {title:'Events & Parent Communication',items:[
  {label:'Events & School Calendar',href:'/schoolpro/calendar',icon:<CalendarDays className="w-4 h-4"/>},
  {label:'Parent Meeting Requests',href:'/schoolpro/meeting-requests',icon:<CalendarClock className="w-4 h-4"/>},
  {label:'School Announcements',href:'/schoolpro/announcements',icon:<MessageSquare className="w-4 h-4"/>}
 ]},
 {title:'Campus, Transport & Activities',items:[
  {label:'Transport',href:'/schoolpro/transport',icon:<Bus className="w-4 h-4"/>},
  {label:'Hostel & Boarding',href:'/schoolpro/hostel',icon:<Home className="w-4 h-4"/>},
  {label:'Inventory',href:'/schoolpro/inventory',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Houses & House Allocation',href:'/schoolpro/house-dashboard',icon:<Home className="w-4 h-4"/>},
  {label:'Games & Competitions',href:'/schoolpro/games',icon:<GraduationCap className="w-4 h-4"/>},
  {label:'Sports Teams & Fixtures',href:'/schoolpro/sports',icon:<Award className="w-4 h-4"/>},
  {label:'Judging Panel',href:'/schoolpro/judge',icon:<ClipboardCheck className="w-4 h-4"/>},
  {label:'Library',href:'/schoolpro/library',icon:<Library className="w-4 h-4"/>}
 ]},
 {title:'School Settings',items:[
  {label:'School Operations',href:'/schoolpro/operations',icon:<Settings className="w-4 h-4"/>},
  {label:'Branding & Portal',href:'/schoolpro/settings',icon:<Settings className="w-4 h-4"/>},
  {label:'Workspace Removal Request',href:'/schoolpro/workspace-deletion',icon:<Settings className="w-4 h-4"/>}
 ]}
];
const statusClasses: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  gray: 'bg-gray-100 text-gray-700',
};

export const status = (text: string, tone = 'emerald') => (
  <span
    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
      statusClasses[tone] || statusClasses.emerald
    }`}
  >
    {text}
  </span>
);
export const parentSections:SidebarSection[]=[{title:'Parent / Guardian',items:[
 {label:'My children & results',href:'/schoolpro/parent-dashboard',icon:<Users className="w-4 h-4"/>},
 {label:'School payments',href:'/schoolpro/payments',icon:<CreditCard className="w-4 h-4"/>},
 {label:'Payment history & statements',href:'/schoolpro/parent-payment-history',icon:<ReceiptText className="w-4 h-4"/>},
 {label:'Parent–Teacher Meetings',href:'/schoolpro/parent-meetings',icon:<CalendarClock className="w-4 h-4"/>},
 {label:'Consent & Permission Forms',href:'/schoolpro/parent-consents',icon:<ClipboardCheck className="w-4 h-4"/>},
 {label:'Report Student Absence',href:'/schoolpro/parent-absence',icon:<CalendarDays className="w-4 h-4"/>},
 {label:'Attendance',href:'/schoolpro/parent-attendance',icon:<CalendarDays className="w-4 h-4"/>},
 {label:'Assignments',href:'/schoolpro/parent-assignments',icon:<BookOpen className="w-4 h-4"/>},
 {label:'Timetable',href:'/schoolpro/parent-timetable',icon:<CalendarDays className="w-4 h-4"/>},{label:'Examination Timetable',href:'/schoolpro/parent-exam-timetable',icon:<CalendarDays className="w-4 h-4"/>},
 {label:'Library',href:'/schoolpro/parent-library',icon:<Library className="w-4 h-4"/>},
 {label:'Transport',href:'/schoolpro/parent-transport',icon:<Bus className="w-4 h-4"/>},
 {label:'Hostel & Boarding',href:'/schoolpro/parent-hostel',icon:<Home className="w-4 h-4"/>},
 {label:'My Children’s Documents',href:'/schoolpro/parent-documents',icon:<FileText className="w-4 h-4"/>},
 {label:'Announcements',href:'/schoolpro/parent-announcements',icon:<MessageSquare className="w-4 h-4"/>},
 {label:'School Calendar',href:'/schoolpro/parent-calendar',icon:<CalendarDays className="w-4 h-4"/>},
 {label:'Activities & Competitions',href:'/schoolpro/parent-activities',icon:<GraduationCap className="w-4 h-4"/>},
 {label:'Student Care & Concerns',href:'/schoolpro/parent-concerns',icon:<MessageSquareWarning className="w-4 h-4"/>},
 {label:'Student Health Updates',href:'/schoolpro/parent-health',icon:<HeartPulse className="w-4 h-4"/>},
 {label:'Report Student Sickness',href:'/schoolpro/parent-sickness',icon:<HeartPulse className="w-4 h-4"/>},
 {label:'Behaviour & Wellbeing',href:'/schoolpro/parent-behaviour',icon:<ShieldCheck className="w-4 h-4"/>},
 {label:'Notifications',href:'/schoolpro/notifications',icon:<Bell className="w-4 h-4"/>},
 {label:'My profile',href:'/schoolpro/profile',icon:<UserCog className="w-4 h-4"/>},
]}];

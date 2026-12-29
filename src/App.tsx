import {useAuth} from '@/context/AuthContext';
import {schoolDashboard,schoolDashboardAllowed} from '@/lib/schoolAccess';
import {NativeAppShell} from '@/components/NativeAppShell';
import {NativeAppHome} from '@/components/NativeAppHome';
import {isNativeApp} from '@/lib/nativeAuth';
import {AuthHandoffPage} from "@/pages/auth/AuthHandoffPage";
import {useSchoolProContext} from '@/hooks/useSchoolProContext';
import {permissionForSchoolPath} from '@/lib/schoolPermissions';
import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { SchoolProEntitlementGate } from "@/components/SchoolProEntitlementGate";
import { SchoolProHome } from "@/pages/schoolpro/SchoolProHome";
import { SchoolProFeatures } from "@/pages/schoolpro/SchoolProFeatures";
import { SchoolProResultManagement } from "@/pages/schoolpro/SchoolProResultManagement";
import { SchoolProPricing } from "@/pages/schoolpro/SchoolProPricing";
import { SchoolProBookDemo } from "@/pages/schoolpro/SchoolProBookDemo";
import { SchoolProRegister } from "@/pages/schoolpro/SchoolProRegister";
import { SchoolProFaq } from "@/pages/schoolpro/SchoolProFaq";
import { SchoolProSupport } from "@/pages/schoolpro/SchoolProSupport";
import { SchoolProLogin } from "@/pages/schoolpro/SchoolProLogin";
import { SchoolProResultChecker } from "@/pages/schoolpro/SchoolProResultChecker";
import { SchoolProProprietorDashboard } from "@/pages/schoolpro/SchoolProProprietorDashboard";
import { SchoolProExamOfficerDashboard } from "@/pages/schoolpro/SchoolProExamOfficerDashboard";
import { SchoolProAdminDashboard } from "@/pages/schoolpro/SchoolProAdminDashboard";
import {SchoolProFormerStudents} from "@/pages/schoolpro/SchoolProFormerStudents";
import {SchoolProTranscript} from "@/pages/schoolpro/SchoolProTranscript";
import { SchoolProStudents } from "@/pages/schoolpro/SchoolProStudents";
import { SchoolProResults } from "@/pages/schoolpro/SchoolProResults";
import { SchoolProFees } from "@/pages/schoolpro/SchoolProFees";
import { SchoolProImprestExpenses } from "@/pages/schoolpro/SchoolProImprestExpenses";
import { SchoolProSchemeOfWork } from "@/pages/schoolpro/SchoolProSchemeOfWork";
import { SchoolProStaffWeeklySchedule } from "@/pages/schoolpro/SchoolProStaffWeeklySchedule";
import { SchoolProExamFees } from "@/pages/schoolpro/SchoolProExamFees";
import { SchoolProLevies } from "@/pages/schoolpro/SchoolProLevies";
import { SchoolProRemedialLearning } from "@/pages/schoolpro/SchoolProRemedialLearning";
import { SchoolProReportCard } from "@/pages/schoolpro/SchoolProReportCard";
import { SchoolProClassResultsPrint } from "@/pages/schoolpro/SchoolProClassResultsPrint";
import { SchoolProStaff } from "@/pages/schoolpro/SchoolProStaff";
import { SchoolProStaffDiscipline } from "@/pages/schoolpro/SchoolProStaffDiscipline";
import { SchoolProStaffAssessment } from "@/pages/schoolpro/SchoolProStaffAssessment";
import { SchoolProDiscipline } from "@/pages/schoolpro/SchoolProDiscipline";
import { SchoolProLeave } from "@/pages/schoolpro/SchoolProLeave";
import { SchoolProGames } from "@/pages/schoolpro/SchoolProGames";
import { SchoolProSports } from "@/pages/schoolpro/SchoolProSports";
import { SchoolProHouseDashboard } from "@/pages/schoolpro/SchoolProHouseDashboard";
import { SchoolProJudgePortal } from "@/pages/schoolpro/SchoolProJudgePortal";
import { SchoolProClasses } from "@/pages/schoolpro/SchoolProClasses";
import { SchoolProSubjects } from "@/pages/schoolpro/SchoolProSubjects";
import { SchoolProAttendance } from "@/pages/schoolpro/SchoolProAttendance";
import { SchoolProAttendanceEligibility } from "@/pages/schoolpro/SchoolProAttendanceEligibility";
import { SchoolProTeacherDashboard } from "@/pages/schoolpro/SchoolProTeacherDashboard";
import { SchoolProParentDashboard } from "@/pages/schoolpro/SchoolProParentDashboard";
import { SchoolProParentAcademicModules } from "@/pages/schoolpro/SchoolProParentAcademicModules";
import { SchoolProExamTimetable } from "@/pages/schoolpro/SchoolProExamTimetable";
import { SchoolProParentCare } from "@/pages/schoolpro/SchoolProParentCare";
import { SchoolProCareManagement } from "@/pages/schoolpro/SchoolProCareManagement";
import { SchoolProSicknessReports } from "@/pages/schoolpro/SchoolProSicknessReports";
import { SchoolProFirstAidRegister } from "@/pages/schoolpro/SchoolProFirstAidRegister";
import { SchoolProParentBehaviour } from "@/pages/schoolpro/SchoolProParentBehaviour";
import { SchoolProFamilyBehaviourManagement } from "@/pages/schoolpro/SchoolProFamilyBehaviourManagement";
import { SchoolProParentAttendance } from "@/pages/schoolpro/SchoolProParentAttendance";
import { SchoolProParentTransport } from "@/pages/schoolpro/SchoolProParentTransport";
import { SchoolProParentHostel } from "@/pages/schoolpro/SchoolProParentHostel";
import { SchoolProParentUpdates } from "@/pages/schoolpro/SchoolProParentUpdates";
import { SchoolProParentDocuments } from "@/pages/schoolpro/SchoolProParentDocuments";
import { SchoolProParents } from "@/pages/schoolpro/SchoolProParents";
import { SchoolProReceipt } from "@/pages/schoolpro/SchoolProReceipt";
import { SchoolProStudentDashboard } from "@/pages/schoolpro/SchoolProStudentDashboard";
import { SchoolProModulePage } from "@/pages/schoolpro/SchoolProModulePage";
import {SchoolProAdvancedReports} from "@/pages/schoolpro/SchoolProAdvancedReports";
import {SchoolProAcademicAnalytics} from "@/pages/schoolpro/SchoolProAcademicAnalytics";
import {SchoolProWorkspaceDeletion} from "@/pages/schoolpro/SchoolProWorkspaceDeletion";
import { SchoolProQuestionBank } from "@/pages/schoolpro/SchoolProQuestionBank";
import { SchoolProBrandingSettings } from "@/pages/schoolpro/SchoolProBrandingSettings";
import { SchoolProAdmissions } from "@/pages/schoolpro/SchoolProAdmissions";
import { SchoolProAdmissionOperations } from "@/pages/schoolpro/SchoolProAdmissionOperations";
import { SchoolProAuditLogs } from "@/pages/schoolpro/SchoolProAuditLogs";
import { SchoolProRoles } from "@/pages/schoolpro/SchoolProRoles";
import { SchoolProPublicAdmission } from "@/pages/schoolpro/SchoolProPublicAdmission";
import { SchoolProCBTRunner } from "@/pages/schoolpro/SchoolProCBTRunner";
import { SchoolProCBTManager } from "@/pages/schoolpro/SchoolProCBTManager";
import { SchoolProStudentCBT } from "@/pages/schoolpro/SchoolProStudentCBT";
import { SchoolProStudentPortalView } from "@/pages/schoolpro/SchoolProStudentPortalView";
import { SchoolProCustomRequest } from "@/pages/schoolpro/SchoolProCustomRequest";
import { SchoolProSchoolSite } from "@/pages/schoolpro/SchoolProSchoolSite";
import { SchoolProAdmissionOffer } from "@/pages/schoolpro/SchoolProAdmissionOffer";
import { SchoolProCandidateCBT } from "@/pages/schoolpro/SchoolProCandidateCBT";
import { SchoolProAdmissionsWorkspace } from "@/pages/schoolpro/SchoolProAdmissionsWorkspace";
import { SchoolProOperations } from "@/pages/schoolpro/SchoolProOperations";
import { SchoolProOperationalModule } from "@/pages/schoolpro/SchoolProOperationalModule";
import { SchoolProBroadsheet } from "@/pages/schoolpro/SchoolProBroadsheet";
import { SchoolProSectionHeadDashboard } from "@/pages/schoolpro/SchoolProSectionHeadDashboard";
import { SchoolProDocumentStudio } from "@/pages/schoolpro/SchoolProDocumentStudio";
import { SchoolProDocumentVerification } from "@/pages/schoolpro/SchoolProDocumentVerification";
import { SchoolProInvoiceStudio } from "@/pages/schoolpro/SchoolProInvoiceStudio";
import { SchoolProNotifications } from "@/pages/schoolpro/SchoolProNotifications";
import { SchoolProProfile } from "@/pages/schoolpro/SchoolProProfile";
import { SchoolProAccessDenied } from "@/pages/schoolpro/SchoolProAccessDenied";
import { SchoolProPermissions } from "@/pages/schoolpro/SchoolProPermissions";
import { SchoolProInvoice } from "@/pages/schoolpro/SchoolProInvoice";
import { SchoolProPayments } from "@/pages/schoolpro/SchoolProPayments";
import { SchoolProParentPaymentHistory } from "@/pages/schoolpro/SchoolProParentPaymentHistory";
import { SchoolProParentMeetings } from "@/pages/schoolpro/SchoolProParentMeetings";
import { SchoolProParentAbsence } from "@/pages/schoolpro/SchoolProParentAbsence";
import { SchoolProParentConsents } from "@/pages/schoolpro/SchoolProParentConsents";
import { SchoolProSubscription } from "@/pages/schoolpro/SchoolProSubscription";
import { SchoolProPermissionGate } from "@/components/SchoolProPermissionGate";
import { SchoolProHouseMasterGate } from "@/components/SchoolProHouseMasterGate";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";
import { UpdatePasswordPage } from "@/pages/auth/UpdatePasswordPage";
import { VerifyEmailPage } from "@/pages/auth/VerifyEmailPage";

import {SchoolProActivationGate} from "@/components/SchoolProActivationGate";

const SchoolProResultTemplates=lazy(()=>import("@/pages/schoolpro/SchoolProResultTemplates").then(m=>({default:m.SchoolProResultTemplates})));
const Guard=({children,permission}:{children:ReactNode;permission?:string})=>{
 const {profile}=useAuth();const ctx=useSchoolProContext();const {pathname}=useLocation();
 if(ctx.loading)return <p role="status" className="p-8">Checking school membership…</p>;
 if(ctx.schoolId&&!schoolDashboardAllowed(pathname,ctx.role,profile?.role))return <Navigate to={schoolDashboard(ctx.role)} replace/>;
 const module=permission||permissionForSchoolPath(pathname);
 const portalOnly=/\/schoolpro\/(student-|parent-dashboard|parent-attendance|parent-assignments|parent-library|parent-timetable|parent-exam-timetable|parent-care|parent-concerns|parent-health|parent-transport|parent-announcements|parent-calendar|parent-activities|parent-documents|parent-payment-history|parent-meetings|parent-absence|parent-consents|cbt\/take)/.test(pathname);
 const portal=portalOnly||/\/schoolpro\/(report-card|transcript|receipts|invoices|payments|notifications)(\/|$)/.test(pathname);
 const billingOrProfile=/^\/schoolpro\/(subscription|profile)(\/|$)/.test(pathname);
 // The dashboard is the landing page for a verified student/guardian identity.
 // Their school role is resolved from the authenticated user's linked student or
 // active guardian record; staff-only module permission RPCs must not block it.
 const verifiedFamilyDashboard=Boolean(ctx.schoolId&&((pathname==='/schoolpro/student-dashboard'&&ctx.role==='student')||(pathname==='/schoolpro/student-exam-timetable'&&ctx.role==='student')||(pathname==='/schoolpro/parent-dashboard'&&ctx.role==='parent')||(pathname==='/schoolpro/parent-attendance'&&ctx.role==='parent')||(['assignments','library','timetable','exam-timetable'].some(kind=>pathname==='/schoolpro/parent-'+kind)&&ctx.role==='parent')||(['parent-care','parent-concerns','parent-health','parent-sickness'].some(route=>pathname===`/schoolpro/${route}`)&&ctx.role==='parent')||(pathname==='/schoolpro/parent-transport'&&ctx.role==='parent')||(['parent-announcements','parent-calendar','parent-activities','parent-documents','parent-payment-history','parent-behaviour','parent-meetings','parent-absence','parent-consents','parent-hostel'].some(route=>pathname===`/schoolpro/${route}`)&&ctx.role==='parent')));
 const permitted=module&&!billingOrProfile&&!verifiedFamilyDashboard?<SchoolProPermissionGate permission={module} portal={portal} portalOnly={portalOnly}>{children}</SchoolProPermissionGate>:children;
 return <ProtectedRoute product="schoolpro" requireServiceAccess={!ctx.schoolId}>{ctx.schoolId&&!billingOrProfile?<SchoolProActivationGate>{permitted}</SchoolProActivationGate>:permitted}</ProtectedRoute>;
};
const studentViews=["results","fees","attendance","timetable","exam-timetable","assignments","announcements","library"] as const;

export default function App(){
 const location=useLocation();
 return <NativeAppShell><Routes location={location} key={`${location.pathname}:${location.key}`}>
  <Route path="/auth/handoff" element={<AuthHandoffPage/>}/>
  <Route path="/" element={<Navigate to="/schoolpro" replace/>}/>
  <Route path="/schoolpro" element={isNativeApp()?<NativeAppHome/>:<SchoolProHome/>}/>
  <Route path="/schoolpro/features" element={isNativeApp()?<Navigate to="/schoolpro" replace/>:<SchoolProFeatures/>}/>
  <Route path="/schoolpro/result-management" element={<SchoolProResultManagement/>}/>
  <Route path="/schoolpro/pricing" element={<SchoolProPricing/>}/>
  <Route path="/schoolpro/book-demo" element={<SchoolProBookDemo/>}/>
  <Route path="/schoolpro/register" element={<SchoolProRegister/>}/>
  <Route path="/schoolpro/faq" element={<SchoolProFaq/>}/>
  <Route path="/schoolpro/support" element={<Navigate to="/schoolpro/get-in-touch" replace/>}/>
  <Route path="/schoolpro/contact" element={<Navigate to="/schoolpro/get-in-touch" replace/>}/>
  <Route path="/schoolpro/get-in-touch" element={<SchoolProSupport/>}/>
  <Route path="/schoolpro/login" element={<SchoolProLogin/>}/>
  <Route path="/schoolpro/proprietor-login" element={<SchoolProLogin role="proprietor"/>}/>
  <Route path="/schoolpro/administrator-login" element={<SchoolProLogin role="administrator"/>}/>
  <Route path="/schoolpro/parent-login" element={<SchoolProLogin/>}/>
  <Route path="/schoolpro/student-login" element={<SchoolProLogin/>}/>
  <Route path="/schoolpro/teacher-login" element={<SchoolProLogin/>}/>
  <Route path="/schoolpro/result-checker" element={<SchoolProResultChecker/>}/>
  <Route path="/schoolpro/apply" element={<SchoolProPublicAdmission/>}/>
  <Route path="/schoolpro/verify-document" element={<SchoolProDocumentVerification/>}/>
  <Route path="/school/:slug" element={<SchoolProSchoolSite/>}/>
  <Route path="/schoolpro/admission/offer/:token" element={<SchoolProAdmissionOffer/>}/>
  <Route path="/schoolpro/admission/cbt/:token" element={<SchoolProCandidateCBT/>}/>
  <Route path="/schoolpro/custom" element={<SchoolProCustomRequest/>}/>

  <Route path="/schoolpro/proprietor-dashboard" element={<Guard><SchoolProProprietorDashboard/></Guard>}/>
  <Route path="/schoolpro/exam-officer-dashboard" element={<Guard permission="reports"><SchoolProExamOfficerDashboard/></Guard>}/>
  <Route path="/schoolpro/admin-dashboard" element={<Guard><SchoolProAdminDashboard/></Guard>}/>
  <Route path="/schoolpro/former-students" element={<Guard permission="results"><SchoolProFormerStudents/></Guard>}/>
  <Route path="/schoolpro/transcript" element={<Guard permission="results"><SchoolProTranscript/></Guard>}/>
  <Route path="/schoolpro/students" element={<Guard permission="students"><SchoolProStudents/></Guard>}/>
  <Route path="/schoolpro/results" element={<Guard permission="results"><SchoolProResults/></Guard>}/>
  <Route path="/schoolpro/result-templates" element={<Guard><Suspense fallback={<div className="p-6 text-sm">Loading result templates…</div>}><SchoolProResultTemplates/></Suspense></Guard>}/>
  <Route path="/schoolpro/fees" element={<Guard permission="finance"><SchoolProFees/></Guard>}/>
  <Route path="/schoolpro/imprest-expenses" element={<Guard permission="finance-personnel"><SchoolProImprestExpenses/></Guard>}/>
  <Route path="/schoolpro/examination-fees" element={<Guard permission="finance"><SchoolProExamFees/></Guard>}/>
  <Route path="/schoolpro/levies" element={<Guard permission="finance"><SchoolProLevies/></Guard>}/>
  <Route path="/schoolpro/remedial-learning" element={<Guard permission="assignments"><SchoolProRemedialLearning/></Guard>}/>
  <Route path="/schoolpro/invoice-design" element={<Guard permission="finance"><SchoolProInvoiceStudio/></Guard>}/>
  <Route path="/schoolpro/notifications" element={<Guard permission="notifications"><SchoolProNotifications/></Guard>}/>
  <Route path="/schoolpro/profile" element={<Guard><SchoolProProfile/></Guard>}/>
  <Route path="/schoolpro/access-denied" element={<SchoolProAccessDenied/>}/>
  <Route path="/schoolpro/receipts/:receiptId" element={<Guard permission="finance"><SchoolProReceipt/></Guard>}/>
  <Route path="/schoolpro/invoices/:invoiceId" element={<Guard permission="finance"><SchoolProInvoice/></Guard>}/>
  <Route path="/schoolpro/staff" element={<Guard permission="staff"><SchoolProStaff/></Guard>}/>
  <Route path="/schoolpro/staff-discipline" element={<Guard permission="dashboard"><SchoolProStaffDiscipline/></Guard>}/>
  <Route path="/schoolpro/staff-assessment" element={<Guard permission="staff-assessment-self"><SchoolProStaffAssessment/></Guard>}/>
  <Route path="/schoolpro/discipline" element={<Guard permission="discipline"><SchoolProDiscipline/></Guard>}/>
  <Route path="/schoolpro/leave" element={<Guard permission="dashboard"><SchoolProLeave/></Guard>}/>
  <Route path="/schoolpro/games" element={<Guard permission="games"><SchoolProGames/></Guard>}/>
  <Route path="/schoolpro/sports" element={<Guard permission="games"><SchoolProSports/></Guard>}/>
  <Route path="/schoolpro/house-dashboard" element={<Guard permission="dashboard"><SchoolProHouseMasterGate><SchoolProHouseDashboard/></SchoolProHouseMasterGate></Guard>}/>
  <Route path="/schoolpro/judge" element={<Guard><SchoolProJudgePortal/></Guard>}/>
  <Route path="/schoolpro/classes" element={<Guard permission="classes"><SchoolProClasses/></Guard>}/>
  <Route path="/schoolpro/subjects" element={<Guard permission="subjects"><SchoolProSubjects/></Guard>}/>
  <Route path="/schoolpro/attendance" element={<Guard permission="attendance"><SchoolProAttendance/></Guard>}/>
  <Route path="/schoolpro/attendance-eligibility" element={<Guard permission="attendance"><SchoolProAttendanceEligibility/></Guard>}/>
  <Route path="/schoolpro/exam-timetable" element={<Guard permission="results"><SchoolProExamTimetable/></Guard>}/>
  <Route path="/schoolpro/parents" element={<Guard permission="parents"><SchoolProParents/></Guard>}/>
  <Route path="/schoolpro/report-card" element={<Guard><SchoolProReportCard/></Guard>}/>
  <Route path="/schoolpro/class-results-print" element={<Guard permission="reports"><SchoolProClassResultsPrint/></Guard>}/>
  <Route path="/schoolpro/teacher-dashboard" element={<Guard><SchoolProTeacherDashboard/></Guard>}/>
  <Route path="/schoolpro/parent-dashboard" element={<Guard><SchoolProParentDashboard/></Guard>}/>
  <Route path="/schoolpro/parent-attendance" element={<Guard><SchoolProParentAttendance/></Guard>}/>
  <Route path="/schoolpro/parent-transport" element={<Guard><SchoolProParentTransport/></Guard>}/>
  <Route path="/schoolpro/parent-hostel" element={<Guard><SchoolProParentHostel/></Guard>}/>
  <Route path="/schoolpro/parent-announcements" element={<Guard><SchoolProParentUpdates kind="announcements"/></Guard>}/>
  <Route path="/schoolpro/parent-calendar" element={<Guard><SchoolProParentUpdates kind="calendar"/></Guard>}/>
  <Route path="/schoolpro/parent-activities" element={<Guard><SchoolProParentUpdates kind="activities"/></Guard>}/>
  <Route path="/schoolpro/parent-documents" element={<Guard><SchoolProParentDocuments/></Guard>}/>
  <Route path="/schoolpro/parent-payment-history" element={<Guard><SchoolProParentPaymentHistory/></Guard>}/>
  <Route path="/schoolpro/parent-meetings" element={<Guard><SchoolProParentMeetings/></Guard>}/>
  <Route path="/schoolpro/parent-absence" element={<Guard><SchoolProParentAbsence/></Guard>}/>
  <Route path="/schoolpro/parent-consents" element={<Guard><SchoolProParentConsents/></Guard>}/>
  <Route path="/schoolpro/consent-management" element={<Guard permission="parents"><SchoolProParentConsents staff/></Guard>}/>
  <Route path="/schoolpro/absence-requests" element={<Guard permission="attendance"><SchoolProParentAbsence staff/></Guard>}/>
  <Route path="/schoolpro/meeting-requests" element={<Guard permission="parent-meetings"><SchoolProParentMeetings staff/></Guard>}/>
  <Route path="/schoolpro/parent-behaviour" element={<Guard><SchoolProParentBehaviour/></Guard>}/>
  <Route path="/schoolpro/family-behaviour-management" element={<Guard permission="family-behaviour"><SchoolProFamilyBehaviourManagement/></Guard>}/>
  <Route path="/schoolpro/parent-assignments" element={<Guard><SchoolProParentAcademicModules kind="assignments"/></Guard>}/>
  <Route path="/schoolpro/parent-library" element={<Guard><SchoolProParentAcademicModules kind="library"/></Guard>}/>
  <Route path="/schoolpro/parent-timetable" element={<Guard><SchoolProParentAcademicModules kind="timetable"/></Guard>}/>
  <Route path="/schoolpro/parent-exam-timetable" element={<Guard permission="results"><SchoolProParentAcademicModules kind="exam-timetable"/></Guard>}/>
  <Route path="/schoolpro/parent-concerns" element={<Guard><SchoolProParentCare view="concerns"/></Guard>}/>
  <Route path="/schoolpro/parent-health" element={<Guard><SchoolProParentCare view="health"/></Guard>}/>
  <Route path="/schoolpro/parent-sickness" element={<Guard><SchoolProSicknessReports/></Guard>}/>
  <Route path="/schoolpro/first-aid" element={<Guard permission="first-aid-report"><SchoolProFirstAidRegister/></Guard>}/>
  <Route path="/schoolpro/sickness-reports" element={<Guard permission="sickness-review"><SchoolProSicknessReports staff/></Guard>}/>
  <Route path="/schoolpro/parent-care" element={<Navigate to="/schoolpro/parent-concerns" replace/>}/>
  <Route path="/schoolpro/care-management" element={<Guard permission="care-management"><SchoolProCareManagement/></Guard>}/>
  <Route path="/schoolpro/payments" element={<Guard><SchoolProPayments/></Guard>}/>
  <Route path="/schoolpro/subscription" element={<Guard><SchoolProSubscription/></Guard>}/>
  <Route path="/schoolpro/student-dashboard" element={<Guard><SchoolProStudentDashboard/></Guard>}/>
  <Route path="/schoolpro/admissions" element={<Guard permission="admissions"><SchoolProAdmissions/></Guard>}/>
  <Route path="/schoolpro/admissions/workspace" element={<Guard permission="admissions"><SchoolProAdmissionsWorkspace/></Guard>}/>
  <Route path="/schoolpro/admission-operations" element={<Guard permission="admissions"><SchoolProAdmissionOperations/></Guard>}/>
  <Route path="/schoolpro/audit-logs" element={<Guard permission="roles"><SchoolProAuditLogs/></Guard>}/>
  <Route path="/schoolpro/operations" element={<Guard permission="operations"><SchoolProOperations/></Guard>}/>
  <Route path="/schoolpro/roles-permissions" element={<Guard permission="roles"><SchoolProRoles/></Guard>}/>
  <Route path="/schoolpro/user-permissions" element={<Guard permission="roles"><SchoolProPermissions/></Guard>}/>
  <Route path="/schoolpro/documents" element={<Guard permission="documents"><SchoolProDocumentStudio/></Guard>}/>
  <Route path="/schoolpro/broadsheet" element={<Guard permission="reports"><SchoolProBroadsheet/></Guard>}/>
   <Route path="/schoolpro/section-head-dashboard" element={<Guard permission="reports"><SchoolProSectionHeadDashboard/></Guard>}/>
  <Route path="/schoolpro/settings" element={<Guard permission="branding"><SchoolProEntitlementGate feature="custom_branding"><SchoolProBrandingSettings/></SchoolProEntitlementGate></Guard>}/>
  <Route path="/schoolpro/student-cbt" element={<Guard><SchoolProEntitlementGate feature="cbt"><SchoolProStudentCBT/></SchoolProEntitlementGate></Guard>}/>
  <Route path="/schoolpro/question-bank" element={<Guard permission="cbt"><SchoolProEntitlementGate feature="cbt"><SchoolProQuestionBank/></SchoolProEntitlementGate></Guard>}/>
  <Route path="/schoolpro/cbt" element={<Guard permission="cbt"><SchoolProEntitlementGate feature="cbt"><SchoolProCBTManager/></SchoolProEntitlementGate></Guard>}/>
  <Route path="/schoolpro/cbt/take/:testId" element={<Guard><SchoolProEntitlementGate feature="cbt"><SchoolProCBTRunner/></SchoolProEntitlementGate></Guard>}/>
<Route path="/schoolpro/reports" element={<Guard permission="reports"><SchoolProEntitlementGate feature="advanced_reports"><SchoolProAdvancedReports/></SchoolProEntitlementGate></Guard>} />
  <Route path="/schoolpro/academic-analytics" element={<Guard permission="reports"><SchoolProAcademicAnalytics/></Guard>} />
  <Route path="/schoolpro/workspace-deletion" element={<Guard permission="dashboard"><SchoolProWorkspaceDeletion/></Guard>} />

  {["timetable","assignments","announcements"].map(module=><Route key={module} path={"/schoolpro/"+module} element={<Guard><SchoolProModulePage module={module as "timetable"|"assignments"|"announcements"}/></Guard>}/>)}
  <Route path="/schoolpro/scheme-of-work" element={<Guard permission="lesson-notes"><SchoolProSchemeOfWork/></Guard>}/>
  <Route path="/schoolpro/staff-weekly-schedule" element={<Guard permission="dashboard"><SchoolProStaffWeeklySchedule/></Guard>}/>
  {["library","transport","hostel","inventory","payroll","calendar","lesson-notes","promotions","medical"].map(kind=><Route key={kind} path={"/schoolpro/"+kind} element={<Guard><SchoolProOperationalModule kind={kind as any}/></Guard>}/>)}
  {studentViews.map(kind=><Route key={kind} path={"/schoolpro/student-"+kind} element={<Guard><SchoolProStudentPortalView kind={kind}/></Guard>}/>)}

  <Route path="/signin" element={<Navigate to="/schoolpro/login" replace/>}/>
  <Route path="/reset-password" element={<ResetPasswordPage/>}/>
  <Route path="/auth/update-password" element={<UpdatePasswordPage/>}/>
  <Route path="/verify-email" element={<VerifyEmailPage/>}/>
  <Route path="/register" element={<Navigate to="/schoolpro/register" replace/>}/>
  <Route path="/admin/access-denied" element={<Navigate to="/schoolpro/access-denied" replace/>}/>
  <Route path="*" element={<Navigate to="/schoolpro" replace/>}/>
 </Routes></NativeAppShell>;
}

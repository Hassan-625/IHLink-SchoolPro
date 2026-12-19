import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const migration=readFileSync('supabase/migrations/20261214110000_schoolpro_module_role_access_alignment.sql','utf8');
const app=readFileSync('src/App.tsx','utf8');
const permissions=readFileSync('src/lib/schoolPermissions.ts','utf8');
const permissionEditor=readFileSync('src/pages/schoolpro/SchoolProPermissions.tsx','utf8');
const remedial=readFileSync('src/pages/schoolpro/SchoolProRemedialLearning.tsx','utf8');
const sickness=readFileSync('src/pages/schoolpro/SchoolProSicknessReports.tsx','utf8');
const staffAssessment=readFileSync('src/pages/schoolpro/SchoolProStaffAssessment.tsx','utf8');
const admissionOperations=readFileSync('src/pages/schoolpro/SchoolProAdmissionOperations.tsx','utf8');
const operations=readFileSync('src/pages/schoolpro/SchoolProOperations.tsx','utf8');

assert.match(migration,/when 'vice_principal' then array.*'lesson-notes'/,'vice principals must be able to review Schemes of Work');
assert.match(migration,/when 'registrar' then array.*'admissions'/,'registrars must be able to finalize accepted admissions');
assert.match(migration,/schoolpro_finance_user_can\(p_school,'view_finance'\)/,'custom finance personnel must receive the dedicated route permission');
assert.match(migration,/base := array_append\(base,'staff-assessment-self'\)/,'every active staff member receives self-assessment read access');
assert.ok((migration.match(/'family-behaviour','care-management','parent-meetings'/g)||[]).length>=4,'owner, proprietor, Principal and administrator receive full parent-care workflow permissions');
assert.match(migration,/when 'counsellor' then array.*'family-behaviour'.*'care-management'/,'counsellors receive parent-safe behaviour and care workflows');
assert.match(migration,/when 'discipline_master' then array.*'family-behaviour'/,'discipline masters receive parent-safe behaviour updates');
assert.match(migration,/when 'class_teacher' then array.*'parent-meetings'/,'class teachers can review parent meeting requests');
assert.match(migration,/when 'nurse' then array.*'care-management'/,'nurses can coordinate parent care reports without broader parent access');
assert.match(migration,/school staff manage parent meetings/,'parent meeting staff RLS follows scoped permission');
assert.match(migration,/when 'head_teacher' then array.*'sickness-review'/,'head teachers receive sickness review access');
assert.match(migration,/when 'vice_principal' then array.*'sickness-review'/,'vice principals receive sickness review access');
assert.match(migration,/SchoolPro staff assessments own or HR read/);
assert.match(migration,/schoolpro_module_allowed\(school_id,'staff-assessment-self'\)/,'staff can read only their own assessment under the self permission');

assert.ok(app.includes('path="/schoolpro/imprest-expenses" element={<Guard permission="finance-personnel">'),'Imprest route must use granular finance access');
assert.ok(app.includes('path="/schoolpro/remedial-learning" element={<Guard permission="assignments">'),'Remedial route must be reachable by assigned teachers');
assert.ok(app.includes('path="/schoolpro/staff-assessment" element={<Guard permission="staff-assessment-self">'),'Staff self-assessment route must not require HR permissions');
assert.ok(app.includes('path="/schoolpro/sickness-reports" element={<Guard permission="sickness-review">'),'Sickness review route must not grant the wider medical module');
assert.ok(app.includes('path="/schoolpro/first-aid" element={<Guard permission="first-aid-report">'),'First Aid reporting route must not require clinic-manager access');
assert.ok(app.includes('path="/schoolpro/family-behaviour-management" element={<Guard permission="family-behaviour">'),'Family behaviour management route uses a dedicated permission');
assert.ok(app.includes('path="/schoolpro/care-management" element={<Guard permission="care-management">'),'Care management route uses a dedicated permission');
assert.ok(app.includes('path="/schoolpro/meeting-requests" element={<Guard permission="parent-meetings">'),'Parent meeting staff route uses a dedicated permission');

assert.match(permissions,/'imprest-expenses':'finance-personnel'/);
assert.match(permissions,/'remedial-learning':'assignments'/);
assert.match(permissions,/'staff-assessment':'staff-assessment-self'/);
assert.match(permissions,/'sickness-reports':'sickness-review'/);
assert.match(permissionEditor,/sickness-review/);
assert.match(permissionEditor,/staff-assessment-self/);
assert.match(permissionEditor,/family-behaviour/);
assert.match(permissionEditor,/care-management/);
assert.match(permissionEditor,/parent-meetings/);
assert.match(remedial,/\['proprietor','administrator','vice_principal','head_teacher','teacher','class_teacher'\]/);
assert.match(sickness,/const staffRoles=\['proprietor','administrator','vice_principal','head_teacher','nurse'\]/);
assert.match(staffAssessment,/if\(!canAssess\)return 'My assessment'/);
assert.match(admissionOperations,/finalize_schoolpro_enrollment/);
assert.match(operations,/\['Medical Records & First Aid','schoolpro_first_aid_incidents','first-aid'\]/,'Operations launchpad medical/first-aid count must query the same first-aid incident table used by the register.');

console.log('SchoolPro module route, role-default, custom finance, and self-assessment access checks passed.');

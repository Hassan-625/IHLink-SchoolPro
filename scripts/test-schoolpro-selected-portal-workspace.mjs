import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/hooks/useSchoolProContext.ts', import.meta.url), 'utf8');

assert.match(source, /if\s*\(studentPortal\)/, 'student portal must use its dedicated identity lookup');
assert.match(source, /from\('schoolpro_students'\)[\s\S]*?\.eq\('user_id',\s*uid\)/, 'student lookup must be tied to the authenticated user');
assert.match(source, /if\s*\(selected\)\s*studentPortalQuery\s*=\s*studentPortalQuery\.eq\('school_id',\s*selected\)/, 'student lookup must be constrained to the selected workspace');
assert.match(source, /if\s*\(parentPortal\)/, 'parent portal must use its dedicated active guardian-link lookup');
assert.match(source, /from\('schoolpro_guardian_links'\)[\s\S]*?\.eq\('guardian_user_id',\s*uid\)[\s\S]*?\.eq\('status',\s*'active'\)/, 'parent lookup must require an active link for the authenticated guardian');
assert.match(source, /if\s*\(selected\)\s*parentPortalQuery\s*=\s*parentPortalQuery\.eq\('school_id',\s*selected\)/, 'guardian lookup must be constrained to the selected workspace');
assert.match(source, /profile\?\.role\s*===\s*'super_admin'\s*&&\s*selected/, 'Super Admin workspace access must require explicit selection');
assert.match(source, /profile\?\.role\s*===\s*'super_admin'\s*&&\s*!selected/, 'Super Admin must not silently fall back to an owned school');

const parentDashboard = await readFile(new URL('../src/pages/schoolpro/SchoolProParentDashboard.tsx', import.meta.url), 'utf8');

assert.match(parentDashboard, /if\s*\(!supabase\s*\|\|\s*!user\s*\|\|\s*!ctx\.schoolId\)/, 'parent dashboard must require an authenticated user and selected school');
assert.match(parentDashboard, /from\('schoolpro_guardian_links'\)[\s\S]*?\.eq\('school_id',\s*ctx\.schoolId\)[\s\S]*?\.eq\('guardian_user_id',\s*user\.id\)[\s\S]*?\.eq\('status',\s*'active'\)/, 'guardian links must be restricted to the authenticated parent and selected school');
assert.match(parentDashboard, /from\('schoolpro_students'\)[\s\S]*?\.eq\('school_id',\s*ctx\.schoolId\)[\s\S]*?\.in\('id',\s*ids\)/, 'child profiles must remain inside the selected school');
for (const table of ['schoolpro_invoices', 'schoolpro_results', 'schoolpro_attendance', 'schoolpro_fee_payments']) {
  const queryStart = parentDashboard.indexOf(`from('${table}')`);
  assert.notEqual(queryStart, -1, `${table} query must exist`);
  const query = parentDashboard.slice(queryStart, queryStart + 500);
  assert.match(query, /\.eq\('school_id',\s*ctx\.schoolId\)/, `${table} must be restricted to the selected school`);
}
assert.match(parentDashboard, /from\('schoolpro_results'\)[\s\S]*?\.eq\('status',\s*'published'\)[\s\S]*?\.eq\('locked',\s*true\)/, 'parent dashboard must never count draft or unlocked results');
assert.match(parentDashboard, /setLinks\(\[\]\);setStudents\(\[\]\);setInvoices\(\[\]\);setResults\(\[\]\);setAttendance\(\[\]\);setPayments\(\[\]\)/, 'switching or clearing school context must clear previously loaded family records');


const studentPortal = await readFile(new URL('../src/pages/schoolpro/SchoolProStudentPortalView.tsx', import.meta.url), 'utf8');
const studentDashboard = await readFile(new URL('../src/pages/schoolpro/SchoolProStudentDashboard.tsx', import.meta.url), 'utf8');

assert.match(studentPortal, /from\('schoolpro_students'\)[\s\S]*?\.eq\('user_id',\s*user\.id\)[\s\S]*?\.eq\('school_id',\s*ctx\.schoolId\)/, 'student portal identity must be restricted to the selected school');
assert.match(studentPortal, /from\('schoolpro_results'\)[\s\S]*?\.eq\('school_id',\s*ctx\.schoolId\)[\s\S]*?\.eq\('student_id',\s*me\.data\.id\)[\s\S]*?\.eq\('status',\s*'published'\)[\s\S]*?\.eq\('locked',\s*true\)/, 'student portal results must be published, locked and school-scoped');
assert.match(studentDashboard, /from\('schoolpro_results'\)[\s\S]*?\.eq\('school_id',\s*ctx\.schoolId\)[\s\S]*?\.eq\('student_id',\s*s\.data\.id\)[\s\S]*?\.eq\('status',\s*'published'\)[\s\S]*?\.eq\('locked',\s*true\)/, 'student dashboard results must be published, locked and school-scoped');
assert.match(studentDashboard, /setStudent\(null\);setResults\(\[\]\);setAttendance\(\[\]\);setLoadError\(''\)/, 'student dashboard must clear previous workspace records before loading');


const reportCard = await readFile(new URL('../src/pages/schoolpro/SchoolProReportCard.tsx', import.meta.url), 'utf8');
assert.match(reportCard, /useSchoolProContext/, 'report cards must read the active school workspace');
assert.match(reportCard, /if\s*\(ctx\.loading\)\s*return/, 'report cards must wait until workspace selection resolves');
assert.match(reportCard, /if\s*\(!ctx\.schoolId\)[\s\S]*?Select a school workspace/, 'report cards must fail closed when no school is selected');
assert.match(reportCard, /from\("schoolpro_students"\)[\s\S]*?\.eq\("id",\s*studentId\)[\s\S]*?\.eq\("school_id",\s*ctx\.schoolId\)/, 'report-card student identity must be scoped to the selected school before any result RPC runs');
assert.match(reportCard, /rpc\("schoolpro_printable_result"/, 'report-card rows must come from the server-authorized printable-result RPC');
assert.match(reportCard, /accessResult\.data\.allowed/, 'report-card rendering and printing must require the result-access authorization decision');
assert.match(reportCard, /printSchoolDocument\(/, 'authorized report cards must retain the compact print and Save PDF flow');

console.log('PASS: student and active guardian identities are scoped to the selected workspace; Super Admin still requires explicit selection.');

import fs from 'node:fs';
import assert from 'node:assert/strict';

const migration=fs.readFileSync('supabase/migrations/20261217200000_schoolpro_academic_analytics_exclude_null_scores.sql','utf8');
const page=fs.readFileSync('src/pages/schoolpro/SchoolProAcademicAnalytics.tsx','utf8');
const scopedGrades=fs.readFileSync('supabase/migrations/20261222150000_schoolpro_scoped_academic_grade_distribution.sql','utf8');
const app=fs.readFileSync('src/App.tsx','utf8');
const shared=fs.readFileSync('src/pages/schoolpro/schoolShared.tsx','utf8');
const permissions=fs.readFileSync('src/lib/schoolPermissions.ts','utf8');

assert.match(migration,/private\.schoolpro_can_issue_transcript\(p_school\)/i);
assert.match(migration,/security definer[\s\S]*?set search_path = ''/i);
assert.match(migration,/result\.school_id = p_school/i);
assert.match(migration,/scoped_class\.school_id = s\.school_id/i);
assert.match(migration,/result\.term = trim\(p_term\)/i);
assert.match(migration,/result\.session = trim\(p_session\)/i);
assert.match(migration,/result\.status::text = 'published'/i);
assert.match(migration,/result\.locked is true/i);
assert.match(migration,/public\.schoolpro_grade_scale[\s\S]*?is_active = true/i);
assert.match(migration,/passThreshold/i);
assert.match(migration,/'gradeDistribution'/i);
assert.match(scopedGrades,/private\.schoolpro_can_issue_transcript\(p_school\)/i);
assert.match(scopedGrades,/result\.status::text = 'published'/i);
assert.match(scopedGrades,/result\.locked is true/i);
assert.match(scopedGrades,/p_section[\s\S]*p_arm[\s\S]*p_class/i);
assert.match(scopedGrades,/grant execute on function public\.schoolpro_school_academic_grade_distribution/i);
assert.doesNotMatch(scopedGrades,/student_name|admission_number|first_name|last_name/i);
assert.match(migration,/'classes'/i);
assert.match(migration,/'subjects'/i);
assert.match(migration,/revoke all on function private\.schoolpro_school_academic_analytics\(uuid,text,text\) from public, anon, authenticated/i);
assert.match(migration,/security definer[\s\S]*?select private\.schoolpro_school_academic_analytics/i);
assert.match(migration,/grant execute on function public\.schoolpro_school_academic_analytics\(uuid,text,text\) to authenticated/i);
assert.doesNotMatch(migration,/student_name|admission_number|first_name|last_name/i);

assert.match(page,/supabase\.rpc\('schoolpro_school_academic_analytics'/);
assert.match(page,/supabase\.rpc\('schoolpro_school_academic_grade_distribution'/);
assert.match(page,/p_section:section,p_arm:arm,p_class:classId==='all'\?null:classId/);
assert.match(page,/gradeDistribution:scopedGradeDistribution/);
assert.match(page,/p_school:ctx\.schoolId/);
assert.match(page,/p_term:term/);
assert.match(page,/p_session:session/);
assert.match(page,/value\.schoolId!==ctx\.schoolId/);
assert.match(page,/requestVersion\.current/);
assert.match(page,/Only published, locked result rows are counted/i);
assert.match(page,/Print \/ Save PDF/);
assert.match(page,/window\.print\(\)/);
assert.match(page,/schoolpro-academic-analytics-print/);
assert.match(page,/@media print/);
assert.match(page,/page-break-inside:avoid/);
assert.match(page,/ctx\.schoolName\|\|'School'.*Academic Analytics/);
assert.match(page,/No active school grade scale is configured/i);
assert.doesNotMatch(page,/admission_number|student_name|student_id/i);

assert.match(app,/\/schoolpro\/academic-analytics/);
assert.match(app,/permission="reports"><SchoolProAcademicAnalytics/);
assert.match(shared,/Academic Analytics/);
assert.match(permissions,/'academic-analytics':'reports'/);

console.log('PASS: school-wide analytics are selected-school/session/term scoped, use published+locked results and the active grade scale, expose aggregate-only metrics, and are protected by reports permissions.');

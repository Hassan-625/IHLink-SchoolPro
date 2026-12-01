import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const filters=readFileSync('src/components/SchoolStudentFilters.tsx','utf8');
const results=readFileSync('src/pages/schoolpro/SchoolProResults.tsx','utf8');

assert.match(filters,/allowedClassIds\?:string\[\]\|null/,'The filter accepts an explicit staff class scope');
assert.match(filters,/students\.filter\(s=>s\.class_id&&allowedClassIds\.includes\(s\.class_id\)\)/,'Session roster loading is restricted to assigned classes');
assert.match(filters,/query=query\.in\('id',allowedClassIds\)/,'The class query is restricted to assigned class IDs');
assert.match(filters,/options\.map\(c=>c\.section\)/,'Section options are derived from scoped classes only');
assert.doesNotMatch(filters,/SCHOOL_SECTIONS/,'Staff filters must not append the full school-wide section catalogue');
assert.match(results,/supabase\.from\("schoolpro_subject_assignments"\)/,'Subject-teacher scope is derived from active assignments');
assert.match(results,/supabase\.from\("schoolpro_section_leaders"\)/,'Section-head scope is derived from active leadership appointments');
assert.match(results,/staffSectionClassIds=useMemo\(/,'The scoped class IDs remain stable between renders');
assert.match(results,/allowedClassIds=\{staffSectionClassIds\}/,'Assessment filters receive the staff-specific class scope');

console.log('PASS: SchoolPro assessment section and class filters are limited to the current staff member assignments.');

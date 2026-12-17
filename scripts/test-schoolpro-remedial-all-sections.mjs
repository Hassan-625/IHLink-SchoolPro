import assert from 'node:assert/strict';
import fs from 'node:fs';

const page = fs.readFileSync('src/pages/schoolpro/SchoolProRemedialLearning.tsx', 'utf8');
const migration = fs.readFileSync('supabase/migrations/20261214051313_schoolpro_remedial_learning_support.sql', 'utf8');

assert.match(page, /const eligibleStudents=useMemo\(\(\)=>students,\[students\]\)/, 'remedial enrolment must include active students from every school section');
assert.doesNotMatch(page, /students\.filter\(s=>\/nursery\|pre\.?nursery\|primary/i, 'remedial enrolment must not exclude Junior or Senior Secondary students');
assert.match(page, /students=\{eligibleStudents\}/, 'section, class and arm filters must receive the complete active roster');
assert.match(page, /students=\{eligibleStudents\.filter\(s=>!studentFilterActive\|\|visibleStudentIds\.includes\(s\.id\)\)\}/, 'the enrolment picker must honour the selected section, class and arm');
assert.match(page, /Reading fluency/);
assert.match(page, /Reading comprehension/);
assert.match(page, /Writing & composition/);
assert.match(page, /Handwriting/);
assert.doesNotMatch(migration, /nursery|primary|class_name.*check/i, 'database enrolment schema must not impose an early-years-only class restriction');

console.log('SchoolPro remedial learning support now covers all school sections with literacy focus and roster filtering.');

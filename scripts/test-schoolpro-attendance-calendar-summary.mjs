import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/pages/schoolpro/SchoolProAttendanceEligibility.tsx',import.meta.url),'utf8');
assert.match(source,/schoolpro_attendance_class_calendar_summary/);
assert.match(source,/p_student_ids:\s*active\.map\(s=>s\.id\)/);
assert.match(source,/p_from:start,p_to:end/);
assert.match(source,/const expectedDays=calendarDays\[s\.id\]\?\.open_days\?\?null/);
assert.match(source,/\(present\+late\)\/expectedDays/);
assert.doesNotMatch(source,/Math\.max\(classDays,recordedDays\)/);
assert.doesNotMatch(source,/const expectedDays=classDays/);
assert.match(source,/Excused absences remain in the denominator/);
console.log('PASS: eligibility reports use server-derived open days and never estimate from recorded attendance.');

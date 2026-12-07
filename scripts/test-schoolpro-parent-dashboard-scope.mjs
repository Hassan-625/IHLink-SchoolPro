import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentDashboard.tsx','utf8');

assert.match(source,/visibleStudentIds=new Set\(selectedChild\?\[selectedChild\]:students\.map\(child=>child\.id\)\)/,'Dashboard summaries must derive the visible student set from the selected child.');
assert.match(source,/visibleInvoices=invoices\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Outstanding balance must be limited to the selected child.');
assert.match(source,/visibleResults=results\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Average score must be limited to the selected child.');
assert.match(source,/visibleAttendance=attendance\.filter\(item=>visibleStudentIds\.has\(item\.student_id\)\)/,'Attendance rate must be limited to the selected child.');
assert.match(source,/visibleCalendarEvents=calendarEvents\.filter\(event=>!event\.class_id\|\|visibleClassIds\.has\(event\.class_id\)\)/,'Class-specific calendar events must be limited to the selected child’s class.');
assert.match(source,/select\('student_id,class_id,session'\)/,'Dashboard class resolution must inspect enrollment history.');
assert.match(source,/studentsWithHistory\.has\(x\.student_id\)\?null:child\.class_id/,'Profile class fallback must not override a student with prior enrollment history.');
assert.match(source,/if\(history\.error\)\{setStudents\(\(s\.data\|\|\[\]\)as Student\[\]\);setCalendarError/,'Calendar must fail closed when enrollment history cannot be read.');

console.log('PASS: parent dashboard metrics and calendar follow selected child and current-session class scope.');

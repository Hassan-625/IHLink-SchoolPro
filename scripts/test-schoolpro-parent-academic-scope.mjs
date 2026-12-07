import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentAcademicModules.tsx','utf8');

assert.match(source,/select\('student_id,class_id,session'\)/,'Parent academic class resolution must inspect the linked student enrollment history.');
assert.match(source,/row\.session===session/,'Assignments and timetable must use the selected academic session enrollment.');
assert.match(source,/studentsWithHistory\.has\(child\.id\)\?null:child\.class_id/,'A current class fallback is allowed only when the student has no enrollment history at all.');
assert.match(source,/if\(history\.error\)\{setError\(customerMessage\(history\.error\.message\)\);setChildren\(\[\]\);setRows\(\[\]\);setSubmissions\(\[\]\);setLoading\(false\);return;\}/,'Enrollment history failures must stop the page instead of silently using a potentially stale class.');
assert.match(source,/visibleChildren\.filter\(child=>child\.class_id===row\.class_id\)\.map\(child=>\{const submission=/,'Selecting one child must not display another linked child’s assignment submission or feedback.');
assert.match(source,/visibleChildren\.filter\(child=>child\.class_id===row\.class_id\)\.map\(name\)/,'Assignment child labels must respect the selected child filter.');
assert.match(source,/visibleChildren\.filter\(child=>child\.class_id===row\.class_id\)\.map\(child=>child\.class_name\)/,'Timetable class labels must respect the selected child filter.');

assert.match(source,/const loanIsReturned=\(row:Pick<Row,'returned_at'\|'status'>\)=>Boolean\(row\.returned_at\)\|\|String\(row\.status\|\|''\)\.toLowerCase\(\)==='returned'/,'A loan is returned when either its return timestamp or returned status is recorded.');
assert.match(source,/const loanIsOverdue=\(row:Pick<Row,'due_at'\|'returned_at'\|'status'>,now=Date\.now\(\)\)=>!loanIsReturned\(row\)&&Boolean\(row\.due_at\)&&Number\.isFinite\(Date\.parse\(row\.due_at!\)\)&&Date\.parse\(row\.due_at!\)<now/,'Only valid-dated, unreturned loans with a past due timestamp may be marked overdue.');
assert.match(source,/loanIsOverdue\(row\)\?'Overdue':loanIsReturned\(row\)\?'Returned'/,'Overdue status must take precedence for unpaid/active overdue loans, while returned loans remain returned.');
assert.match(source,/<b>Recorded fine:<\/b> \{money\(row\.fine\)\}/,'The parent UI must describe the database value as a recorded fine, not imply it is confirmed outstanding.');

console.log('PASS: parent academic pages use session-correct enrollment, selected-child-only progress, and safe library overdue status.');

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

console.log('PASS: parent academic pages use session-correct enrollment and selected-child-only progress.');

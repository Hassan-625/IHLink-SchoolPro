import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProExamTimetable.tsx','utf8');

assert.match(page,/select\('id,name,arm,level'\)/,'Timetable filters must load each active class section and arm.');
assert.match(page,/const availableSections=useMemo/,'Section options must be derived from the school class catalogue.');
assert.match(page,/const availableArms=useMemo/,'Arm options must depend on the selected section.');
assert.match(page,/const filteredClasses=useMemo/,'The form class selector must be filtered by section and arm.');
assert.match(page,/aria-label="Exam timetable section"/,'The section filter must have an accessible label.');
assert.match(page,/aria-label="Exam timetable arm"/,'The arm filter must have an accessible label.');
assert.match(page,/aria-label="Exam timetable class"/,'The class selector must have an accessible label.');
assert.match(page,/setArm\('all'\);setClassId\(''\);setSubjectId\(''\)/,'Changing section must reset dependent arm, class and subject selections.');
assert.match(page,/const visibleRows=useMemo\(\(\)=>rows\.filter/,'The schedule list must be scoped by its selected class filter.');
assert.match(page,/aria-label="Filter timetable by class"/,'The schedule class filter must be accessible.');
assert.match(page,/if\(!classSubjectKeys\.includes/,'Subject-to-class allocation validation must remain enforced.');
assert.match(page,/setRows\(canManage\?visible:visible\.filter\(row=>row\.status==='published'\)\)/,'Non-managers must continue to see published entries only.');
assert.match(page,/\.eq\('school_id',ctx\.schoolId\).*\.eq\('session',session\)/,'Schedule reads must remain scoped to the selected school and session.');

console.log('PASS: exam timetable section, arm and class filters preserve class-subject allocation and publication access boundaries.');

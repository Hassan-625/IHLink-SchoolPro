import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProExamTimetable.tsx','utf8');
const migration=readFileSync('supabase/migrations/20261214051316_schoolpro_exam_timetable.sql','utf8');
const parent=readFileSync('src/pages/schoolpro/SchoolProParentAcademicModules.tsx','utf8');
const student=readFileSync('src/pages/schoolpro/SchoolProStudentPortalView.tsx','utf8');
const shared=readFileSync('src/pages/schoolpro/schoolShared.tsx','utf8');

assert.match(page,/schoolpro_subject_assignments.*select\('class_id,subject_id'\)/,'Timetable setup must load class-subject allocations for the selected session.');
assert.match(page,/\.eq\('session',session\)/,'Class-subject allocations must be scoped to the selected academic session.');
assert.match(page,/subjects\.filter\(subject=>classSubjectKeys\.includes\(\x60\$\{classId\}:\$\{subject\.id\}\x60\)\)/,'Only subjects allocated to the selected class may be scheduled.');
assert.match(page,/setClassId\(e\.target\.value\);setSubjectId\(''\)/,'Changing class must clear a stale subject selection.');
assert.match(page,/if\(!classSubjectKeys\.includes\(\x60\$\{classId\}:\$\{subjectId\}\x60\)\)/,'Save must revalidate that the selected subject belongs to the selected class/session allocation.');
assert.match(page,/No subjects allocated to this class in this session/,'The form must explain when the selected class has no allocated subjects.');
assert.match(migration,/status='published'/,'Family visibility is restricted to published entries.');
assert.match(migration,/g\.guardian_user_id=auth\.uid\(\)/,'Guardian reads must be scoped to active linked children.');
assert.match(migration,/s\.user_id=auth\.uid\(\)/,'Student reads must be scoped to the signed-in student.');
assert.match(migration,/end_time > start_time/,'The database must reject invalid exam time ranges.');
assert.match(migration,/This time overlaps another examination/,'The database must reject overlapping class or venue sessions.');
assert.match(parent,/kind==='exam-timetable'.*status','published'/,'Parent exam timetable must query published entries only.');
assert.match(student,/kind==='exam-timetable'.*status','published'/,'Student exam timetable must query published entries only.');
assert.match(shared,/href:'\/schoolpro\/exam-timetable'/,'School administration and teacher navigation must expose the exam timetable.');
assert.match(shared,/href:'\/schoolpro\/parent-exam-timetable'/,'Parent navigation must expose the exam timetable.');
assert.match(shared,/href:'\/schoolpro\/student-exam-timetable'/,'Student navigation must expose the exam timetable.');

console.log('PASS: examination timetable choices are class/session allocated; schedule publishing, family scope, time validation and portal navigation remain covered.');

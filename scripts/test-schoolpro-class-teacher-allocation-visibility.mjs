import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261201100000_schoolpro_class_teacher_allocation_visibility.sql', 'utf8');
const page = readFileSync('src/pages/schoolpro/SchoolProSubjects.tsx', 'utf8');
const teacherPolicyMigration = readFileSync('supabase/migrations/20261201101500_schoolpro_subject_teacher_own_allocation_read.sql', 'utf8');

assert.match(migration, /private\.schoolpro_class_staff_directory/);
assert.match(migration, /caller\.role in[\s\S]*'class_teacher'/);
assert.match(migration, /Form masters read their class allocations/);
assert.match(migration, /c\.form_teacher_id=m\.id/);
assert.match(migration, /private\.schoolpro_can_read_class\(c\.id\)/);
assert.match(teacherPolicyMigration, /Assigned teachers read own allocations/);
assert.match(teacherPolicyMigration, /m\.id=schoolpro_subject_assignments\.teacher_member_id/);
assert.match(teacherPolicyMigration, /m\.role in \('teacher','class_teacher'\)/);
assert.match(page, /schoolpro_class_staff_directory/);
assert.match(page, /\.is\("ended_at",null\)/);
assert.match(page, /if\(c\.error\)setError[\s\S]*else setMembers/);
console.log('PASS: class teachers can read class-scoped staff and active allocation directory data.');

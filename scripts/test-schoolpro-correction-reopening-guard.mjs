import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/20261203062856_schoolpro_fix_correction_reopening_guard.sql',
  'utf8',
);

assert.match(migration, /create or replace function private\.schoolpro_enforce_subject_teacher_result_write\(\)/i);
assert.match(migration, /b\.status\s*=\s*'pending_exam_officer'/i);
assert.match(migration, /private\.schoolpro_is_exam_officer\(new\.school_id\)\s+or\s+private\.is_admin\(array\['super_admin'\]::public\.user_role\[\]\)/i);
assert.match(migration, /app\.schoolpro_correction_reopen/i);
assert.doesNotMatch(migration, /b\.status\s*=\s*'pending'/i);

console.log('PASS: correction reopening requires a forwarded Exam Officer batch and preserves audited Super Admin override.');

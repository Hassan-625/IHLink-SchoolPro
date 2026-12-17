import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync(
  'supabase/migrations/20261217190000_schoolpro_exam_candidates_class_wide_arms.sql',
  'utf8',
);
const page = fs.readFileSync('src/pages/schoolpro/SchoolProExamFees.tsx', 'utf8');
const selector = fs.readFileSync('src/components/SchoolClassNameSelect.tsx', 'utf8');

assert.match(migration, /e\.class_name\s*=\s*p_candidate_class/, 'candidate eligibility must match the class independently of its arm');
assert.doesNotMatch(migration, /e\.class_name\s*\|\|\s*case\s+when\s+coalesce\(e\.arm/, 'candidate validation must not append an arm to a class-wide schedule');
assert.match(migration, /e\.session\s*=\s*p_session/, 'candidate eligibility must remain scoped to the selected academic session');
assert.match(migration, /s\.class_name\s*=\s*p_candidate_class/, 'current student class must match the selected class');
assert.match(page, /classes\.some\(c=>c\.id===s\.class_id&&c\.name===candidateClass\)/, 'UI candidate list must include students attached to any arm row sharing the selected class name');
assert.match(selector, /new Set\(classes\.filter\(c=>!section\|\|schoolSection\(c\.level,c\.name\)===section\)\.map\(c=>c\.name\)\)/, 'class selector must present one class option rather than separate arm options');

console.log('SchoolPro examination candidate class-wide arm eligibility contracts passed.');

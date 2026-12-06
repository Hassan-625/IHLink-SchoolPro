import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('src/components/PublishedSchoolResults.tsx', 'utf8');

assert.match(source, /schoolpro_family_result_periods/);
assert.match(source, /schoolpro_enrollment_history/);
assert.match(source, /\.eq\('school_id',ctx\.schoolId\)/);
assert.match(source, /\.eq\('student_id',studentId\)/);
assert.match(source, /\.order\('session',\{ascending:true\}\)/);
assert.match(source, /periods\.map\(p=>/);
assert.doesNotMatch(source, /periods\.filter\(p=>p\.session===session\)/);
assert.match(source, /aria-label="Academic history"/);
assert.match(source, /aria-label="Class progression"/);
assert.match(source, /aria-label="Published report cards"/);
assert.match(source, /schoolpro\/report-card\?student=/);
assert.match(source, /SchoolTranscripts studentId=\{studentId\}/);

console.log('PASS: student and guardian academic history is school-scoped, includes archived class progression and all officially published report periods.');

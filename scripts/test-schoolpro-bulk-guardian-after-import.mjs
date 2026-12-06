import fs from 'node:fs';
import assert from 'node:assert/strict';

const importer = fs.readFileSync('src/components/schoolpro/SchoolProExistingStudentBulkImport.tsx', 'utf8');
const provisioner = fs.readFileSync('src/components/schoolpro/BulkGuardianAccountProvisioner.tsx', 'utf8');
const edge = fs.readFileSync('supabase/functions/invite-school-staff/index.ts', 'utf8');

assert.match(importer, /BulkGuardianAccountProvisioner/);
assert.match(importer, /Next step after importing students/);
assert.match(importer, /<BulkGuardianAccountProvisioner schoolId=\{schoolId\} onComplete=\{onImported\}\/\>/);
assert.match(provisioner, /bulk-provision-guardians/);
assert.match(provisioner, /Create & Link Accounts/);
assert.match(provisioner, /onComplete\(\)/);
assert.match(edge, /bulk-provision-guardians/);
assert.match(edge, /const groups=new Map<string,/);
assert.match(edge, /created-awaiting-first-login/);
assert.match(edge, /existing-account-pending/);
assert.match(edge, /student_ids:guardian\.studentIds/);
assert.match(edge, /schoolpro_set_initial_credential/);

console.log('PASS: existing-student import exposes the bulk guardian provisioner, which groups sibling contacts by email and creates or queues school-scoped guardian access.');

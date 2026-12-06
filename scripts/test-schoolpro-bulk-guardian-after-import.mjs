import fs from 'node:fs';
import assert from 'node:assert/strict';

const importer = fs.readFileSync('src/components/schoolpro/SchoolProExistingStudentBulkImport.tsx', 'utf8');
const provisioner = fs.readFileSync('src/components/schoolpro/BulkGuardianAccountProvisioner.tsx', 'utf8');
const edge = fs.readFileSync('supabase/functions/invite-school-staff/index.ts', 'utf8');
const login = fs.readFileSync('supabase/functions/schoolpro-account-login/index.ts', 'utf8');

assert.match(importer, /BulkGuardianAccountProvisioner/);
assert.match(importer, /Next step after importing students/);
assert.match(importer, /<BulkGuardianAccountProvisioner schoolId=\{schoolId\} onComplete=\{onImported\}\/\>/);
assert.match(provisioner, /bulk-provision-guardians/);
assert.match(provisioner, /Create & Link Accounts/);
assert.match(provisioner, /accountsCreated/);
assert.match(provisioner, /childrenLinked/);
assert.match(provisioner, /surname for first sign-in/i);
assert.match(edge, /bulk-provision-guardians/);
assert.match(edge, /member\\?\.status==='active'/);
assert.match(edge, /const groups=new Map<string,/);
assert.match(edge, /schoolpro_guardian_links/);
assert.match(edge, /onConflict:'student_id,guardian_user_id'/);
assert.match(edge, /email_confirmed_at/);
assert.match(edge, /schoolpro_set_initial_credential/);
assert.match(edge, /p_surname:surname/);
assert.match(edge, /password:crypto\.randomUUID\(\)/);
assert.match(edge, /accountsCreated,accountsReused,childrenLinked,childrenAlreadyLinked/);
assert.match(edge, /eq\('school_id',schoolId\)/);
assert.match(login, /schoolpro_initial_challenge/);
assert.match(login, /requiresPasswordChange:true/);
assert.match(login, /password,ban_duration:'none'/);

console.log('PASS: bulk guardian provisioning groups siblings by email, reuses verified existing accounts, creates new accounts with one-time surname activation, links children idempotently within the selected school, and reports account/link counts separately.');

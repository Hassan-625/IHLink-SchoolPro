import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const legacyMigration = read('../supabase/migrations/20261117230000_schoolpro_atomic_member_profile_corrections.sql');
const scopedMigration = read('../supabase/migrations/20261204220000_schoolpro_school_scoped_member_contacts.sql');
const edge = read('../supabase/functions/schoolpro-profile-correction/index.ts');
const emailEdge = read('../supabase/functions/schoolpro-request-member-email-change/index.ts');
const profilePage = read('../src/pages/schoolpro/SchoolProProfile.tsx');
const verifyEmailPage = read('../src/pages/auth/VerifyEmailPage.tsx');
const staff = read('../src/pages/schoolpro/SchoolProStaff.tsx');
const parents = read('../src/pages/schoolpro/SchoolProParents.tsx');

assert.match(legacyMigration, /schoolpro_request_member_email_change_atomic/);
assert.match(legacyMigration, /after update of email on auth\\.users/i);
assert.match(legacyMigration, /update public\\.profiles set email = new\\.email/);
assert.match(scopedMigration, /create table if not exists public\\.schoolpro_member_school_contacts/);
assert.match(scopedMigration, /create or replace function public\\.schoolpro_correct_member_school_contact_atomic/);
assert.match(scopedMigration, /school_owner = p_actor_id/);
assert.match(scopedMigration, /actor_role in \\('proprietor', 'administrator'\\)/);
assert.match(scopedMigration, /r\\.responsibility = 'school_admin'/);
assert.match(scopedMigration, /actor_global_role = 'super_admin'/);
assert.match(scopedMigration, /target_profile_status is distinct from 'active'/);
assert.match(scopedMigration, /m\\.status = 'active'/);
assert.match(scopedMigration, /g\\.status = 'active'/);
assert.match(scopedMigration, /for key share/i);
assert.match(scopedMigration, /update public\\.schoolpro_member_school_contacts[\\s\\S]*?insert into public\\.schoolpro_profile_change_audit/);
assert.doesNotMatch(scopedMigration, /update public\\.profiles/i, 'school contact correction must not mutate shared identity');
assert.match(scopedMigration, /revoke all on function public\\.schoolpro_correct_member_profile_atomic[\\s\\S]*?from service_role/i);
assert.match(scopedMigration, /grant execute on function public\\.schoolpro_correct_member_school_contact_atomic[\\s\\S]*?to service_role/i);
assert.doesNotMatch(scopedMigration, /on delete cascade/i, 'audit must survive school or account deletion');

assert.match(edge, /caller\\.auth\\.getUser\\(token\\)/);
assert.match(edge, /admin\\.rpc\\('schoolpro_correct_member_school_contact_atomic'/);
assert.match(edge, /p_actor_id: actor\\.id/);
assert.doesNotMatch(edge, /profiles'\\)\\.update/i);
assert.match(emailEdge, /admin\\.rpc\\('schoolpro_request_member_email_change_atomic'/);
assert.doesNotMatch(emailEdge, /updateUserById|email_confirm\\s*:\\s*true/i);
assert.match(profilePage, /supabase\\.auth\\.updateUser/);
assert.match(profilePage, /supabase\\.auth\\.resend\\(\\{type:'email_change'/);
assert.match(verifyEmailPage, /Confirm your new sign-in email/);

assert.match(staff, /schoolpro_member_school_contacts/);
assert.match(staff, /only within this school/);
assert.match(parents, /schoolpro_member_school_contacts/);
assert.match(parents, /only within this school/);
assert.match(parents, /schoolpro-request-member-email-change/);

console.log('PASS: staff/guardian corrections are school-scoped, audited and isolated from shared identity; email changes remain verification-gated.');

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../supabase/functions/invite-school-staff/index.ts', import.meta.url), 'utf8');
const login = readFileSync(new URL('../supabase/functions/schoolpro-account-login/index.ts', import.meta.url), 'utf8');
const frontend = readFileSync(new URL('../src/pages/schoolpro/SchoolProLogin.tsx', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261130121712_schoolpro_initial_credential_90_day_activation.sql', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

// First-login activation credentials must remain valid for the same 90-day
// period configured by the production schoolpro_initial_credentials default.
assert.match(
  source,
  /update\(\{expires_at:new Date\(Date\.now\(\)\+90\*86400000\)\.toISOString\(\)\}\)\.eq\('user_id',existing\.id\)\.eq\('school_id',schoolId\)\.is\('consumed_at',null\)/,
  're-provisioning must renew an unconsumed first-login credential for 90 days',
);
assert.match(source, /initialPassword:'surname',surname:existing\.last_name,expiresInDays:90/);
assert.match(source, /initialPassword:'surname',expiresInDays:90/);

// The committed migration preserves the same 90-day default and only renews
// active, unconsumed, still-banned HA ACADEMY activation records.
assert.match(migration, /alter column expires_at set default \(now\(\) \+ interval '90 days'\)/i);
assert.match(migration, /u\.banned_until > now\(\)/);
assert.match(migration, /p\.status = 'active'/);
assert.match(migration, /ic\.consumed_at is null/);
assert.match(migration, /ac7ac8a8-5035-4e39-8868-cad54add84a6/);

// Joining-code/invitation expiry is intentionally separate and remains 7 days.
assert.match(
  source,
  /schoolpro_access_invitations'\)\.update\(\{token_hash:await hash\(code\),expires_at:new Date\(Date\.now\(\)\+7\*86400000\)/,
  'joining-code expiry must remain seven days',
);

// Validate the actual email regex behavior, not just the source-level activation flow.
const emailPattern = new RegExp('^\\S+@\\S+\\.\\S+$');
assert.equal(emailPattern.test('staff_44@ha.school'), true, 'ordinary school email addresses must pass validation');
assert.equal(emailPattern.test('staff_44@ha'), false, 'malformed email addresses must fail validation');
assert.ok(login.includes('if(!/^\\S+@\\S+\\.\\S+$/.test(email)'), 'login source must use the correctly escaped email regex');

// The activation endpoint must replace the initial password, clear the Auth
// ban, consume the one-time credential, and only then issue a normal session.
assert.match(login, /schoolpro_consume_account_challenge/);
assert.match(login, /updateUserById\(profile\.id,\{password,ban_duration:'none'/);
assert.match(login, /schoolpro_initial_credentials'\)\.delete\(\)\.eq\('user_id',profile\.id\)/);
assert.match(login, /client\.auth\.signInWithPassword\(\{email,password\}\)/);

// A school-code RPC failure must not discard an already authenticated active
// staff member. The fallback is constrained to the exact code's school ID.
assert.match(login, /schoolpro_schools'\)\.select\('id'\)\.eq\('code',schoolCode\)/);
assert.match(login, /schoolpro_members'\)\.select\('school_id'\)\.eq\('user_id',data\.user\.id\)/);
assert.match(login, /stage='school_code_resolution'/);
assert.match(login, /console\.error\('schoolpro-account-login failed'/);

// The real staff/guardian login page must call the matching endpoint, preserve
// the challenge for the password-change submission, and install its session.
assert.match(frontend, /functions\.invoke\('schoolpro-account-login'/);
assert.match(frontend, /if\(data\?\.requiresPasswordChange\)\{setChallenge\(data\.challenge\)/);
assert.match(frontend, /\.\.\.\(challenge\?\{challenge\}:\{\}\)/);
assert.match(frontend, /supabase\.auth\.setSession\(data\.session\)/);
assert.match(frontend, /challenge\?'Choose your password':'Welcome Back'/);
assert.match(frontend, /if\(!chosenRole\)/, 'The shared login route must require an explicit account-type choice before showing credentials.');
assert.match(frontend, /Choose your login/, 'The first login screen must explain that users need to choose their portal.');
assert.match(frontend, /setChosenRole\(choice\.id\)/, 'Selecting a portal must reveal that role login form.');
for (const path of ['/schoolpro/login','/schoolpro/parent-login','/schoolpro/student-login','/schoolpro/teacher-login']) {
  assert.ok(app.includes(`<Route path="${path}" element={<SchoolProLogin/>}/>`), `${path} must use the shared account-type chooser.`);
}

console.log('SchoolPro initial-login renewal and activation hand-off regression: PASS');

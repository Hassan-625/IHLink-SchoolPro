import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../supabase/functions/invite-school-staff/index.ts', import.meta.url), 'utf8');

// First-login activation credentials must remain valid for the same 90-day
// period configured by the production schoolpro_initial_credentials default.
assert.match(
  source,
  /update\(\{expires_at:new Date\(Date\.now\(\)\+90\*86400000\)\.toISOString\(\)\}\)\.eq\('user_id',existing\.id\)\.eq\('school_id',schoolId\)\.is\('consumed_at',null\)/,
  're-provisioning must renew an unconsumed first-login credential for 90 days',
);
assert.match(source, /initialPassword:'surname',surname:existing\.last_name,expiresInDays:90/);
assert.match(source, /initialPassword:'surname',expiresInDays:90/);

// Joining-code/invitation expiry is intentionally separate and remains 7 days.
assert.match(
  source,
  /schoolpro_access_invitations'\)\.update\(\{token_hash:await hash\(code\),expires_at:new Date\(Date\.now\(\)\+7\*86400000\)/,
  'joining-code expiry must remain seven days',
);

console.log('SchoolPro initial-login 90-day renewal regression: PASS');

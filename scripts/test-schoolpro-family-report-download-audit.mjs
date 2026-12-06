import fs from 'node:fs';
import assert from 'node:assert/strict';

const migration = fs.readFileSync('supabase/migrations/20261206100000_schoolpro_family_report_download_audit.sql', 'utf8');
const page = fs.readFileSync('src/pages/schoolpro/SchoolProAuditLogs.tsx', 'utf8');

assert.match(migration, /create or replace function private\.schoolpro_family_report_download_audit/i);
assert.match(migration, /auth\.uid\(\) is null/i);
assert.match(migration, /private\.schoolpro_can_issue_transcript\(p_school\)/);
assert.match(migration, /where download\.school_id = p_school/i);
assert.match(migration, /student\.school_id = download\.school_id/i);
assert.match(migration, /greatest\(1, least\(coalesce\(p_limit, 100\), 200\)\)/i);
assert.match(migration, /revoke all on function private\.schoolpro_family_report_download_audit/i);
assert.match(migration, /security definer[\s\S]*set search_path = ''/i);
assert.match(migration, /revoke all on function public\.schoolpro_family_report_download_audit[\s\S]*from public, anon/i);
assert.match(migration, /grant execute on function public\.schoolpro_family_report_download_audit[\s\S]*to authenticated/i);
assert.doesNotMatch(migration, /storage_path|result_fingerprint/i);

assert.match(page, /schoolpro_family_report_download_audit/);
assert.match(page, /p_school: ctx\.schoolId/);
assert.match(page, /Family report downloads/);
assert.match(page, /Downloaded by/);
assert.match(page, /Admission no\./);
assert.match(page, /No family report PDF downloads have been recorded/);

console.log('PASS: family PDF download audit is school-scoped, authorization-gated, bounded, and excludes storage paths/fingerprints from client output.');

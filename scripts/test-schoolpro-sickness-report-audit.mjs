import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const migration=readFileSync('supabase/migrations/20261217172000_schoolpro_sickness_report_atomic_review.sql','utf8');
const page=readFileSync('src/pages/schoolpro/SchoolProSicknessReports.tsx','utf8');
const base=readFileSync('supabase/migrations/20261214051258_schoolpro_medical_profiles_and_parent_sickness_reports.sql','utf8');

assert.match(base,/Parents submit sickness reports for linked children/);
assert.match(base,/Authorised school staff review sickness reports/);
assert.match(migration,/schoolpro_audit_parent_sickness_submission/);
assert.match(migration,/after insert on public\.schoolpro_parent_sickness_reports/);
assert.match(migration,/values\s*\(new\.school_id, new\.id, new\.parent_user_id, 'submitted'/);
assert.match(migration,/drop policy if exists "Authorised school staff review sickness reports"/);
assert.match(migration,/create policy "Authorised school staff read sickness reports"/);
assert.match(migration,/revoke insert, update, delete on public\.schoolpro_sickness_report_audit from authenticated/);
assert.match(migration,/create or replace function public\.schoolpro_review_parent_sickness_report/);
assert.match(migration,/for update/);
assert.match(migration,/private\.schoolpro_operationally_active/);
assert.match(migration,/private\.has_school_access/);
assert.match(migration,/array\['proprietor','administrator','vice_principal','head_teacher','nurse'\]/);
assert.match(migration,/insert into public\.schoolpro_sickness_report_audit/);
assert.match(migration,/revoke all on function public\.schoolpro_review_parent_sickness_report\(uuid, text, text\) from public, anon/);
assert.match(migration,/grant execute on function public\.schoolpro_review_parent_sickness_report\(uuid, text, text\) to authenticated/);
assert.match(page,/rpc\('schoolpro_review_parent_sickness_report'/);
assert.doesNotMatch(page,/from\('schoolpro_sickness_report_audit'\)\.insert/);
assert.match(page,/audit history recorded/);
console.log('Parent sickness submission audit, restricted staff writes, atomic review RPC and UI integration checks passed.');

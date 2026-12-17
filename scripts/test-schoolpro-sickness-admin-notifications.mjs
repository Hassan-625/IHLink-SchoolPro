import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const migration=readFileSync('supabase/migrations/20261217195500_schoolpro_parent_sickness_admin_notifications.sql','utf8');
const page=readFileSync('src/pages/schoolpro/SchoolProSicknessReports.tsx','utf8');

assert.match(migration,/create or replace function private\.schoolpro_notify_parent_sickness_report/);
assert.match(migration,/security definer/);
assert.match(migration,/set search_path = ''/);
assert.match(migration,/after insert on public\.schoolpro_parent_sickness_reports/);
assert.match(migration,/m\.status = 'active'/);
assert.match(migration,/m\.role::text in \([\s\S]*'proprietor',[\s\S]*'administrator',[\s\S]*'vice_principal',[\s\S]*'head_teacher',[\s\S]*'nurse'/);
assert.match(migration,/schoolpro_notifications/);
assert.match(migration,/parent-sickness-submitted:/);
assert.match(migration,/on conflict \(school_id, user_id, event_key\)[\s\S]*do nothing/);
assert.match(migration,/revoke all on function private\.schoolpro_notify_parent_sickness_report\(\)[\s\S]*from public, anon, authenticated/);
assert.match(migration,/Urgent parent sickness alert/);
assert.match(migration,/\/schoolpro\/sickness-reports/);
assert.match(page,/Parent sickness alert queue/);
console.log('Parent sickness admin notification trigger, deduplication, least-privilege and staff queue checks passed.');

import fs from 'node:fs';
import assert from 'node:assert/strict';

const migration = fs.readFileSync('supabase/migrations/20261206110000_schoolpro_family_report_view_audit.sql', 'utf8');
const report = fs.readFileSync('src/pages/schoolpro/SchoolProReportCard.tsx', 'utf8');
const audit = fs.readFileSync('src/pages/schoolpro/SchoolProAuditLogs.tsx', 'utf8');

assert.match(migration, /create table if not exists public\.schoolpro_family_report_views/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all on public\.schoolpro_family_report_views from public, anon, authenticated/i);
assert.match(migration, /private\.schoolpro_result_access|public\.schoolpro_result_access/i);
assert.match(migration, /r\.status::text = 'published' and r\.locked is true/i);
assert.match(migration, /on conflict \(event_id\) do nothing/i);
assert.match(migration, /viewer_type text not null check/i);
assert.match(migration, /private\.schoolpro_can_issue_transcript\(p_school\)/);
assert.match(migration, /limit greatest\(1, least\(coalesce\(p_limit, 100\), 200\)\)/i);
assert.match(migration, /revoke all on function public\.schoolpro_record_family_report_view[\s\S]*from public, anon/i);
assert.match(migration, /grant execute on function public\.schoolpro_record_family_report_view[\s\S]*to authenticated/i);
assert.doesNotMatch(migration, /assessment_scores|total_score|result_fingerprint|storage_path/i);

assert.match(report, /schoolpro_record_family_report_view/);
assert.match(report, /const viewAudit=await supabase\\.rpc\\(\\"schoolpro_record_family_report_view\\"/);
assert.match(report, /if\\(viewAudit\\.error\\|\\|viewAudit\\.data!==true\\)/);
assert.match(report, /recordedViewRef\\.current\\.add\\(viewKey\\)/);
assert.match(report, /This report opened successfully, but its access event could not be recorded/);
assert.match(report, /role=\\"status\\" className=\\"mb-3 rounded-lg border border-amber-200/);

assert.match(report, /crypto\.randomUUID\(\)/);
assert.match(report, /recordedViewRef/);
assert.match(audit, /schoolpro_family_report_view_audit/);
assert.match(audit, /Family report views/);
assert.match(audit, /Viewer type/);
assert.match(audit, /p_school: ctx\.schoolId/);

console.log('PASS: report views are logged only through authorized published-result checks, event-idempotent, bounded for school leaders, and score-free.');

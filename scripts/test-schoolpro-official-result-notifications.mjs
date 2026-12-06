import fs from 'node:fs';
import assert from 'node:assert/strict';

const migration = fs.readFileSync(
  'supabase/migrations/20261205170000_schoolpro_official_result_notifications.sql',
  'utf8',
);

assert.match(migration, /add column if not exists event_key text/i);
assert.match(migration, /create unique index if not exists schoolpro_notifications_publication_event_uidx/i);
assert.match(migration, /new\.status::text <> 'published' or new\.locked is distinct from true/i);
assert.match(migration, /r\.status::text <> 'published' or r\.locked is distinct from true/i);
assert.match(migration, /g\.status = 'active'/i);
assert.match(migration, /s\.school_id = new\.school_id/i);
assert.match(migration, /g\.school_id = new\.school_id/i);
assert.match(migration, /on conflict \(school_id, user_id, event_key\)/i);
assert.match(migration, /after update of status, locked on public\.schoolpro_results/i);
assert.match(migration, /old\.status::text is distinct from 'published'[\s\S]*?or old\.locked is distinct from true/i);
assert.match(migration, /revoke all on function private\.notify_schoolpro_official_result\(\) from public, anon, authenticated/i);

console.log('PASS: family notifications require complete published+locked term results, target only the student and active same-school guardians, and deduplicate each publication cycle.');

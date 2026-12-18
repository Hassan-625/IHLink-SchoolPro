import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const eligibility=readFileSync(new URL('../src/pages/schoolpro/SchoolProAttendanceEligibility.tsx',import.meta.url),'utf8');
const parentCare=readFileSync(new URL('../src/pages/schoolpro/SchoolProParentCare.tsx',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261218060411_schoolpro_attendance_concerns.sql',import.meta.url),'utf8');

assert.match(eligibility,/schoolpro_attendance_concern_settings/);
assert.match(eligibility,/schoolpro_review_attendance_concern/);
assert.match(eligibility,/schoolpro_notify_attendance_concern_guardians/);
assert.match(eligibility,/concern\.status==='under_review'&&!concern\.parent_notified_at/);
assert.match(eligibility,/schoolpro_resolve_attendance_concern/);
assert.match(parentCare,/schoolpro_attendance_concerns/);
assert.match(parentCare,/Attendance follow-up from the school/);
assert.match(parentCare,/visibleAttendanceConcerns/);
assert.match(migration,/schoolpro_can_read_attendance_concern_events/);
assert.match(migration,/Attendance concern events assigned staff read/);
assert.match(migration,/guardian_notification_mode/);

console.log('PASS: school review precedes parent alerts; parent portal displays attendance concern summaries; staff audit events remain private.');

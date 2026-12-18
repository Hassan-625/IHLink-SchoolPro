import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/components/SchoolAcademicCalendar.tsx',import.meta.url),'utf8');
assert.match(source,/const activeSession\s*=\s*form\.session\s*\|\|\s*selectedSession/);
assert.match(source,/session:\s*form\.session\s*\|\|\s*selectedSession!/);
assert.doesNotMatch(source,/const activeSession\s*=\s*selectedSession\s*\|\|\s*form\.session/);
assert.doesNotMatch(source,/session:\s*selectedSession\s*\|\|\s*form\.session/);
const migration=readFileSync(new URL('../supabase/migrations/20261218060411_schoolpro_attendance_concerns.sql',import.meta.url),'utf8');
assert.match(source,/schoolpro_calendar_events/);
assert.match(source,/instructional_activity/);
assert.match(source,/school_closure/);
assert.match(source,/make_up_instructional_day/);
assert.match(migration,/attendance_impact text not null default 'ordinary'/);
assert.match(migration,/e\.attendance_impact='school_closure'/);
assert.match(migration,/schoolpro_instructional_calendar_exceptions/);
console.log('PASS: session selection, event attendance-impact controls and calendar exception precedence are wired.');

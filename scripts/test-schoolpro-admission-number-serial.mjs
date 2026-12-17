import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync(
  'supabase/migrations/20261217170000_schoolpro_admission_number_lazy_defaults.sql',
  'utf8',
);
const settingsMigration = fs.readFileSync(
  'supabase/migrations/20261214051233_schoolpro_admission_serial_and_birth_certificates.sql',
  'utf8',
);
const settingsUi = fs.readFileSync(
  'src/components/schoolpro/SchoolProAdmissionNumberSettings.tsx',
  'utf8',
);
const studentsPage = fs.readFileSync(
  'src/pages/schoolpro/SchoolProStudents.tsx',
  'utf8',
);
const importer = fs.readFileSync(
  'src/components/schoolpro/SchoolProExistingStudentBulkImport.tsx',
  'utf8',
);

assert.match(migration, /schoolpro_generate_admission_number/);
assert.match(migration, /'\{PREFIX\}\/\{YYYY\}\/\{SEQ\}'/, 'first use must create the default template');
assert.match(migration, /select coalesce\(max\(/, 'first use must detect the highest existing numeric suffix');
assert.match(migration, /on conflict \(school_id\) do nothing/, 'concurrent initialization must not overwrite an existing school template');
assert.match(migration, /for update/, 'number generation must lock the school sequence row');
assert.match(migration, /set next_sequence = next_sequence \+ 1/, 'each generated number must advance the sequence atomically');
assert.match(migration, /private\.has_school_access/, 'generation must remain restricted to authorized school leaders');

assert.match(migration, /create or replace function private\\.schoolpro_assign_admission_number/, 'manual/imported numbers must initialize settings when the school has no sequence row');
assert.match(migration, /greatest\\(v_existing_max \\+ 1, v_new_sequence \\+ 1, 1\\)/, 'first manually imported numbers must advance the initial sequence');
assert.match(migration, /set next_sequence = greatest\\(next_sequence, v_new_sequence \\+ 1\\)/, 'subsequent manual/imported numbers must advance without rescanning all students');

assert.match(settingsMigration, /The template must contain \{SEQ\} exactly once/);
assert.match(settingsMigration, /greatest\(public\.schoolpro_admission_number_settings\.next_sequence, excluded\.next_sequence\)/, 'saving a template must never move the current sequence backwards');
assert.match(settingsMigration, /create trigger schoolpro_assign_admission_number before insert on public\.schoolpro_students/, 'manual and imported numbers must advance the serial through the insert trigger');

assert.match(settingsUi, /schoolpro_save_admission_number_template/);
assert.match(settingsUi, /schoolpro_generate_admission_number/);
assert.match(settingsUi, /\{PREFIX\}/);
assert.match(settingsUi, /\{YYYY\}/);
assert.match(settingsUi, /\{YY\}/);
assert.match(settingsUi, /\{SEQ\}/);
assert.match(studentsPage, /<SchoolProAdmissionNumberSettings[\s\S]*?onGenerated=/, 'manual enrolment must be connected to the number generator');
assert.match(studentsPage, /admission_number:form\.admission_number\.trim\(\)\|\|null/, 'manual enrolment must allow database-generated numbers');
assert.match(importer, /from\("schoolpro_students"\)\.insert\(payload\)/, 'bulk imports must use the same database insert trigger for explicit admission numbers');

console.log('Admission-number serial generation and first-use regression contracts passed.');

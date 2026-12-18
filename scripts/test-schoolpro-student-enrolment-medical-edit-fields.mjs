import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProStudents.tsx','utf8');
const fields=['disability_status','disability_details','disabilities_or_support_needs','learning_support_needs','accessibility_requirements','communication_support_needs','mobility_support_needs','medical_conditions','current_medications','dietary_requirements','preferred_language','languages_spoken','other_support_notes','blood_group','recurrent_illnesses','immunization_status','emergency_notes'];

for (const field of fields) {
  assert.match(page,new RegExp('\\["'+field+'"\\]'),field+' must load into the edit form');
  assert.match(page,new RegExp('\\["'+field+'"\\]\\s*\\|\\|'),field+' must retain an empty-state fallback');
  assert.match(page,new RegExp('supportKeys=.*'+field),field+' must be included in the restricted profile save payload');
}

for (const field of ['blood_group','recurrent_illnesses','immunization_status','emergency_notes']) {
  assert.match(page,new RegExp('key="'+field+'"'),field+' must be editable in the student profile UI');
  assert.match(page,new RegExp('editForm\\["'+field+'"\\]'),field+' UI must be bound to edit state');
}
assert.match(page,/Disability status<select/, 'Disability status must use the supported status choices, not free text');
assert.match(page,/value="none_disclosed"/);
assert.match(page,/value="disclosed"/);
assert.match(page,/value="assessment_pending"/);
assert.match(page,/value="prefer_not_to_say"/);
console.log('Student enrolment medical/support profile edit-field regression checks passed.');

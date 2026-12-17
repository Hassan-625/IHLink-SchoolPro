import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/pages/schoolpro/SchoolProAdmissionsWorkspace.tsx', 'utf8');
assert.match(source, /uploadType===?'birth_certificate'/, 'admissions uploader must allow a distinct birth-certificate document type');
assert.match(source, /document_type:uploadType/, 'selected document type must be stored on the admission document');
assert.match(source, /\.eq\('document_type','birth_certificate'\)/, 'enrolment must locate the submitted birth certificate');
assert.match(source, /storage\.from\('schoolpro-admissions'\)\.download/, 'enrolment must read the original private admission document');
assert.match(source, /storage\.from\('schoolpro-student-documents'\)\.upload/, 'enrolment must copy the certificate into the student-document bucket');
assert.match(source, /schoolpro_student_documents'\)\.insert/, 'copied certificate must be registered against the student');
assert.match(source, /original admission document remains available/, 'a failed transfer must preserve the original admission document and report the issue');
assert.match(source, /finalize_schoolpro_enrollment/, 'document transfer must happen as part of accepted-applicant enrolment');
console.log('Admission birth-certificate enrolment handoff contracts passed.');

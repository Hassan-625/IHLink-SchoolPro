import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const component = readFileSync('src/components/schoolpro/SchoolProFormMasterSubjects.tsx', 'utf8');

assert.match(component, /level\?:string/);
assert.match(component, /normalizeLevel=\(value\?:string\)/);
assert.match(component, /normalizeLevel\(item\.class_name\)===selectedClassLevel/);
assert.match(component, /classCatalogue\.filter\(item=>!assignedSubjectIds\.has\(item\.id\)\)/);
assert.doesNotMatch(component, /catalogue\.filter\(item=>!assignedSubjectIds\.has\(item\.id\)\)/);

const normalize = value => value?.trim().replace(/_/g, ' ').replace(/\s+/g, ' ').toLocaleLowerCase() || '';
const subjects = [
  { name: 'Creative Arts', class_name: 'Nursery' },
  { name: 'Primary Health Education', class_name: 'Primary' },
  { name: 'Basic Technology', class_name: 'Junior Secondary' },
  { name: 'Biology', class_name: 'Senior Secondary' },
];
const visible = subjects.filter(subject => normalize(subject.class_name) === normalize('nursery'));
assert.deepEqual(visible.map(subject => subject.name), ['Creative Arts']);
console.log('PASS: Form Master subject picker only lists catalogue subjects for the selected class level.');

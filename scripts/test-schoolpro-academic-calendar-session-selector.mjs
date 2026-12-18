import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/components/SchoolAcademicCalendar.tsx',import.meta.url),'utf8');
assert.match(source,/const activeSession\s*=\s*form\.session\s*\|\|\s*selectedSession/);
assert.match(source,/session:\s*form\.session\s*\|\|\s*selectedSession!/);
assert.doesNotMatch(source,/const activeSession\s*=\s*selectedSession\s*\|\|\s*form\.session/);
assert.doesNotMatch(source,/session:\s*selectedSession\s*\|\|\s*form\.session/);
console.log('PASS: the selected session dropdown controls calendar loading and exception writes.');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const selector=readFileSync('src/components/SchoolClassSelect.tsx','utf8');
assert.match(selector,/classes\.map\(c=>schoolSection\(c\.level,c\.name\)\)/,'Section choices must come only from the classes passed to the selector');
assert.doesNotMatch(selector,/SCHOOL_SECTIONS/,'The shared class selector must not append the school-wide section catalogue');
assert.match(selector,/const options=classes\.filter\(c=>schoolSection\(c\.level,c\.name\)===section\)/,'Class options must remain within the selected available section');

console.log('PASS: Class workspace section choices are derived only from available classes.');

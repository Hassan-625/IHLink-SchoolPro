import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentCare.tsx','utf8');
const load=source.slice(source.indexOf(' const load=useCallback'),source.indexOf(' useEffect(()=>{void load();},[load]);'));

assert.match(load,/try\\s*\\{[\\s\\S]*catch\\(error\\)[\\s\\S]*finally\\s*\\{\\s*setLoading\\(false\\)/,'Care loading must recover from thrown requests and always clear loading state.');
assert.match(load,/setMessage\\(customerMessage\\(error instanceof Error\\?error\\.message/,'Unexpected load errors must be converted to a user-visible message.');
assert.match(load,/eq\\('guardian_user_id',user\\.id\\)/,'Care records must be loaded for the authenticated guardian.');
assert.match(load,/eq\\('published',true\\)/,'Only published health updates may be loaded into the parent portal.');
assert.match(load,/in\\('student_id',ids\\)/,'Health updates must be restricted to the guardian’s linked children.');

console.log('PASS: parent care loading recovers from thrown requests and remains guardian/child scoped.');

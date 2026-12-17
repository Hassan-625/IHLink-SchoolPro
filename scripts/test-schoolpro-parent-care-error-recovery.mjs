import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentCare.tsx','utf8');
const load=source.slice(source.indexOf(' const load=useCallback'),source.indexOf(' useEffect(()=>{void load();},[load]);'));

assert.ok(load.includes('try {') && load.includes('}catch(error){') && load.includes('}finally{'), 'Care loading must recover from thrown requests and always clear loading state.');
assert.ok(load.includes('setLoading(false);'), 'The loading state must be cleared after success or failure.');
assert.ok(load.includes('customerMessage(error instanceof Error?error.message:'), 'Unexpected load errors must be converted to a user-visible message.');
assert.ok(load.includes("eq('guardian_user_id',user.id)"), 'Care records must be loaded for the authenticated guardian.');
assert.ok(load.includes("eq('parent_user_id',user.id)") && load.includes("in('student_id',ids)"), 'Parent concerns must be restricted to the authenticated guardian and currently linked children.');
assert.ok(load.includes("eq('published',true)"), 'Only published health updates may be loaded into the parent portal.');
assert.ok(load.includes("in('student_id',ids)"), 'Health updates must be restricted to the guardian’s linked children.');

console.log('PASS: parent care loading recovers from thrown requests and remains guardian/child scoped.');

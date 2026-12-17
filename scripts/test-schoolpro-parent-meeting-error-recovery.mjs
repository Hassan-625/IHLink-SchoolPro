import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentMeetings.tsx','utf8');
const load=source.slice(source.indexOf(' const load=useCallback(async()=>{'),source.indexOf(' useEffect(()=>{void load();},[load]);'));
assert.ok(load.includes('try{')&&load.includes('}catch(error){')&&load.includes('}finally{'), 'Meeting request loader must handle thrown failures and always clear loading.');
assert.ok(load.includes('setLoading(false);'), 'Meeting loading state must always be cleared.');
assert.ok(load.includes('customerMessage(error instanceof Error?error.message:'), 'Thrown errors must be shown through the customer-safe message helper.');
assert.ok(load.includes("eq('guardian_user_id',user.id)")&&load.includes("eq('status','active')"), 'Parent view must resolve active guardian links only.');
assert.ok(load.includes("eq('parent_user_id',user.id)"), 'Parent view must only load that guardian’s meeting requests.');
assert.ok(load.includes("in('student_id',ids)"), 'Parent meeting requests must be limited to currently linked children.');
assert.ok(load.includes("eq('school_id',ctx.schoolId)"), 'Meeting requests must remain school-scoped.');
assert.ok(load.includes("if(staff&&!allowed)"), 'Staff access must remain role-gated.');
console.log('PASS: parent meeting loader recovers from thrown requests and preserves guardian, school, and staff scope.');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentAbsence.tsx','utf8');
const load=source.slice(source.indexOf(' const load=useCallback'),source.indexOf(' useEffect(()=>{void load();},[load]);'));
const submit=source.slice(source.indexOf(' async function submit(){'),source.indexOf(' async function save(){'));
const save=source.slice(source.indexOf(' async function save(){'),source.indexOf(' useEffect(()=>{if(current)'));

assert.match(load,/try\s*\{[\s\S]*catch\(error\)[\s\S]*finally\s*\{\s*setLoading\(false\)/,'Loading must recover from thrown requests and always clear its loading state.');
assert.match(load,/if\(s\.error\|\|q\.error\)\{setNotice\([\s\S]*?\);return;\}/,'Query errors must not replace the current data with an empty result.');
assert.match(submit,/try\s*\{[\s\S]*catch\(error\)[\s\S]*finally\s*\{\s*setBusy\(false\)/,'Submission must report unexpected failures and always clear its busy state.');
assert.match(save,/try\s*\{[\s\S]*catch\(error\)[\s\S]*finally\s*\{\s*setBusy\(false\)/,'Staff review must report unexpected failures and always clear its busy state.');
assert.match(source,/setNotice\('Your absence notice has been sent to the school\.'\)/,'Successful parent submissions must retain confirmation feedback.');
assert.match(source,/setNotice\('Parent request updated\.'\)/,'Successful staff reviews must retain confirmation feedback.');

console.log('PASS: parent absence loading, submission, and review recover from unexpected request failures.');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('src/pages/schoolpro/SchoolProParentCare.tsx','utf8');
const load=source.slice(source.indexOf(' const load=useCallback'),source.indexOf(' useEffect(()=>{void load();},[load]);'));
const submit=source.slice(source.indexOf(' async function submitConcern(){'),source.indexOf(' async function sendReply(){'));
const reply=source.slice(source.indexOf(' async function sendReply(){'),source.indexOf(' return <ModulePage'));

assert.match(load,/try\\s*\\{[\\s\\S]*catch\\(error\\)[\\s\\S]*finally\\s*\\{\\s*setLoading\\(false\\)/,'Family care loading must recover from thrown requests and always clear its loading state.');
assert.match(load,/if\\(s\\.error\\|\\|c\\.error\\|\\|h\\.error\\)\\{setMessage\\([\\s\\S]*?\\);return;\\}/,'Failed data queries must not overwrite the existing family care data with empty results.');
assert.match(submit,/try\\s*\\{[\\s\\S]*catch\\(error\\)[\\s\\S]*finally\\s*\\{\\s*setBusy\\(false\\)/,'Concern submission must report unexpected failures and always clear its busy state.');
assert.match(reply,/try\\s*\\{[\\s\\S]*catch\\(error\\)[\\s\\S]*finally\\s*\\{\\s*setBusy\\(false\\)/,'Parent follow-up must report unexpected failures and always clear its busy state.');
assert.match(source,/setMessage\\('Your concern has been submitted\\./,'Successful concern submissions must retain confirmation feedback.');
assert.match(source,/setMessage\\('Your follow-up message was sent\\.'/,'Successful parent follow-ups must retain confirmation feedback.');

console.log('PASS: parent care and health portal loading, concern submission, and follow-up recover from unexpected request failures.');

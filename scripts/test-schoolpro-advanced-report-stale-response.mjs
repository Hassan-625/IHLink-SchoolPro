import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProAdvancedReports.tsx','utf8');
assert.match(page,/const reportRequestVersion=useRef\(0\)/);
assert.match(page,/reportRequestVersion\.current\+=1;setBusy\(false\);setReport\(null\)/);
assert.match(page,/const requestId=\+\+reportRequestVersion\.current/);
assert.match(page,/if\(requestId!==reportRequestVersion\.current\)return;/);
assert.ok(page.indexOf('if(requestId!==reportRequestVersion.current)return;') < page.indexOf('setReport({rows,subjects})'));
console.log('SchoolPro Advanced Reports stale-response regression passed.');

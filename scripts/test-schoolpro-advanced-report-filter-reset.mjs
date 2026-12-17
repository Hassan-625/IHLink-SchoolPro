import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProAdvancedReports.tsx','utf8');
assert.match(page,/useEffect\(\(\)=>\{setReport\(null\);setNotice\(''\);setLoadedAt\(''\);setQuery\(''\)\},\[ctx\.schoolId,classId,term,session\]\)/);
assert.ok(page.indexOf('setReport(null)') < page.indexOf('const loadClasses='));
console.log('SchoolPro Advanced Reports filter-reset regression passed.');

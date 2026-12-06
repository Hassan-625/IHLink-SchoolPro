import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('src/pages/schoolpro/SchoolProNotifications.tsx', 'utf8');

assert.match(source, /role\.includes\('parent'\)\|\|role\.includes\('guardian'\)/);
assert.match(source, /role\.includes\('student'\)/);
assert.match(source, /isParent\?parentSections:isStudent\?studentSections:role\.includes\('teacher'\)\?teacherSections:schoolSections/);
assert.match(source, /\{!isFamily&&<>\s*<SchoolNoticeComposer\/>\s*<ManagedPlatformFeatures moduleKey="notifications"\/>\s*<\/\>\}/);
assert.match(source, /\.eq\('school_id',ctx\.schoolId\)\.eq\('user_id',user\.id\)/);
assert.match(source, /\.eq\('id',id\)\.eq\('user_id',user\.id\)\.eq\('school_id',ctx\.schoolId\)/);
assert.match(source, /href\.startsWith\('\/schoolpro\/'\)&&!href\.startsWith\('\/\/'\)/);
assert.match(source, /<Link[\s\S]*to=\{href\}[\s\S]*onClick=\{\(\)=>\{if\(!n\.read_at\)void read\(n\.id\);\}\}/);
assert.match(source, /Mark read/);
assert.match(source, /published result alerts for your selected school/i);

console.log('PASS: family notification centre uses role-specific navigation, hides staff controls, scopes reads/writes, and only links safe internal SchoolPro routes.');

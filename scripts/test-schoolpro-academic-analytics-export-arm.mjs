import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProAcademicAnalytics.tsx','utf8');
assert.match(page,/classes\.addRow\(\['Class','Section','Arm','Roster','Assessed','Published records','Average','Passed','Pass rate'\]\)/);
assert.match(page,/\[row\.className,row\.level\|\|'',row\.arm\|\|'',row\.rosterCount,row\.assessedCount/);
assert.match(page,/classSubjects\.addRow\(\['Class','Section','Arm','Subject'/);
console.log('SchoolPro Academic Analytics export arm regression passed.');

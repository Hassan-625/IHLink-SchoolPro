import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/pages/schoolpro/SchoolProAcademicAnalytics.tsx','utf8');
assert.match(page,/const availableSections=useMemo\(\(\)=>Array\.from\(new Set\(\(data\?\.classes\|\|\[\]\)\.map\(item=>item\.level\|\|'Unassigned'\)\)\)\.sort\(\(a,b\)=>a\.localeCompare\(b\)\),\[data\]\);/);
assert.match(page,/useEffect\(\(\)=>\{if\(data&&section!=='all'&&!availableSections\.includes\(section\)\)setSection\('all'\)\},\[data,availableSections,section\]\);/);
assert.ok(page.indexOf("setSection('all')") < page.indexOf("const sectionClasses="));
console.log('SchoolPro Academic Analytics invalid-section filter regression passed.');

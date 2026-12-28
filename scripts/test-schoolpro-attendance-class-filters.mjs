import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/pages/schoolpro/SchoolProAttendance.tsx', 'utf8');

assert.match(source, /\[section,setSection\]=useState\("all"\)/, 'attendance must start with all sections selected');
assert.match(source, /\[arm,setArm\]=useState\("all"\)/, 'attendance must start with all arms selected');
assert.match(source, /const availableSections=useMemo\(\(\)=>Array\.from\(new Set\(classes\.map\(row=>row\.level/, 'section options must derive from the authorized class list');
assert.match(source, /const sectionClasses=useMemo\(\(\)=>classes\.filter\(row=>section===\"all\"/, 'section selection must narrow classes');
assert.match(source, /const availableArms=useMemo\(\(\)=>Array\.from\(new Set\(sectionClasses\.map\(row=>row\.arm/, 'arm options must depend on the selected section');
assert.match(source, /const armClasses=useMemo\(\(\)=>sectionClasses\.filter\(row=>arm===\"all\"/, 'class options must depend on selected section and arm');
assert.match(source, /if\(classId&&!armClasses\.some\(row=>row\.id===classId\)\)setClassId\(armClasses\[0\]\?\.id\|\|\"\"\)/, 'stale class selection must be reset');
assert.match(source, /const next=canManageAttendance\?all:isFormMaster&&activeMemberId\?all\.filter\(row=>row\.form_teacher_id===activeMemberId\):\[\]/, 'Form Masters must remain restricted to assigned classes before filters are applied');
assert.match(source, /aria-label="Section"/, 'section filter must be accessible');
assert.match(source, /value=\{section\}/, 'section filter must be bound to section state');
assert.match(source, /aria-label="Arm"/, 'arm filter must be accessible');
assert.match(source, /value=\{arm\}/, 'arm filter must be bound to arm state');
assert.match(source, /<SchoolClassSelect classes=\{armClasses\}/, 'class selector must receive the dependent filtered class list');
assert.match(source, /if\(!canManageAttendance&&!classes\.some\(row=>row\.id===classId&&row\.form_teacher_id===memberId\)\)/, 'save authorization must still verify the assigned class');

console.log('SchoolPro attendance section/arm/class filter regression contracts passed.');

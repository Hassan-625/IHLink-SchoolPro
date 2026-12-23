import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync('src/pages/schoolpro/SchoolProGames.tsx','utf8');
assert.match(page,/select\('id,role,status,employment_status,position_title,profile:profiles!schoolpro_members_user_id_fkey\(first_name,last_name,email\)'\)/,'Games must load both membership status fields used by the judge selector.');
assert.match(page,/members\.filter\(m=>m\.status==='active'&&m\.employment_status==='active'\)/,'Only active staff appointments may be assigned to a competition judging panel.');
console.log('Games active judge selector contract passed.');

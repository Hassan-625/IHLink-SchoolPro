import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const migration=readFileSync('supabase/migrations/20261220134000_schoolpro_first_aid_hospital_transfer_details.sql','utf8');
const page=readFileSync('src/pages/schoolpro/SchoolProFirstAidRegister.tsx','utf8');

for(const column of ['hospital_taken','hospital_name','hospital_departure_at','hospital_transport','hospital_accompanied_by','hospital_notes']){
  assert.match(migration,new RegExp('add column if not exists '+column),column+' must be persisted');
  assert.match(page,new RegExp(column),column+' must be loaded or submitted by the First Aid register');
}
assert.match(migration,/not hospital_taken or \([\s\S]*person_type = 'student'[\s\S]*hospital_name[\s\S]*hospital_departure_at[\s\S]*hospital_transport[\s\S]*hospital_accompanied_by/);
assert.match(migration,/For a student hospital transfer, record the hospital, departure time, transport and accompanying person/);
assert.match(migration,/schoolpro_create_first_aid_record\(/);
assert.match(migration,/schoolpro_create_first_aid_record_with_hospital/);
assert.match(migration,/revoke all on function public\.schoolpro_create_first_aid_record_with_hospital[\s\S]*from public,anon/i);
assert.match(migration,/grant execute on function public\.schoolpro_create_first_aid_record_with_hospital[\s\S]*to authenticated/i);
assert.match(page,/form\.hospitalTaken&&\(/);
assert.match(page,/p_hospital_taken:/);
assert.match(page,/p_hospital_name:/);
assert.match(page,/p_hospital_departure_at:/);
assert.match(page,/p_hospital_transport:/);
assert.match(page,/p_hospital_accompanied_by:/);
assert.match(page,/p_hospital_notes:/);
assert.match(page,/Hospital transfer details, treatment and follow-up history have been saved/);
console.log('First Aid hospital-transfer persistence, required details, authorization and UI contract checks passed.');

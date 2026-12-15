import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const migration=readFileSync('supabase/migrations/20261214051348_schoolpro_configurable_admission_requirements.sql','utf8');
const page=readFileSync('src/pages/schoolpro/SchoolProAdmissionsWorkspace.tsx','utf8');
assert.match(migration,/schoolpro_admission_requirement_templates/);
assert.match(migration,/schoolpro_admission_requirement_checks/);
assert.match(migration,/private\.has_school_access\(school_id, array\['proprietor'::public\.school_member_role,'administrator'::public\.school_member_role,'registrar'::public\.school_member_role,'admissions_officer'::public\.school_member_role\]\)/);
assert.match(migration,/schoolpro_snapshot_admission_requirements/);
assert.match(migration,/schoolpro_validate_admission_requirement_check/);
assert.match(migration,/schoolpro_guard_admission_requirement_completion/);
assert.match(migration,/c\.is_required=true and c\.status not in \('verified','waived'\)/);
assert.match(migration,/A review note is required when waiving an admission requirement/);
assert.match(page,/Admission requirements/);
assert.match(page,/Applicant requirement checklist/);
assert.match(page,/Waive with reason/);
assert.match(page,/verify_schoolpro_admission_document/);
assert.match(page,/finalize_schoolpro_enrollment/);
assert.match(page,/selected\.status==='accepted'&&selected\.enrollment_status!=='enrolled'/);
assert.match(page,/selected\.status!=='accepted'&&selected\.enrollment_status!=='enrolled'&&<Button onClick=\{\(\)=>void offer\(\)\}/);

const enrolmentMigration=readFileSync('supabase/migrations/20261215130000_schoolpro_admission_enrolment_profile_completion.sql','utf8');
for (const field of ['residential_address','city','state_of_origin','local_government_area','nationality','emergency_contact_name','emergency_contact_relationship','emergency_contact_phone','second_guardian_name','second_guardian_relationship','second_guardian_phone','second_guardian_email','previous_class','previous_school_address','last_academic_session']) {
  assert.match(enrolmentMigration,new RegExp('add column if not exists '+field));
  assert.match(enrolmentMigration,new RegExp(field+'\\s*=\\s*a\\.'+field));
  assert.match(page,new RegExp("\\['"+field+"','"));
}
assert.match(enrolmentMigration,/Student enrolment requires residential address, city, state of origin, local government area, nationality and emergency contact details/);
assert.match(enrolmentMigration,/admission_date = coalesce\(a\.admission_date, s\.admission_date, current_date\)/);
assert.match(enrolmentMigration,/add column if not exists admission_date date/);
assert.match(page,/\['admission_date','Admission date'\]/);


const offerMigration=readFileSync('supabase/migrations/20261215140000_schoolpro_explicit_admission_offer_acceptance.sql','utf8');
const offerPage=readFileSync('src/pages/schoolpro/SchoolProAdmissionOffer.tsx','utf8');
assert.match(offerMigration,/accept_schoolpro_admission_offer_with_terms/);
assert.match(offerMigration,/p_terms_accepted is distinct from true/);
assert.match(offerMigration,/Explicit acceptance of admission offer terms is required/);
assert.match(offerMigration,/grant execute on function public\.accept_schoolpro_admission_offer_with_terms/);
assert.match(offerPage,/accept_schoolpro_admission_offer_with_terms/);
assert.match(offerPage,/checked=\{termsAccepted\}/);
assert.match(offerPage,/I confirm that I have read and agree to this admission offer/);
assert.match(offerPage,/offer\.status === 'accepted'/);
assert.match(offerPage,/type="email"/);

const publicAdmissionMigration=readFileSync('supabase/migrations/20261215141000_schoolpro_public_admission_profile.sql','utf8');
const publicAdmissionPage=readFileSync('src/pages/schoolpro/SchoolProPublicAdmission.tsx','utf8');
const publicAdmissionEdge=readFileSync('supabase/functions/schoolpro-public-admission/index.ts','utf8');
assert.match(publicAdmissionMigration,/submit_schoolpro_application_with_profile/);
assert.match(publicAdmissionMigration,/from public, anon, authenticated/);
assert.match(publicAdmissionMigration,/\) to service_role/);
assert.doesNotMatch(publicAdmissionMigration,/\) to anon, authenticated, service_role/);
assert.match(publicAdmissionMigration,/jsonb_each\(v_profile\)/);
assert.match(publicAdmissionMigration,/unsupported fields or values/);
assert.match(publicAdmissionMigration,/emergency_contact_name/);
assert.match(publicAdmissionMigration,/second_guardian_email/);
assert.match(publicAdmissionMigration,/pg_advisory_xact_lock/);
assert.match(publicAdmissionMigration,/lower\(btrim\(coalesce\(guardian_email/);
assert.match(publicAdmissionMigration,/Too many applications for this contact in a short period/);
assert.match(publicAdmissionMigration,/Application limit reached for this contact/);
assert.match(publicAdmissionPage,/Residential address and nationality/);
assert.match(publicAdmissionPage,/Emergency contact/);
assert.match(publicAdmissionPage,/Second parent\/guardian name/);
assert.match(publicAdmissionPage,/previous_school_address/);
assert.match(publicAdmissionEdge,/submit_schoolpro_application_with_profile/);
assert.match(publicAdmissionEdge,/p_profile: profile/);
assert.match(publicAdmissionEdge,/profileKeys/);
console.log('Admission requirements, complete enrolment transfer, explicit offer acceptance and public application profile checks passed.');

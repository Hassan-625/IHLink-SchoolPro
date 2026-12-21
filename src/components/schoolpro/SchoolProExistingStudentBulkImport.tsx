import ExcelJS from "exceljs";
import {useState,type ChangeEvent} from "react";
import {Button} from "@/components/ui/Button";
import {supabase} from "@/lib/supabase";
import {customerMessage} from "@/lib/customerMessage";
import {BulkGuardianAccountProvisioner} from "@/components/schoolpro/BulkGuardianAccountProvisioner";

type ClassRow={id:string;name:string;arm:string;level?:string|null};
type HouseRow={id:string;name:string};
type Props={schoolId:string;schoolName:string;session:string;classes:ClassRow[];houses:HouseRow[];onImported:()=>Promise<void>};
type ImportFailure={message?:unknown;code?:unknown;details?:unknown;hint?:unknown};
function importErrorMessage(error:unknown):string{
 const value=error&&typeof error==="object"?error as ImportFailure:null;
 const message=error instanceof Error?error.message:typeof error==="string"?error:typeof value?.message==="string"?value.message:"";
 const code=typeof value?.code==="string"?value.code:"";
 if(code==="57014"||/timeout|timed out|statement timeout|thread killed by timeout/i.test(message))return "The database request timed out. Completed batches are kept; the remaining rows are still available to import. Validate again before retrying if the result is uncertain.";
 if(code==="42501"||/row-level security|permission denied/i.test(message))return "Your account does not have permission to add existing students to this school. Ask the Proprietor or an authorised school administrator to check your student-enrolment access.";
 if(code==="23505"||/duplicate key|unique constraint/i.test(message))return "An admission number already exists in this school. Validate the spreadsheet again and remove or correct the duplicate row.";
 if(code==="23503"||/foreign key constraint/i.test(message))return "A selected school or class reference is no longer valid. Refresh Classes & Arms, then validate the spreadsheet again.";
 if(code==="23514"||/check constraint/i.test(message))return "One or more student details do not meet the school's data rules. Check the affected row details and validate again.";
 if(/operational activation required/i.test(message))return "This school workspace is not currently enabled for student-record changes. Complete or verify its SchoolPro activation before importing.";
 return customerMessage(message||"The student import could not be completed. Please validate again or contact support.");
}
type Imported={application_number:string|null;admission_number:string;admission_date:string|null;first_name:string;middle_name:string|null;last_name:string;date_of_birth:string|null;class_id:string;class_name:string;gender:string|null;guardian_name:string|null;guardian_phone:string|null;guardian_email:string|null;residential_address:string|null;city:string|null;state_of_origin:string|null;local_government_area:string|null;nationality:string|null;second_guardian_name:string|null;second_guardian_relationship:string|null;second_guardian_phone:string|null;second_guardian_email:string|null;emergency_contact_name:string|null;emergency_contact_relationship:string|null;emergency_contact_phone:string|null;previous_school:string|null;previous_class:string|null;previous_school_address:string|null;last_academic_session:string|null;admission_type:"existing";enrollment_session:string;house_id:string|null;row:number};
const norm=(v:unknown)=>String(v??"").trim().toLowerCase().replace(/[ _-]+/g," ").replace(/\s+/g," ");
const cell=(v:unknown):string=>{if(v==null)return "";if(v instanceof Date)return v.toISOString().slice(0,10);if(typeof v==="object"&&v!==null&&"text"in v)return String((v as {text?:unknown}).text??"").trim();if(typeof v==="object"&&v!==null&&"result"in v)return String((v as {result?:unknown}).result??"").trim();return String(v).trim();};
const AGE_AS_OF="2026-09-01";
function minimumAgeForClass(name:string):number|null{const value=name.trim().toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," ");if(/^pre\s*nursery\b/.test(value))return 2;const nursery=value.match(/^nursery\s*([123])\b/);if(nursery)return Number(nursery[1])+2;if(/^nursery\b/.test(value))return 3;const primary=value.match(/^(?:primary|basic)\s*([1-6])\b/);if(primary)return Number(primary[1])+5;const jss=value.match(/^(?:jss|js|junior secondary)\s*([123])\b/);if(jss)return Number(jss[1])+11;const sss=value.match(/^(?:sss|ss|senior secondary)\s*([123])\b/);if(sss)return Number(sss[1])+14;return null;}
function ageOn(dateOfBirth:string,asOf:string){const birth=new Date(dateOfBirth+"T00:00:00Z"),cutoff=new Date(asOf+"T00:00:00Z");let age=cutoff.getUTCFullYear()-birth.getUTCFullYear();if(cutoff.getUTCMonth()<birth.getUTCMonth()||(cutoff.getUTCMonth()===birth.getUTCMonth()&&cutoff.getUTCDate()<birth.getUTCDate()))age--;return age;}

function parseCsv(source:string):string[][]{const rows:string[][]=[];let row:string[]=[],value="",quoted=false;for(let i=0;i<source.length;i++){const c=source[i];if(c==='"'){if(quoted&&source[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===","&&!quoted){row.push(value);value="";}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&source[i+1]==="\n")i++;row.push(value);if(row.some(x=>x.trim()))rows.push(row);row=[];value="";}else value+=c;}row.push(value);if(row.some(x=>x.trim()))rows.push(row);return rows;}

export function SchoolProExistingStudentBulkImport({schoolId,schoolName,session,classes,houses,onImported}:Props){
 const [file,setFile]=useState<File|null>(null),[rows,setRows]=useState<Imported[]>([]),[issues,setIssues]=useState<string[]>([]),[savedCount,setSavedCount]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[accessDiagnostic,setAccessDiagnostic]=useState("");
 const templateHeaders=["Admission Number","Application Number (optional)","First Name","Middle Name","Last Name","Date of Birth (YYYY-MM-DD)","Age (as at 1 Sep 2026 - auto-calculated)","Gender","Section","Class","Arm","House","Guardian First Name","Guardian Middle Name","Guardian Surname","Guardian Phone","Guardian Email","Admission Date (YYYY-MM-DD)","Residential Address","City / Town","State of Origin","Local Government Area","Nationality","Second Guardian Name","Second Guardian Relationship","Second Guardian Phone","Second Guardian Email","Emergency Contact Name","Emergency Contact Relationship","Emergency Contact Phone","Previous School","Previous Class","Previous School Address","Last Academic Session"];
 const csvTemplate=templateHeaders.join(",")+"\n";
 async function downloadExcelTemplate(){const workbook=new ExcelJS.Workbook();workbook.creator="IHLink SchoolPro";workbook.subject="Existing student onboarding register";const sheet=workbook.addWorksheet("Student Register");sheet.columns=templateHeaders.map((header,index)=>({header,key:"field_"+index,width:index===0?22:index===4?24:20}));sheet.views=[{state:"frozen",ySplit:1}];sheet.getRow(1).font={bold:true};sheet.getRow(1).alignment={wrapText:true,vertical:"middle"};sheet.getRow(1).height=32;for(let row=2;row<=501;row++){sheet.getCell(row,7).value={formula:'IF(F'+row+'="","",DATEDIF(F'+row+',DATE(2026,9,1),"Y"))'};sheet.getCell(row,5).numFmt="yyyy-mm-dd";}const guide=workbook.addWorksheet("Instructions");guide.addRows([["IHLink SchoolPro — Existing Student Import"],["Fill one student per row on Student Register. Keep the column headings unchanged."],["Required: Admission Number, First Name, Last Name, Date of Birth, Section, Class."],["Optional profile columns include admission date, residential address, city, state, LGA, nationality, second guardian, emergency contact and previous-school details. These values are saved to the student profile."],["Application Number is optional. If supplied, SchoolPro preserves it on the student record and advances the school sequence beyond its serial."] ,["Age is calculated from Date of Birth as at 1 September 2026 for the 2026/2027 school year. The importer recalculates and validates age from Date of Birth."],["Section, Class and Arm must match active records in the selected school workspace."],["House must match an active house in the selected school workspace; leave blank for balanced automatic assignment."],["Enter guardian first, middle and surname separately. They are combined into the student's guardian contact name."],["Gender must be Male, Female or Other."],["Do not add IDs, school IDs, class IDs, house IDs or session IDs. SchoolPro maps these automatically."],["Maximum 500 students per import. Review the preview and fix all errors before importing."]]);guide.getColumn(1).width=110;guide.getColumn(1).alignment={wrapText:true,vertical:"top"};const buffer=await workbook.xlsx.writeBuffer();const blob=new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="schoolpro-existing-students-template.xlsx";a.click();URL.revokeObjectURL(url);}

 async function preview(){if(!file||!supabase||!schoolId||!session)return;setBusy(true);setNotice("");setIssues([]);setRows([]);setSavedCount(0);try{
  let matrix:string[][];
  if(file.name.toLowerCase().endsWith(".csv"))matrix=parseCsv(await file.text());
  else {const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await file.arrayBuffer() as unknown as Parameters<typeof workbook.xlsx.load>[0]);const sheet=workbook.worksheets[0];if(!sheet)throw new Error("The workbook has no worksheet.");matrix=[];sheet.eachRow({includeEmpty:false},r=>{const values:string[]=[];for(let col=1;col<=r.cellCount;col++)values.push(cell(r.getCell(col).value));matrix.push(values);});}
  if(matrix.length<2)throw new Error("Add a header row and at least one student row.");
  const aliases:Record<string,string>={"application number":"application_number","application number (optional)":"application_number","application_number":"application_number","admission number":"admission_number","admission no":"admission_number","admission no.":"admission_number","admission_number":"admission_number","first name":"first_name","first_name":"first_name","middle name":"middle_name","middle_name":"middle_name","last name":"last_name","surname":"last_name","last_name":"last_name","date of birth (yyyy mm dd)":"date_of_birth","date of birth":"date_of_birth","date_of_birth":"date_of_birth","age (auto calculated)":"age","age (as at 1 sep 2026 auto calculated)":"age","age":"age","class":"class_name","class name":"class_name","class_name":"class_name","section":"section","arm":"arm","gender":"gender","guardian name":"guardian_name","guardian_name":"guardian_name","guardian first name":"guardian_first_name","guardian middle name":"guardian_middle_name","guardian surname":"guardian_last_name","guardian last name":"guardian_last_name","guardian phone":"guardian_phone","guardian_phone":"guardian_phone","guardian email":"guardian_email","guardian_email":"guardian_email","house":"house_name","house name":"house_name","house_name":"house_name","school":"school_name","school name":"school_name","school_name":"school_name","admission date":"admission_date","admission_date":"admission_date","residential address":"residential_address","residential_address":"residential_address","city":"city","city / town":"city","state of origin":"state_of_origin","state_of_origin":"state_of_origin","local government area":"local_government_area","local_government_area":"local_government_area","nationality":"nationality","second guardian name":"second_guardian_name","second_guardian_name":"second_guardian_name","second guardian relationship":"second_guardian_relationship","second_guardian_relationship":"second_guardian_relationship","second guardian phone":"second_guardian_phone","second_guardian_phone":"second_guardian_phone","second guardian email":"second_guardian_email","second_guardian_email":"second_guardian_email","emergency contact name":"emergency_contact_name","emergency_contact_name":"emergency_contact_name","emergency contact relationship":"emergency_contact_relationship","emergency_contact_relationship":"emergency_contact_relationship","emergency contact phone":"emergency_contact_phone","emergency_contact_phone":"emergency_contact_phone","previous school":"previous_school","previous_school":"previous_school","previous class":"previous_class","previous_class":"previous_class","previous school address":"previous_school_address","previous_school_address":"previous_school_address","last academic session":"last_academic_session","last_academic_session":"last_academic_session"};
  const headers=matrix[0].map(h=>aliases[norm(h)]||"");const required=["admission_number","first_name","last_name","date_of_birth","section","class_name"];const errors:string[]=[];for(const h of required)if(!headers.includes(h))errors.push("Missing required column: "+h.replaceAll("_"," "));if(new Set(headers.filter(Boolean)).size!==headers.filter(Boolean).length)errors.push("The spreadsheet contains duplicate column headings.");
  if(errors.length){setIssues(errors);return;}
  const classMap=new Map(classes.map(c=>[norm(c.name)+"|"+norm(c.arm),c]));const houseMap=new Map(houses.map(h=>[norm(h.name),h]));const seen=new Set<string>();const parsed:Imported[]=[];
  for(let i=1;i<matrix.length;i++){const raw=matrix[i];if(!raw.some(value=>String(value??"").trim()))continue;const get=(key:string)=>{const idx=headers.indexOf(key);return idx<0?"":String(raw[idx]??"").trim();};const admission=get("admission_number"),first=get("first_name"),last=get("last_name"),classLabel=get("class_name"),armLabel=get("arm"),sectionLabel=get("section");const line=i+1;const workbookSchool=get("school_name");if(workbookSchool&&schoolName&&norm(workbookSchool)!==norm(schoolName)){errors.push("Row "+line+": workbook school '"+workbookSchool+"' does not match the selected workspace '"+schoolName+"'. Select the matching school workspace before importing.");continue;}if(!admission||!first||!last||!classLabel||!sectionLabel){errors.push("Row "+line+": admission number, first name, surname, section and class are required.");continue;}const key=norm(admission);if(seen.has(key)){errors.push("Row "+line+": duplicate admission number within this file ("+admission+").");continue;}seen.add(key);const klass=classMap.get(norm(classLabel)+"|"+norm(armLabel));if(!klass){errors.push("Row "+line+": class '"+classLabel+"' and arm '"+armLabel+"' do not match an active class in this school.");continue;}const sectionAliases:Record<string,string>={"nursery":"nursery","primary":"primary","junior secondary":"junior_secondary","jss":"junior_secondary","senior secondary":"senior_secondary","sss":"senior_secondary","other":"other"};if(sectionAliases[norm(sectionLabel)]!==klass.level){errors.push("Row "+line+": section does not match the selected class.");continue;}const houseLabel=get("house_name"),house=houseLabel?houseMap.get(norm(houseLabel)):null;if(houseLabel&&!house){errors.push("Row "+line+": house '"+houseLabel+"' is not an active house in this school.");continue;}const gender=get("gender").toLowerCase();if(gender&&!["male","female","other"].includes(gender)){errors.push("Row "+line+": gender must be Male, Female or Other.");continue;}const email=get("guardian_email");if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){errors.push("Row "+line+": guardian email is not valid.");continue;}const dobRaw=get("date_of_birth");let dob:string|null=null;if(!dobRaw){errors.push("Row "+line+": date of birth is required to calculate and validate the student age.");continue;}const parsedDate=new Date(dobRaw);if(Number.isNaN(parsedDate.getTime())||parsedDate.toISOString().slice(0,10)!==dobRaw.slice(0,10)){errors.push("Row "+line+": date of birth must use YYYY-MM-DD.");continue;}dob=dobRaw.slice(0,10);const minimumAge=minimumAgeForClass(klass.name);if(minimumAge!==null&&ageOn(dob,AGE_AS_OF)<minimumAge){errors.push("Row "+line+": this student is "+ageOn(dob,AGE_AS_OF)+" years old as at 1 September 2026; "+klass.name+" requires a minimum age of "+minimumAge+".");continue;}const guardianName=[get("guardian_first_name"),get("guardian_middle_name"),get("guardian_last_name")].filter(Boolean).join(" ")||get("guardian_name")||null;const admissionDate=get("admission_date");if(admissionDate&&(!/^\\d{4}-\\d{2}-\\d{2}$/.test(admissionDate)||Number.isNaN(Date.parse(admissionDate)))){errors.push("Row "+line+": admission date must use YYYY-MM-DD.");continue;}const secondEmail=get("second_guardian_email");if(secondEmail&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(secondEmail)){errors.push("Row "+line+": second guardian email is not valid.");continue;}parsed.push({application_number:get("application_number")||null,admission_number:admission,admission_date:admissionDate||null,first_name:first,middle_name:get("middle_name")||null,last_name:last,date_of_birth:dob,class_id:klass.id,class_name:klass.name+(klass.arm?" "+klass.arm:""),gender:gender||null,guardian_name:guardianName,guardian_phone:get("guardian_phone")||null,guardian_email:email||null,residential_address:get("residential_address")||null,city:get("city")||null,state_of_origin:get("state_of_origin")||null,local_government_area:get("local_government_area")||null,nationality:get("nationality")||null,second_guardian_name:get("second_guardian_name")||null,second_guardian_relationship:get("second_guardian_relationship")||null,second_guardian_phone:get("second_guardian_phone")||null,second_guardian_email:secondEmail||null,emergency_contact_name:get("emergency_contact_name")||null,emergency_contact_relationship:get("emergency_contact_relationship")||null,emergency_contact_phone:get("emergency_contact_phone")||null,previous_school:get("previous_school")||null,previous_class:get("previous_class")||null,previous_school_address:get("previous_school_address")||null,last_academic_session:get("last_academic_session")||null,admission_type:"existing",enrollment_session:session,house_id:house?.id||null,row:line});}
  const appRefs=parsed.map(r=>r.application_number).filter((v):v is string=>Boolean(v));
  if(new Set(appRefs.map(norm)).size!==appRefs.length)errors.push("The spreadsheet contains duplicate application numbers.");
  if(appRefs.length){for(let i=0;i<appRefs.length;i+=100){const {data,error}=await supabase.from("schoolpro_students").select("application_number").eq("school_id",schoolId).in("application_number",appRefs.slice(i,i+100));if(error)throw error;for(const existing of data||[])errors.push("Application number '"+existing.application_number+"' already belongs to a student in this school.");}}
  if(parsed.length>500)errors.push("Import is limited to 500 students per batch. Split larger registers into batches of 500.");
  if(parsed.length){const admissions=parsed.map(r=>r.admission_number);for(let i=0;i<admissions.length;i+=100){const {data,error}=await supabase.from("schoolpro_students").select("admission_number").eq("school_id",schoolId).in("admission_number",admissions.slice(i,i+100));if(error)throw error;for(const existing of data||[]){errors.push("Admission number '"+existing.admission_number+"' already exists in this school.");}}}
  setIssues(errors);if(!errors.length)setRows(parsed);
 }catch(e){setIssues([importErrorMessage(e)]);}finally{setBusy(false);}}
 async function verifyImportAccess(){
  if(!supabase)throw new Error("SchoolPro connection is unavailable. Refresh the page and sign in again.");
  const [{data:authData,error:authError},{data:sessionData,error:sessionError}]=await Promise.all([supabase.auth.getUser(),supabase.auth.getSession()]);
  if(authError)throw new Error("Could not verify your signed-in account: "+authError.message);
  if(sessionError)throw new Error("Could not verify your active session: "+sessionError.message);
  const authenticatedUser=authData.user,sessionUser=sessionData.session?.user;
  if(!authenticatedUser||!sessionUser||authenticatedUser.id!==sessionUser.id)throw new Error("Your SchoolPro sign-in session is missing or inconsistent. Sign out, sign in again, then validate the spreadsheet.");
  if(!schoolId)throw new Error("No school workspace is selected. Select the school before importing.");
  const [{data:school,error:schoolError},{data:profile,error:profileError}]=await Promise.all([
   supabase.from("schoolpro_schools").select("id,name,owner_id").eq("id",schoolId).maybeSingle(),
   supabase.from("profiles").select("id,email,role,status").eq("id",authenticatedUser.id).maybeSingle(),
  ]);
  if(schoolError)throw new Error("Could not verify the selected school workspace: "+schoolError.message);
  if(profileError)throw new Error("Could not verify your SchoolPro account status: "+profileError.message);
  if(!school)throw new Error("The selected school workspace could not be found or is not visible to this account. Refresh the school selector before importing.");
  if(!profile||profile.status!=="active")throw new Error("The signed-in account is not active in IHLink. Ask an administrator to check the account status.");
  if(norm(school.name)!==norm(schoolName))throw new Error("Workspace mismatch: the import targets "+school.name+", but this page is displaying "+schoolName+". Refresh the selected school before importing.");
  if(profile.role!=="super_admin"&&school.owner_id!==authenticatedUser.id){
   const {data:membership,error:membershipError}=await supabase.from("schoolpro_members").select("role,status").eq("school_id",schoolId).eq("user_id",authenticatedUser.id).eq("status","active").in("role",["proprietor","administrator"]).maybeSingle();
   if(membershipError)throw new Error("Could not verify your school-enrolment membership: "+membershipError.message);
   if(!membership)throw new Error("Access pre-check failed: "+(profile.email||"This account")+" is not the active Proprietor or an authorised school administrator for "+school.name+". No student records were submitted.");
  }
 }
 async function checkImportAccess(){
  if(!supabase||!schoolId||busy)return;
  setBusy(true);setAccessDiagnostic("");setIssues([]);
  try{
   const {data,error}=await supabase.rpc("schoolpro_existing_student_import_access_check",{p_school_id:schoolId});
   if(error)throw new Error("Database access diagnostic is not available yet: "+error.message);
   if(!data||typeof data!=="object")throw new Error("The database returned an invalid access diagnostic.");
   const result=data as {authenticated?:boolean;authorized?:boolean;authenticated_user_id?:string|null;requested_school_id?:string|null;school_owner?:boolean;active_leadership_membership?:boolean;has_school_access?:boolean;reason?:string};
   if(!result.authorized){
    setAccessDiagnostic("Database access check: BLOCKED. "+(result.reason||"The current authenticated database identity is not authorised for this selected school.")+" No student records were written.");
    return;
   }
   setAccessDiagnostic("Database access check: PASSED. The database sees the signed-in user as "+(result.authenticated_user_id||"an authenticated account")+". School owner: "+(result.school_owner?"yes":"no")+". Active Proprietor/Administrator membership: "+(result.active_leadership_membership?"yes":"no")+". School access helper: "+(result.has_school_access?"yes":"no")+". No student records were written.");
  }catch(error){setAccessDiagnostic(error instanceof Error?error.message:"The database access diagnostic failed. No student records were written.");}
  finally{setBusy(false);}
 }
 async function importRows(){if(!supabase||!rows.length||busy)return;setBusy(true);setNotice("");setIssues([]);const previouslySaved=savedCount;let imported=0;const assigned=new Set<string>();const savedAdmissions=new Set<string>();try{
  await verifyImportAccess();
  const batchSize=10;
  const houseByAdmission=new Map(rows.filter(r=>r.house_id).map(r=>[norm(r.admission_number),r.house_id!]));
  for(let offset=0;offset<rows.length;offset+=batchSize){
   const batch=rows.slice(offset,offset+batchSize);
   const payload=batch.map(({row,house_id,...student})=>({...student,school_id:schoolId}));
   // Check only tenant IDs from the exact payload; never send student or guardian details.
   const {data:payloadCheck,error:payloadCheckError}=await supabase.rpc("schoolpro_existing_student_import_payload_check",{
    p_school_id:schoolId,
    p_rows:payload.map(student=>({school_id:student.school_id})),
   });
   if(payloadCheckError)throw new Error("Could not verify the actual import batch against school access: "+payloadCheckError.message);
   const check=payloadCheck as {all_rows_authorized?:boolean;failed_rows?:number[];reason?:string};
   if(!check?.all_rows_authorized){
    const failed=Array.isArray(check?.failed_rows)?check.failed_rows.map(index=>batch[index-1]?.row??index).join(", "):"unknown";
    throw new Error("Import stopped before writing. The database rejected the batch preflight for spreadsheet row(s): "+failed+". "+(check?.reason||"The submitted school ID does not satisfy the active account's school-access policy.")+" No student records were submitted.");
   }
   const {data,error}=await supabase.from("schoolpro_students").insert(payload).select("id,admission_number");
   if(error){
    const errorValue=error as ImportFailure;
    const errorText=typeof errorValue.message==="string"?errorValue.message:"";
    const timedOut=errorValue.code==="57014"||/timeout|timed out|statement timeout|thread killed by timeout/i.test(errorText);
    if(timedOut){
     const {data:confirmed,error:confirmationError}=await supabase.from("schoolpro_students").select("id,admission_number").eq("school_id",schoolId).in("admission_number",batch.map(student=>student.admission_number));
     if(!confirmationError){
      const saved=new Set((confirmed||[]).map(student=>norm(student.admission_number)));
      const savedFromBatch=batch.filter(student=>saved.has(norm(student.admission_number))).length;
      for(const student of batch)if(saved.has(norm(student.admission_number)))savedAdmissions.add(norm(student.admission_number));
      if(savedFromBatch>0){
       imported+=savedFromBatch;setSavedCount(previouslySaved+imported);
       for(const student of confirmed||[]){
        const house=houseByAdmission.get(norm(student.admission_number));
        if(house){const result=await supabase.rpc("schoolpro_assign_student_house",{p_student:student.id,p_house:house,p_reason:"Existing student spreadsheet onboarding"});if(result.error)assigned.add(student.admission_number);}
       }
       setRows(rows.filter(student=>!savedAdmissions.has(norm(student.admission_number))));
      }
      if(savedFromBatch===batch.length)continue;
      if(savedFromBatch>0)throw new Error("The timed-out batch has mixed confirmation. "+savedFromBatch+" row(s) were confirmed saved; validate the remaining rows before retrying.");
     }
    }
    throw error;
   }
   if(!data||data.length!==batch.length)throw new Error("The database did not confirm every row in the current batch.");
   imported+=data.length;setSavedCount(previouslySaved+imported);
   for(const student of data)savedAdmissions.add(norm(student.admission_number));
   setRows(rows.filter(student=>!savedAdmissions.has(norm(student.admission_number))));
   for(const student of data){
    const house=houseByAdmission.get(norm(student.admission_number));
    if(house){
     const result=await supabase.rpc("schoolpro_assign_student_house",{p_student:student.id,p_house:house,p_reason:"Existing student spreadsheet onboarding"});
     if(result.error)assigned.add(student.admission_number);
    }
   }
  }
  setNotice("Imported "+imported+" existing students. "+(assigned.size?assigned.size+" house assignment(s) need attention; the students were saved and have balanced automatic house allocation.":"House selections saved; students without a house use balanced automatic allocation."));
  setRows([]);setFile(null);await onImported();
 }catch(e){
  const message=importErrorMessage(e);
  if(imported>0){
   setSavedCount(previouslySaved+imported);
   setRows(rows.filter(student=>!savedAdmissions.has(norm(student.admission_number))));
   setIssues(["Imported "+imported+" student(s) successfully; "+(rows.length-imported)+" row(s) remain. "+message]);
  }else setIssues([message]);
 }finally{setBusy(false);}}
 function choose(e:ChangeEvent<HTMLInputElement>){setFile(e.target.files?.[0]||null);setRows([]);setIssues([]);setSavedCount(0);setNotice("");}
 return <section className="rounded-xl border p-4"><h3 className="font-bold">Bulk onboard existing students</h3><p className="mt-1 text-sm text-muted">Target workspace: <strong>{schoolName}</strong>. Upload an Excel (.xlsx) or CSV register. Students are marked Existing, enrolled in the selected session, matched to this school's active classes, and optionally assigned to a house. Maximum 500 rows per batch.</p><p className="mt-2 text-xs text-muted">Use the register for student names, date of birth (age calculates automatically), gender, section, class, arm, house, and separate guardian names and contacts. SchoolPro maps these to active records in this school; do not enter internal IDs.</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="secondary" onClick={()=>void downloadExcelTemplate()}>Download Excel template</Button><a className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold underline" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(csvTemplate)} download="schoolpro-existing-students-template.csv">Download CSV template</a></div><input type="file" accept=".xlsx,.csv" onChange={choose} className="mt-3 block w-full text-sm"/><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={!schoolId||busy} onClick={()=>void checkImportAccess()}>Check Import Access</Button><Button type="button" variant="secondary" disabled={!file||busy||!session} onClick={()=>void preview()}>{busy?"Checking…":"Validate spreadsheet"}</Button><Button type="button" disabled={!rows.length||busy} onClick={()=>void importRows()}>Import {rows.length||""} students</Button></div>{accessDiagnostic&&<p role="status" className="mt-3 rounded-lg border p-3 text-sm">{accessDiagnostic}</p>}{issues.length>0&&<div role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"><strong>Import blocked — fix these issues and validate again:</strong><ul className="mt-2 list-disc pl-5">{issues.slice(0,30).map((issue,i)=><li key={i}>{issue}</li>)}</ul>{issues.length>30&&<p>And {issues.length-30} more issue(s).</p>}</div>}{rows.length>0&&<p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">Validation passed: {rows.length} student rows are ready for import. {savedCount===0?"No records have been saved yet.":savedCount+" student record(s) have already been saved."}</p>}{notice&&<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}<div className="mt-5 border-t pt-5"><p className="mb-3 text-sm font-semibold">Next step after importing students</p><BulkGuardianAccountProvisioner schoolId={schoolId} onComplete={onImported}/></div></section>;
}

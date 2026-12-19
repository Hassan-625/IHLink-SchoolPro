import {useAuth} from '@/context/AuthContext';
import {schoolSignInDestination} from '@/lib/schoolSignIn';
import { Link, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { PageShell } from '@/components/PageShell';
import { supabase } from '@/lib/supabase';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import {isNativeApp,nativeOAuthEnabled} from '@/lib/nativeAuth';
import { Logo } from '@/components/Logo';
import { Lock, Mail, ArrowRight, GraduationCap, Users, BookOpen, Award } from 'lucide-react';

interface SchoolProLoginProps {
  role?: 'school' | 'proprietor' | 'administrator' | 'parent' | 'student' | 'teacher';
}

const roleConfig = {
  school: { title: 'School Portal Login', desc: 'For the person who created or registered the school, and for school accounts routed to their correct workspace.', icon: Award, color: 'purple', dashboard: '/schoolpro/proprietor-dashboard' },
  proprietor: { title: 'Proprietor Login', desc: 'Secure access for school owners and proprietors.', icon: Award, color: 'purple', dashboard: '/schoolpro/proprietor-dashboard' },
  administrator: { title: 'Administrator Login', desc: 'Manage daily school operations, staff and academic administration.', icon: Award, color: 'indigo', dashboard: '/schoolpro/admin-dashboard' },
  parent: { title: 'Parent Login', desc: 'View your child\'s results and submit fee receipts', icon: Users, color: 'indigo', dashboard: '/schoolpro/parent-dashboard' },
  student: { title: 'Student Login', desc: 'Check your results and assignments', icon: GraduationCap, color: 'purple', dashboard: '/schoolpro/student-dashboard' },
  teacher: { title: 'Teacher Login', desc: 'Enter scores and manage your classes', icon: BookOpen, color: 'indigo', dashboard: '/schoolpro/teacher-dashboard' },
};

export function SchoolProLogin({ role: initialRole }: SchoolProLoginProps) {
  const [chosenRole,setChosenRole]=useState<SchoolProLoginProps['role']>(initialRole);
  const role=chosenRole??'school';
  useEffect(()=>{setChosenRole(initialRole);},[initialRole]);
  const config = roleConfig[role]; const native=isNativeApp();
  const {user,profile,loading:authLoading}=useAuth();
  const navigate = useNavigate();

  const [joiningCode]=useState(''); const [schoolCode,setSchoolCode]=useState(''); const [challenge,setChallenge]=useState(''); const [confirm,setConfirm]=useState(''); const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [error,setError]=useState(''); const [loading,setLoading]=useState(false); const [remember,setRemember]=useState(()=>localStorage.getItem('ih_remember_device')==='1');
  useEffect(()=>{setChallenge('');setEmail('');setPassword('');setConfirm('');setSchoolCode('');setError('');},[role]);
  const signIn=async()=>{
    sessionStorage.removeItem('ih_school_google_pending');sessionStorage.removeItem('ih_auth_next');
    if(!supabase){setError('Sign in is temporarily unavailable. Please try again.');return;}
    if(challenge&&(password.length<10||password!==confirm)){setError('Use at least 10 characters and confirm the same password.');return;}
    setLoading(true);setError('');let destination=config.dashboard;
    try{
      if(role==='student'){
        const {data,error}=await supabase.functions.invoke('schoolpro-student-login',{body:{schoolCode,admissionNumber:email,password,...(challenge?{challenge}:{})}});
        if(error||data?.error){let feedback=data?.error;if(!feedback&&error?.context instanceof Response){const result=await error.context.clone().json().catch(()=>null);feedback=result?.error;}setError(feedback||'Sign in could not be completed. Please try again or contact your school.');return;}
        if(data?.requiresPasswordChange){setChallenge(data.challenge);setPassword('');return;}
        if(!data?.session){setError('Sign in could not be completed. Please try again.');return;}
        const {error:sessionError}=await supabase.auth.setSession(data.session);if(sessionError){setError('Sign in could not be completed. Please try again.');return;}
      }else{
        const {data,error}=await supabase.functions.invoke('schoolpro-account-login',{body:{email:email.trim(),password,schoolCode,...(challenge?{challenge}:{})}});
        if(error||data?.error){let feedback=data?.error;if(!feedback&&error?.context instanceof Response){const result=await error.context.clone().json().catch(()=>null);feedback=result?.error;}setError(feedback||'Your email or password was not recognised. Please try again.');return;}
        if(data?.requiresPasswordChange){setChallenge(data.challenge);setPassword('');setConfirm('');return;}
        if(!data?.session){setError('Sign in could not be completed. Please try again.');return;}
        if(data.schoolId&&data.userId)localStorage.setItem(`ihlink_schoolpro_workspace_${data.userId}`,data.schoolId);
        const {data:sessionData,error:sessionError}=await supabase.auth.setSession(data.session);if(sessionError||!sessionData.user){setError('Sign in could not be completed. Please try again.');return;}
        if(joiningCode.trim()){const result=await supabase.functions.invoke('invite-school-staff',{headers:{Authorization:`Bearer ${sessionData.session?.access_token}`},body:{action:'accept',code:joiningCode.trim()}});if(result.error||result.data?.error){let feedback=result.data?.error;if(!feedback&&result.error?.context instanceof Response){const response=await result.error.context.clone().json().catch(()=>null);feedback=response?.error;}setError(feedback||'This joining code could not be accepted. Ask your school for a fresh code.');return;}}
        if(role==='proprietor'||role==='administrator'){
          let ownerQuery=supabase.from('schoolpro_schools').select('id').eq('owner_id',sessionData.user.id);
          let administratorQuery=supabase.from('schoolpro_members').select('role').eq('user_id',sessionData.user.id).eq('role','administrator').eq('status','active');
          if(data.schoolId){ownerQuery=ownerQuery.eq('id',data.schoolId);administratorQuery=administratorQuery.eq('school_id',data.schoolId);}
          const [ownerCheck,administratorCheck]=await Promise.all([ownerQuery.limit(1).maybeSingle(),administratorQuery.limit(1).maybeSingle()]);
          if(ownerCheck.error||administratorCheck.error){await supabase.auth.signOut({scope:'local'});setError('Your school role could not be verified. Please try again.');return;}
          const hasExpectedRole=role==='proprietor'?Boolean(ownerCheck.data):Boolean(administratorCheck.data);
          if(!hasExpectedRole){await supabase.auth.signOut({scope:'local'});setError(role==='proprietor'?'This account is not registered as a school proprietor. Use the Administrator or Staff portal if applicable.':'This account does not have the School Administrator role. Contact your proprietor if you need administrator access.');return;}
        }
        destination=role==='parent'?config.dashboard:await schoolSignInDestination(sessionData.user.id,profile?.id===sessionData.user.id&&profile.role==='super_admin',data.schoolId)||'/schoolpro';
      }
      if(remember)localStorage.setItem('ih_remember_device','1');else localStorage.removeItem('ih_remember_device');navigate(destination);
    }catch{setError('Sign in could not be completed. Please try again.');}finally{setLoading(false);}
  };

  if(!chosenRole){
    const choices=[
      {id:'school',label:'School Portal',desc:'For the person who created or registered the school; routes each school account to its authorised workspace',icon:Award},
      {id:'proprietor',label:'Proprietor',desc:'School ownership, oversight and workspace control',icon:Award},
      {id:'administrator',label:'Administrator',desc:'Manage daily school operations and administration',icon:Award},
      {id:'teacher',label:'Staff',desc:'Access staff tools, classes and results',icon:BookOpen},
      {id:'parent',label:'Parent',desc:'View your child\'s results and school updates',icon:Users},
      {id:'student',label:'Student',desc:'View your results and assignments',icon:GraduationCap},
    ] as const;
    return <PageShell product="schoolpro" showAnnouncement={false} showHeader={false} showFooter={false}>
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-3xl">
          <div className="text-center mb-8"><Logo product="schoolpro" size="lg" variant="full"/><h1 className="mt-6 text-2xl font-extrabold text-ink">Choose your login</h1><p className="mt-2 text-sm text-muted">Select your account type to continue.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">{choices.map(choice=><button key={choice.id} type="button" onClick={()=>setChosenRole(choice.id)} className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:border-purple-400 hover:bg-purple-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600"><span className="rounded-xl bg-purple-100 p-3 text-purple-700"><choice.icon className="h-6 w-6"/></span><span><span className="block font-bold text-ink">{choice.label}</span><span className="mt-1 block text-sm text-muted">{choice.desc}</span></span><ArrowRight className="ml-auto h-4 w-4 text-purple-600"/></button>)}</div>
          <div className="mt-8 text-center text-sm text-muted"><Link to="/schoolpro" className="hover:text-ink">SchoolPro Home</Link><span className="mx-3">·</span><Link to="/schoolpro/support" className="hover:text-ink">Support</Link></div>
        </div>
      </div>
    </PageShell>;
  }

  return (
    <PageShell product="schoolpro" showAnnouncement={false} showHeader={false} showFooter={false}>
      <div className={native?"app-page":"min-h-screen grid grid-cols-12"}>
        {/* Left panel */}
        {!native&&<div className="col-span-12 lg:col-span-5 bg-gradient-to-br from-purple-700 via-indigo-600 to-purple-500 text-white p-10 flex flex-col justify-center">
          <Logo product="schoolpro" size="lg" variant="full" />
          <div className="mt-12">
            <config.icon className="w-12 h-12 mb-4 text-purple-200" />
            <h2 className="text-3xl font-extrabold mb-3">{config.title}</h2>
            <p className="text-purple-100 max-w-sm">{config.desc}</p>
          </div>
          <div className="mt-12 space-y-3">
            {['Secure access with encryption', 'Real-time results and updates', 'Mobile-friendly interface'].map((f, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-purple-100"><div className="w-1.5 h-1.5 rounded-full bg-purple-300" /> {f}</div>
            ))}
          </div>
        </div>}

        {/* Right panel */}
        <div className={native?"app-card":"col-span-12 lg:col-span-7 flex items-center justify-center p-10 bg-white"}>
          <div className="w-full max-w-sm">
            <nav aria-label="Choose SchoolPro login portal" className="mb-6 grid grid-cols-2 gap-2">
              {([
                {id:'school',label:'School Portal',path:'/schoolpro/login'},
                {id:'proprietor',label:'Proprietor',path:'/schoolpro/proprietor-login'},
                {id:'administrator',label:'Administrator',path:'/schoolpro/administrator-login'},
                {id:'teacher',label:'Staff Portal',path:'/schoolpro/teacher-login'},
                {id:'parent',label:'Parent Portal',path:'/schoolpro/parent-login'},
                {id:'student',label:'Student Portal',path:'/schoolpro/student-login'},
              ] as const).map(item=><Link key={item.id} to={item.path} aria-current={role===item.id?'page':undefined} className={`rounded-xl border px-3 py-3 text-center text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600 ${role===item.id?'border-purple-600 bg-purple-50 text-purple-800':'border-gray-200 bg-white text-gray-700 hover:border-purple-300 hover:bg-purple-50'}`}>{item.label}</Link>)}
            </nav>
            <Badge className="mb-3 bg-purple-50 text-purple-700 border-purple-200">{config.title}</Badge>
            <h1 className="text-2xl font-extrabold text-ink mb-2">{challenge?'Choose your password':'Welcome Back'}</h1>
            {native&&!challenge&&<label className="mb-4 block text-sm font-semibold">Sign in as<select className="mt-2 w-full rounded-xl border p-3" value={role} onChange={event=>navigate(event.target.value==='school'?'/schoolpro/login':`/schoolpro/${event.target.value}-login`)}><option value="school">School Portal</option><option value="proprietor">Proprietor</option><option value="administrator">Administrator</option><option value="teacher">Staff</option><option value="parent">Parent</option><option value="student">Student</option></select></label>}
            <p className="text-sm text-muted mb-6">{native&&!challenge?(role==='student'?'Use the details from your school.':'Sign in to your school account.'):challenge?'Set your own password before opening your school records.':role==='student'?'Use your school code and admission number. Your surname is the first-time password.':role==='parent'?'Sign in with your IHLink email and password. New guardians must verify their email before using the school code.':'Sign in with your email. New staff use their surname first, then choose a new password.'}</p>

            <div className="space-y-4">
              {<Input label={role==='student'?'School code':'School code (optional for existing members)'} value={schoolCode} disabled={Boolean(challenge)} onChange={e=>setSchoolCode(e.target.value)} placeholder="Code supplied by your school"/>}<Input label={role==='student'?'Admission number':'Email'} disabled={Boolean(challenge)} value={email} onChange={(e)=>setEmail(e.target.value)} type={role==='student'?'text':'email'} placeholder={role==='student'?'School admission number':'you@example.com'} leftIcon={<Mail className="w-4 h-4" />} themeClass="focus:ring-purple-500/20 focus:border-purple-500" />
              <div>
                <label className="block text-sm font-semibold text-ink mb-1.5">{challenge?'New password':'Password'}</label>
                <div className="relative">
                  <Input aria-label={challenge?'New password':'Password'} value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete={challenge?'new-password':'current-password'} leftIcon={<Lock size={16}/>} />

                </div>
              </div>
              {challenge&&<><Input label="Confirm new password" type="password" value={confirm} onChange={e=>setConfirm(e.target.value)}/><button type="button" className="min-h-11 text-sm underline" onClick={()=>{setChallenge('');setPassword('');setConfirm('');setError('');}}>Restart activation</button></>}<div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} className="w-4 h-4 rounded border-border text-purple-500" /> <span className="text-ink">Remember me</span></label>
                {role!=='student'&&<Link to="/reset-password" className="text-sm font-semibold text-purple-600 hover:underline">Forgot password?</Link>}{role==='student'&&<span className="text-xs text-muted">Need a reset? Contact your school.</span>}
              </div>
              {error&&<p className="text-sm text-red-600">{error}</p>}<Button fullWidth size="lg" disabled={loading||!email||!password||(role==='student'&&!schoolCode)} themeClass="bg-purple-600 hover:bg-purple-700" rightIcon={<ArrowRight className="w-4 h-4" />} onClick={signIn}>{loading?'Please wait…':challenge?'Activate account':'Sign In'}</Button>
            </div>

            <div className="mt-6 text-center text-sm text-muted">
              {role==='proprietor'?<>Need a new school workspace? <Link to="/schoolpro/register" className="font-semibold text-purple-600 hover:underline">Register your school</Link></>:role==='administrator'?<p>Administrator accounts are created and assigned by the school proprietor.</p>:role==='school'?<>Proprietor or director? <Link to="/schoolpro/register" className="font-semibold text-purple-600 hover:underline">Register your school</Link></>:<p>{role==='student'?'Your school creates your student record.':'Ask your school for your account details.'}</p>}
            </div>

            {!native&&<div className="mt-8 pt-6 border-t border-border flex items-center justify-center gap-4 text-xs text-muted">
              <Link to="/schoolpro" className="hover:text-ink">SchoolPro Home</Link>
              <Link to="/schoolpro/support" className="hover:text-ink">Support</Link>
              <Link to="/" className="hover:text-ink">IHLink Co. Ltd.</Link>
            </div>}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
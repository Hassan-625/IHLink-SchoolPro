import { customerMessage } from '@/lib/customerMessage';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ModulePage } from '@/components/ModulePage';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { studentSections } from './schoolShared';
import { useSchoolProContext } from '@/hooks/useSchoolProContext';

export function SchoolProStudentCBT() {
  const ctx = useSchoolProContext();
  const [tests, setTests] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let active = true;
    void (async () => {
      const result = await supabase.rpc('list_available_schoolpro_cbts');
      if (!active) return;
      setTests(result.data || []);
      if (result.error) setNotice(customerMessage(result.error.message));
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const classified = useMemo(() => tests.map(test => {
    const opensAt = test.opens_at ? new Date(test.opens_at).getTime() : null;
    const closesAt = test.closes_at ? new Date(test.closes_at).getTime() : null;
    const exhausted = Number(test.attempts_used || 0) >= Number(test.attempts_allowed || 1);
    const status = !test.eligible ? 'not-assigned'
      : opensAt !== null && clock < opensAt ? 'upcoming'
      : closesAt !== null && clock > closesAt ? 'closed'
      : exhausted ? 'attempts-used'
      : 'available';
    return { ...test, accessStatus: status };
  }), [tests, clock]);

  const upcoming = classified.filter(test => test.accessStatus === 'upcoming');
  const available = classified.filter(test => test.accessStatus === 'available');
  const unavailable = classified.filter(test => ['not-assigned','closed','attempts-used'].includes(test.accessStatus));
  const attemptsUsed = tests.reduce((total, test) => total + Number(test.attempts_used || 0), 0);
  const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString() : 'Not scheduled';

  function TestCard({ test }: { test: any }) {
    const statusText: Record<string,string> = {
      'not-assigned': 'Not assigned to your account',
      upcoming: 'Upcoming — waiting for the opening time',
      closed: 'Test window has closed',
      'attempts-used': 'Allowed attempts already used',
      available: 'Available — you can start now'
    };
    const canStart = test.accessStatus === 'available';
    return <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-bold">{test.title || 'CBT examination'}</h3>
          <p className="mt-1 text-sm text-muted">{test.duration_minutes} minutes · {test.total_marks} marks</p>
          <p className="mt-1 text-sm">Attempts used: {test.attempts_used || 0} of {test.attempts_allowed || 1}</p>
          <p className="mt-2 text-sm font-semibold">{statusText[test.accessStatus]}</p>
          {test.opens_at && <p className="mt-1 text-xs text-muted">Opens: {dateLabel(test.opens_at)}</p>}
          {test.closes_at && <p className="mt-1 text-xs text-muted">Closes: {dateLabel(test.closes_at)}</p>}
          {!test.eligible && <p className="mt-1 text-xs text-muted">Ask your class teacher or Exam Officer to confirm your eligibility.</p>}
        </div>
        {canStart
          ? <Link to={'/schoolpro/cbt/take/' + test.id}><Button>Start test</Button></Link>
          : <Button disabled>{test.accessStatus === 'upcoming' ? 'Not open yet' : 'Unavailable'}</Button>}
      </div>
    </Card>;
  }

  return <ModulePage product="schoolpro" sections={studentSections} title="CBT & Tests"
    description="View tests assigned to you, check opening and closing times, and start an examination when access is granted."
    userName={ctx.schoolName} userRole="Student"
    metrics={[
      { label: 'Tests listed', value: String(tests.length) },
      { label: 'Available now', value: String(available.length) },
      { label: 'Upcoming / pending', value: String(upcoming.length) },
      { label: 'Attempts used', value: String(attemptsUsed) }
    ]}>
    <Card>
      <h3 className="font-semibold">How to access your CBT</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>Check Upcoming / pending tests and Available tests below.</li>
        <li>Upcoming tests have been published but cannot be started before their opening time.</li>
        <li>Available tests can be started only when your teacher or Exam Officer has granted access.</li>
        <li>Read the instructions before starting. Your attempt is timed and submitted when the timer expires.</li>
      </ol>
    </Card>
    {loading && <p className="py-8 text-center text-sm text-muted">Loading your published tests and access status…</p>}
    {!loading && upcoming.length > 0 && <section className="space-y-3"><h2 className="text-lg font-bold">Upcoming / pending tests</h2>{upcoming.map(test => <TestCard key={test.id} test={test} />)}</section>}
    {!loading && available.length > 0 && <section className="space-y-3"><h2 className="text-lg font-bold">Available tests — ready to start</h2>{available.map(test => <TestCard key={test.id} test={test} />)}</section>}
    {!loading && unavailable.length > 0 && <section className="space-y-3"><h2 className="text-lg font-bold">Other published tests and access status</h2>{unavailable.map(test => <TestCard key={test.id} test={test} />)}</section>}
    {!loading && tests.length === 0 && <Card><h3 className="font-semibold">No published tests yet</h3><p className="mt-1 text-sm text-muted">When your school publishes a CBT test for your class, it will appear here. Contact your teacher if you expected to see an examination.</p></Card>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </ModulePage>;
}

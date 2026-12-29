import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useSchoolProContext } from '@/hooks/useSchoolProContext';
import { useSchoolSession } from '@/hooks/useSchoolSession';
import { AcademicPeriodSelect } from '@/components/AcademicPeriodSelect';
import { supabase } from '@/lib/supabase';
import { ModulePage } from '@/components/ModulePage';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { schoolSections } from './schoolShared';

type SchoolClass = { id: string; name: string; arm: string | null; level: string };
type QueueClass = SchoolClass & { submitted: number; sectionApproved: number; returned: number; returnNotes: string[]; awaitingApproval: boolean };
type CorrectionRequest = { id: string; scope: string; class_id: string | null; section: string | null; term: string; session: string; reason: string; status: string; created_at: string };

export function SchoolProSectionHeadDashboard() {
  const ctx = useSchoolProContext();
  const { user } = useAuth();
  const { session, select: selectSession } = useSchoolSession();
  const [term, setTerm] = useState('First Term');
  const [sections, setSections] = useState<string[]>([]);
  const [classes, setClasses] = useState<QueueClass[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !ctx.schoolId || !user?.id || !session) return;
    setLoading(true);
    setError('');
    try {
      const member = await supabase.from('schoolpro_members')
        .select('id,role,position_title').eq('school_id', ctx.schoolId).eq('user_id', user.id)
        .eq('status', 'active').maybeSingle();
      if (member.error) throw member.error;
      if (!member.data?.id) {
        setSections([]); setClasses([]); setCorrections([]);
        return;
      }
      const currentMember = member.data;
      const leadership = await supabase.from('schoolpro_section_leaders')
        .select('section,member_id').eq('school_id', ctx.schoolId).is('ended_at', null);
      if (leadership.error) throw leadership.error;
      const leaderIds = [...new Set((leadership.data || []).map(row => row.member_id))];
      const leaderMembers = leaderIds.length ? await supabase.from('schoolpro_members')
        .select('id,position_title').in('id', leaderIds).eq('school_id', ctx.schoolId)
        .eq('status', 'active').eq('role', 'administrator') : { data: [], error: null };
      if (leaderMembers.error) throw leaderMembers.error;
      const principalIds = new Set((leaderMembers.data || [])
        .filter(row => String(row.position_title || '').trim().toLowerCase() === 'principal')
        .map(row => row.id));
      const principalSections = new Set((leadership.data || [])
        .filter(row => principalIds.has(row.member_id)).map(row => String(row.section || '').trim()));
      const isPrincipal = currentMember.role === 'administrator' &&
        String(currentMember.position_title || '').trim().toLowerCase() === 'principal';
      const assigned = [...new Set((leadership.data || [])
        .filter(row => row.member_id === currentMember.id)
        .map(row => String(row.section || '').trim())
        .filter(section => section && (!principalSections.has(section) || isPrincipal)))];
      setSections(assigned);
      if (!assigned.length) {
        setClasses([]); setCorrections([]);
        return;
      }
      const roster = await supabase.from('schoolpro_classes')
        .select('id,name,arm,level').eq('school_id', ctx.schoolId).in('level', assigned).order('name');
      if (roster.error) throw roster.error;
      const scopedClasses = (roster.data || []) as SchoolClass[];
      const classIds = scopedClasses.map(row => row.id);
      const [reviews, requests, summaries] = await Promise.all([
        classIds.length ? supabase.from('schoolpro_result_first_reviews')
          .select('class_id').eq('school_id', ctx.schoolId).in('class_id', classIds)
          .eq('term', term).eq('session', session).eq('status', 'forwarded') : Promise.resolve({ data: [], error: null }),
        supabase.from('schoolpro_result_correction_batches')
          .select('id,scope,class_id,section,term,session,reason,status,created_at')
          .eq('school_id', ctx.schoolId).eq('status', 'pending_section_review')
          .eq('term', term).eq('session', session).order('created_at'),
        Promise.all(scopedClasses.map(async cls => {
          const result = await supabase.rpc('schoolpro_class_result_workflow_summary', {
            p_school: ctx.schoolId, p_class: cls.id, p_term: term, p_session: session
          });
          if (result.error) throw result.error;
          const workflowRows = (result.data || []) as { workflow_status?: string; correction_notes?: string | null }[];
          const statuses = workflowRows.map(row => String(row.workflow_status || ''));
          const returnNotes = [...new Set(workflowRows
            .filter(row => String(row.workflow_status || '') === 'draft' && String(row.correction_notes || '').trim())
            .map(row => String(row.correction_notes).trim()))];
          return { classId: cls.id, submitted: statuses.filter(status => status === 'submitted').length,
            sectionApproved: statuses.filter(status => status === 'section_approved').length,
            returned: workflowRows.filter(row => String(row.workflow_status || '') === 'draft' && String(row.correction_notes || '').trim()).length,
            returnNotes,
            allSubmitted: statuses.length > 0 && statuses.every(status => status === 'submitted') };
        }))
      ]);
      if (reviews.error) throw reviews.error;
      if (requests.error) throw requests.error;
      const forwarded = new Set((reviews.data || []).map((row: { class_id: string }) => row.class_id));
      const summaryByClass = new Map(summaries.map(row => [row.classId, row]));
      setClasses(scopedClasses.map(cls => {
        const summary = summaryByClass.get(cls.id);
        return { ...cls, submitted: summary?.submitted || 0, sectionApproved: summary?.sectionApproved || 0,
          returned: summary?.returned || 0, returnNotes: summary?.returnNotes || [],
          awaitingApproval: Boolean(summary?.allSubmitted && forwarded.has(cls.id)) };
      }));
      const classLevel = new Map(scopedClasses.map(cls => [cls.id, cls.level]));
      setCorrections(((requests.data || []) as CorrectionRequest[]).filter(request => {
        const requestSection = request.scope === 'section' ? request.section : request.class_id ? classLevel.get(request.class_id) : null;
        return Boolean(requestSection && assigned.includes(requestSection));
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Section Head dashboard could not be loaded.');
      setClasses([]); setCorrections([]);
    } finally {
      setLoading(false);
    }
  }, [ctx.schoolId, user?.id, session, term]);

  useEffect(() => { void load(); }, [load]);

  const approvalQueue = useMemo(() => classes.filter(cls => cls.awaitingApproval), [classes]);
  const approvedQueue = useMemo(() => classes.filter(cls => cls.sectionApproved > 0), [classes]);
  const returnedQueue = useMemo(() => classes.filter(cls => cls.returned > 0), [classes]);
  const sectionLabel = sections.join(', ');
  const broadsheetUrl = (classId: string) => `/schoolpro/broadsheet?class=${encodeURIComponent(classId)}&term=${encodeURIComponent(term)}&session=${encodeURIComponent(session)}`;

  return <ModulePage product="schoolpro" sections={schoolSections} title="Section Head Dashboard"
    description="Track results awaiting your section approval and correction requests assigned to your sections."
    userName={ctx.schoolName} userRole={ctx.role}>
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm text-muted">Your appointed section(s)</p><p className="font-semibold">{sectionLabel || 'No active section appointment found'}</p></div>
          <div className="grid w-full gap-2 sm:w-auto sm:min-w-[220px]">
            <AcademicPeriodSelect kind="session" label="Academic session" value={session} onChange={event => selectSession(event.target.value)} />
            <AcademicPeriodSelect kind="term" label="Academic term" value={term} onChange={event => setTerm(event.target.value)} />
            <Button onClick={() => void load()} disabled={loading || !session}>{loading ? 'Refreshing…' : 'Refresh queues'}</Button>
          </div>
        </div>
        {!session && <p role="status" className="mt-3 text-sm text-muted">Select the active academic session to load your approval queue.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><p className="text-sm text-muted">Classes awaiting your approval</p><p className="mt-1 text-3xl font-semibold">{approvalQueue.length}</p></Card>
        <Card><p className="text-sm text-muted">Returned results to track</p><p className="mt-1 text-3xl font-semibold">{returnedQueue.reduce((sum, cls) => sum + cls.returned, 0)}</p></Card>
        <Card><p className="text-sm text-muted">Correction requests to review</p><p className="mt-1 text-3xl font-semibold">{corrections.length}</p></Card>
        <Card><p className="text-sm text-muted">Classes forwarded after approval</p><p className="mt-1 text-3xl font-semibold">{approvedQueue.length}</p></Card>
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Results awaiting Section Head approval</h2><Link className="text-sm font-medium text-primary underline" to="/schoolpro/broadsheet">Open Broadsheet</Link></div>
        {loading ? <p className="text-sm text-muted">Loading section results…</p> : approvalQueue.length ? <div className="divide-y divide-border">{approvalQueue.map(cls => <div key={cls.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{cls.name}{cls.arm ? ` – ${cls.arm}` : ''}</p><p className="text-sm text-muted">{cls.level} · {cls.submitted} submitted result records</p></div><Link className="text-sm font-semibold text-primary underline" to={broadsheetUrl(cls.id)}>Review class</Link></div>)}</div> : <p className="text-sm text-muted">No classes are currently awaiting your approval for this term.</p>}
      </Card>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Returned results requiring correction</h2>
          <span className="text-sm text-muted">Feedback from the Section Head is retained until resubmission.</span>
        </div>
        {loading ? <p className="text-sm text-muted">Loading returned results…</p> : returnedQueue.length ? <div className="divide-y divide-border">{returnedQueue.map(cls => <div key={cls.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium">{cls.name}{cls.arm ? ` – ${cls.arm}` : ''}</p><p className="text-sm text-muted">{cls.level} · {cls.returned} result records returned</p></div><Link className="text-sm font-semibold text-primary underline" to={broadsheetUrl(cls.id)}>View returned results</Link></div>{cls.returnNotes.map((note, index) => <p key={index} className="mt-2 rounded-lg bg-amber-50 p-3 text-sm">{note}</p>)}</div>)}</div> : <p className="text-sm text-muted">No returned results are awaiting correction for this term.</p>}
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Correction requests awaiting your review</h2>
        {loading ? <p className="text-sm text-muted">Loading correction requests…</p> : corrections.length ? <div className="divide-y divide-border">{corrections.map(request => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{request.scope === 'section' ? request.section : classes.find(cls => cls.id === request.class_id)?.name || 'Class request'}</p><p className="text-sm text-muted">{request.reason}</p></div><Link className="text-sm font-semibold text-primary underline" to={broadsheetUrl(request.class_id || classes.find(cls => cls.level === request.section)?.id || '')}>Review request</Link></div>)}</div> : <p className="text-sm text-muted">No correction requests require your review for this term.</p>}
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Already forwarded to the Exam Officer</h2>
        {approvedQueue.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{approvedQueue.map(cls => <li key={cls.id}><Link className="underline" to={broadsheetUrl(cls.id)}>{cls.name}{cls.arm ? ` – ${cls.arm}` : ''} ({cls.level})</Link></li>)}</ul> : <p className="text-sm text-muted">No section-approved classes are awaiting final Exam Officer review.</p>}
      </Card>
    </div>
  </ModulePage>;
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { useSchoolProContext } from "@/hooks/useSchoolProContext";
import { useSchoolSession } from "@/hooks/useSchoolSession";
import { supabase } from "@/lib/supabase";
import { AcademicPeriodSelect } from "@/components/AcademicPeriodSelect";
import { ModulePage } from "@/components/ModulePage";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { schoolSections } from "./schoolShared";

type ClassQueue = {
  id: string;
  name: string;
  arm: string | null;
  level: string;
  firstReview: number;
  finalReview: number;
  readyToPublish: number;
  published: number;
};

type CorrectionRequest = {
  id: string;
  scope: string;
  class_id: string | null;
  section: string | null;
  term: string;
  session: string;
  reason: string;
  created_at: string;
};

export function SchoolProExamOfficerDashboard() {
  const ctx = useSchoolProContext();
  const { user, profile } = useAuth();
  const { session, select } = useSchoolSession();
  const [term, setTerm] = useState("First Term");
  const [classes, setClasses] = useState<ClassQueue[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const userName = profile
    ? [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email
    : "Exam Officer";

  useEffect(() => {
    let active = true;
    if (!supabase || !ctx.schoolId || !session || !term) {
      setClasses([]);
      setCorrections([]);
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError("");

    void (async () => {
      const [classResult, correctionResult] = await Promise.all([
        supabase
          .from("schoolpro_classes")
          .select("id,name,arm,level")
          .eq("school_id", ctx.schoolId)
          .order("name")
          .order("arm"),
        supabase
          .from("schoolpro_result_correction_batches")
          .select("id,scope,class_id,section,term,session,reason,created_at")
          .eq("school_id", ctx.schoolId)
          .eq("term", term)
          .eq("session", session)
          .eq("status", "pending_exam_officer")
          .order("created_at", { ascending: true }),
      ]);

      if (!active) return;
      if (classResult.error) {
        setError("Class review queues could not be loaded. Check your result access and refresh.");
        setClasses([]);
        setCorrections([]);
        setLoading(false);
        return;
      }

      const queueResults = await Promise.all(
        (classResult.data || []).map(async (schoolClass) => {
          const result = await supabase.rpc("schoolpro_class_result_workflow_summary", {
            p_school: ctx.schoolId,
            p_class: schoolClass.id,
            p_term: term,
            p_session: session,
          });
          if (result.error) return { id: schoolClass.id, error: true, queue: null };
          const statuses: string[] = (result.data || []).map((item: { workflow_status?: string }) =>
            String(item.workflow_status || "")
          );
          return {
            id: schoolClass.id,
            error: false,
            queue: {
              id: schoolClass.id,
              name: schoolClass.name,
              arm: schoolClass.arm || null,
              level: schoolClass.level || "",
              firstReview: statuses.filter((status) => status === "submitted").length,
              finalReview: statuses.filter((status) => status === "section_approved").length,
              readyToPublish: statuses.filter((status) => status === "exam_approved").length,
              published: statuses.filter((status) => status === "published").length,
            } satisfies ClassQueue,
          };
        })
      );

      if (!active) return;
      const failedQueues = queueResults.some((result) => result.error);
      setClasses(queueResults.flatMap((result) => result.queue ? [result.queue] : []));
      if (correctionResult.error) {
        setCorrections([]);
        setError("The class queues loaded, but correction requests could not be retrieved.");
      } else {
        setCorrections((correctionResult.data || []) as CorrectionRequest[]);
        if (failedQueues) setError("Some class queues could not be loaded. Refresh to retry those classes.");
      }
      setLoading(false);
    })();

    return () => { active = false; };
  }, [ctx.schoolId, session, term]);

  const totals = useMemo(() => classes.reduce((sum, item) => ({
    firstReview: sum.firstReview + item.firstReview,
    finalReview: sum.finalReview + item.finalReview,
    readyToPublish: sum.readyToPublish + item.readyToPublish,
    published: sum.published + item.published,
  }), { firstReview: 0, finalReview: 0, readyToPublish: 0, published: 0 }), [classes]);

  const activeQueues = classes.filter((item) =>
    item.firstReview + item.finalReview + item.readyToPublish > 0
  );

  return (
    <ModulePage
      product="schoolpro"
      sections={schoolSections}
      title="Exam Officer Dashboard"
      description="Track submitted class results, complete final reviews, publish approved results and handle correction requests."
      userName={userName}
      userRole={ctx.role || "Exam Officer"}
    >
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-bold">Review period</h3>
            <p className="mt-1 text-sm text-muted">The queue below is limited to the selected school, session and term.</p>
          </div>
          <div className="grid w-full gap-2 sm:w-auto sm:min-w-[220px]">
            <label className="text-xs font-semibold text-muted">Academic session</label>
            <AcademicPeriodSelect kind="session" required value={session} onChange={(event) => select(event.target.value)} className="rounded-lg border p-2 text-sm" />
            <label className="text-xs font-semibold text-muted">Term</label>
            <AcademicPeriodSelect kind="term" required value={term} onChange={(event) => setTerm(event.target.value)} className="rounded-lg border p-2 text-sm" />
          </div>
        </div>
      </Card>

      {error && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Awaiting first review", value: totals.firstReview, hint: "Submitted by Form Masters" },
          { label: "Awaiting final review", value: totals.finalReview, hint: "Approved by Section Heads" },
          { label: "Ready to publish", value: totals.readyToPublish, hint: "Final approval completed" },
          { label: "Correction requests", value: corrections.length, hint: "Awaiting Exam Officer action" },
        ].map((metric) => (
          <Card key={metric.label}>
            <p className="text-sm text-muted">{metric.label}</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{loading ? "—" : metric.value}</p>
            <p className="mt-1 text-xs text-muted">{metric.hint}</p>
          </Card>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold">Class review queues</h3>
            <p className="mt-1 text-sm text-muted">Counts are result records, grouped by class and arm.</p>
          </div>
          <Link to="/schoolpro/broadsheet" className="text-sm font-semibold text-purple-700 underline">Open review broadsheet</Link>
        </div>
        {loading ? (
          <p role="status" className="py-8 text-center text-sm text-muted">Loading result workflow queues…</p>
        ) : activeQueues.length ? (
          <div className="mt-4 divide-y">
            {activeQueues.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{[item.name, item.arm].filter(Boolean).join(" ")}</p>
                  <p className="text-xs text-muted">{item.level || "School class"}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {item.firstReview > 0 && <span className="rounded-full bg-amber-50 px-2 py-1 font-semibold text-amber-800">{item.firstReview} first review</span>}
                  {item.finalReview > 0 && <span className="rounded-full bg-blue-50 px-2 py-1 font-semibold text-blue-800">{item.finalReview} final review</span>}
                  {item.readyToPublish > 0 && <span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">{item.readyToPublish} ready to publish</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted">{session ? "No submitted or approved result records are waiting for action in this period." : "Select an academic session to load the review queues."}</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => window.location.assign("/schoolpro/broadsheet")}>Open Broadsheet</Button>
          <Button variant="secondary" onClick={() => window.location.assign("/schoolpro/results")}>Open Results</Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold">Correction requests awaiting review</h3>
            <p className="mt-1 text-sm text-muted">Requests that have reached the Exam Officer stage in the audited correction workflow.</p>
          </div>
          <Link to="/schoolpro/broadsheet" className="text-sm font-semibold text-purple-700 underline">Review in Broadsheet</Link>
        </div>
        {loading ? (
          <p className="py-6 text-center text-sm text-muted">Loading correction requests…</p>
        ) : corrections.length ? (
          <div className="mt-3 divide-y">
            {corrections.map((request) => (
              <div key={request.id} className="py-3">
                <p className="font-semibold">{request.scope === "section" ? request.section || "Section" : "Class"} correction request</p>
                <p className="mt-1 text-sm text-muted">{request.term} · {request.session} · {request.reason}</p>
                <p className="mt-1 text-xs text-muted">Submitted {new Date(request.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted">No correction requests are awaiting Exam Officer review.</p>
        )}
      </Card>
    </ModulePage>
  );
}

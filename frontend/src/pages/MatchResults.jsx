import { useEffect, useState } from "react";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";

export default function MatchResults() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/seeker/matched-jobs", { params: { all: "true" } })
      .then(({ data }) => {
        if (active) setMatches(Array.isArray(data?.matches) ? data.matches : Array.isArray(data?.jobs) ? data.jobs : []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load your match results.");
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-3xl font-black text-slate-900">Your Job Match Results</h1>
        <p className="mt-2 text-sm text-slate-600">Scores and match details are calculated from your saved CV and each current job's requirements.</p>
        {loading && <p role="status" className="mt-6 rounded-2xl bg-white p-8 text-center text-sm font-semibold text-slate-500">Loading verified match results...</p>}
        {error && <p role="alert" className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-700">{error}</p>}
        {!loading && !error && !matches.length && (
          <section className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <BriefcaseBusiness className="mx-auto h-9 w-9 text-slate-300" />
            <h2 className="mt-3 text-lg font-black text-slate-900">No matching jobs found for your field right now</h2>
            <p className="mt-2 text-sm text-slate-600">Open jobs were checked against your CV and sector. Only relevant jobs scoring 55% or higher are recommended.</p>
          </section>
        )}
        {!loading && !error && matches.length > 0 && (
          <div className="mt-6 space-y-4">
            {matches.map((job) => (
              <article key={job.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-xs font-bold text-blue-700">{job.matchTier}</p><h2 className="mt-1 text-xl font-black text-slate-900">{job.title}</h2><p className="text-sm text-slate-600">{job.company_name || "Company"} · {job.sector}</p></div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-black text-emerald-700">{job.matchScore}%</span>
                </div>
                <p className="mt-3 text-sm text-slate-600">{job.matchSummary}</p>
                <p className="mt-3 text-xs text-slate-600"><strong>Matched:</strong> {(job.matchedSkills || []).join(", ") || "None"} · <strong>Missing:</strong> {(job.missingSkills || []).join(", ") || "None"}</p>
                <button type="button" onClick={() => navigate(`/jobs/${job.id}`, { state: { job } })} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-900">View job <ArrowRight className="h-4 w-4" /></button>
              </article>
            ))}
          </div>
        )}
        <button type="button" onClick={() => navigate("/explore-jobs")} className="mt-8 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700">Explore All Jobs <ArrowRight className="h-4 w-4" /></button>
      </div>
    </main>
  );
}

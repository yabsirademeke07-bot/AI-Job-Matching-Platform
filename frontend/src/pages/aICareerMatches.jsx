import { useEffect, useState } from "react";
import { ArrowRight, BriefcaseBusiness, MapPin, WalletCards } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { beginApplication } from "../utils/applicationFlow";

const asList = (value) => Array.isArray(value) ? value.filter(Boolean) : [];

const BREAKDOWN_LABELS = [
  ["skills", "Skills"],
  ["roleSemantic", "Role & semantic"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["preferences", "Preferences"],
];

export default function AICareerMatches() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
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
        if (active) setError(requestError.response?.data?.message || "Unable to load your job matches.");
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const apply = (job) => beginApplication(job.id, navigate, {
    isAuthenticated: Boolean(localStorage.getItem("token")),
    role: user?.role || user?.userType,
    otpVerified: user?.is_verified || user?.isVerified || user?.otpVerified,
    sourcePage: location.pathname,
    returnPath: location.pathname,
    selectedJob: job,
  });

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <h1 className="text-3xl font-black tracking-tight text-slate-900">AI Career Matches</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            {user?.full_name ? `Current openings ranked against ${user.full_name}'s CV.` : "Current openings ranked against your CV, field, skills, and stated requirements."}
          </p>
        </header>

        {loading && <p role="status" className="rounded-2xl bg-white p-8 text-center text-sm font-semibold text-slate-500">Comparing your CV with current openings...</p>}
        {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-700">{error}</div>}

        {!loading && !error && matches.length === 0 && (
          <section className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <BriefcaseBusiness className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-4 text-xl font-black text-slate-900">No matching jobs found for your field right now</h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              We checked open, approved jobs against your uploaded CV, sector, skills, and job requirements. We only show relevant matches with a score of at least 55%.
            </p>
            <button type="button" onClick={() => navigate("/explore-jobs")} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">
              Explore All Jobs <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        )}

        {!loading && !error && matches.length > 0 && (
          <div className="space-y-5">
            {matches.map((job) => {
              const matchedSkills = asList(job.matchedSkills);
              const missingSkills = asList(job.missingSkills);
              const breakdown = job.breakdown || {};
              return (
                <article key={job.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">{job.matchTier}</span>
                      <h2 className="mt-2 text-xl font-black text-slate-900">{job.title}</h2>
                      <p className="mt-1 text-sm font-semibold text-slate-600">{job.company_name || job.company || "Company"}{job.sector ? ` · ${job.sector}` : ""}</p>
                      <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium text-slate-500">
                        {job.location && <span><MapPin className="mr-1 inline h-3.5 w-3.5" />{job.location}</span>}
                        {(job.job_type || job.work_mode) && <span><BriefcaseBusiness className="mr-1 inline h-3.5 w-3.5" />{[job.job_type, job.work_mode].filter(Boolean).join(" · ")}</span>}
                        {job.salary && <span><WalletCards className="mr-1 inline h-3.5 w-3.5" />{job.salary}</span>}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center">
                      <p className="text-2xl font-black text-emerald-700">{job.matchScore}%</p>
                      <p className="text-[11px] font-bold text-emerald-700">Match</p>
                    </div>
                  </div>

                  <p className="mt-4 text-sm leading-6 text-slate-600">{job.matchSummary}</p>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-wide text-emerald-700">Matched skills</p>
                      <div className="flex flex-wrap gap-2">{matchedSkills.length ? matchedSkills.map((skill) => <span key={skill} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{skill}</span>) : <span className="text-xs text-slate-500">No listed skills matched.</span>}</div>
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-wide text-amber-700">Missing skills</p>
                      <div className="flex flex-wrap gap-2">{missingSkills.length ? missingSkills.map((skill) => <span key={skill} className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{skill}</span>) : <span className="text-xs text-slate-500">No listed skills are missing.</span>}</div>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {BREAKDOWN_LABELS.map(([key, label]) => (
                      <div key={key} className="rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-[11px] font-bold text-slate-500">{label}</p>
                        <p className="mt-1 text-sm font-black text-slate-800">{breakdown[key] == null ? "Not specified" : `${breakdown[key]}%`}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" onClick={() => navigate(`/jobs/${job.id}`, { state: { job } })} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">View details</button>
                    <button type="button" disabled={job.isApplied} onClick={() => apply(job)} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{job.isApplied ? "Already applied" : "Apply"} <ArrowRight className="h-4 w-4" /></button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && matches.length > 0 && <div className="mt-8 text-center"><button type="button" onClick={() => navigate("/explore-jobs")} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Explore All Jobs <ArrowRight className="h-4 w-4" /></button></div>}
      </div>
    </main>
  );
}

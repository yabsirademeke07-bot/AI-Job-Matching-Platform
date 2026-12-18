import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import betterHeroImg from '../images/better.jpg';
import bestImg from '../images/best.jpg';
import liyuImg from '../images/liyu.jpg';
import HowItWorksCards from '../../components/HowItWorksCards';
import { searchJobs } from '../../services/jobService';
import { useLanguage } from '../../context/LanguageContext';

const HERO_SLIDES = [
  { id: 1, image: betterHeroImg, alt: 'Ethiopian tech professionals with heritage architecture and mountain landscape' },
  { id: 2, image: bestImg, alt: 'Ethiopian tech team collaborating in a panoramic office with flowers and books' },
  { id: 3, image: liyuImg, alt: 'Professionals celebrating together in white suits' },
];
const HERO_HEADLINE_LINES = ['Find Your Dream Job', 'With Our Platform'];
const HERO_SUBTITLE = 'Discover verified opportunities tailored to your skills, ambitions, and next big step.';

const aiFeatures = [
  ['Semantic Skill Extraction', 'Analyzes real demonstrated expertise rather than relying on exact keyword phrasing.'],
  ['Explainable Match Scoring', 'Delivers transparent compatibility scores breaking down skills, seniority, and preferences.'],
  ['Automated Requirements Mapping', 'Shows how your experience aligns with the skills and qualifications requested for each role.'],
];

const seekerBenefits = [
  ['Upload CV & Build Profile', 'Upload your resume and turn your experience into a clear, searchable profile in seconds.'],
  ['AI CV Analysis & Optimization', 'Get actionable insights to highlight your strongest capabilities for relevant roles.'],
  ['Personalized Job Matches', 'Discover vetted opportunities precisely selected around your skills and preferences.'],
  ['One-Click Easy Apply', 'Apply seamlessly to top companies with complete profile context and zero friction.'],
  ['Unified Application Tracking', 'Monitor your application progress, interview stages, and feedback all in one place.'],
];
const trustPoints = [
  ['AI-Powered Matching', 'Find stronger fit with intelligent skill and requirement analysis that cuts through keyword noise.'],
  ['Faster Hiring & Screening', 'Reduce screening time drastically and move qualified candidates forward sooner.'],
  ['Verified Companies & Roles', 'Explore vetted opportunities from trusted organizations building with confidence.'],
  ['Secure & Frictionless Workflow', 'Your data and application journey remain fully protected at every single step.'],
];

export default function Home() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const headlineLines = useMemo(() => HERO_HEADLINE_LINES.map((line) => t(line)), [t]);
  const [searchTitle, setSearchTitle] = useState('');
  const [searchError, setSearchError] = useState('');
  const [jobs, setJobs] = useState([]);
  const [visibleJobs, setVisibleJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [typedHeadline, setTypedHeadline] = useState(() => headlineLines.map(() => ''));
  const [headlineCursorLine, setHeadlineCursorLine] = useState(0);

  useEffect(() => {
    let active = true;
    searchJobs()
      .then((results) => {
        if (!active) return;
        setJobs(results);
        setVisibleJobs(results);
      })
      .catch((error) => {
        if (!active) return;
        setJobsError(error.response?.data?.message || 'Unable to load current jobs.');
      })
      .finally(() => active && setJobsLoading(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const rotation = window.setInterval(() => {
      setCurrentImageIndex((currentImage) => (currentImage + 1) % HERO_SLIDES.length);
    }, 6000);

    return () => window.clearInterval(rotation);
  }, []);

  useEffect(() => {
    let timeoutId;
    let cancelled = false;

    setTypedHeadline(headlineLines.map(() => ''));
    const typeLine = (lineIndex, characterIndex = 0) => {
      if (cancelled) return;
      setHeadlineCursorLine(lineIndex);

      if (characterIndex === headlineLines[lineIndex].length) {
        if (lineIndex < headlineLines.length - 1) {
          typeLine(lineIndex + 1);
        } else {
          timeoutId = window.setTimeout(() => deleteLine(headlineLines.length - 1, characterIndex), 5000);
        }
        return;
      }

      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        setTypedHeadline((current) => current.map((line, index) => (
          index === lineIndex ? headlineLines[lineIndex].slice(0, characterIndex + 1) : line
        )));
        setHeadlineCursorLine(lineIndex);
        typeLine(lineIndex, characterIndex + 1);
      }, 40);
    };

    const deleteLine = (lineIndex, characterIndex) => {
      if (cancelled) return;
      setHeadlineCursorLine(lineIndex);

      if (characterIndex === 0) {
        if (lineIndex > 0) {
          deleteLine(lineIndex - 1, headlineLines[lineIndex - 1].length);
        } else {
          setHeadlineCursorLine(0);
          timeoutId = window.setTimeout(() => typeLine(0), 600);
        }
        return;
      }

      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        setTypedHeadline((current) => current.map((line, index) => (
          index === lineIndex ? headlineLines[lineIndex].slice(0, characterIndex - 1) : line
        )));
        setHeadlineCursorLine(lineIndex);
        deleteLine(lineIndex, characterIndex - 1);
      }, 25);
    };

    typeLine(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [headlineLines]);

  const handleExploreSearch = (e) => {
    e.preventDefault();
    const query = searchTitle.trim();

    if (!query) {
      setSearchError(t('Please enter a job title or skill to search.'));
      return;
    }
    if (jobsLoading || jobsError) {
      setSearchError(t(jobsError || 'Jobs are still loading. Please try again.'));
      return;
    }

    setSearchError('');
    const normalizedQuery = query.toLowerCase().trim();
    const matches = jobs.filter((job) => {
      const company = typeof job.company === 'string' ? job.company : job.company?.name;
      const skills = Array.isArray(job.skills) ? job.skills : [];
      const tags = Array.isArray(job.tags) ? job.tags : [];
      const fields = [job.title, company, job.category, job.sector, ...skills, ...tags];
      return fields.some((field) => String(field || '').toLowerCase().trim().includes(normalizedQuery));
    });

    setActiveQuery(query);
    setVisibleJobs(matches);
    const exactMatch = matches.find((job) => {
      const company = typeof job.company === 'string' ? job.company : job.company?.name;
      return [job.title, company].some((field) => String(field || '').toLowerCase().trim() === normalizedQuery);
    });
    if (exactMatch?.id) {
      navigate(`/jobs/${exactMatch.id}`, { state: { job: exactMatch } });
      return;
    }
    document.getElementById('explore-job-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const clearExploreSearch = () => {
    setSearchTitle('');
    setSearchError('');
    setActiveQuery('');
    setVisibleJobs(jobs);
  };

  return (
    <div className="min-h-screen bg-white text-slate-800 font-sans">
      <section className="group relative flex min-h-[580px] max-h-[780px] w-full flex-col justify-center overflow-hidden bg-slate-950 lg:h-[88vh] lg:min-h-[580px]" aria-label="AI job matching hero">
        {HERO_SLIDES.map(({ image, alt }, index) => (
          <img
            key={image}
            src={image}
            alt={alt}
            loading={index === 0 ? 'eager' : 'lazy'}
            fetchPriority={index === 0 ? 'high' : 'low'}
            aria-hidden={index !== currentImageIndex}
            className={`absolute inset-0 h-full w-full object-cover object-center saturate-[1.05] contrast-[1.03] transition-opacity duration-1000 ease-in-out ${index === currentImageIndex ? 'opacity-100' : 'opacity-0'}`}
          />
        ))}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[70%] bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent sm:w-[60%] lg:w-1/2" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[110px] bg-gradient-to-b from-slate-950/65 via-slate-950/20 to-transparent" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/25 via-transparent to-transparent" />
        <div className="relative z-10 mx-auto flex min-h-[580px] w-full max-w-[1600px] items-center justify-start px-5 text-left sm:px-8 lg:h-full lg:min-h-0 lg:px-16">
          <div className="relative w-full max-w-md lg:max-w-[440px]">
            <h1 aria-label={headlineLines.join(' ')} className="overflow-visible whitespace-normal text-left text-2xl font-bold not-italic leading-[1.15] tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] sm:text-3xl lg:text-[2.35rem] xl:text-[2.6rem]">
              {headlineLines.map((line, index) => (
                <span
                  key={line}
                  aria-hidden="true"
                  className={`block min-h-[1.15em] overflow-visible whitespace-normal sm:whitespace-nowrap ${index === 0 ? 'text-white' : 'bg-gradient-to-r from-sky-300 via-cyan-200 to-sky-100 bg-clip-text text-transparent'}`}
                >
                  {typedHeadline[index]}
                  {headlineCursorLine === index && <span className="hero-typewriter-cursor text-cyan-200" aria-hidden="true">|</span>}
                </span>
              ))}
            </h1>
            <p className="mt-3 max-w-md text-base font-normal leading-relaxed text-white/95 drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] sm:text-lg lg:max-w-[440px]">
              {t(HERO_SUBTITLE)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCurrentImageIndex((currentImageIndex - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
          aria-label="Previous hero image"
          className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white opacity-100 shadow-lg backdrop-blur-md transition hover:bg-white/25 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-6 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => setCurrentImageIndex((currentImageIndex + 1) % HERO_SLIDES.length)}
          aria-label="Next hero image"
          className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white opacity-100 shadow-lg backdrop-blur-md transition hover:bg-white/25 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-6 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
        <div className="absolute bottom-8 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2" role="group" aria-label="Hero image controls">
          {HERO_SLIDES.map(({ id }, index) => (
            <button
              key={id}
              type="button"
              onClick={() => setCurrentImageIndex(index)}
              aria-label={`Show hero image ${index + 1}`}
              aria-current={index === currentImageIndex ? 'true' : undefined}
              className={`h-2.5 rounded-full border border-white/25 backdrop-blur-md transition-all duration-300 ${index === currentImageIndex ? 'w-7 bg-white/70' : 'w-2.5 bg-white/15 hover:bg-white/25'}`}
            />
          ))}
        </div>
      </section>
      <section id="how-it-works" className="scroll-mt-20 w-full bg-slate-100 py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1550px] px-4 sm:px-6 lg:px-12 xl:px-16">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-2 inline-flex items-center justify-center rounded-full border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold  tracking-widest text-blue-600 shadow-sm">
              {t('How It Works')}
            </div>
            <h2 className="mb-3 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-3xl lg:text-4xl xl:text-[40px]">
              {t('A clearer path from profile to opportunity')}
            </h2>
            <p className="mx-auto mb-10 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mb-12 sm:text-base">
              {t('One focused workflow for people looking for their next role and teams ready to hire.')}
            </p>
          </div>

          <HowItWorksCards className="mt-12 lg:mt-16" interactive />
        </div>
      </section>

      <section id="ai-matching" className="scroll-mt-20 w-full bg-white py-24 sm:py-32">
        <div className="mx-auto w-full max-w-[1550px] px-6 sm:px-10 lg:px-14">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-2 text-xs font-extrabold tracking-wider text-emerald-600">{t('AI Job Matching')}</p>
            <h2 className="mb-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-3xl lg:text-4xl xl:text-[40px]">{t('The right signal, at the right moment')}</h2>
            <p className="mx-auto mb-16 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {t('Go beyond keyword searches. Our platform brings candidate strengths and job requirements into one useful view.')}
            </p>
          </div>

          <div className="mx-auto grid max-w-[1550px] grid-cols-1 gap-8 px-0 md:grid-cols-2 lg:grid-cols-3">
            {aiFeatures.map(([title, text]) => (
              <article key={title} className="group rounded-[24px] border border-slate-200/80 bg-slate-50/80 p-8 transition-all duration-300 hover:bg-slate-50">
                <h3 className="mb-2 text-xl font-bold text-slate-900">{t(title)}</h3>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base">{t(text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="explore-jobs" className="scroll-mt-20 w-full border-b border-slate-200/80 bg-slate-50 py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1550px] px-6 sm:px-10 lg:px-14">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-2 text-xs font-bold tracking-widest text-blue-600">{t('Explore Jobs')}</p>
            <h2 className="mb-3 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-3xl lg:text-4xl xl:text-[40px]">{t('Opportunities worth opening')}</h2>
            <p className="mx-auto mb-10 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mb-12 sm:text-base">{t('Search the details that shape your next move, then open the roles that feel like a real fit.')}</p>
          </div>

          <form onSubmit={handleExploreSearch} className="mx-auto mb-16 mt-10 flex max-w-5xl flex-col items-stretch gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xl sm:rounded-full sm:p-3 md:flex-row md:items-center">
            <div className="flex min-w-0 w-full flex-1 flex-col">
              <label className="block w-full rounded-xl px-3 py-2.5 sm:rounded-full">
              <span className="sr-only">{t('Search jobs')}</span>
              <input value={searchTitle} onChange={(e) => { setSearchTitle(e.target.value); if (searchError) setSearchError(''); }} placeholder={t('Search job title, skill, or keyword...')} className={`min-w-0 w-full bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 ${searchError ? 'rounded-md ring-1 ring-red-400' : ''}`} />
              </label>
              {searchError && <p className="px-3 text-sm font-medium text-red-500">{searchError}</p>}
            </div>
            <button type="submit" className="flex w-full shrink-0 items-center justify-center rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-blue-900/15 transition hover:bg-indigo-700 sm:w-auto sm:rounded-full">
              {t('Search Jobs')}
            </button>
          </form>

          {activeQuery && <div id="explore-job-results" className="mb-8 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-sm shadow-sm sm:flex-row sm:items-center"><p className="font-bold text-slate-700">{t("Showing results for: '{query}' ({count} {label} found)", { query: activeQuery, count: visibleJobs.length, label: t(visibleJobs.length === 1 ? 'job' : 'jobs') })}</p><button type="button" onClick={clearExploreSearch} className="font-extrabold text-[var(--brand-deep)] underline-offset-4 hover:underline">{t('Clear Search')}</button></div>}

          {jobsLoading ? (
            <p role="status" className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">{t('Loading current job opportunities...')}</p>
          ) : jobsError ? (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-10 text-center text-sm font-semibold text-rose-700">{jobsError}</p>
          ) : activeQuery && visibleJobs.length === 0 ? (
            <div id="explore-job-results" className="rounded-[26px] border border-slate-200/90 bg-white p-10 text-center shadow-[0_16px_36px_-10px_rgba(0,0,0,0.12),0_6px_16px_-4px_rgba(0,0,0,0.06)] sm:p-14">
              <h3 className="text-2xl font-black text-slate-900">{t("No jobs found matching '{query}'.", { query: activeQuery })}</h3>
              <button type="button" onClick={() => navigate('/jobs')} className="mt-6 rounded-full bg-blue-600 px-6 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700">{t('View All Jobs')}</button>
            </div>
          ) : visibleJobs.length === 0 ? (
            <div className="rounded-[26px] border border-dashed border-slate-300 bg-white p-10 text-center">
              <h3 className="text-xl font-black text-slate-900">{t('No job opportunities are available right now.')}</h3>
              <p className="mt-2 text-sm text-slate-500">{t('Check back later for newly posted jobs.')}</p>
            </div>
          ) : <div id="explore-job-results" className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {visibleJobs.map((job, index) => (
              <article key={job.id || `${job.title}-${index}`} className="card-floating flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-end gap-4">
                    <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700">{job.workplace || job.work_mode || 'Work arrangement not specified'}</span>
                  </div>
                  <h3 className="mb-2 mt-7 text-xl font-extrabold text-slate-900">{job.title}</h3>
                  <p className="font-bold text-slate-600">{typeof job.company === 'string' ? job.company : job.company?.name || job.company_name || 'Company not provided'}</p>
                  <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-500">
                    <span>{job.location || job.locationValue || 'Location not specified'}</span>
                    {job.salary && <span className="font-bold text-slate-700">{job.salary}</span>}
                  </div>
                </div>
                <Link to={`/jobs/${job.id}`} state={{ job }} className="mt-8 inline-flex w-full items-center justify-center border-t border-slate-100 pt-5 text-sm font-extrabold text-[var(--brand-deep)] transition hover:text-slate-900">{t('View Details')}</Link>
              </article>
            ))}
          </div>}
        </div>
      </section>

      <section id="for-job-seekers" className="scroll-mt-20 w-full border-b border-slate-200/80 bg-slate-50 py-24 sm:py-32">
        <div className="mx-auto grid w-full max-w-[1550px] grid-cols-1 items-center gap-12 px-6 sm:px-10 lg:grid-cols-12 lg:gap-16 lg:px-14">
          <div className="lg:col-span-5">
            <p className="mb-2 text-xs font-extrabold tracking-wider text-blue-600">{t('For Job Seekers')}</p>
            <h2 className="mb-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-3xl lg:text-4xl xl:text-[40px]">{t('Make your next application count')}</h2>
            <p className="mb-8 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">{t('Build a stronger profile, understand your fit, and keep every application moving forward from one unified workspace.')}</p>
            <Link to="/find-jobs" className="inline-flex w-full items-center justify-center rounded-2xl bg-blue-600 px-8 py-3.5 font-bold text-white shadow-md transition-all duration-300 hover:bg-blue-700 hover:shadow-blue-500/25 sm:w-auto">{t('Find Jobs')}</Link>
          </div>
          <div className="relative lg:col-span-7">
            <div className="space-y-4">
              {seekerBenefits.map(([title, description]) => (
                <div key={title} className="relative rounded-2xl border border-slate-200/80 bg-white/90 p-6 transition-all duration-300 hover:border-blue-500/40 hover:bg-white hover:shadow-md sm:p-7">
                  <h3 className="mb-1 text-lg font-bold text-slate-900">{t(title)}</h3>
                  <p className="text-sm leading-6 text-slate-600">{t(description)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="why-choose-us" className="scroll-mt-20 w-full bg-slate-50 py-24 sm:py-32">
        <div className="mx-auto grid w-full max-w-[1550px] grid-cols-1 items-center gap-12 px-6 sm:px-10 lg:grid-cols-12 lg:gap-16 lg:px-14">
          <div className="lg:col-span-5">
            <p className="mb-2 text-xs font-extrabold tracking-wider text-blue-600">{t('Why Choose Our Platform')}</p>
            <h2 className="mb-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-3xl lg:text-4xl xl:text-[40px]">{t('Less noise. Better next steps.')}</h2>
            <p className="mb-8 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">{t('A professional hiring experience built around clarity, relevance, and trust for both sides of the market.')}</p>
            <Link to="/register" className="inline-flex w-full items-center justify-center rounded-2xl bg-blue-600 px-8 py-3.5 font-bold text-white shadow-md transition-all duration-300 hover:bg-blue-700 sm:w-auto">{t('Experience the Difference')}</Link>
          </div>
          <div className="relative lg:col-span-7">
            <div className="space-y-4">
              {trustPoints.map(([title, text]) => (
                <div key={title} className="relative rounded-2xl border border-slate-200/80 bg-white/90 p-6 transition-all duration-300 hover:border-blue-500/40 hover:bg-white hover:shadow-md sm:p-7">
                  <h3 className="mb-1 text-lg font-bold text-slate-900">{t(title)}</h3>
                  <p className="text-sm leading-6 text-slate-600">{t(text)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
import React, { useCallback, useState, useMemo, useRef, useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Share2,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
  Send,
  Briefcase,
  MapPin,
  Building2,
  Lock,
  PlusCircle,
  Bot,
  User,
  Loader2,
  LogIn,
  UserPlus,
  Mail,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import { setPendingApplication } from "../utils/applicationFlow";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import api from "../services/api";

const INITIAL_JOB_LIMIT = 2;
const PAGE_STEP = 4;
const parseNumericValue = (value) => {
  const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const getTimestamp = (value) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};
const getDeadlineTimestamp = (value) => {
  if (value instanceof Date) {
    return new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      23,
      59,
      59,
      999,
    ).getTime();
  }
  const text = String(value ?? "");
  const dateOnlyMatch = text.match(/^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.000)?Z?)?$/);
  return dateOnlyMatch
    ? new Date(`${dateOnlyMatch[1]}T23:59:59.999`).getTime()
    : new Date(value).getTime();
};

// =========================================================================
// 1. All platform constants and datasets.
// =========================================================================
export const SECTORS = [
  "Select sector",
  "Agriculture",
  "Architecture & Urban Planning",
  "Beauty & Grooming",
  "Brokerage & Case Closing",
  "Chemical & Biomedical Engineering",
  "Construction & Civil Engineering",
  "Creative Art & Design",
  "Customer Service & Care",
  "Documentation & Writing",
  "Event Management & Organization",
  "Food & Drink Preparation / Service",
  "Healthcare",
  "Hospitality & Tourism",
  "Human Resource & Talent Management",
  "Information Technology",
  "Installation & Maintenance",
  "Janitorial & Office Services",
  "Labor & Masonry",
  "Logistics & Supply Chain",
  "Mechanical & Electrical Engineering",
  "Multimedia Content Production",
  "Pharmaceutical",
  "Psychiatry, Psychology & Social Work",
  "Sales & Promotion",
  "Secretarial & Office Management",
  "Security & Safety",
  "Retail & Office Support",
  "Software Design & Development",
  "Transportation & Delivery",
  "Veterinary",
  "Woodwork & Carpentry",
  "Fashion / Clothing & Textile",
  "Media & Entertainment",
  "Environmental, Mining & Energy Engineering",
  "Law & Legal Advocacy",
  "Marketing",
  "Journalism & Communication",
  "Business Administration & Operations",
  "Research Services",
  "Data Science & Analytics",
  "Teaching & Education",
  "Tutoring, Training & Mentorship",
  "Gardening & Landscaping",
  "Horticulture",
  "Livestock & Animal Husbandry",
  "Manufacturing & Production",
  "Purchasing & Procurement",
  "Translation & Transcription",
  "Accounting & Finance",
  "Advisory & Consultancy",
  "Aeronautics & Aerospace",
];

export const LOCATIONS = [
  "Select location",
  "Addis Ababa",
  "Hawassa",
  "Bahir Dar",
  "Dire Dawa",
  "Adama",
  "Mekelle",
  "Bishoftu",
  "Remote",
  "International / Diaspora",
];

export const JOB_TYPES = [
  "Full-time",
  "Part-time",
  "Freelance",
  "Contractual",
  "Volunteer",
  "Intern (Paid)",
  "Intern (Unpaid)",
];

export const WORK_MODES = [
  { label: "All Workplaces", value: "All" },
  { label: "On-site", value: "On-site" },
  { label: "Remote", value: "Remote" },
  { label: "Hybrid", value: "Hybrid" },
];

export const EXPERIENCE_LEVELS = [
  { label: "Select experience level", value: "all" },
  { label: "Entry level (0-1 yrs)", value: "Entry level" },
  { label: "Junior (1-3 yrs)", value: "Junior" },
  { label: "Intermediate (3-5 yrs)", value: "Intermediate" },
  { label: "Senior (5+ yrs)", value: "Senior" },
  { label: "Expert (8+ yrs)", value: "Expert" },
];

export const EDUCATION_LEVELS = [
  "Select education level",
  "Not Required",
  "Primary School",
  "Middle School",
  "High School",
  "Certificate",
  "Tvet",
  "Diploma",
  "Bachelor’s Degree",
  "Postgraduate Diploma",
  "Master’s Degree",
  "Phd",
];

export const GENDER_PREFERENCES = [
  { label: "Any Gender", value: "Any" },
  { label: "Male Only", value: "Male" },
  { label: "Female Only", value: "Female" },
];

export const DATE_POSTED_OPTIONS = [
  { label: "Any time", value: "all" },
  { label: "Past 24 hours", value: "24h" },
  { label: "Past week", value: "7d" },
  { label: "Past month", value: "30d" },
];

const OTHER_FILTER_VALUE = "__other__";
const normalizeFilterValue = (value) => String(value ?? "")
  .trim()
  .toLowerCase()
  .replace(/[’']/g, "")
  .replace(/[-_]/g, " ")
  .replace(/\s+/g, " ");
const isOtherFilterValue = (value) => ["__other__", "other", "others"].includes(normalizeFilterValue(value));
const addOthersOption = (options) => options.some(({ label, value }) => (
  isOtherFilterValue(label) || isOtherFilterValue(value)
))
  ? options
  : [...options, { label: "Others", value: OTHER_FILTER_VALUE }];
const toFilterOptions = (values) => values.map((value) => ({ label: value, value }));
const SECTOR_FILTER_OPTIONS = addOthersOption(toFilterOptions(SECTORS));
const JOB_TYPE_FILTER_OPTIONS = addOthersOption(toFilterOptions(JOB_TYPES));
const LOCATION_FILTER_OPTIONS = addOthersOption(toFilterOptions(LOCATIONS));
const WORK_MODE_FILTER_OPTIONS = addOthersOption(WORK_MODES);
const EXPERIENCE_FILTER_OPTIONS = addOthersOption(EXPERIENCE_LEVELS);
const EDUCATION_FILTER_OPTIONS = addOthersOption(toFilterOptions(EDUCATION_LEVELS));
const GENDER_FILTER_OPTIONS = addOthersOption(GENDER_PREFERENCES);
const DATE_POSTED_FILTER_OPTIONS = addOthersOption(DATE_POSTED_OPTIONS);
const getKnownFilterValues = (options, ignoredValues = []) => options
  .filter(({ label, value }) => (
    !ignoredValues.includes(value)
    && !isOtherFilterValue(label)
    && !isOtherFilterValue(value)
  ))
  .map(({ value }) => value);
const serializeKnownFilterValues = (options, ignoredValues = [], additionalValues = []) => JSON.stringify([
  ...new Set([...getKnownFilterValues(options, ignoredValues), ...additionalValues]),
]);
const matchesOtherFilter = (value, knownValues) => {
  const normalizedValue = normalizeFilterValue(value);
  return !normalizedValue
    || isOtherFilterValue(normalizedValue)
    || !knownValues.some((knownValue) => normalizeFilterValue(knownValue) === normalizedValue);
};
const getRawJobFilterValue = (job, fields) => {
  const field = fields.find((candidate) => Object.prototype.hasOwnProperty.call(job, candidate));
  return field ? job[field] : "";
};

export const formatDeadlineDate = (dateValue) => {
  if (!dateValue) return "No Deadline Set";
  const value = dateValue instanceof Date ? dateValue.toISOString() : String(dateValue);
  const dateOnlyMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = dateOnlyMatch
    ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  if (
    dateOnlyMatch &&
    (date.getFullYear() !== Number(dateOnlyMatch[1]) ||
      date.getMonth() !== Number(dateOnlyMatch[2]) - 1 ||
      date.getDate() !== Number(dateOnlyMatch[3]))
  ) return "Invalid Date";
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
};

function SearchableFilterDropdown({ name, title, options, value, emptyValue, onChange, isOpen, onToggle }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const selectedOption = options.find((option) => option.value === value);
  const activeOption = value !== emptyValue ? selectedOption : null;
  const filteredOptions = options.filter((option) => (
    `${option.label} ${t(option.label)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  ));

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={`${name}-options`}
        onClick={() => {
          if (isOpen) setQuery("");
          onToggle();
        }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-800">{title}</span>
          {activeOption && <span className="mt-0.5 block truncate text-xs font-medium text-sky-700">{t(activeOption.label)}</span>}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && (
        <div id={`${name}-options`} className="mt-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Type to search...")}
              aria-label={t("Search {label}", { label: title })}
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15"
            />
          </label>
          <div role="listbox" aria-label={`${title} options`} className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {filteredOptions.length ? filteredOptions.map(({ label, value: optionValue }) => {
              const isSelected = value === optionValue;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  key={`${name}-${optionValue}`}
                  onClick={() => onChange(isSelected ? emptyValue : optionValue)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition-colors hover:bg-sky-50 ${
                    isSelected ? "bg-sky-50 font-medium text-sky-700" : "text-slate-700"
                  }`}
                >
                  <span>{t(label)}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />}
                </button>
              );
            }) : (
              <p className="px-3 py-3 text-sm text-slate-500">{t("No matching options.")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. AUTH MODAL (LOGIN / SIGN UP POPUP)
// =========================================================================
function AuthModal({
  isOpen,
  initialMode = "login",
  targetJob,
  onClose,
  onSuccess,
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email || !password) return;
    onSuccess(email, mode, targetJob);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 text-left">
      <div
        className="relative w-full max-w-md bg-white rounded-3xl p-7 sm:p-9 shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Modal Header */}
        <div className="mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F0F7FC] border border-[#D0E5F5] text-[#2B73A4] mb-3.5">
            {mode === "login" ? (
              <LogIn className="h-6 w-6" />
            ) : (
              <UserPlus className="h-6 w-6" />
            )}
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            {t(mode === "login" ? "Login to Apply" : "Create Candidate Account")}
          </h2>
          <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            {targetJob
              ? t("Sign in to submit your application for {title}", { title: targetJob.title })
              : t("Sign in to access verified career vacancies & personalized AI matches")}
          </p>
        </div>

        {/* Toggle between Log In & Sign Up */}
        <div className="flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 mb-5">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`flex-1 py-2 rounded-lg text-sm font-extrabold transition cursor-pointer ${
              mode === "login"
                ? "bg-white text-[#2B73A4] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t("Log In")}
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            className={`flex-1 py-2 rounded-lg text-sm font-extrabold transition cursor-pointer ${
              mode === "signup"
                ? "bg-white text-[#2B73A4] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t("Sign Up")}
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label className="mb-1.5 block text-xs font-bold  tracking-wide text-slate-900">
                {t("Full Name")}
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder={t("e.g. Abebe Kebede")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-slate-300 bg-white pl-11 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-500 outline-none focus:border-[#2B73A4]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold  tracking-wide text-slate-900">
              {t("Email Address")}
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-300 bg-white pl-11 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-500 outline-none focus:border-[#2B73A4]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold  tracking-wide text-slate-900">
              {t("Password")}
            </label>
            <div className="relative">
              <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-slate-300 bg-white pl-11 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-500 outline-none focus:border-[#2B73A4]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-xl bg-[#56A2D8] hover:bg-[#2B73A4] text-white font-black text-base shadow-md hover:shadow-lg transition cursor-pointer flex items-center justify-center gap-2 mt-2"
          >
            <span>
              {t(mode === "login" ? "Sign In & Apply" : "Create Account & Apply")}
            </span>
            <ArrowRight className="h-4.5 w-4.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

// =========================================================================
// 4. CLEAN JOB CARD
// =========================================================================
function CleanJobCard({ job, saved, onToggleSave, onShare, onViewDetails }) {
  const { t } = useLanguage();
  const [showFullShort, setShowFullShort] = useState(false);
  const isExpired = job.isExpired === true;

  return (
    <div
      onClick={() => onViewDetails(job)}
      className="job-listing-card group relative rounded-2xl border border-slate-200/90 bg-white p-7 sm:p-9 shadow-xs hover:-translate-y-2 hover:border-[#56A2D8] hover:bg-gradient-to-br hover:from-[#f0f7fc] hover:to-[#e8f1f8] hover:shadow-xl hover:shadow-[#56A2D8]/20 transition-all duration-300 ease-out text-left cursor-pointer"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 group-hover:text-[#56A2D8] transition-colors duration-300 leading-snug tracking-tight">
            {job.title}
          </h3>
          {isExpired && <span className="mt-2 inline-flex rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">{t("Applications closed")}</span>}

          <div className="mt-2.5 flex items-center gap-3 flex-wrap text-base sm:text-lg font-bold text-slate-700">
            <span className="font-black text-slate-900">{job.company}</span>
            <span className="text-slate-500">•</span>
            <span className="font-semibold text-slate-700">{job.location}</span>
          </div>
        </div>

        <div
          className="flex items-center gap-3 shrink-0 text-slate-400"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="hidden sm:inline-block text-sm sm:text-base font-bold text-slate-700">
            {job.postedAt}
          </span>

          <button
            type="button"
            onClick={() => onShare(job)}
            className="p-2.5 rounded-xl text-slate-400 hover:text-[#56A2D8] hover:bg-[#F0F7FC] transition-all duration-200 cursor-pointer group/share"
            title={t("Share Job")}
          >
            <Share2 className="h-5 w-5 group-hover/share:scale-110 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(job.id)}
            className={`p-2.5 rounded-xl transition-all duration-200 cursor-pointer group/bookmark ${
              saved
                ? "text-[#56A2D8] bg-[#F0F7FC] border border-[#D0E5F5] hover:bg-[#E8F1F8]"
                : "text-slate-400 hover:text-[#56A2D8] hover:bg-[#F0F7FC] border border-transparent"
            }`}
            title={t(saved ? "Remove bookmark" : "Bookmark Job")}
          >
            <Bookmark className={`h-5 w-5 group-hover/bookmark:scale-110 transition-transform ${saved ? "fill-current" : ""}`} />
          </button>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-base sm:text-lg leading-relaxed text-slate-700 font-normal">
          {showFullShort
            ? job.shortDescription
            : `${job.shortDescription.slice(0, 185)}...`}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowFullShort(!showFullShort);
          }}
          className="mt-2.5 text-base font-bold text-[#56A2D8] hover:text-[#2B73A4] hover:underline transition-colors duration-200 cursor-pointer inline-block"
        >
          {t(showFullShort ? "Show Less" : "Show More")}
        </button>
      </div>

      <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-6 sm:gap-10 lg:gap-14 text-sm flex-wrap">
          <div>
            <p className="font-bold text-slate-900 text-base sm:text-lg">
              {t(job.experienceLevel)}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 font-semibold mt-0.5">
              {t("Experience Level")}
            </p>
          </div>

          <div>
            <p className="text-base font-extrabold text-slate-900 sm:text-lg">
              {t(job.workplace)} – {t(job.type)}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 font-semibold mt-0.5">
              {t("Job Type")}
            </p>
          </div>

          <div>
            <p className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              {job.deadline}
            </p>
            <p className="mt-0.5 text-xs font-normal text-slate-400 sm:text-sm">
              {t("Deadline")}
            </p>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onViewDetails(job);
            }}
            className="w-full sm:w-auto px-8 py-3 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] text-[#2B73A4] hover:bg-white hover:text-[#2B73A4] hover:border-[#56A2D8] text-base font-bold transition-all duration-200 shadow-2xs hover:shadow-md cursor-pointer tracking-wide"
          >
            {t("View Details")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. "VIEW DETAILS" MODAL (OPENS LOGIN / SIGNUP ON CLICK)
// ============================================================================
function JobDetailModal({
  job,
  onClose,
  onApply,
  onShare,
  onToggleSave,
  isSaved,
}) {
  const { t } = useLanguage();
  if (!job) return null;
  const isExpired = job.isExpired === true;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 md:p-6 text-left">
      <div
        className="relative w-full max-w-5xl bg-white min-h-screen sm:min-h-0 sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col sm:max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 md:px-10 py-5 border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] px-4 py-2 text-sm font-bold text-[#2B73A4] shadow-2xs">
              <ShieldCheck className="h-4.5 w-4.5 text-[#56A2D8]" />
              <span>{t("Verified Employer Posting")}</span>
            </span>
            <span className="hidden text-sm font-bold text-slate-700 sm:inline">
              {job.postedAt}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onShare(job)}
              className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#2B73A4] transition cursor-pointer shadow-2xs"
              title={t("Share Job")}
            >
              <Share2 className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(job.id)}
              className={`p-2.5 rounded-xl border transition cursor-pointer shadow-2xs ${
                isSaved
                  ? "border-[#56A2D8] bg-[#56A2D8] text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:text-[#2B73A4]"
              }`}
              title={t(isSaved ? "Saved" : "Save Job")}
            >
              <Bookmark
                className={`h-5 w-5 ${isSaved ? "fill-current" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-sm font-extrabold flex items-center gap-2 transition cursor-pointer shadow-2xs ml-1"
            >
              <X className="h-4.5 w-4.5" />
              <span>{t("Close")}</span>
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 p-6 md:p-10 space-y-8 bg-[#F8FAFC]">
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 text-sm font-bold text-[#2B73A4] flex-wrap">
                  <span className="bg-[#F0F7FC] px-3.5 py-1.5 rounded-xl border border-[#D0E5F5]">
                    {t(job.sector)}
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 tracking-tight leading-tight">
                  {job.title}
                </h1>

                <div className="flex flex-col">
                  <span className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                    {job.deadline}
                  </span>
                  <span className="text-xs font-normal text-slate-400 sm:text-sm">
                    {t("Deadline")}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-base sm:text-lg font-bold text-slate-700 pt-1">
                  <span className="flex items-center gap-2 text-slate-900 font-black">
                    <Building2 className="w-5.5 h-5.5 text-[#56A2D8]" />
                    {job.company}
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="flex items-center gap-2 text-slate-700 font-semibold">
                    <MapPin className="w-5.5 h-5.5 text-[#56A2D8]" />
                    {job.location}
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="flex items-center gap-2 text-slate-700 font-semibold">
                    <Briefcase className="w-5.5 h-5.5 text-[#56A2D8]" />
                    {t(job.workplace)} ({t(job.type)})
                  </span>
                </div>
              </div>

            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs space-y-8">
            <div className="p-6 rounded-2xl bg-[#F0F7FC] border border-[#D0E5F5] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-[#2B73A4]  tracking-wider flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#56A2D8]" />
                  {t("CV Skill Match")}
                </span>
                {job.aiMatchScore !== null && (
                  <span className="px-3.5 py-1.5 rounded-full bg-white text-[#2B73A4] text-xs sm:text-sm font-black border border-[#D0E5F5] shadow-2xs">
                    {job.aiMatchScore}%
                  </span>
                )}
              </div>
              <p className="text-base font-semibold leading-relaxed text-slate-800 sm:text-lg">
                {job.matchReason}
              </p>
              {job.aiMatchScore !== null && job.requiredSkills.length > 0 && (
                <p className="text-sm text-slate-600">
                  {t("Matched: {matched}. Missing: {missing}.", {
                    matched: job.matchedSkills.join(", ") || t("none"),
                    missing: job.missingSkills.join(", ") || t("none"),
                  })}
                </p>
              )}
            </div>

            <div className="space-y-4">
              <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3 border-b border-slate-100 pb-3.5">
                <span className="w-3 h-3 rounded-full bg-[#56A2D8]"></span>
                <span>{t("Job Overview & Scope")}</span>
              </h3>
              <p className="text-lg font-normal leading-relaxed text-slate-800 sm:text-xl sm:leading-9">
                {job.fullDescription}
              </p>
            </div>

            {job.responsibilities && job.responsibilities.length > 0 && (
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3 border-b border-slate-100 pb-3.5">
                  <span className="w-3 h-3 rounded-full bg-[#56A2D8]"></span>
                  <span>{t("Key Responsibilities & Duties")}</span>
                </h3>
                <ul className="space-y-4 pt-1">
                  {job.responsibilities.map((resp, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-4 text-base font-semibold leading-relaxed text-slate-800 sm:text-lg"
                    >
                      <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-[#56A2D8]" />
                      <span>{resp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {job.requirements && job.requirements.length > 0 && (
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3 border-b border-slate-100 pb-3.5">
                  <span className="w-3 h-3 rounded-full bg-[#56A2D8]"></span>
                  <span>{t("Qualifications & Requirements")}</span>
                </h3>
                <ul className="space-y-4 pt-1">
                  {job.requirements.map((req, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-4 text-base font-semibold leading-relaxed text-slate-800 sm:text-lg"
                    >
                      <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-[#56A2D8]" />
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-4 pt-4 border-t border-slate-100">
              <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3 border-b border-slate-100 pb-3.5">
                <span className="w-3 h-3 rounded-full bg-[#56A2D8]"></span>
                <span>{t("Required Skills & Technologies")}</span>
              </h3>
              <div className="flex flex-wrap gap-3 pt-1">
                {job.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4.5 py-2.5 text-base font-bold text-slate-800 hover:border-[#56A2D8] transition shadow-2xs"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* Compensation & Employer Overview */}
            <div className="pt-8 border-t-2 border-slate-100 space-y-6">
              <h3 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-3">
                <span className="w-3 h-3 rounded-full bg-[#56A2D8]"></span>
                <span>{t("Employer Specifications & Overview")}</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-[#F0F7FC] rounded-2xl p-6 border border-[#D0E5F5] space-y-2 text-left">
                  <span className="block text-xs font-bold  tracking-wider text-slate-700 sm:text-sm">
                    {t("Offered Compensation")}
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 flex items-center gap-1">
                    {job.salary}
                  </span>
                  <span className="block text-xs font-semibold text-slate-700 sm:text-sm">
                    {t(job.is_negotiable ? "Negotiable Package" : "Published salary range")}
                  </span>
                </div>

                <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 space-y-3.5 text-left">
                  <span className="block border-b border-slate-200 pb-2 text-xs font-bold  tracking-wider text-slate-700 sm:text-sm">
                    Employer Specifications
                  </span>
                  <div className="space-y-2.5 text-sm sm:text-base">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-medium">
                        {t("Sector")}:
                      </span>
                      <span className="font-bold text-slate-900">
                        {t(job.sector)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-medium">
                        {t("Vacancies")}:
                      </span>
                      <span className="font-bold text-slate-900">
                        {job.vacancies || 1} {t("Position")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-medium">
                        {t("Education")}:
                      </span>
                      <span className="font-bold text-slate-900">
                        {t(job.education)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-medium">
                        {t("Minimum Experience")}:
                      </span>
                      <span className="font-bold text-slate-900">
                        {t(job.minimumExperienceLabel)}
                      </span>
                    </div>
                    {job.benefits && (
                      <div className="flex items-start justify-between gap-4">
                        <span className="shrink-0 text-slate-600 font-medium">
                          {t("Benefits")}:
                        </span>
                        <span className="text-right font-bold text-slate-900">
                          {job.benefits}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="flex flex-col">
                        <span className="text-base font-semibold tracking-tight text-slate-900">{job.deadline}</span>
                        <span className="text-sm font-normal text-slate-500">{t("Deadline")}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 space-y-3.5 text-left">
                  <div className="flex items-center gap-2 text-slate-900 font-black text-base border-b border-slate-200 pb-2">
                    <Building2 className="w-5 h-5 text-[#56A2D8]" />
                    <span>{t("About {company}", { company: job.company })}</span>
                  </div>
                  <p className="text-sm font-normal leading-relaxed text-slate-700 sm:text-base">
                    {job.companyAbout ||
                      `${job.company} is an established enterprise driving professional employment and organizational growth.`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM ACTION BAR - TRIGGERS AUTH MODAL */}
        <div className="sticky bottom-0 z-30 flex items-center justify-end border-t border-slate-200 bg-white px-6 md:px-10 py-4.5 shadow-xl">
          {isExpired ? <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{t("Applications are closed for this job.")}</p> : <button
            type="button"
            onClick={() => {
              onApply(job);
            }}
            className="w-full sm:w-auto px-10 py-4 rounded-xl bg-[#56A2D8] hover:bg-[#2B73A4] text-white text-base font-black transition-all duration-200 shadow-md hover:shadow-lg cursor-pointer flex items-center justify-center gap-3 tracking-wide group"
          >
            <Lock className="h-5 w-5 text-white/90" />
            <span>{t("Login to Apply")}</span>
            <Send className="h-5 w-5 text-white group-hover:translate-x-1 transition-transform" />
          </button>}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 6. JOB POST MODAL
// =========================================================================
function JobPostModal({ isOpen, onClose, onJobCreated }) {
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [sector, setSector] = useState(
    SECTORS[1] || "Software Design & Development",
  );
  const [locationValue, setLocationValue] = useState(
    LOCATIONS[1] || "Addis Ababa",
  );
  const [workplace, setWorkplace] = useState("On-site");
  const [jobType, setJobType] = useState("Full-time");
  const [experienceLevel, setExperienceLevel] = useState(
    "Intermediate (3-5 yrs)",
  );
  const [education, setEducation] = useState("Bachelor’s Degree");
  const [gender, setGender] = useState("Any");
  const [vacancies, setVacancies] = useState(1);
  const [deadline, setDeadline] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [salaryType, setSalaryType] = useState("");
  const [salaryMin, setSalaryMin] = useState("40,000");
  const [salaryMax, setSalaryMax] = useState("65,000");
  const [shortDescription, setShortDescription] = useState("");
  const [responsibilities, setResponsibilities] = useState([
    "Lead and coordinate operational and team deliverables",
    "Collaborate cross-functionally with department heads",
    "Ensure strict compliance with quality and reporting metrics",
  ]);
  const [requirements, setRequirements] = useState([
    "Relevant University Degree or equivalent practical experience",
    "2+ years of proven industry experience",
    "Strong communication and problem-solving skills",
  ]);
  const [tags, setTags] = useState("Leadership, Strategy, Communication");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title || !company) return;

    setIsSubmitting(true);
    setSubmitError("");

    const salaryNumeric =
      parseInt(salaryMin.replace(/[^0-9]/g, ""), 10) || 45000;
    const salaryFormatted = `${currency} ${salaryMin} - ${salaryMax} (${salaryType})`;
    const cleanTags = tags
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const typeMap = { "Full-time": "full-time", "Part-time": "part-time", Freelance: "freelance", Contractual: "contract", Volunteer: "contract", "Intern (Paid)": "internship", "Intern (Unpaid)": "internship" };
    const experienceMap = { "Entry level (0-1 yrs)": "entry-level", "Junior (1-3 yrs)": "mid-level", "Intermediate (3-5 yrs)": "mid-level", "Senior (5+ yrs)": "senior-level", "Expert (8+ yrs)": "executive" };
    const educationMap = { "Not Required": "any", "Primary School": "high-school", "Middle School": "high-school", "High School": "high-school", Certificate: "associate", Tvet: "associate", Diploma: "associate", "Bachelor’s Degree": "bachelor", "Postgraduate Diploma": "master", "Master’s Degree": "master", Phd: "phd" };
    const genderMap = { Any: "any", Male: "male", Female: "female" };

    try {
      const { data } = await api.post("/jobs", {
        title,
        company,
        description: shortDescription || `We are seeking a dedicated ${title} to join ${company}.`,
        category: sector,
        sector,
        jobType: typeMap[jobType] || "full-time",
        experienceLevel: experienceMap[experienceLevel] || "mid-level",
        location: locationValue,
        work_address: locationValue,
        workMode: workplace.toLowerCase(),
        gender: genderMap[gender] || "any",
        education: educationMap[education] || "any",
        education_qualification: educationMap[education] || "any",
        applicants_needed: "Both",
        salaryMin: salaryNumeric,
        salaryMax: parseInt(salaryMax.replace(/[^0-9]/g, ""), 10) || salaryNumeric,
        currency,
        salary_type: salaryType,
        salary: salaryFormatted,
        is_negotiable: salaryType === "Negotiable",
        deadline,
        requiredSkills: cleanTags.join(", "),
        responsibilities: responsibilities.filter((r) => r.trim().length > 0),
        requirements: requirements.filter((r) => r.trim().length > 0),
        vacancies: Number(vacancies) || 1,
      });

      onJobCreated(data.job);
      onClose();
    } catch (error) {
      setSubmitError(t(error.response?.data?.message || "Unable to submit the job for admin approval."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 md:p-6 text-left">
      <div
        className="relative w-full max-w-4xl bg-white min-h-screen sm:min-h-0 sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col sm:max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 md:px-8 py-5 border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 to-sky-500 text-white shadow-sm">
              <Briefcase className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {t("Post a New Job")}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 font-semibold">
                {t("Publish a vacancy to connect with thousands of qualified professionals")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto flex-1 p-6 md:p-8 space-y-6 bg-[#F8FAFC]"
        >
          <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2.5">
              {t("Core Job Information")}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Job Title")}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t("e.g. Senior Software Engineer")}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:border-[#56A2D8] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Company")}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t("e.g. EthioTech Labs")}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:border-[#56A2D8] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Sector")}
                </label>
                <select
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 outline-none"
                >
                  {SECTORS.filter((s) => s !== "Select sector").map((sec) => (
                    <option key={sec} value={sec}>
                      {t(sec)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Location")}
                </label>
                <select
                  value={locationValue}
                  onChange={(e) => setLocationValue(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 outline-none"
                >
                  {LOCATIONS.filter((l) => l !== "Select location").map(
                    (loc) => (
                      <option key={loc} value={loc}>
                        {t(loc)}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="job-deadline" className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Application Deadline")}
                </label>
                <input
                  id="job-deadline"
                  name="deadline"
                  type="date"
                  required
                  min={(() => {
                    const today = new Date();
                    const year = today.getFullYear();
                    const month = String(today.getMonth() + 1).padStart(2, "0");
                    const day = String(today.getDate()).padStart(2, "0");
                    return `${year}-${month}-${day}`;
                  })()}
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#56A2D8]"
                />
              </div>
              <div>
                <label htmlFor="job-salary-type" className="block text-xs font-bold text-slate-700  mb-1">
                  {t("Salary Type")}
                </label>
                <select
                  id="job-salary-type"
                  name="salary_type"
                  required
                  value={salaryType}
                  onChange={(event) => setSalaryType(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#56A2D8]"
                >
                  <option value="" disabled>{t("Select salary type")}</option>
                  <option value="Monthly">{t("Monthly (Per Month)")}</option>
                  <option value="Yearly">{t("Yearly / Annual (Per Year)")}</option>
                  <option value="Hourly">{t("Hourly (Per Hour)")}</option>
                  <option value="Fixed">{t("Fixed / Project-based")}</option>
                  <option value="Negotiable">{t("Negotiable")}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-2.5">
              {t("Job Description")}
            </h3>
            <div>
              <label className="block text-xs font-bold text-slate-700  mb-1">
                {t("Summary")}
              </label>
              <textarea
                rows={3}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder={t("Overview of the vacancy and key deliverables...")}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 outline-none focus:border-[#56A2D8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700  mb-1">
                {t("Skills (Comma-separated)")}
              </label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder={t("e.g. React, Node.js, SQL, Agile")}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 outline-none"
              />
            </div>
          </div>

          <div className="pt-4 sticky bottom-0 bg-white p-4 border-t border-slate-200 rounded-2xl flex items-center justify-end gap-3 shadow-lg">
            {submitError && <p className="mr-auto max-w-sm text-sm font-semibold text-rose-600" role="alert">{submitError}</p>}
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-6 py-3 rounded-xl border border-slate-300 text-slate-700 font-bold text-sm hover:bg-slate-100 cursor-pointer"
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-8 py-3 rounded-xl bg-[#56A2D8] hover:bg-[#2B73A4] text-white font-black text-sm shadow-md hover:shadow-lg transition cursor-pointer flex items-center gap-2"
            >
              <Send className="h-4 w-4" />
              <span>{isSubmitting ? t("Submitting...") : t("Submit for Approval")}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =========================================================================
// 7. GOOGLE AI ASSISTANT MODAL
// =========================================================================
function GoogleAiAssistantModal({ isOpen, onClose, contextJobs }) {
  const { t } = useLanguage();
  const [messages, setMessages] = useState([
    {
      id: "welcome-1",
      role: "assistant",
      text: "Hello! I am your Google AI Career & Matchmaking Assistant. Ask me about vacancies, salary expectations, or tips for applying!",
      timestamp: "Just now",
      suggestions: [
        "Which jobs have the highest compensation?",
        "How can I tailor my resume for transport & logistics?",
        "Show me remote opportunities available right now",
      ],
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  if (!isOpen) return null;

  const handleSendMessage = (customText) => {
    const textToSend = customText || input;
    if (!textToSend.trim() || isLoading) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      text: textToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput("");
    setIsLoading(true);

    setTimeout(() => {
      let replyText = `Based on your request ("${textToSend.trim()}"), here are top recommendations:\n- **Senior Full Stack Software Engineer** at EthioFinTech Labs (ETB 65K-95K, Hybrid)\n- **AI / LLM Research Engineer** at NeuralCore Global ($3,500-$5,200/mo, Remote)\n- **Admin Supervisor** at Private Client (ETB 35K-55K, On-site)\n\nClick 'View Details' on any card to read qualifications and submit your application!`;

      const assistantReply = {
        id: `ai-${Date.now()}`,
        role: "assistant",
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setMessages((prev) => [...prev, assistantReply]);
      setIsLoading(false);
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 md:p-6 text-left">
      <div
        className="relative w-full max-w-3xl bg-white min-h-screen sm:min-h-0 sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col sm:h-[86vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4.5 border-b border-slate-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-sky-400 via-blue-500 to-indigo-500 text-white shadow-md">
              <Sparkles className="h-5.5 w-5.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-white">
                  {t("Google AI Assistant")}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-blue-500/30 text-[10px] font-extrabold  text-sky-200">
                  Gemini 3.7
                </span>
              </div>
              <p className="text-xs text-slate-300 font-medium">
                {t("Intelligent Job Matchmaking & Career Advisor")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5 bg-[#F8FAFC]">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3.5 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs font-black shadow-xs ${
                  msg.role === "user"
                    ? "brand-bg text-white"
                    : "bg-gradient-to-tr from-sky-500 to-indigo-600 text-white"
                }`}
              >
                {msg.role === "user" ? (
                  <User className="h-4.5 w-4.5" />
                ) : (
                  <Bot className="h-4.5 w-4.5" />
                )}
              </div>

              <div
                className={`max-w-[84%] rounded-2xl p-4 sm:p-5 text-sm sm:text-base leading-relaxed ${
                  msg.role === "user"
                    ? "brand-bg text-white font-semibold rounded-tr-xs"
                    : "bg-white text-slate-800 border border-slate-200/90 shadow-2xs rounded-tl-xs"
                }`}
              >
                <div className="whitespace-pre-wrap font-normal">
                  {msg.text}
                </div>

                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                    {msg.suggestions.map((sug, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSendMessage(sug)}
                        className="text-xs font-bold px-3 py-1.5 rounded-xl bg-[#F0F7FC] hover:bg-white text-[#2B73A4] border border-[#D0E5F5] transition cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white">
                <Bot className="h-4.5 w-4.5" />
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs flex items-center gap-2.5 text-sm font-bold text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin brand-text" />
                <span>{t("Google AI is finding career matches...")}</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="p-4 sm:p-5 bg-white border-t border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("Ask Google AI assistant about vacancies, salaries, tips...")}
              className="flex-1 px-4.5 py-3.5 rounded-2xl border border-slate-300 text-sm sm:text-base font-semibold text-slate-900 outline-none focus:border-[var(--brand-primary)]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="px-5 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-sm cursor-pointer disabled:opacity-40 flex items-center gap-2"
            >
              <Send className="h-4.5 w-4.5" />
              <span>{t("Ask AI")}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 8. MAIN EXPLORE JOBS PAGE COMPONENT
// =========================================================================
export default function ExploreJobsPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const location = useLocation();
  const { logout } = useAuth();
  const [searchParams] = useSearchParams();
  const fromDashboard = location.state?.fromDashboard === true || searchParams.get('from') === 'dashboard';
  const normalizeApiJob = useCallback((job) => {
    const skillSource = job.tags ?? job.requiredSkills ?? job.required_skills;
    let rawTags = Array.isArray(skillSource) ? skillSource : [];
    if (typeof skillSource === "string") {
      try {
        const parsedSkills = JSON.parse(skillSource);
        rawTags = Array.isArray(parsedSkills) ? parsedSkills : skillSource.split(",");
      } catch {
        rawTags = skillSource.split(",");
      }
    }
    rawTags = rawTags.map((skill) => typeof skill === "string" ? skill : skill.skill_name || skill.name || "").filter(Boolean);

    const normalizedSalaryMin = Number(job.salary_min ?? job.salaryMin ?? 0);
    const normalizedSalaryMax = Number(job.salary_max ?? job.salaryMax ?? 0);
    const salaryType = job.salary_type || ({
      hourly: "Hourly",
      monthly: "Monthly",
      yearly: "Yearly",
    }[String(job.salary_period || "").toLowerCase()] || "");
    const salaryTypeLabel = salaryType === "Fixed" ? "Fixed / Project-based" : salaryType;
    const isNegotiable = [job.is_negotiable, job.is_salary_negotiable]
      .some((value) => value === true || value === 1 || value === "1" || value === "true");
    const minimumExperience = job.min_experience ?? job.years_of_experience_min;
    const minimumExperienceLabels = {
      0: "No Experience (Fresh Graduate)",
      1: "1 Year",
      2: "2 Years",
      3: "3-5 Years",
      5: "5-8 Years",
      8: "8+ Years",
    };
    const educationLabels = {
      any: "Any / Not Specified",
      "high-school": "High School",
      associate: "Diploma / TVET",
      bachelor: "Bachelor's Degree (BSc/BA)",
      master: "Master's Degree (MSc/MA)",
      phd: "PhD / Doctorate",
    };
    const priceText =
      isNegotiable || salaryType === "Negotiable"
        ? "Negotiable"
        : normalizedSalaryMin || normalizedSalaryMax
        ? `${job.currency || "ETB"} ${normalizedSalaryMin.toLocaleString()} - ${normalizedSalaryMax.toLocaleString()}${salaryTypeLabel ? ` (${salaryTypeLabel})` : ""}`
        : job.salary
          ? `${job.salary}${salaryTypeLabel && !String(job.salary).toLowerCase().includes(salaryType.toLowerCase()) ? ` (${salaryTypeLabel})` : ""}`
          : "Compensation disclosed upon application";

    return {
      ...job,
      id: job.id || job.jobId,
      isExpired: job.isExpired === true || Number(job.is_expired) === 1,
      company: job.company || job.company_name || "Employer company",
      location: job.location || job.locationValue || "Location not specified",
      locationValue: job.locationValue || job.location || "",
      type: job.type || job.job_type || "Full-time",
      workplace: job.workplace || job.work_mode || "Hybrid",
      experienceLevel:
        job.experienceLevel ||
        job.experience_level ||
        "Mid-level",
      education: educationLabels[job.required_education] || job.education || job.required_education || "Any",
      sector: job.sector || job.category || "Other",
      gender: job.gender ||
        (job.gender_preference === "male"
          ? "Male"
          : job.gender_preference === "female"
            ? "Female"
            : "Any Gender"),
      vacancies: Number(job.vacancies ?? 1),
      salary_type: salaryType,
      is_negotiable: isNegotiable,
      benefits: job.benefits || "",
      min_experience: minimumExperience ?? null,
      minimumExperienceLabel: minimumExperience === null || minimumExperience === undefined
        ? "Not specified"
        : minimumExperienceLabels[minimumExperience] || `${minimumExperience}+ Years`,
      deadline: formatDeadlineDate(job.deadline || job.application_deadline),
      deadlineDate: job.deadlineDate || job.deadline || job.application_deadline || "",
      postedAt: job.postedAt || (job.created_at ? `Posted ${new Date(job.created_at).toLocaleDateString()}` : "Recently posted"),
      postedHoursAgo: Number(job.postedHoursAgo) || 0,
      priorityRank: Number(job.priorityRank) || 1,
      salaryValue: Number(job.salaryValue ?? normalizedSalaryMin ?? 0),
      salaryMaxValue: parseNumericValue(
        normalizedSalaryMax || job.numeric_salary || job.salaryValue || normalizedSalaryMin,
      ),
      salary: priceText,
      aiMatchScore: job.matchScore ?? job.match_score ?? job.aiMatchScore ?? null,
      matchedSkills: job.matchedSkills || job.matched_skills || [],
      missingSkills: job.missingSkills || job.missing_skills || [],
      requiredSkills: rawTags,
      matchReason: job.rationale || job.matchReason || "",
      tags: rawTags,
      shortDescription: job.shortDescription || job.description || "",
      fullDescription: job.fullDescription || job.description || "",
      responsibilities: Array.isArray(job.responsibilities)
        ? job.responsibilities
        : [],
      requirements: Array.isArray(job.requirements)
        ? job.requirements
        : [],
    };
  }, []);

  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsLoadError, setJobsLoadError] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_JOB_LIMIT);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState("");
  const [search, setSearch] = useState("");

  const jobsWithDynamicMatch = jobs;

  // Filter States
  const [selectedSector, setSelectedSector] = useState("Select sector");
  const [selectedLocation, setSelectedLocation] = useState("Select location");
  const [selectedJobTypes, setSelectedJobTypes] = useState([]);
  const [selectedWorkMode, setSelectedWorkMode] = useState("All");
  const [selectedExperience, setSelectedExperience] = useState("all");
  const [selectedEducation, setSelectedEducation] = useState(
    "Select education level",
  );
  const [selectedGender, setSelectedGender] = useState("Any");
  const [datePosted, setDatePosted] = useState("all");

  // Salary & Currency
  const [currency, setCurrency] = useState("ETB");
  const [minSalary, setMinSalary] = useState(0);

  // Accordions Default Closed
  const [isSectorOpen, setIsSectorOpen] = useState(false);
  const [isJobTypeOpen, setIsJobTypeOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [isWorkModeOpen, setIsWorkModeOpen] = useState(false);
  const [isExperienceOpen, setIsExperienceOpen] = useState(false);
  const [isEducationOpen, setIsEducationOpen] = useState(false);
  const [isCompensationOpen, setIsCompensationOpen] = useState(false);
  const [isGenderOpen, setIsGenderOpen] = useState(false);
  const [isDatePostedOpen, setIsDatePostedOpen] = useState(false);

  // Modals State
  const [isJobPostOpen, setIsJobPostOpen] = useState(location.state?.openPostJob === true);
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);
  const [authModalState, setAuthModalState] = useState({
    open: false,
    mode: "login",
    targetJob: null,
  });

  const [sortBy, setSortBy] = useState("newest");
  const [savedJobs, setSavedJobs] = useState([]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  useEffect(() => {
    setVisibleCount(INITIAL_JOB_LIMIT);
  }, [
    search,
    selectedSector,
    selectedLocation,
    selectedJobTypes,
    selectedWorkMode,
    selectedExperience,
    selectedEducation,
    selectedGender,
    minSalary,
    currency,
    datePosted,
    sortBy,
  ]);

  const jobFilters = useMemo(() => ({
    search: search.trim(),
    sector: selectedSector === "Select sector" ? "" : isOtherFilterValue(selectedSector) ? OTHER_FILTER_VALUE : selectedSector,
    sectorOptions: isOtherFilterValue(selectedSector)
      ? serializeKnownFilterValues(SECTOR_FILTER_OPTIONS, ["Select sector"])
      : "",
    location: selectedLocation === "Select location" ? "" : isOtherFilterValue(selectedLocation) ? OTHER_FILTER_VALUE : selectedLocation,
    locationOptions: isOtherFilterValue(selectedLocation)
      ? serializeKnownFilterValues(LOCATION_FILTER_OPTIONS, ["Select location"])
      : "",
    jobTypes: selectedJobTypes.map((type) => isOtherFilterValue(type) ? OTHER_FILTER_VALUE : type).join("|"),
    jobTypeOptions: selectedJobTypes.some(isOtherFilterValue)
      ? serializeKnownFilterValues(JOB_TYPE_FILTER_OPTIONS)
      : "",
    workMode: selectedWorkMode === "All" ? "" : isOtherFilterValue(selectedWorkMode) ? OTHER_FILTER_VALUE : selectedWorkMode,
    workModeOptions: isOtherFilterValue(selectedWorkMode)
      ? serializeKnownFilterValues(WORK_MODE_FILTER_OPTIONS, ["All"])
      : "",
    experience: selectedExperience === "all" ? "" : isOtherFilterValue(selectedExperience) ? OTHER_FILTER_VALUE : selectedExperience,
    experienceOptions: isOtherFilterValue(selectedExperience)
      ? serializeKnownFilterValues(EXPERIENCE_FILTER_OPTIONS, ["all"])
      : "",
    education: selectedEducation === "Select education level" ? "" : isOtherFilterValue(selectedEducation) ? OTHER_FILTER_VALUE : selectedEducation,
    educationOptions: isOtherFilterValue(selectedEducation)
      ? serializeKnownFilterValues(EDUCATION_FILTER_OPTIONS, ["Select education level"])
      : "",
    gender: selectedGender === "Any" ? "" : isOtherFilterValue(selectedGender) ? OTHER_FILTER_VALUE : selectedGender,
    genderOptions: isOtherFilterValue(selectedGender)
      ? serializeKnownFilterValues(GENDER_FILTER_OPTIONS, ["Any"], ["Any Gender"])
      : "",
    minSalary,
    currency: minSalary > 0 ? currency : "",
    datePosted: datePosted === "all" ? "" : isOtherFilterValue(datePosted) ? OTHER_FILTER_VALUE : datePosted,
  }), [
    search,
    selectedSector,
    selectedLocation,
    selectedJobTypes,
    selectedWorkMode,
    selectedExperience,
    selectedEducation,
    selectedGender,
    minSalary,
    currency,
    datePosted,
  ]);
  const jobFiltersKey = JSON.stringify(jobFilters);
  const jobFiltersKeyRef = useRef(jobFiltersKey);
  useEffect(() => {
    jobFiltersKeyRef.current = jobFiltersKey;
  }, [jobFiltersKey]);

  const getJobsPage = useCallback(async (requestedPage, signal) => {
    const params = {
      ...jobFilters,
      page: requestedPage,
      limit: INITIAL_JOB_LIMIT,
    };
    const { data } = await api.get("/jobs", { params, signal });
    const rawJobs = Array.isArray(data) ? data : Array.isArray(data?.jobs) ? data.jobs : [];
    return {
      jobs: rawJobs.map(normalizeApiJob),
      pagination: data?.pagination,
    };
  }, [jobFilters, logout, normalizeApiJob]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setJobsLoading(true);
    setJobsLoadError("");
    setLoadMoreError("");
    setJobs([]);
    setPage(1);
    setHasMore(false);

    getJobsPage(1, controller.signal)
      .then(({ jobs: firstPage, pagination }) => {
        if (!active) return;
        const firstPageHasNext = typeof pagination?.hasMore === "boolean"
          ? pagination.hasMore
          : firstPage.length === INITIAL_JOB_LIMIT;
        setJobs(firstPage);
        setPage(Number(pagination?.currentPage) || 1);
        setHasMore(firstPageHasNext);
      })
      .catch((error) => {
        if (!active || error.code === "ERR_CANCELED") return;
        console.error("Unable to load jobs from API:", error);
        setJobs([]);
        setJobsLoadError(error.response?.data?.message || "Unable to load jobs. Please try again.");
      })
      .finally(() => {
        if (active) setJobsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [getJobsPage]);

  const handleLoadMore = async (event) => {
    event.preventDefault();
    if (isLoadingMore) return;
    if (visibleCount < filteredJobs.length) {
      setVisibleCount((currentCount) => Math.min(currentCount + PAGE_STEP, filteredJobs.length));
      return;
    }
    if (!hasMore) return;

    const nextPage = page + 1;
    const requestedFiltersKey = jobFiltersKey;
    setIsLoadingMore(true);
    setLoadMoreError("");
    try {
      const { jobs: nextJobs, pagination } = await getJobsPage(nextPage);
      if (jobFiltersKeyRef.current !== requestedFiltersKey) return;
      const loadedIds = new Set(jobs.map((job) => String(job.id)));
      const newJobs = nextJobs.filter((job) => !loadedIds.has(String(job.id)));
      setJobs((currentJobs) => {
        const currentIds = new Set(currentJobs.map((job) => String(job.id)));
        return [...currentJobs, ...newJobs.filter((job) => !currentIds.has(String(job.id)))];
      });
      setPage(Number(pagination?.currentPage) || nextPage);
      setHasMore(typeof pagination?.hasMore === "boolean" ? pagination.hasMore : nextJobs.length === INITIAL_JOB_LIMIT);
      if (newJobs.length) {
        setVisibleCount((currentCount) => currentCount + newJobs.length);
      }
    } catch (error) {
      if (jobFiltersKeyRef.current !== requestedFiltersKey) return;
      console.error("Unable to load more jobs:", error);
      setLoadMoreError(error.response?.data?.message || "Unable to load more jobs. Please try again.");
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleShowLess = () => {
    setVisibleCount(INITIAL_JOB_LIMIT);
    setLoadMoreError("");
    (document.getElementById("explore-jobs-container") || document.getElementById("jobs-section"))?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  useEffect(() => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) return undefined;
    let active = true;
    api.get("/seeker/saved-jobs")
      .then(({ data }) => {
        if (active) setSavedJobs((Array.isArray(data?.jobs) ? data.jobs : []).map((job) => String(job.id)));
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 401) {
          logout();
          setSavedJobs([]);
          return;
        }
        setJobsLoadError(error.response?.data?.message || "Unable to load saved jobs.");
      });
    return () => { active = false; };
  }, [logout]);

  const selectJobType = (type) => {
    setSelectedJobTypes(type ? [type] : []);
  };

  const showToast = (msg) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timeoutId = window.setTimeout(() => setToastMessage(null), 10000);
    return () => window.clearTimeout(timeoutId);
  }, [toastMessage]);

  const handleShare = (job) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      showToast(`Link copied to clipboard for "${job.title}"!`);
    } else {
      showToast(`Job details ready to share!`);
    }
  };

  const toggleSave = async (jobId) => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    const normalizedId = String(jobId);
    const isSaved = savedJobs.includes(normalizedId);
    try {
      if (isSaved) {
        await api.delete(`/seeker/saved-jobs/${encodeURIComponent(normalizedId)}`);
        setSavedJobs((current) => current.filter((id) => id !== normalizedId));
        showToast("Job removed from bookmarks.");
      } else {
        await api.post("/seeker/saved-jobs", { jobId });
        setSavedJobs((current) => [...new Set([...current, normalizedId])]);
        showToast("Job saved to bookmarks!");
      }
    } catch (error) {
      showToast(error.response?.data?.message || "Unable to update saved jobs.");
    }
  };

  // When user clicks 'Login to Apply' inside View Details
  const handleApplyClick = (job) => {
    setSelectedJob(null); // Close the detail modal
    setPendingApplication(job.id, job);
    navigate("/login", {
      state: { intent: "apply", jobId: job.id, from: `/job-details/${job.id}` },
    });
  };

  const handleViewDetails = (job) => {
    navigate(`/job-details/${job.id}`, { state: { job } });
  };

  const handleAuthSuccess = (email, mode, targetJob) => {
    if (!targetJob) return;
    handleApplyClick(targetJob);
  };

  const handleJobCreated = (newJob) => {
    showToast(`Job "${newJob.title}" submitted for admin approval.`);
  };

  const resetFilters = () => {
    setSearch("");
    setSelectedLocation("Select location");
    setSelectedSector("Select sector");
    setSelectedJobTypes([]);
    setSelectedWorkMode("All");
    setSelectedExperience("all");
    setSelectedEducation("Select education level");
    setSelectedGender("Any");
    setMinSalary(0);
    setDatePosted("all");
    setSortBy("newest");
  };

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (search.trim() !== "") count++;
    if (selectedSector !== "Select sector") count++;
    if (selectedLocation !== "Select location") count++;
    if (selectedJobTypes.length > 0) count += selectedJobTypes.length;
    if (selectedWorkMode !== "All") count++;
    if (selectedExperience !== "all") count++;
    if (selectedEducation !== "Select education level") count++;
    if (selectedGender !== "Any") count++;
    if (minSalary > 0) count++;
    if (datePosted !== "all") count++;
    return count;
  }, [
    search,
    selectedSector,
    selectedLocation,
    selectedJobTypes,
    selectedWorkMode,
    selectedExperience,
    selectedEducation,
    selectedGender,
    minSalary,
    datePosted,
  ]);

  const filteredJobs = useMemo(() => {
    const query = search.toLowerCase().trim();
    const now = Date.now();

    const result = jobsWithDynamicMatch.filter((job) => {
      if (sortBy === "deadline") {
        const deadlineValue = job.deadlineDate || job.deadline || job.application_deadline;
        if (!deadlineValue) return false;
        const deadlineTime = getDeadlineTimestamp(deadlineValue);
        if (!Number.isFinite(deadlineTime) || deadlineTime < now) return false;
      }

      if (query) {
        const matchesTitle = job.title.toLowerCase().includes(query);
        const matchesCompany = job.company.toLowerCase().includes(query);
        const matchesTags = job.tags.some((tag) =>
          tag.toLowerCase().includes(query),
        );
        const matchesSector = job.sector.toLowerCase().includes(query);
        if (
          !matchesTitle &&
          !matchesCompany &&
          !matchesTags &&
          !matchesSector
        ) {
          return false;
        }
      }

      if (isOtherFilterValue(selectedSector)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["sector", "category"]), getKnownFilterValues(SECTOR_FILTER_OPTIONS, ["Select sector"]))) return false;
      } else if (
        selectedSector !== "Select sector" &&
        job.sector.toLowerCase() !== selectedSector.toLowerCase()
      ) return false;
      if (isOtherFilterValue(selectedLocation)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["location", "locationValue"]), getKnownFilterValues(LOCATION_FILTER_OPTIONS, ["Select location"]))) return false;
      } else if (
        selectedLocation !== "Select location" &&
        job.locationValue.toLowerCase() !== selectedLocation.toLowerCase()
      ) return false;
      if (
        selectedJobTypes.length > 0 &&
        !selectedJobTypes.some((type) => (
          isOtherFilterValue(type)
            ? matchesOtherFilter(getRawJobFilterValue(job, ["job_type", "jobType"]), getKnownFilterValues(JOB_TYPE_FILTER_OPTIONS))
            : type.toLowerCase() === job.type.toLowerCase()
        ))
      )
        return false;
      if (isOtherFilterValue(selectedWorkMode)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["work_mode", "workMode"]), getKnownFilterValues(WORK_MODE_FILTER_OPTIONS, ["All"]))) return false;
      } else if (
        selectedWorkMode !== "All" &&
        job.workplace.toLowerCase() !== selectedWorkMode.toLowerCase()
      ) return false;
      if (isOtherFilterValue(selectedExperience)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["experience_level", "experienceLevel"]), getKnownFilterValues(EXPERIENCE_FILTER_OPTIONS, ["all"]))) return false;
      } else if (
        selectedExperience !== "all" &&
        job.experienceLevel
          .toLowerCase()
          .indexOf(selectedExperience.toLowerCase()) === -1
      ) return false;
      if (isOtherFilterValue(selectedEducation)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["education_qualification", "required_education", "education"]), getKnownFilterValues(EDUCATION_FILTER_OPTIONS, ["Select education level"]))) return false;
      } else if (
        selectedEducation !== "Select education level" &&
        !job.education.toLowerCase().includes(selectedEducation.toLowerCase())
      ) return false;
      if (isOtherFilterValue(selectedGender)) {
        if (!matchesOtherFilter(getRawJobFilterValue(job, ["gender_preference", "gender"]), getKnownFilterValues(GENDER_FILTER_OPTIONS, ["Any"]).concat("Any Gender"))) return false;
      } else if (
        selectedGender !== "Any" &&
        job.gender !== "Any" &&
        job.gender !== "Any Gender" &&
        job.gender !== selectedGender
      ) return false;
      if (
        minSalary > 0 &&
        job.currency.toLowerCase() === currency.toLowerCase() &&
        job.salaryValue < minSalary
      )
        return false;
      if (datePosted === "24h" && job.postedHoursAgo > 24) return false;
      if (datePosted === "7d" && job.postedHoursAgo > 168) return false;
      if (datePosted === "30d" && job.postedHoursAgo > 720) return false;
      if (isOtherFilterValue(datePosted)) {
        const postedTimestamp = getTimestamp(job.created_at);
        if (!postedTimestamp || postedTimestamp > now - 30 * 24 * 60 * 60 * 1000) return false;
      }

      return true;
    });

    const sorted = [...result];
    if (sortBy === "newest") {
      sorted.sort((a, b) => getTimestamp(b.created_at) - getTimestamp(a.created_at));
    } else if (sortBy === "priority") {
      const isEnabled = (value) => value === true || value === 1 || value === "1" || value === "true";
      const isUrgent = (job) => isEnabled(job.is_urgent) || isEnabled(job.isUrgent) || isEnabled(job.urgent);
      const isHighPriority = (job) => (
        isEnabled(job.is_high_priority) ||
        isEnabled(job.isHighPriority) ||
        isEnabled(job.high_priority) ||
        ["high", "urgent", "top"].includes(String(job.priority || job.priority_level || "").toLowerCase())
      );
      sorted.sort((a, b) => {
        const featuredDifference = Number(isUrgent(b)) + Number(isHighPriority(b))
          - Number(isUrgent(a)) - Number(isHighPriority(a));
        if (featuredDifference) return featuredDifference;
        const priorityDifference = a.priorityRank - b.priorityRank;
        if (priorityDifference) return priorityDifference;
        return getTimestamp(b.created_at) - getTimestamp(a.created_at);
      });
    } else if (sortBy === "match") {
      sorted.sort((a, b) => (
        parseNumericValue(b.matchScore ?? b.match_score ?? b.aiMatchScore) -
        parseNumericValue(a.matchScore ?? a.match_score ?? a.aiMatchScore)
      ));
    } else if (sortBy === "salary") {
      sorted.sort((a, b) => b.salaryMaxValue - a.salaryMaxValue);
    } else if (sortBy === "deadline") {
      sorted.sort((a, b) => (
        getDeadlineTimestamp(a.deadlineDate || a.deadline || a.application_deadline) -
        getDeadlineTimestamp(b.deadlineDate || b.deadline || b.application_deadline)
      ));
    }

    return sorted;
  }, [
    jobsWithDynamicMatch,
    search,
    selectedSector,
    selectedLocation,
    selectedJobTypes,
    selectedWorkMode,
    selectedExperience,
    selectedEducation,
    selectedGender,
    minSalary,
    currency,
    datePosted,
    sortBy,
  ]);

  const visibleJobs = filteredJobs.slice(0, visibleCount);
  const canLoadMore = visibleCount < filteredJobs.length || hasMore;
  const isExpanded = visibleCount > INITIAL_JOB_LIMIT;
  const paginationControl = canLoadMore || isExpanded || loadMoreError ? (
    <div className="flex items-center justify-center gap-4 py-8">
      {canLoadMore && (
        <button
          type="button"
          onClick={handleLoadMore}
          disabled={isLoadingMore}
          className="inline-flex items-center space-x-2 rounded-xl border border-blue-200 bg-blue-50 px-6 py-2.5 text-sm font-medium text-blue-600 shadow-2xs transition-all duration-200 hover:border-blue-300 hover:bg-blue-100/80 hover:text-blue-700 active:bg-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400/20 disabled:cursor-wait disabled:opacity-50"
        >
          {isLoadingMore ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#56A2D8] border-t-transparent" />
              <span>{t("Loading more jobs...")}</span>
            </>
          ) : (
            <>
              <ArrowDown className="h-4 w-4" />
              <span>{t("Load More")}</span>
            </>
          )}
        </button>
      )}
      {isExpanded && (
        <button
          type="button"
          onClick={handleShowLess}
          disabled={isLoadingMore}
          className="inline-flex items-center space-x-2 rounded-xl border border-blue-200 bg-blue-50 px-6 py-2.5 text-sm font-medium text-blue-600 shadow-2xs transition-all duration-200 hover:border-blue-300 hover:bg-blue-100/80 hover:text-blue-700 active:bg-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400/20 disabled:cursor-wait disabled:opacity-50"
        >
          <ArrowUp className="h-4 w-4" />
          <span>{t("Show Less")}</span>
        </button>
      )}
      {loadMoreError && <p role="alert" className="text-sm text-rose-600">{t(loadMoreError)}</p>}
    </div>
  ) : null;

  return (
    <div className="jobs-page min-h-screen bg-white text-slate-900 font-sans flex flex-col">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#2B73A4] text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 border border-[#56A2D8]">
          <CheckCircle2 className="h-5 w-5 text-white" />
          <span className="text-sm font-bold">{toastMessage}</span>
          <button type="button" onClick={() => setToastMessage(null)} aria-label="Dismiss notification" className="text-white/80 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* PAGE HEADER WITH TOP-RIGHT 'JOB POST' AND 'AI GOOGLE ASSISTANT' BUTTONS */}
      <div className="w-full px-3 sm:px-5 md:px-6 lg:px-8 xl:px-10 2xl:px-12 pt-6 pb-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left border-b border-slate-200/80 pb-5">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                {t("Find Jobs")}
              </h1>
            </div>
            <p className="text-sm sm:text-base text-slate-600 font-medium mt-1.5">
              {t("Find opportunities that match your skills and experience.")}
            </p>
          </div>

          {/* TOP RIGHT ACTION BUTTONS */}
          <div className="flex items-center gap-3 flex-wrap">
            {fromDashboard && (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-deep)]"
              >
                <ArrowLeft className="h-4 w-4" />
                {t("Back to Dashboard")}
              </button>
            )}
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2.5 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] text-[#2B73A4] hover:bg-white hover:border-[#56A2D8] text-sm font-bold flex items-center gap-2 transition cursor-pointer shadow-2xs"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{t("Reset ({count})", { count: activeFiltersCount })}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="lg:hidden px-4 py-2.5 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] text-[#2B73A4] hover:bg-white text-sm font-bold flex items-center gap-2 shadow-2xs"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>{t("Filters")}</span>
            </button>

            {/* 1. TOP RIGHT 'JOB POST' BUTTON */}
            <button
              type="button"
              onClick={() => {
                if (!localStorage.getItem("token")) {
                  navigate("/login", { state: { intent: "post-job" } });
                  return;
                }
                setIsJobPostOpen(true);
              }}
              className="px-5 py-2.5 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] hover:bg-white text-[#2B73A4] hover:border-[#56A2D8] text-sm sm:text-base font-extrabold shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer flex items-center gap-2.5 tracking-tight group"
            >
              <PlusCircle className="h-5 w-5 text-[#56A2D8] group-hover:scale-110 transition-transform" />
              <span>{t("Job Post")}</span>
            </button>

            {/* 2. TOP RIGHT 'AI GOOGLE ASSISTANT' BUTTON */}
            <button
              type="button"
              onClick={() => setIsAiAssistantOpen(true)}
              className="px-5 py-2.5 rounded-xl brand-gradient text-white text-sm sm:text-base font-extrabold shadow-lg shadow-indigo-500/30 hover:shadow-xl transition-all duration-200 cursor-pointer flex items-center gap-2.5 tracking-tight group hover:scale-105"
            >
              <Sparkles className="h-5 w-5 text-white/80 group-hover:rotate-12 transition-transform" />
              <span>{t("AI Google Assistant")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* EXPANDED FULL-WIDTH CONTAINER */}
      <div className="w-full px-3 sm:px-5 md:px-6 lg:px-0 xl:px-0 2xl:px-0 py-4 flex-1">
        {/* TOP SEARCH BAR */}
        <div className="jobs-search-panel mb-8 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs text-left">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4.5 top-1/2 h-6 w-6 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search for job by title, company name, or skills...")}
              className="w-full rounded-xl border-none bg-transparent py-3.5 pl-14 pr-12 text-base sm:text-lg font-bold text-slate-900 outline-hidden placeholder:text-slate-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {/* 2-COLUMN MAIN LAYOUT: WIDE CARDS (LEFT) & STICKY AFRIWORK SIDEBAR (RIGHT) */}
        <div className="flex flex-col lg:flex-row items-start gap-4">
          {/* LEFT: FILTER SIDEBAR */}
          <aside
            className={`brand-sidebar explore-sidebar fixed inset-y-0 right-0 w-72 shrink-0 overflow-y-auto p-4 shadow-2xl transition-transform lg:sticky lg:top-28 lg:left-0 lg:right-auto lg:block lg:h-[calc(100vh-8rem)] lg:translate-x-0 lg:rounded-2xl lg:p-4 lg:shadow-2xs ${
              mobileFiltersOpen
                ? "translate-x-0"
                : "translate-x-full lg:translate-x-0"
            }`}
          >
            <div className="mb-4 flex items-center justify-between pb-2.5 border-b border-slate-100 text-left">
              <h2 className="text-xl font-bold text-slate-900">{t("Filter Jobs")}</h2>

              <div className="flex items-center gap-2">
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-bold text-[#2B73A4] hover:underline cursor-pointer"
                  >
                    {t("Clear All")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="lg:hidden p-1 text-slate-400"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-left text-base">
              {/* 1. SECTOR */}
              <div>
                <SearchableFilterDropdown
                  name="sector-filter"
                  title={t("Sector")}
                  options={SECTOR_FILTER_OPTIONS}
                  value={selectedSector}
                  emptyValue="Select sector"
                  onChange={setSelectedSector}
                  isOpen={isSectorOpen}
                  onToggle={() => setIsSectorOpen((open) => !open)}
                />
              </div>

              {/* 2. JOB TYPES */}
              <div>
                <SearchableFilterDropdown
                  name="job-type-filter"
                  title={t("Job Types")}
                  options={[{ label: "All job types", value: "" }, ...JOB_TYPE_FILTER_OPTIONS]}
                  value={selectedJobTypes[0] || ""}
                  emptyValue=""
                  onChange={selectJobType}
                  isOpen={isJobTypeOpen}
                  onToggle={() => setIsJobTypeOpen((open) => !open)}
                />
              </div>

              {/* 3. LOCATION */}
              <div>
                <SearchableFilterDropdown
                  name="location-filter"
                  title={t("Location")}
                  options={LOCATION_FILTER_OPTIONS}
                  value={selectedLocation}
                  emptyValue="Select location"
                  onChange={setSelectedLocation}
                  isOpen={isLocationOpen}
                  onToggle={() => setIsLocationOpen((open) => !open)}
                />
              </div>

              {/* 4. WORKPLACE MODE */}
              <div>
                <SearchableFilterDropdown
                  name="work-mode-filter"
                  title={t("Workplace Mode")}
                  options={WORK_MODE_FILTER_OPTIONS}
                  value={selectedWorkMode}
                  emptyValue="All"
                  onChange={setSelectedWorkMode}
                  isOpen={isWorkModeOpen}
                  onToggle={() => setIsWorkModeOpen((open) => !open)}
                />
              </div>

              {/* 5. EXPERIENCE LEVEL */}
              <div>
                <SearchableFilterDropdown
                  name="experience-filter"
                  title={t("Experience Level")}
                  options={EXPERIENCE_FILTER_OPTIONS}
                  value={selectedExperience}
                  emptyValue="all"
                  onChange={setSelectedExperience}
                  isOpen={isExperienceOpen}
                  onToggle={() => setIsExperienceOpen((open) => !open)}
                />
              </div>

              {/* 6. EDUCATION LEVEL */}
              <div>
                <SearchableFilterDropdown
                  name="education-filter"
                  title={t("Education Level")}
                  options={EDUCATION_FILTER_OPTIONS}
                  value={selectedEducation}
                  emptyValue="Select education level"
                  onChange={setSelectedEducation}
                  isOpen={isEducationOpen}
                  onToggle={() => setIsEducationOpen((open) => !open)}
                />
              </div>

              {/* 7. COMPENSATION */}
              <div>
                <div
                  onClick={() => setIsCompensationOpen(!isCompensationOpen)}
                  className="flex items-center justify-between font-bold text-slate-900 hover:text-[#2B73A4] cursor-pointer py-1 select-none transition-colors"
                >
                  <span className="text-lg font-bold tracking-tight">
                    {t("Compensation")}
                  </span>
                  {isCompensationOpen ? (
                    <ChevronUp className="h-5 w-5 text-[#56A2D8]" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-[#56A2D8]" />
                  )}
                </div>

                {isCompensationOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-slate-700">
                        {t("Currency")}
                      </span>
                      <div className="flex items-center gap-1 bg-[#F0F7FC] border border-[#D0E5F5] p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setCurrency("ETB");
                            setMinSalary(0);
                          }}
                          className={`px-4 py-1.5 rounded-lg text-sm font-bold cursor-pointer transition ${
                            currency === "ETB"
                              ? "bg-[#56A2D8] text-white"
                              : "text-slate-700"
                          }`}
                        >
                          ETB
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrency("USD");
                            setMinSalary(0);
                          }}
                          className={`px-4 py-1.5 rounded-lg text-sm font-bold cursor-pointer transition ${
                            currency === "USD"
                              ? "bg-[#56A2D8] text-white"
                              : "text-slate-700"
                          }`}
                        >
                          USD
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-base font-bold text-slate-900">
                      <span className="text-slate-700">{t("Minimum")}:</span>
                      <span className="text-[#2B73A4] font-black">
                        {currency === "ETB"
                          ? minSalary > 0
                            ? `ETB ${minSalary.toLocaleString()}`
                            : t("Any Salary")
                          : minSalary > 0
                            ? `$${minSalary.toLocaleString()}`
                            : t("Any Salary")}
                      </span>
                    </div>

                    <input
                      type="range"
                      min="0"
                      max={currency === "ETB" ? 150000 : 8000}
                      step={currency === "ETB" ? 5000 : 250}
                      value={minSalary}
                      onChange={(e) => setMinSalary(Number(e.target.value))}
                      className="w-full accent-[#56A2D8] cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* 8. GENDER */}
              <div>
                <SearchableFilterDropdown
                  name="gender-filter"
                  title={t("Gender Preference")}
                  options={GENDER_FILTER_OPTIONS}
                  value={selectedGender}
                  emptyValue="Any"
                  onChange={setSelectedGender}
                  isOpen={isGenderOpen}
                  onToggle={() => setIsGenderOpen((open) => !open)}
                />
              </div>

              {/* 9. DATE POSTED */}
              <div>
                <SearchableFilterDropdown
                  name="date-posted-filter"
                  title={t("Date Posted")}
                  options={DATE_POSTED_FILTER_OPTIONS}
                  value={datePosted}
                  emptyValue="all"
                  onChange={setDatePosted}
                  isOpen={isDatePostedOpen}
                  onToggle={() => setIsDatePostedOpen((open) => !open)}
                />
              </div>
            </div>

            {/* Mobile Apply Filters Button */}
            <div className="lg:hidden sticky bottom-0 mt-6 pt-4 bg-white border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="w-full py-3.5 rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] text-[#2B73A4] hover:bg-white text-sm font-bold shadow-2xs cursor-pointer"
              >
                {t("Apply Filters ({count} Jobs Found)", { count: filteredJobs.length })}
              </button>
            </div>
          </aside>

          {/* RIGHT: JOB CARDS */}
          <main id="explore-jobs-container" className="scroll-mt-28 flex-1 min-w-0 w-full space-y-6">
            <div id="jobs-section" className="jobs-results-header sticky top-20 sm:top-24 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-3.5 text-left">
              <span className="text-lg sm:text-xl font-black text-[#2B73A4] border-b-2 border-[#56A2D8] pb-3.5 px-1 self-start">
                {t("All Jobs")}
              </span>

              <div className="flex items-center gap-2.5 text-base self-end sm:self-auto">
                <span className="font-bold text-slate-700">{t("Sort")}:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="jobs-sort-select rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-base font-bold text-slate-800 outline-hidden transition cursor-pointer shadow-2xs hover:border-[#56A2D8]"
                >
                  <option value="newest">{t("Most Recent (Newest)")}</option>
                  <option value="priority">{t("Top Priority & Urgent")}</option>
                  <option value="match">{t("Highest CV Skills Match")}</option>
                  <option value="salary">{t("Highest Compensation")}</option>
                  <option value="deadline">
                    {t("Closing Soon (Nearest Deadline)")}
                  </option>
                </select>
              </div>
            </div>

            {jobsLoading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center text-sm font-semibold text-slate-600">
                {t("Loading published jobs...")}
              </div>
            ) : jobsLoadError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-10 text-center">
                <p className="font-bold text-rose-800">{jobsLoadError}</p>
                <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-white px-4 py-2 text-sm font-bold text-rose-700 shadow-sm">
                  {t("Retry")}
                </button>
              </div>
            ) : jobs.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center">
                <Search className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="mt-4 text-lg font-bold text-slate-900">{t("No active jobs posted yet")}</h3>
                <p className="mt-2 text-sm font-medium text-slate-500">{t("Employer-posted jobs will appear here when they are published.")}</p>
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="jobs-empty-state rounded-2xl border border-slate-200/90 bg-white p-14 text-center shadow-2xs space-y-4">
                <Search className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="text-lg font-bold text-slate-900">
                  {t("No jobs match your selected criteria")}
                </h3>
                <p className="text-sm text-slate-500 font-medium max-w-sm mx-auto">
                  {t("Try clearing some of your filters in the sidebar to view more opportunities.")}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-xl border border-[#D0E5F5] bg-[#F0F7FC] hover:bg-white hover:border-[#56A2D8] text-[#2B73A4] px-6 py-2.5 text-sm font-bold cursor-pointer shadow-2xs"
                >
                  {t("Reset All Filters")}
                </button>
                {paginationControl}
              </div>
            ) : (
              <>
                <div id="explore-job-list" className="scroll-mt-28 space-y-6">
                  {visibleJobs.map((job) => (
                    <CleanJobCard
                      key={job.id}
                      job={job}
                      saved={savedJobs.includes(String(job.id))}
                      onToggleSave={toggleSave}
                      onShare={handleShare}
                      onViewDetails={handleViewDetails}
                    />
                  ))}
                </div>
                {paginationControl}
              </>
            )}
          </main>
        </div>
      </div>

      {/* JOB DETAIL MODAL */}
      <JobDetailModal
        job={selectedJob}
        onClose={() => setSelectedJob(null)}
        onApply={handleApplyClick}
        onShare={handleShare}
        onToggleSave={toggleSave}
        isSaved={selectedJob ? savedJobs.includes(String(selectedJob.id)) : false}
      />

      {/* AUTH MODAL (LOGIN / SIGN UP) */}
      <AuthModal
        isOpen={authModalState.open}
        initialMode={authModalState.mode}
        targetJob={authModalState.targetJob}
        onClose={() =>
          setAuthModalState({ open: false, mode: "login", targetJob: null })
        }
        onSuccess={handleAuthSuccess}
      />

      {/* JOB POST MODAL */}
      <JobPostModal
        isOpen={isJobPostOpen}
        onClose={() => setIsJobPostOpen(false)}
        onJobCreated={handleJobCreated}
      />

      {/* GOOGLE AI ASSISTANT MODAL */}
      <GoogleAiAssistantModal
        isOpen={isAiAssistantOpen}
        onClose={() => setIsAiAssistantOpen(false)}
        contextJobs={jobs}
      />
    </div>
  );
}

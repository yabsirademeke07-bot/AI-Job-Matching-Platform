import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  FileText,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../hooks/useToast.js';
import SearchableSelect from '../ui/SearchableSelect.jsx';

const hiringVolumeOptions = ['1-5 Hires', '6-20 Hires', '20+ Scaled Hiring', 'Continuous Talent Pool'];
const companySizeOptions = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];

const initialData = {
  repFullName: '',
  repPosition: '',
  workEmail: '',
  phone: '',
  companyName: '',
  industry: '',
  companySize: '11-50',
  hqLocation: '',
  website: '',
  linkedin: '',
  companySummary: '',
  hiringVolume: '1-5 Hires',
  tinNumber: '',
  companyRegistrationNumber: '',
  licenseDocumentUrl: '',
  logoUrl: '',
  isVerified: false,
};

const getLocalPhoneDigits = (number = '') => {
  let digits = String(number || '').replace(/\D/g, '');
  if (digits.startsWith('251')) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits;
};

const normalizePhoneNumber = (number = '') => {
  const digits = getLocalPhoneDigits(number).slice(0, 9);
  return digits ? `+251${digits}` : '';
};

function buildFieldState(company = {}) {
  const socialUrls = company?.social_media_urls && typeof company.social_media_urls === 'object' ? company.social_media_urls : {};

  return {
    ...initialData,
    repFullName: company?.representative_name || '',
    repPosition: company?.representative_title || '',
    workEmail: company?.work_email || '',
    phone: company?.phone || '',
    companyName: company?.company_name || company?.companyName || '',
    industry: company?.industry || '',
    companySize: company?.company_size || company?.companySize || '11-50',
    hqLocation: company?.location || '',
    website: company?.website || '',
    companySummary: company?.company_summary || company?.description || '',
    hiringVolume: company?.hiring_volume || socialUrls?.hiring_volume || '1-5 Hires',
    linkedin: company?.linkedin || socialUrls?.linkedin || '',
    tinNumber: company?.tinNumber || company?.tin_number || '',
    companyRegistrationNumber: company?.company_registration_number || company?.companyRegistrationNumber || '',
    licenseDocumentUrl: company?.licenseDocumentUrl || company?.license_document_url || '',
    logoUrl: company?.logo_url || company?.logoUrl || '',
    isVerified: company?.verification_status === 'verified' || company?.verificationStatus === 'verified' || Boolean(company?.is_verified),
  };
}

export default function CompanyLegal({ company, onSaveSuccess }) {
  const [formData, setFormData] = useState(() => buildFieldState(company));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [phoneOperator, setPhoneOperator] = useState(() => (getLocalPhoneDigits(company?.phone).startsWith('7') ? 'safaricom' : 'ethio-telecom'));
  const [phoneNumber, setPhoneNumber] = useState(() => getLocalPhoneDigits(company?.phone).slice(0, 9));
  const lastSavedSignatureRef = useRef('');
  const fieldRefs = useRef({});
  const errorsTimerRef = useRef(null);
  const { showSuccess, showError } = useToast();

  useEffect(() => () => {
    if (errorsTimerRef.current) window.clearTimeout(errorsTimerRef.current);
  }, []);

  useEffect(() => {
    setFormData(buildFieldState(company));
  }, [company]);

  useEffect(() => {
    setPhoneOperator((current) => (getLocalPhoneDigits(formData.phone).startsWith('7') ? 'safaricom' : current || 'ethio-telecom'));
    setPhoneNumber(getLocalPhoneDigits(formData.phone).slice(0, 9));
  }, [formData.phone]);

  useEffect(() => {
    setFormData((current) => ({ ...current, phone: normalizePhoneNumber(phoneNumber) }));
  }, [phoneNumber]);

  const update = (key, value) => {
    setFormData((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const validate = (data = formData) => {
    const nextErrors = {};
    const companyName = String(data.companyName || '').trim();
    const workEmail = String(data.workEmail || '').trim();
    const phoneDigits = getLocalPhoneDigits(data.phone);
    const tin = String(data.tinNumber || '').trim();
    const expectedPhonePrefix = phoneOperator === 'safaricom' ? '7' : '9';
    const phoneExample = phoneOperator === 'safaricom' ? '712345678' : '912345678';

    if (!companyName) nextErrors.companyName = 'Company Name is required.';
    else if (!/^[a-zA-Z\s]+$/.test(companyName)) nextErrors.companyName = 'Must contain letters only (no numbers or symbols).';
    else if (companyName.length < 2) nextErrors.companyName = 'Company Legal Name must be at least 2 characters.';
    if (!workEmail) nextErrors.workEmail = 'Official email address is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail)) nextErrors.workEmail = 'Please enter a valid business email.';
    if (!phoneDigits) nextErrors.phone = 'Phone number is required.';
    else if (phoneDigits.length !== 9 || !new RegExp(`^${expectedPhonePrefix}\\d{8}$`).test(phoneDigits)) {
      nextErrors.phone = `Enter a 9-digit ${phoneOperator === 'safaricom' ? 'Safaricom' : 'Ethio Telecom'} number, e.g. ${phoneExample}.`;
    }
    if (!tin) nextErrors.tinNumber = 'TIN number is required.';
    else if (!/^\d{10}$/.test(tin)) nextErrors.tinNumber = 'TIN must be exactly 10 digits.';
    const legalRepresentative = String(data.repFullName || '').trim();
    if (!legalRepresentative) nextErrors.fullName = 'Representative Full Name is required.';
    else if (!/^[a-zA-Z\s]+$/.test(legalRepresentative)) nextErrors.fullName = 'Must contain letters only (no numbers or symbols).';
    if (!String(data.hqLocation || '').trim()) nextErrors.headquarters = 'Headquarters location/city is required.';
    if (!String(data.industry || '').trim()) nextErrors.industry = 'Please select your primary industry / city.';
    return nextErrors;
  };

  const focusFirstError = (nextErrors) => {
    const firstField = Object.keys(nextErrors)[0];
    const element = fieldRefs.current[firstField];
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => element.focus(), 250);
    }
  };

  const buildPayload = (data = formData) => ({
    representative_name: data.repFullName,
    representative_title: data.repPosition,
    work_email: data.workEmail,
    phone: data.phone,
    company_name: data.companyName,
    company_registration_number: data.companyRegistrationNumber,
    industry: data.industry,
    company_size: data.companySize,
    location: data.hqLocation,
    website: data.website,
    logo_url: data.logoUrl,
    linkedin: data.linkedin,
    social_media_urls: { linkedin: data.linkedin, hiring_volume: data.hiringVolume },
    company_summary: data.companySummary,
    description: data.companySummary,
    hiring_volume: data.hiringVolume,
    tinNumber: data.tinNumber,
    licenseDocumentUrl: data.licenseDocumentUrl,
  });

  const persistProfile = async (data = formData, manual = false) => {
    if (manual) {
      const nextErrors = validate(data);
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length) {
        if (errorsTimerRef.current) window.clearTimeout(errorsTimerRef.current);
        errorsTimerRef.current = window.setTimeout(() => {
          setErrors({});
          errorsTimerRef.current = null;
        }, 10000);
        focusFirstError(nextErrors);
        showError('Please complete all highlighted required fields.');
        return;
      }
    }
    const payload = buildPayload(data);
    const signature = JSON.stringify(payload);

    if (signature === lastSavedSignatureRef.current && !manual) return;
    lastSavedSignatureRef.current = signature;

    setSaving(true);

    try {
      const response = await api.put('/employer/profile', payload);
      if (manual) {
        localStorage.removeItem('saved_employer_draft');
        showSuccess('Company profile saved successfully!');
      }
      onSaveSuccess?.(response?.data?.profile || payload);
    } catch (error) {
      if (manual) {
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          localStorage.setItem('saved_employer_draft', JSON.stringify(data));
          showError('⚠️ Your session has expired. Please log in again to save your profile.');
        } else {
          showError(error?.response?.data?.message || 'Unable to save company information to the database. Please try again.');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const hasBasicValues = Boolean(
      formData.companyName ||
      formData.repFullName ||
      formData.workEmail ||
      formData.industry ||
      formData.hqLocation ||
      formData.website ||
      formData.companySummary
    );

    if (!hasBasicValues) return undefined;

    const timeoutId = setTimeout(() => {
      if (!Object.keys(validate(formData)).length) persistProfile(formData, false);
    }, 700);

    return () => clearTimeout(timeoutId);
  }, [formData.companyName, formData.repFullName, formData.workEmail, formData.industry, formData.hqLocation, formData.website, formData.companySummary, formData.phone, formData.companySize, formData.linkedin, formData.tinNumber, formData.companyRegistrationNumber, formData.licenseDocumentUrl, formData.logoUrl, formData.hiringVolume]);

  const save = async (event) => {
    event.preventDefault();
    await persistProfile(formData, true);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-wider text-sky-600">Company &amp; Legal</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Business Profile</h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">Keep your company and verification details up to date.</p>
        </div>
        <div className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${formData.isVerified ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
          <ShieldCheck className="h-4 w-4" />
          {formData.isVerified ? 'Verified' : 'Verification in progress'}
        </div>
      </header>

      <form
        noValidate
        onSubmit={save}
        className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-200/60 sm:p-8"
      >
        <section>
          <SectionHeader icon={Building2} title="Company & Industry Details" description="Share the essential details about your business." />
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
            <Field className="md:col-span-2" label="Company legal name" required value={formData.companyName} onChange={(value) => update('companyName', value)} error={errors.companyName} inputRef={(element) => { fieldRefs.current.companyName = element; }} />
            <Field label="Position / title" value={formData.repPosition} onChange={(value) => update('repPosition', value)} />
            <Field label="Primary industry" required value={formData.industry} onChange={(value) => update('industry', value)} error={errors.industry} inputRef={(element) => { fieldRefs.current.industry = element; }} />
            <Field label="Company size" select value={formData.companySize} onChange={(value) => update('companySize', value)} options={companySizeOptions} />
            <Field label="Hiring volume" select value={formData.hiringVolume} onChange={(value) => update('hiringVolume', value)} options={hiringVolumeOptions} />
            <Field label="Website" type="url" value={formData.website} onChange={(value) => update('website', value)} />
            <Field label="LinkedIn" type="url" value={formData.linkedin} onChange={(value) => update('linkedin', value)} />
          </div>
        </section>

        <section className="mt-6 border-t border-slate-100 pt-6">
          <SectionHeader icon={UserRound} title="Representative & Direct Contact" description="Provide the primary contact for employer verification." />
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
            <Field label="Legal representative name" required value={formData.repFullName} onChange={(value) => update('repFullName', value)} error={errors.fullName} inputRef={(element) => { fieldRefs.current.fullName = element; }} />
            <Field label="Official business email" type="email" required value={formData.workEmail} onChange={(value) => update('workEmail', value)} error={errors.workEmail} inputRef={(element) => { fieldRefs.current.workEmail = element; }} />
            <div className="min-w-0">
              <FieldLabel label="Phone number" required />
              <div className="flex h-11 min-w-0">
                <select
                  aria-label="Phone carrier"
                  value={phoneOperator}
                  onChange={(event) => setPhoneOperator(event.target.value)}
                  className="h-11 w-[145px] shrink-0 rounded-l-lg border border-r-0 border-slate-300/80 bg-slate-50/50 px-3 text-xs font-medium text-slate-700 transition focus:z-10 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 sm:text-sm"
                >
                  <option value="ethio-telecom">Ethio Telecom</option>
                  <option value="safaricom">Safaricom</option>
                </select>
                <input
                  ref={(element) => { fieldRefs.current.phone = element; }}
                  type="tel"
                  inputMode="numeric"
                  value={phoneNumber}
                  onChange={(event) => {
                    const digits = getLocalPhoneDigits(event.target.value).slice(0, 9);
                    setPhoneNumber(digits);
                    update('phone', normalizePhoneNumber(digits));
                  }}
                  aria-invalid={Boolean(errors.phone)}
                  className={`h-11 min-w-0 flex-1 rounded-r-lg border border-slate-300/80 bg-slate-50/50 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 transition focus:z-10 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 ${errors.phone ? 'border-rose-400' : ''}`}
                  placeholder="912345678"
                />
              </div>
              {errors.phone && <ErrorMessage message={errors.phone} />}
            </div>
            <Field label="City / headquarters" required value={formData.hqLocation} onChange={(value) => update('hqLocation', value)} error={errors.headquarters} inputRef={(element) => { fieldRefs.current.headquarters = element; }} />
          </div>
        </section>

        <section className="mt-6 border-t border-slate-100 pt-6">
          <SectionHeader icon={ShieldCheck} title="Trade License & Tax Verification" description="Add your official tax and registration details." />
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
            <Field label="TIN number" required value={formData.tinNumber} onChange={(value) => update('tinNumber', value)} error={errors.tinNumber} inputRef={(element) => { fieldRefs.current.tinNumber = element; }} />
            <Field label="Trade license number" value={formData.companyRegistrationNumber} onChange={(value) => update('companyRegistrationNumber', value)} error={errors.tradeLicense} inputRef={(element) => { fieldRefs.current.tradeLicense = element; }} />
            <Field className="md:col-span-2" label="Document attachment URL" type="url" value={formData.licenseDocumentUrl} onChange={(value) => update('licenseDocumentUrl', value)} />
          </div>
        </section>

        <section className="mt-6 border-t border-slate-100 pt-6">
          <SectionHeader icon={FileText} title="About Company Bio" description="A short introduction helps candidates understand your organization." />
          <div>
            <FieldLabel label="Company bio" />
            <textarea
              rows={4}
              value={formData.companySummary}
              onChange={(event) => update('companySummary', event.target.value)}
              className="min-h-[120px] w-full resize-y rounded-lg border border-slate-300/80 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              placeholder="Tell candidates about your mission, products, and what makes your company a great place to work..."
            />
            <div className="mt-1.5 text-right text-xs text-slate-500">{formData.companySummary.length} characters</div>
          </div>
        </section>

        <div className="mt-6 flex justify-end border-t border-slate-100 pt-6">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center justify-center rounded-lg bg-sky-600 px-6 text-sm font-semibold text-white shadow-sm shadow-sky-600/25 transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save & Update Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

function SectionHeader({ icon: Icon, title, description }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 p-2.5 text-sky-600 ring-1 ring-sky-200/70">
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <h3 className="text-sm font-bold text-slate-900 sm:text-base">{title}</h3>
        <p className="mt-1 text-xs text-slate-500 sm:text-sm">{description}</p>
      </div>
    </div>
  );
}

function FieldLabel({ label, required }) {
  return (
    <span className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm">
      {label}
      {required && <span className="text-rose-500">*</span>}
    </span>
  );
}

function Field({ label, value, onChange, type = 'text', required = false, select = false, options = [], error, inputRef, className = '' }) {
  const safeValue = value ?? '';
  const classes = `h-11 w-full rounded-lg border border-slate-300/80 bg-slate-50/50 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 ${error ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20' : ''}`;

  return (
    <label className={`block min-w-0 ${className}`}>
      <FieldLabel label={label} required={required} />
      {select ? (
        <SearchableSelect
          value={safeValue}
          onChange={onChange}
          options={options}
          placeholder={`Select ${label.toLowerCase()}...`}
          aria-invalid={Boolean(error)}
          className={classes}
        />
      ) : (
        <input ref={inputRef} type={type} value={safeValue} onChange={(event) => onChange(event.target.value)} className={classes} aria-invalid={Boolean(error)} />
      )}
      {error && <ErrorMessage message={error} />}
    </label>
  );
}

function ErrorMessage({ message }) {
  return (
    <p className="mt-1.5 flex animate-fade-in items-center gap-1.5 text-xs font-medium text-rose-500/85">
      <span className="text-xs text-rose-400" aria-hidden="true">⚠️</span>
      <span>{message}</span>
    </p>
  );
}

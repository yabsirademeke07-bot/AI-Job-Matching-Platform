import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Globe2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
} from 'lucide-react';
import contactImg from '../pages/images/contact.jpg';
import contactLocationImg from '../utils/contactl.jpg';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const contactInfo = [
  {
    title: 'Email Us',
    value: 'tekbaaweke32@gmail.com',
    description: 'Tekeba Aweke · Get help with your account, CV, profile, or AI matching questions.',
    icon: Mail,
    href: 'mailto:tekbaaweke32@gmail.com',
  },
  {
    title: 'Call Us',
    value: '0925684932 · 0952748973',
    phoneNumbers: ['0925684932', '0952748973'],
    description: 'Call either number for immediate support. We are available 24/7.',
    icon: Phone,
    href: 'tel:0925684932',
  },
  {
    title: 'Visit Us',
    value: 'Anywhere in Ethiopia',
    description: 'Supporting job seekers and employers wherever they are in Ethiopia.',
    icon: MapPin,
    href: 'https://www.google.com/maps/search/?api=1&query=Ethiopia',
  },
  {
    title: 'Business Hours',
    value: 'Open 24/7',
    description: 'Support is available every day, at any time.',
    icon: Clock3,
  },
];

const socialLinks = [
  { name: 'LinkedIn', url: 'https://linkedin.com', icon: Globe2 },
  { name: 'Facebook', url: 'https://facebook.com', icon: Globe2 },
  { name: 'Instagram', url: 'https://instagram.com', icon: Globe2 },
  { name: 'Telegram', url: 'https://t.me', icon: MessageCircle },
  { name: 'WhatsApp', url: 'https://wa.me/251900000000', icon: MessageCircle },
];

const faqs = [
  ['How does AI matching work?', 'The system analyzes the job seeker\'s skills, experience, education, and job requirements to calculate a matching score.'],
  ['How can I apply for a job?', 'Search for a suitable job, view its details, and click the Apply button to submit your application.'],
  ['How is the Match Score calculated?', 'The AI compares the job requirements with the job seeker\'s profile information and generates a matching score.'],
  ['Can employers post jobs?', 'Yes. Employers can create job postings and find suitable candidates through AI-powered matching.'],
  ['How can I update my profile or CV?', 'Open your profile section, update your information, and upload a current CV to improve your opportunities.'],
  ['How can I contact support?', 'Use the form below or email tekbaaweke32@gmail.com and we will respond 24/7.'],
];

const initialForm = { fullName: '', email: '', subject: '', message: '' };

function validateForm(form) {
  const errors = {};

  if (!form.fullName.trim()) {
    errors.fullName = 'Full name is required.';
  }

  if (!form.email.trim()) {
    errors.email = 'Email address is required.';
  } else if (!/^\S+@\S+\.\S+$/.test(form.email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!form.subject.trim()) {
    errors.subject = 'Subject is required.';
  }

  if (!form.message.trim()) {
    errors.message = 'Message is required.';
  } else if (form.message.trim().length < 20) {
    errors.message = 'Message must be at least 20 characters.';
  } else if (form.message.length > 1000) {
    errors.message = 'Message must be 1000 characters or fewer.';
  }

  return errors;
}

function FieldError({ children }) {
  return children ? <p className="mt-1 text-xs font-semibold text-red-600">{children}</p> : null;
}

export default function Contact() {
  const { t } = useLanguage();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [openFaq, setOpenFaq] = useState(null);
  const [emailCopied, setEmailCopied] = useState(false);

  const updateField = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validateForm(form);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSending(true);
    try {
      await api.post('/contact', form);
      setIsSending(false);
      setIsSent(true);
    } catch (error) {
      setIsSending(false);
      setErrors({ submit: t(error.response?.data?.message || 'Unable to send your message right now.') });
    }
  };

  const resetForm = () => {
    setForm(initialForm);
    setErrors({});
    setIsSent(false);
  };

  const copyEmail = async () => {
    await navigator.clipboard?.writeText('tekbaaweke32@gmail.com');
    setEmailCopied(true);
    window.setTimeout(() => setEmailCopied(false), 2200);
  };

  return (
    <main className="bg-brand-soft/40 text-slate-800">
      <section className="relative isolate flex min-h-[calc(100vh-80px)] items-end overflow-hidden bg-gradient-to-r from-[#0e3a5c] via-[#0b5365] to-[#0b5365] px-4 py-10 sm:min-h-[calc(100vh-96px)] sm:px-6 sm:py-14 md:items-center lg:px-8">
        <img
          src={contactImg}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-[42%_top] md:right-0 md:left-auto md:w-[62%] md:object-[35%_top] md:[mask-image:linear-gradient(to_right,transparent_0%,black_28%)] md:[-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_28%)]"
        />
        <div className="mx-auto w-full max-w-[1320px] md:px-4 lg:px-8">
          <div className="max-w-xl text-left text-white">
            <div className="mb-5 inline-flex items-center rounded-full border border-sky-300/40 bg-sky-400/15 px-4 py-2 text-xs font-black  tracking-[0.22em] text-sky-200 shadow-sm backdrop-blur-md">
            {t('Contact Us')}
            </div>

            <h1 className="text-3xl font-black leading-tight tracking-[-0.02em] sm:text-4xl lg:text-5xl">
              <span className="text-white">{t('Get in Touch')} </span>
              <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-emerald-200 bg-clip-text text-transparent">{t('With Our Team')}</span>
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-6 text-slate-100/95 sm:text-base sm:leading-7">
              {t('Have a question about job applications, hiring, or your account? Reach out anytime and our support team will get back to you promptly.')}
            </p>
          </div>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="mx-auto grid max-w-[1180px] gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {contactInfo.map(({ title, value, phoneNumbers, description, icon: Icon, href }) => {
            const cardContent = (
              <>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-transparent text-sky-700 ring-1 ring-sky-200">
                  <Icon className="h-4 w-4" />
                </span>
                <h2 className="mt-4 text-[1.25rem] font-black leading-tight tracking-[-0.02em] text-slate-950">{t(title)}</h2>
                {phoneNumbers ? (
                  <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm font-black leading-relaxed text-sky-700">
                    {phoneNumbers.map((phone, index) => (
                      <span key={phone}>
                        {index > 0 && <span className="mr-2 text-slate-300">·</span>}
                        <a href={`tel:${phone}`} className="hover:underline">{phone}</a>
                      </span>
                    ))}
                  </p>
                ) : <p className="mt-2 break-words text-sm font-black leading-relaxed text-sky-700">{value}</p>}
                <p className="mt-2 text-xs leading-5 text-slate-500">{t(description)}</p>
                {title === 'Email Us' && (
                  <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); copyEmail(); }} className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-100">
                    {emailCopied ? t('Email copied') : t('Copy email')}
                  </button>
                )}
              </>
            );
            const cardClassName = 'group rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:-translate-y-1 hover:border-[var(--brand-primary)] hover:shadow-lg';

            return href ? (
              <a key={title} href={href} aria-label={title === 'Call Us' ? t('Call 0925684932') : title === 'Email Us' ? t('Email tekbaaweke32@gmail.com') : t('Open Ethiopia location in Google Maps')} target={title === 'Visit Us' ? '_blank' : undefined} rel={title === 'Visit Us' ? 'noreferrer' : undefined} className={cardClassName}>
                {cardContent}
              </a>
            ) : (
              <article key={title} className={cardClassName}>
                {cardContent}
              </article>
            );
          })}
        </div>
      </section>

      <section className="px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <div className="mb-7">
              <p className="text-xs font-black  tracking-[0.18em] brand-text">{t('Contact Us')}</p>
              <h2 className="mt-2 text-2xl font-black text-slate-950 sm:text-3xl">{t('Send Us a Message')}</h2>
            </div>

            {isSent ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-9 w-9" />
                </span>
                <h3 className="mt-6 text-2xl font-black text-slate-900">{t('Message Sent Successfully!')}</h3>
                <p className="mt-3 max-w-md text-sm leading-6 text-slate-500">
                  {t('Thank you for contacting us. Our support team will get back to you shortly.')}
                </p>
                <button
                  type="button"
                  onClick={resetForm}
                  className="mt-7 inline-flex items-center gap-2 rounded-xl brand-bg px-5 py-3 text-sm font-bold text-white transition hover:opacity-90"
                >
                  {t('Send Another Message')}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <FieldError>{t(errors.submit)}</FieldError>
                <label className="block text-sm font-bold text-slate-700">
                  {t('Name')}
                  <input
                    value={form.fullName}
                    onChange={(event) => updateField('fullName', event.target.value)}
                    className="contact-input"
                    placeholder={t('Your full name')}
                  />
                  <FieldError>{t(errors.fullName)}</FieldError>
                </label>

                <label className="block text-sm font-bold text-slate-700">
                  {t('Email')}
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    className="contact-input"
                    placeholder="you@example.com"
                  />
                  <FieldError>{t(errors.email)}</FieldError>
                </label>

                <label className="block text-sm font-bold text-slate-700">
                  {t('Subject')}
                  <input
                    value={form.subject}
                    onChange={(event) => updateField('subject', event.target.value)}
                    className="contact-input"
                    placeholder={t('Job Matching Problem')}
                  />
                  <FieldError>{t(errors.subject)}</FieldError>
                </label>

                <label className="block text-sm font-bold text-slate-700">
                  {t('Message')}
                  <textarea
                    value={form.message}
                    onChange={(event) => updateField('message', event.target.value)}
                    rows={6}
                    className="contact-input resize-none"
                    placeholder={t('Write your message here...')}
                  />
                  <FieldError>{t(errors.message)}</FieldError>
                </label>

                <button
                  type="submit"
                  disabled={isSending}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl brand-bg px-5 py-3 text-sm font-black text-white shadow-lg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSending ? t('Sending...') : t('Send Message')}
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
          </section>

          <aside className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-[#dfeef9] p-5">
              <p className="text-xs font-black  tracking-[0.18em] text-sky-700">{t('Location')}</p>
              <h3 className="mt-2 text-2xl font-black text-slate-900">Addis Ababa, Ethiopia</h3>
            </div>

            <img
              src={contactLocationImg}
              alt="Map showing Ethiopia and Addis Ababa"
              className="block h-auto w-full object-contain"
            />

            <div className="h-[430px] w-full border-0">
              <iframe
                title="Addis Ababa map"
                src="https://www.google.com/maps?q=Addis%20Ababa%2C%20Ethiopia&z=11&output=embed"
                className="h-full w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>

            <div className="space-y-4 border-t border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 text-sky-700" />
                <span>tekbaaweke32@gmail.com</span>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="mt-0.5 h-4 w-4 text-sky-700" />
                <span>0952748973</span>
              </div>
              <div className="flex items-start gap-3">
                <Clock3 className="mt-0.5 h-4 w-4 text-sky-700" />
                <span>Monday - Friday, 8:00 AM - 5:00 PM</span>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="text-center">
            <p className="text-xs font-black  tracking-[0.18em] brand-text">{t('Need a quick answer?')}</p>
            <h2 className="mt-3 text-3xl font-black text-slate-950">{t('Frequently Asked Questions')}</h2>
          </div>

          <div className="mt-8 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {faqs.map(([question, answer], index) => (
              <div key={question}>
                <button
                  type="button"
                  aria-expanded={openFaq === index}
                  onClick={() => setOpenFaq(openFaq === index ? null : index)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-800"
                >
                  <span>{t(question)}</span>
                  <ChevronDown className={`h-5 w-5 shrink-0 brand-text transition-transform ${openFaq === index ? 'rotate-180' : ''}`} />
                </button>
                <div className={`grid transition-[grid-template-rows] duration-300 ${openFaq === index ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                  <div className="overflow-hidden">
                    <p className="px-5 pb-4 text-sm leading-6 text-slate-600">{t(answer)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
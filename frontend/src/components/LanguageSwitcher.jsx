import { Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 font-sans">
      <Globe className="ml-1.5 mr-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
      <button
        type="button"
        title="English"
        aria-label="English"
        aria-pressed={language === 'en'}
        onClick={() => setLanguage('en')}
        className={`inline-flex h-7 items-center justify-center rounded-md px-2 text-xs leading-none transition-all ${language === 'en' ? 'bg-white font-semibold text-sky-600 shadow-sm' : 'cursor-pointer font-medium text-slate-600 hover:text-slate-900'}`}
      >
        EN
      </button>
      <button
        type="button"
        title="አማርኛ"
        aria-label="አማርኛ"
        aria-pressed={language === 'am'}
        onClick={() => setLanguage('am')}
        className={`inline-flex h-7 items-center justify-center rounded-md px-2 text-xs leading-none transition-all ${language === 'am' ? 'bg-white font-semibold text-sky-600 shadow-sm' : 'cursor-pointer font-medium text-slate-600 hover:text-slate-900'}`}
      >
        አማ
      </button>
    </div>
  );
}

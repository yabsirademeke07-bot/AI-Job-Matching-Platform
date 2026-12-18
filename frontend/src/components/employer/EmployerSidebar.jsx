import {
  Bell,
  BriefcaseBusiness,
  Building2,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import logoImage from '../../pages/images/logo1.png';
import { useLanguage } from '../../context/LanguageContext';

const menuItems = [
  ['overview', 'Dashboard', LayoutDashboard],
  ['jobs', 'My Jobs', BriefcaseBusiness],
  ['applications', 'Applications', Users],
  ['matching', 'AI Match', Sparkles],
  ['messages', 'Messages', MessageSquare],
  ['notifications', 'Notifications', Bell],
  ['profile', 'Company Profile', Building2],
  ['reviews', 'Company Reviews', Star],
  ['settings', 'Settings', Settings],
];

export default function EmployerSidebar({ active, onSelect, onReportIssue, onLogout, onToggleDesktop, applicationsCount = 0, unreadMessages = 0, unreadNotifications = 0, isOpen = false, isDesktopCollapsed = false, onClose, stages = menuItems }) {
  const { t } = useLanguage();
  const stageMap = new Map(stages.map((item) => [item[0], item]));
  const visibleItems = menuItems.filter(([id]) => stageMap.has(id));

  return <>
    {isOpen && <button type="button" aria-label="Close employer navigation" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden" />}
    <aside className={`employer-sidebar fixed inset-y-0 left-0 z-50 flex h-dvh w-64 max-w-[85vw] flex-col overflow-hidden border-r border-slate-200 bg-white p-4 pb-6 font-sans shadow-xl transition-all duration-300 ease-in-out ${isDesktopCollapsed ? 'lg:static lg:left-auto lg:top-auto lg:z-20 lg:h-full lg:min-h-0 lg:w-0 lg:flex-none lg:border-0 lg:p-0 lg:opacity-0 lg:pointer-events-none' : 'lg:static lg:left-auto lg:top-auto lg:z-20 lg:h-full lg:min-h-0 lg:w-72 lg:max-w-none lg:shrink-0 lg:opacity-100 lg:shadow-none'} ${isOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
      <button type="button" aria-label="Close employer navigation" onClick={onClose} className="absolute right-4 top-5 text-slate-500 lg:hidden"><X className="h-5 w-5" /></button>

      <div className="-mx-4 -mt-4 mb-4 flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-sky-200 bg-white shadow-sm ring-2 ring-sky-100">
            <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">{t('Employer Workspace')}</p>
          </div>
        </div>
        <button type="button" onClick={onToggleDesktop} aria-label="Hide sidebar" title="Hide sidebar" className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/30 lg:flex">
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Employer dashboard navigation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 pb-2 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-300">
        <div className="space-y-1.5">
          {visibleItems.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => { onSelect(id); onClose?.(); }}
              aria-current={active === id ? 'page' : undefined}
              className={`relative flex min-h-12 w-full items-center gap-3.5 rounded-xl border-l-4 px-4 py-3 text-left text-[15px] font-semibold tracking-normal transition-colors sm:text-base ${active === id ? 'border-l-sky-500 bg-sky-50 font-bold text-sky-600' : 'border-l-transparent bg-slate-50/70 text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'}`}
            >
              <Icon className={`h-5 w-5 shrink-0 ${active === id ? 'text-sky-600' : 'text-slate-500'}`} strokeWidth={1.8} aria-hidden="true" />
              <span className="min-w-0 flex-1 whitespace-nowrap">{t(label)}</span>
              {id === 'applications' && applicationsCount > 0 && <Badge value={applicationsCount} active={active === id} />}
              {id === 'messages' && unreadMessages > 0 && <Badge value={unreadMessages} active={active === id} />}
              {id === 'notifications' && unreadNotifications > 0 && <Badge value={unreadNotifications} active={active === id} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => { onReportIssue?.(); onClose?.(); }}
          className="mt-2 flex min-h-12 w-full items-center gap-3.5 rounded-xl border-l-4 border-l-transparent bg-slate-50/70 px-4 py-3 text-left text-[15px] font-semibold tracking-normal text-slate-600 transition-colors hover:bg-slate-100/90 hover:text-slate-900 sm:text-base"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-slate-500" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1 whitespace-nowrap">{t('Help & Report Issue')}</span>
        </button>
      </nav>

      <div className="mt-4 shrink-0 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => { onLogout?.(); onClose?.(); }}
          className="flex min-h-12 w-full items-center gap-3.5 rounded-xl px-4 py-3 text-left text-[15px] font-bold tracking-normal text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 sm:text-base"
        >
          <LogOut className="h-5 w-5 shrink-0 text-rose-600" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1 whitespace-nowrap">{t('Logout')}</span>
        </button>
      </div>
    </aside>
  </>;
}

function Badge({ value, active }) { return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? 'bg-sky-100 text-sky-700' : 'bg-red-100 text-red-700'}`}>{value}</span>; }

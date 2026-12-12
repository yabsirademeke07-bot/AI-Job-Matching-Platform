import {
  Bell,
  BriefcaseBusiness,
  Building2,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import logoImage from '../../pages/images/logo1.png';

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

export default function EmployerSidebar({ active, onSelect, onReportIssue, onLogout, applicationsCount = 0, unreadMessages = 0, unreadNotifications = 0, isOpen = false, onClose, stages = menuItems }) {
  const stageMap = new Map(stages.map((item) => [item[0], item]));
  const visibleItems = menuItems.filter(([id]) => stageMap.has(id));

  return <>
    {isOpen && <button type="button" aria-label="Close employer navigation" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden" />}
    <aside className={`employer-sidebar fixed inset-y-0 left-0 z-50 flex h-dvh w-64 max-w-[85vw] flex-col overflow-hidden border-r border-slate-200/90 bg-white p-4 pb-6 shadow-xl transition-transform lg:z-20 lg:h-screen lg:min-h-screen lg:w-64 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:shadow-none ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <button type="button" aria-label="Close employer navigation" onClick={onClose} className="absolute right-4 top-5 text-slate-500 lg:hidden"><X className="h-5 w-5" /></button>

      <div className="mb-5 flex shrink-0 items-center gap-3 border-b border-slate-100 pb-4">
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-sky-200 bg-white shadow-sm ring-2 ring-sky-100">
          <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-black text-slate-900">Employer Workspace</p>
        </div>
      </div>

      <nav aria-label="Employer dashboard navigation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 pb-2 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-300">
        <div className="space-y-1">
          {visibleItems.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => { onSelect(id); onClose?.(); }}
              aria-current={active === id ? 'page' : undefined}
              className={`relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold transition-all ${active === id ? 'border border-sky-100 bg-sky-50 text-sky-700 shadow-xs' : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'}`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
              {id === 'applications' && applicationsCount > 0 && <Badge value={applicationsCount} active={active === id} />}
              {id === 'messages' && unreadMessages > 0 && <Badge value={unreadMessages} active={active === id} />}
              {id === 'notifications' && unreadNotifications > 0 && <Badge value={unreadNotifications} active={active === id} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => { onReportIssue?.(); onClose?.(); }}
          className="mt-2 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1 whitespace-nowrap">Help &amp; Report Issue</span>
        </button>
      </nav>

      <div className="mt-4 shrink-0 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => { onLogout?.(); onClose?.(); }}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold text-rose-600 transition hover:bg-rose-50 hover:text-rose-700"
        >
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1 whitespace-nowrap">Logout</span>
        </button>
      </div>
    </aside>
  </>;
}

function Badge({ value, active }) { return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${active ? 'bg-white/20 text-white' : 'bg-red-100 text-red-700'}`}>{value}</span>; }

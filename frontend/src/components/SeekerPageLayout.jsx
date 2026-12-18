import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Search, Bookmark, ClipboardList, MessageSquare, Bell, Settings, LogOut, Menu } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LogoutFlowModals from './LogoutFlowModals';
import logoImage from '../pages/images/logo1.png';

const navItems = [
  ['Dashboard', '/dashboard', LayoutDashboard],
  ['My Resume', '/resume', FileText],
  ['Find Jobs', '/explore-jobs', Search],
  ['Saved Jobs', '/saved-jobs', Bookmark],
  ['My Applications', '/applications', ClipboardList],
  ['Messages', '/chat', MessageSquare],
  ['Notifications', '/notifications', Bell],
  ['Settings', '/settings', Settings],
];

export default function SeekerPageLayout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token, setSession, logout } = useAuth();
  const contentPaneRef = useRef(null);
  const [isSidebarHidden, setIsSidebarHidden] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutSession, setLogoutSession] = useState(null);

  useEffect(() => {
    const contentPane = contentPaneRef.current;
    if (!contentPane) return;
    const overflowY = window.getComputedStyle(contentPane).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && contentPane.scrollHeight > contentPane.clientHeight) {
      contentPane.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [location.pathname]);

  const handleLogout = () => {
    setLogoutSession({ token, user });
    setLogoutOpen(true);
  };

  const renderNavigation = (mobile = false) => navItems.map(([label, path, Icon]) => {
    const active = location.pathname === path
      || location.pathname.startsWith(`${path}/`)
      || (path === '/dashboard' && ['/seeker-dashboard', '/seekerDashboard', '/seeker/dashboard'].includes(location.pathname))
      || (path === '/applications' && (location.pathname === '/my-applications' || location.pathname.startsWith('/my-applications/')));
    const action = () => navigate(path === '/explore-jobs' ? '/explore-jobs?from=dashboard' : path);
    return <button key={label} type="button" onClick={action} aria-current={active ? 'page' : undefined} className={`relative flex min-h-12 items-center gap-3.5 rounded-xl border-l-4 px-4 py-3 text-left text-[15px] font-semibold tracking-normal transition-colors sm:text-base ${mobile ? 'shrink-0 whitespace-nowrap' : 'w-full'} ${active ? 'border-l-sky-500 bg-sky-50 font-bold text-sky-600' : 'border-l-transparent bg-slate-50/70 text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'}`}><Icon className={`h-5 w-5 shrink-0 ${active ? 'text-sky-600' : 'text-slate-500'}`} strokeWidth={1.8} /><span className="whitespace-nowrap">{label}</span></button>;
  });

  return (
    <div className="information-page min-h-screen min-w-0 overflow-x-hidden bg-[#f8fafc] lg:flex">
      <aside className={`fixed left-0 top-0 z-20 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200/90 bg-white transition-transform duration-300 lg:flex ${isSidebarHidden ? '-translate-x-full' : 'translate-x-0'}`}>
        <div className="flex min-h-0 flex-1 flex-col p-5">
          <div className="mb-8 flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-2 pb-6 pt-2">
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-sky-200 bg-white shadow-sm ring-2 ring-sky-100">
                <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-black text-slate-900">Job Seeker Workspace</p>
                <p className="mt-0.5 text-[10px] font-bold tracking-[0.18em] text-slate-400">AI Platform</p>
              </div>
            </div>
            <button type="button" onClick={() => setIsSidebarHidden(true)} aria-label="Hide seeker sidebar" title="Hide sidebar" className="h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/30 lg:flex">
              <Menu className="mx-auto h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <nav className="seeker-sidebar-scroll min-h-0 flex-1 space-y-1 overflow-y-scroll" aria-label="Seeker navigation">
            {renderNavigation()}
          </nav>
        </div>
        <div className="shrink-0 border-t border-slate-100 p-5 pt-3">
          <button type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold text-rose-600 transition hover:bg-rose-50 hover:text-rose-700">
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Logout</span>
          </button>
        </div>
      </aside>
      <div ref={contentPaneRef} className={`min-w-0 flex-1 overflow-x-hidden transition-[margin] duration-300 lg:h-screen lg:overflow-y-auto lg:scroll-smooth ${isSidebarHidden ? 'lg:ml-0' : 'lg:ml-64'}`}>
        {isSidebarHidden && <div className="fixed left-4 top-2 z-40 hidden h-10 items-center gap-2 lg:flex">
          <button type="button" onClick={() => setIsSidebarHidden(false)} aria-label="Show seeker sidebar" title="Show sidebar" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/30">
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="flex min-w-0 items-center gap-1.5">
            <img src={logoImage} alt="" className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover" />
            <span className="max-w-40 truncate text-sm font-semibold text-slate-800">Job Seeker Workspace</span>
          </div>
        </div>}
        <nav className="seeker-mobile-nav flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden" aria-label="Seeker mobile navigation">
          {renderNavigation(true)}
        </nav>
        <div key={location.pathname} className="dashboard-page-enter">
          {children}
        </div>
      </div>
      {logoutOpen && <LogoutFlowModals user={logoutSession?.user} token={logoutSession?.token} logout={logout} setSession={setSession} navigate={navigate} onClose={() => setLogoutOpen(false)} />}
    </div>
  );
}

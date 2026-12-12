import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Search, Bookmark, ClipboardList, MessageSquare, Bell, Settings, LogOut } from 'lucide-react';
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
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutSession, setLogoutSession] = useState(null);

  const handleLogout = () => {
    setLogoutSession({ token, user });
    setLogoutOpen(true);
  };

  const renderNavigation = (mobile = false) => navItems.map(([label, path, Icon]) => {
    const active = path && (location.pathname === path || (path === '/dashboard' && ['/seeker-dashboard', '/seekerDashboard'].includes(location.pathname)));
    const action = () => navigate(path === '/explore-jobs' ? '/explore-jobs?from=dashboard' : path);
    return <button key={label} type="button" onClick={action} aria-current={active ? 'page' : undefined} className={`relative flex min-h-10 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold transition-all ${mobile ? 'shrink-0 whitespace-nowrap' : 'w-full'} ${active ? 'border border-sky-100 bg-sky-50 text-sky-700 shadow-xs' : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'}`}><Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} /><span className="whitespace-nowrap">{label}</span></button>;
  });

  return (
    <div className="information-page min-h-screen min-w-0 overflow-x-hidden bg-[#f8fafc] lg:flex">
      <aside className="fixed left-0 top-0 z-20 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200/90 bg-white lg:flex">
        <div className="flex min-h-0 flex-1 flex-col p-5">
          <div className="mb-8 flex shrink-0 items-center gap-3 border-b border-slate-100 px-2 pb-6 pt-2">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-sky-200 bg-white shadow-sm ring-2 ring-sky-100">
              <img src={logoImage} alt="AI Job Matching" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-black text-slate-900">Job Seeker Workspace</p>
              <p className="mt-0.5 text-[10px] font-bold tracking-[0.18em] text-slate-400">AI Platform</p>
            </div>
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
      <div className="min-w-0 flex-1 lg:ml-64 lg:h-screen lg:overflow-y-auto lg:scroll-smooth">
        <nav className="seeker-mobile-nav flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden" aria-label="Seeker mobile navigation">
          {renderNavigation(true)}
        </nav>
        {children}
      </div>
      {logoutOpen && <LogoutFlowModals user={logoutSession?.user} token={logoutSession?.token} logout={logout} setSession={setSession} navigate={navigate} onClose={() => setLogoutOpen(false)} />}
    </div>
  );
}

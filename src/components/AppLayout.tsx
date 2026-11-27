import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Briefcase,
  Bookmark,
  Kanban,
  FileText,
  Building2,
  Bell,
  Settings,
  Menu,
  X,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api/client';

export interface AppLayoutProps {
  currentPath: string;
  navigate: (path: string) => void;
  title: string;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/jobs', label: 'Jobs', icon: Briefcase },
  { path: '/saved', label: 'Saved', icon: Bookmark },
  { path: '/tracker', label: 'Tracker', icon: Kanban },
  { path: '/resumes', label: 'Resumes', icon: FileText },
  { path: '/sources', label: 'Sources', icon: Building2 },
  { path: '/alerts', label: 'Alerts', icon: Bell },
  { path: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout({ currentPath, navigate, title, children }: AppLayoutProps) {
  const { user, logout, toasts, dismissToast } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: notifications = [] } = useQuery<any[]>({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });

  const markReadMut = useMutation({
    mutationFn: (id?: string) =>
      apiFetch('/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { id } : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      <div className="flex flex-1 min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-white border-r border-slate-200">
          <div className="h-16 px-5 flex items-center border-b border-slate-200">
            <button
              type="button"
              onClick={() => handleNav('/dashboard')}
              className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-md px-1 py-1"
            >
              <span className="w-7 h-7 rounded-md bg-slate-900 text-sky-400 flex items-center justify-center font-display font-bold text-sm shrink-0">
                JP
              </span>
              <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
                JobPilot
              </span>
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                currentPath === item.path ||
                (item.path === '/jobs' && (currentPath.startsWith('/jobs') || currentPath.startsWith('/optimizations')));
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNav(item.path)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.path === '/alerts' && unreadCount > 0 && (
                    <span className="ml-auto text-xs font-mono-tabular px-1.5 py-0.5 rounded bg-sky-600 text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200">
            <div className="text-xs font-medium text-slate-900 truncate">{user?.name}</div>
            <div className="text-xs text-slate-500 truncate mb-3">{user?.email}</div>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Header */}
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleNav('/dashboard')}
                className="lg:hidden font-display font-bold text-base text-slate-900 whitespace-nowrap shrink-0"
              >
                JobPilot
              </button>
              <span className="hidden lg:inline text-sm font-semibold text-slate-900 truncate">{title}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBellOpen((o) => !o)}
                  aria-label="Notifications"
                  className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-600 text-white text-[10px] font-mono-tabular flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">Notifications</span>
                      <div className="flex items-center gap-3">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => markReadMut.mutate(undefined)}
                            className="text-xs font-medium text-sky-700 hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setBellOpen(false);
                            handleNav('/alerts');
                          }}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          View all
                        </button>
                      </div>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">No notifications yet.</div>
                      ) : (
                        notifications.slice(0, 6).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              if (!n.read_at) markReadMut.mutate(n.id);
                              setBellOpen(false);
                              if (n.ref_type === 'job' && n.ref_id) handleNav(`/jobs/${n.ref_id}`);
                              else if (n.ref_type === 'application') handleNav('/tracker');
                              else if (n.ref_type === 'source') handleNav('/settings');
                              else handleNav('/alerts');
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                              !n.read_at ? 'bg-sky-50/50' : ''
                            }`}
                          >
                            <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                            <div className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleNav('/jobs')}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Browse Jobs
              </button>
            </div>
          </header>

          {/* Page Content */}
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 min-w-0">
            {children}
          </main>

          {/* Clean Footer */}
          <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 py-4 text-xs text-slate-500">
            <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>&copy; {new Date().getFullYear()} JobPilot. Personal Job Aggregator &amp; AI Resume Optimizer.</div>
              <div className="flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => handleNav('/sources')} className="hover:text-slate-900">
                  Sources &amp; Connectors
                </button>
                <button type="button" onClick={() => handleNav('/settings')} className="hover:text-slate-900">
                  Privacy &amp; Data Export
                </button>
                <a href="mailto:support@jobpilot.local" className="hover:text-slate-900">
                  support@jobpilot.local
                </a>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-xl z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display font-bold text-lg text-slate-900">JobPilot</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleNav(item.path)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <div className="text-xs font-medium text-slate-900 truncate">{user?.name}</div>
              <div className="text-xs text-slate-500 truncate mb-3">{user?.email}</div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void logout();
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-lg border shadow-md bg-white text-sm ${
              t.type === 'error'
                ? 'border-red-200 text-red-900'
                : t.type === 'success'
                ? 'border-emerald-200 text-emerald-900'
                : 'border-slate-200 text-slate-900'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            ) : t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 text-xs leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss message"
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

import { useMemo, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  Search,
  Server,
  Settings,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAlertsQuery, useMachinesQuery, useReadyQuery } from '@/hooks/useSunoGuardData';
import { cn } from '@/lib/utils';
import { MOCKS_ENABLED_BY_ENV, useAppStore } from '@/stores/useAppStore';

const PRIMARY_NAV = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/machines', label: 'Machines', icon: Server },
  { to: '/analysis', label: 'Sound Analysis', icon: Mic },
  { to: '/insights', label: 'AI Insights', icon: Sparkles },
  { to: '/reports', label: 'Health Reports', icon: FileText },
  { to: '/history', label: 'Monitoring History', icon: History },
  { to: '/alerts', label: 'Alerts', icon: AlertTriangle },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const SECONDARY_NAV = [
  { to: '/analytics', label: 'Analytics', icon: Activity },
  { to: '/models', label: 'Model Registry', icon: Cpu },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/machines': 'Machines Management',
  '/monitoring': 'Live Monitoring',
  '/analysis': 'Sound Analysis',
  '/recordings': 'Audio Recordings',
  '/history': 'Monitoring History',
  '/reports': 'Health Reports',
  '/insights': 'AI Insights',
  '/analytics': 'Machine Analytics',
  '/alerts': 'Alerts & Notifications',
  '/models': 'Model Information',
  '/settings': 'Settings & Profile',
};

function getPageTitle(pathname: string): string {
  if (pathname.startsWith('/machines/')) return 'Machine Details';
  if (pathname.startsWith('/reports/')) return 'AI Analysis Results';
  return ROUTE_TITLES[pathname] || 'SunoGuard AI';
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    operatorName,
    operatorRole,
    operatorEmail,
    demoMode,
    sessionExpired,
    setDemoMode,
    logoutSession,
  } = useAppStore();
  const activeDemo = MOCKS_ENABLED_BY_ENV && demoMode;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const readyQ = useReadyQuery();
  const alertsQ = useAlertsQuery(false);
  const machinesQ = useMachinesQuery();

  const unackedAlerts = alertsQ.data?.length ?? 0;
  const pageTitle = getPageTitle(pathname);

  const breadcrumbs = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    return ['SunoGuard AI', ...parts.map((p) => (p.length > 14 ? `${p.slice(0, 8)}...` : p))];
  }, [pathname]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !machinesQ.data) return [];
    return machinesQ.data
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.machine_type.toLowerCase().includes(q) ||
          m.machine_model_id.toLowerCase().includes(q) ||
          (m.location ?? '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, machinesQ.data]);

  const connectionBadge = useMemo(() => {
    if (activeDemo) {
      return {
        label: 'Demo Mode',
        cls: 'text-status-warning border-status-warning/40 bg-status-warning/10',
      };
    }
    if (readyQ.data?.status === 'ready') {
      return {
        label: 'Monitoring Active',
        cls: 'text-status-healthy border-status-healthy/40 bg-status-healthy/10',
      };
    }
    if (readyQ.isLoading) {
      return {
        label: 'Connecting...',
        cls: 'text-status-processing border-status-processing/40 bg-status-processing/10',
      };
    }
    return {
      label: 'Backend Offline',
      cls: 'text-status-critical border-status-critical/40 bg-status-critical/10',
    };
  }, [activeDemo, readyQ.data, readyQ.isLoading]);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-bg-sidebar">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-border-subtle px-4">
        <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan">
            <AudioLines className="h-5 w-5" />
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-text-primary">
                SunoGuard AI
              </div>
              <div className="truncate text-[10px] text-text-muted">
                Listen. Detect Early.
              </div>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="hidden rounded p-1 text-text-muted hover:bg-bg-elevated hover:text-text-primary lg:inline-flex"
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-text-muted hover:bg-bg-elevated lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Primary Sidebar">
        <div className="space-y-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px] font-medium transition-colors',
                    isActive
                      ? 'border-accent-cyan/35 bg-accent-cyan/12 text-accent-cyan'
                      : 'border-transparent text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                  )
                }
                title={sidebarCollapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {!sidebarCollapsed && item.to === '/alerts' && unackedAlerts > 0 && (
                  <span className="ml-auto rounded-full bg-status-critical/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-status-critical tabular-nums">
                    {unackedAlerts}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>

        <div className="border-t border-border-subtle pt-3 space-y-1">
          {!sidebarCollapsed && (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              Telemetry & Models
            </div>
          )}
          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive
                      ? 'border-accent-cyan/35 bg-accent-cyan/12 text-accent-cyan'
                      : 'border-transparent text-text-muted hover:bg-bg-elevated hover:text-text-primary'
                  )
                }
                title={sidebarCollapsed ? item.label : undefined}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Bottom User Profile & Role */}
      <div className="border-t border-border-subtle p-3 text-xs">
        {!sidebarCollapsed ? (
          <div className="space-y-2 rounded-md border border-border-subtle bg-bg-secondary p-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-blue/15 text-accent-blue">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-text-primary">{operatorName}</div>
                <div className="truncate text-[11px] text-text-muted">{operatorRole}</div>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border-subtle pt-2 text-[11px]">
              <Link to="/settings" className="text-text-secondary hover:text-accent-cyan">
                Account Settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  logoutSession();
                  navigate('/login');
                }}
                className="inline-flex items-center gap-1 text-text-muted hover:text-status-critical"
              >
                <LogOut className="h-3 w-3" /> Sign Out
              </button>
            </div>
          </div>
        ) : (
          <Link to="/settings" className="flex justify-center" title={operatorName}>
            <User className="h-4 w-4 text-text-secondary" />
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen bg-bg-main text-text-primary">
        <aside
          className={cn(
            'hidden shrink-0 border-r border-border-subtle transition-all duration-200 lg:block no-print',
            sidebarCollapsed ? 'w-16' : 'w-64'
          )}
        >
          <div className="sticky top-0 h-screen">{sidebarContent}</div>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden no-print">
            <div className="w-64 border-r border-border-subtle bg-bg-sidebar">{sidebarContent}</div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border-subtle bg-bg-sidebar/95 px-4 backdrop-blur-xs sm:px-6 no-print">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-md border border-border-subtle p-1.5 text-text-secondary hover:bg-bg-elevated lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  {breadcrumbs.map((b, idx) => (
                    <span key={`${b}-${idx}`} className="flex items-center gap-1.5 capitalize">
                      {idx > 0 && <span>/</span>}
                      <span>{b}</span>
                    </span>
                  ))}
                </div>
                <div className="truncate text-sm font-semibold text-text-primary">{pageTitle}</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Global Search */}
              <div className="relative hidden md:block">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search machines..."
                  aria-label="Global machine search"
                  className="h-8 w-52 rounded-md border border-border-subtle bg-bg-secondary pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
                />
                {searchFocused && searchMatches.length > 0 && (
                  <div className="absolute right-0 mt-1 w-72 rounded-md border border-border-subtle bg-bg-elevated p-1 shadow-xl">
                    {searchMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          navigate(`/machines/${m.id}`);
                        }}
                        className="flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs hover:bg-bg-secondary"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-text-primary">{m.name}</div>
                          <div className="font-mono text-[11px] text-text-muted">
                            {m.machine_type}/{m.machine_model_id} · {m.location || 'Unassigned'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to="/settings"
                className={cn(
                  'hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium',
                  connectionBadge.cls
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {connectionBadge.label}
              </Link>

              <Link
                to="/alerts"
                aria-label="Maintenance Alerts"
                className="relative rounded-md border border-border-subtle bg-bg-secondary p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
              >
                <Bell className="h-4 w-4" />
                {unackedAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-critical px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {unackedAlerts}
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                className="rounded-md border border-border-subtle bg-bg-secondary p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {/* Profile Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  onBlur={() => setTimeout(() => setProfileMenuOpen(false), 180)}
                  className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-bg-secondary px-2.5 py-1 text-xs text-text-secondary hover:bg-bg-elevated"
                >
                  <User className="h-3.5 w-3.5 text-accent-cyan" />
                  <span className="hidden sm:inline">{operatorName}</span>
                  <ChevronDown className="h-3 w-3" />
                </button>
                {profileMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 rounded-md border border-border-subtle bg-bg-elevated p-1.5 text-xs shadow-xl">
                    <div className="border-b border-border-subtle px-2.5 py-2">
                      <div className="font-semibold text-text-primary">{operatorName}</div>
                      <div className="truncate text-[11px] text-text-muted">{operatorEmail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/settings')}
                      className="mt-1 flex w-full rounded px-2.5 py-1.5 text-left text-text-secondary hover:bg-bg-secondary"
                    >
                      Profile & Preferences
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/models')}
                      className="flex w-full rounded px-2.5 py-1.5 text-left text-text-secondary hover:bg-bg-secondary"
                    >
                      Loaded AI Models
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        logoutSession();
                        navigate('/login');
                      }}
                      className="flex w-full rounded px-2.5 py-1.5 text-left text-status-critical hover:bg-bg-secondary"
                    >
                      Sign Out / Login Screen
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {sessionExpired && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-status-critical/40 bg-status-critical/10 px-6 py-2 text-xs text-status-critical no-print">
              <span>
                <strong>HTTP 401 Authentication Required:</strong> The API proxy rejected or missed credentials. Check server proxy <code className="font-mono">X-API-Key</code> or re-authenticate.
              </span>
              <button
                type="button"
                onClick={() => {
                  logoutSession();
                  navigate('/login');
                }}
                className="rounded border border-status-critical/40 px-2.5 py-0.5 text-[11px] font-semibold hover:bg-status-critical/20"
              >
                Open Sign-In
              </button>
            </div>
          )}

          {activeDemo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-status-warning/30 bg-status-warning/10 px-6 py-2 text-xs text-status-warning no-print">
              <span>
                <strong>DEMONSTRATION DATA ACTIVE:</strong> Viewing synthetic demo fixtures cleanly separated from live FastAPI backend.
              </span>
              <button
                type="button"
                onClick={() => setDemoMode(false)}
                className="rounded border border-status-warning/40 px-2 py-0.5 text-[11px] font-semibold hover:bg-status-warning/20"
              >
                Disable Demo Mode
              </button>
            </div>
          )}

          <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

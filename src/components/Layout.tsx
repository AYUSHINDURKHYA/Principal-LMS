import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  BookOpenCheck,
  Box,
  Building2,
  CheckCheck,
  FlaskConical,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  MoreHorizontal,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from './Toast';
import { GlobalSearchModal } from './GlobalSearchModal';
import { markNotificationRead } from '../services/firestoreService';
import type { UserRole } from '../types/models';
import { formatTimestamp, roleLabel } from '../utils/formatters';
import { EASE_SETTLE, SPRING_SNAPPY } from './ui/VisualKit';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    to: '/staff',
    label: 'Staff & Teachers',
    icon: Users,
    roles: ['school_admin', 'principal', 'teacher'],
  },
  {
    to: '/students',
    label: 'Students & Academics',
    icon: GraduationCap,
    roles: ['school_admin', 'principal', 'teacher'],
  },
  {
    to: '/complaints',
    label: 'Parent Complaints',
    icon: MessageSquareWarning,
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    to: '/fees',
    label: 'Fees & Finance',
    icon: IndianRupee,
    roles: ['school_admin', 'principal', 'accounts_staff'],
  },
  {
    to: '/campus-3d',
    label: '3D Campus',
    icon: Box,
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    to: '/settings',
    label: 'School Settings',
    icon: Settings,
    roles: ['school_admin', 'principal'],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Principal Dashboard',
  '/staff': 'Staff & Teacher Management',
  '/students': 'Student Performance & Attendance',
  '/complaints': 'Parent Complaint & Query Management',
  '/fees': 'Fee & Financial Overview',
  '/campus-3d': '3D Campus',
  '/settings': 'School Administration & Settings',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appUser, activeSchool, isDemoMode, logout, switchWorkspace } = useAuth();
  const { data, loading, error, refreshData, unreadNotificationsCount } = useSchoolData();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!appUser) return null;

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(appUser.role));
  const currentTitle = ROUTE_TITLES[location.pathname] || 'Overview';
  const canSwitchWorkspace = appUser.role === 'school_admin' || appUser.role === 'principal';

  const roleNotifications = [...data.notifications]
    .filter((n) => n.targetRoles.includes(appUser.role))
    .sort((a, b) => {
      const aMs = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const bMs = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return bMs - aMs;
    })
    .slice(0, 25);

  const handleWorkspaceToggle = async (target: 'operational' | 'demo') => {
    if ((target === 'demo' && isDemoMode) || (target === 'operational' && !isDemoMode)) return;
    setSwitchingMode(true);
    try {
      await switchWorkspace(target);
      showToast(
        target === 'demo'
          ? 'Switched to isolated Demo School workspace.'
          : 'Switched back to Operational School workspace.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to switch workspace.', 'error');
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleOpenNotification = async (id: string, isRead: boolean, linkPath?: string) => {
    if (!isRead) {
      try {
        await markNotificationRead(id);
        await refreshData();
      } catch {
        // non-blocking
      }
    }
    setNotifOpen(false);
    if (linkPath) navigate(linkPath);
  };

  const handleMarkAllRead = async () => {
    const unread = roleNotifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    setMarkingAllRead(true);
    try {
      await Promise.all(unread.map((n) => markNotificationRead(n.id)));
      await refreshData();
      showToast('All notifications marked as read.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update notifications.', 'error');
    } finally {
      setMarkingAllRead(false);
    }
  };

  const initials = appUser.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (layoutPrefix: string) => (
    <div className="flex flex-col h-full bg-[#0B1220] text-slate-200 border-r border-white/10">
      {/* Brand Lockup */}
      <div className="px-5 py-5 border-b border-white/10">
        <Link
          to="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 text-white group"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center shrink-0 shadow-lg shadow-teal-950/50 transition-transform duration-200 group-hover:scale-105">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight leading-tight text-white truncate">
              Principal&apos;s ERP
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              {activeSchool?.name || 'School Management'}
            </div>
          </div>
        </Link>
      </div>

      {/* Workspace Mode Switcher for Admin & Principal */}
      {canSwitchWorkspace && (
        <div className="px-4 pt-4 pb-2">
          <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 border border-white/10 rounded-xl backdrop-blur-sm">
            <button
              type="button"
              disabled={switchingMode}
              onClick={() => void handleWorkspaceToggle('operational')}
              className={`relative px-2 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                !isDemoMode ? 'text-slate-900' : 'text-slate-400 hover:text-white'
              }`}
            >
              {!isDemoMode && (
                <motion.span
                  layoutId={`${layoutPrefix}-workspace-pill`}
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm"
                />
              )}
              <span className="relative z-10">Live School</span>
            </button>
            <button
              type="button"
              disabled={switchingMode}
              onClick={() => void handleWorkspaceToggle('demo')}
              className={`relative px-2 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                isDemoMode ? 'text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {isDemoMode && (
                <motion.span
                  layoutId={`${layoutPrefix}-workspace-pill`}
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-teal-600 shadow-sm"
                />
              )}
              <span className="relative z-10">Demo School</span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation Links with smooth animated active indicator */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto clean-scroll" aria-label="Main Navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                isActive ? 'text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId={`${layoutPrefix}-nav-active`}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-teal-600/90 to-teal-700/80 shadow-md shadow-teal-950/40"
                />
              )}
              <Icon
                className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                  isActive ? 'text-white' : 'text-slate-400'
                }`}
              />
              <span className="relative z-10 truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Authenticated User Footer */}
      <div className="p-4 border-t border-white/10 bg-white/[0.025]">
        <div className="flex items-center gap-3">
          {appUser.photoURL && !avatarFailed ? (
            <img
              src={appUser.photoURL}
              alt={appUser.displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-teal-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">{appUser.displayName}</div>
            <div className="text-[11px] text-slate-400 truncate">{appUser.email}</div>
            <div className="text-[11px] font-medium text-teal-400 truncate mt-0.5">
              {roleLabel(appUser.role)}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 hover:bg-white/10 hover:text-white rounded-xl transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Fixed Deep Navy Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {renderSidebarContent('desktop')}
      </aside>

      {/* Mobile Drawer with AnimatePresence */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.26, ease: EASE_SETTLE }}
              className="relative w-72 max-w-[85vw] h-full z-50"
            >
              {renderSidebarContent('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Frosted Glass Top Header */}
        <header className="sticky top-0 z-20 bg-white/80 backdrop-blur-xl border-b border-white/70 shadow-[0_1px_16px_-8px_rgba(15,23,42,0.16)] px-3.5 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-2 sm:gap-4 safe-pt">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex items-center justify-center min-w-[40px] min-h-[40px] -ml-1.5 text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100/80 transition-colors cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-500">
                <span className="truncate">{activeSchool?.name || 'School Workspace'}</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <span className="hidden sm:inline tabular-nums shrink-0">
                  {activeSchool?.academicSession || '2026-27'}
                </span>
              </div>
              <h1 className="text-[15px] sm:text-lg font-bold text-slate-900 truncate leading-tight">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center justify-center sm:gap-2.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-3.5 sm:py-2 text-xs font-medium text-slate-600 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-teal-600/40 hover:text-slate-900 rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
              title="Quick Search (Cmd+K / Ctrl+K)"
              aria-label="Quick Search"
            >
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-500" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-slate-100/80 border border-slate-200/80 rounded-md text-slate-400">
                ⌘K
              </kbd>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => void refreshData()}
              disabled={loading}
              className="inline-flex items-center justify-center sm:gap-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-slate-300 rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
              title="Refresh data from Firestore"
              aria-label="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin text-teal-700' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setNotifOpen((v) => !v)}
              className="relative inline-flex items-center justify-center min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 text-slate-700 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-slate-300 rounded-xl transition-all cursor-pointer shadow-xs"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={SPRING_SNAPPY}
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm"
                >
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </motion.span>
              )}
            </motion.button>
          </div>
        </header>

        {/* Demo Mode Banner */}
        <AnimatePresence>
          {isDemoMode && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={SPRING_SNAPPY}
              className="bg-gradient-to-r from-[#0F766E] to-[#0B5B55] text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <FlaskConical className="w-3.5 h-3.5 text-teal-200 shrink-0" />
                <span>
                  <strong>Demo Mode</strong> — Isolated sample data.
                </span>
              </div>
              <button
                type="button"
                disabled={switchingMode}
                onClick={() => void handleWorkspaceToggle('operational')}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/15 hover:bg-white/25 text-white rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                Live School
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Data Load Error Banner */}
        {error && (
          <div
            role="alert"
            className="bg-red-50 border-b border-red-200 text-red-900 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span className="truncate">
                <strong>Unable to sync school records:</strong> {error}
              </span>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshData()}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-700 hover:bg-red-800 text-white rounded-lg font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Retry Sync
            </button>
          </div>
        )}

        {/* Animated Page Viewport */}
        <main className="flex-1 p-3.5 pb-20 sm:p-6 sm:pb-24 lg:p-7 lg:pb-7 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: EASE_SETTLE }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 backdrop-blur-2xl border-t border-slate-200/80 shadow-[0_-8px_28px_-12px_rgba(15,23,42,0.18)] safe-pb"
      >
        <div className="flex items-stretch justify-around px-1.5 py-1 gap-0.5">
          {visibleNav.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            const shortLabel =
              item.to === '/dashboard'
                ? 'Home'
                : item.to === '/staff'
                ? 'Staff'
                : item.to === '/students'
                ? 'Students'
                : item.to === '/complaints'
                ? 'Queries'
                : item.to === '/fees'
                ? 'Fees'
                : item.to === '/campus-3d'
                ? 'Campus'
                : 'Settings';
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[44px] py-1 px-1 rounded-xl text-[10px] font-semibold transition-colors ${
                  isActive ? 'text-teal-800' : 'text-slate-500 active:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-bottom-nav-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-teal-50/90 border border-teal-200/70"
                  />
                )}
                <Icon
                  className={`relative z-10 w-[18px] h-[18px] ${
                    isActive ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span className="relative z-10 leading-none truncate max-w-full">
                  {shortLabel}
                </span>
              </NavLink>
            );
          })}
          {visibleNav.length > 4 && (() => {
            const inMore = visibleNav.slice(4).some(
              (item) =>
                location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
            );
            return (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open more navigation options"
                className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[44px] py-1 px-1 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
                  inMore ? 'text-teal-800' : 'text-slate-500 active:text-slate-900'
                }`}
              >
                {inMore && (
                  <motion.span
                    layoutId="mobile-bottom-nav-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-teal-50/90 border border-teal-200/70"
                  />
                )}
                <MoreHorizontal
                  className={`relative z-10 w-[18px] h-[18px] ${
                    inMore ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span className="relative z-10 leading-none truncate max-w-full">More</span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Animated Notifications Slide-Over Drawer */}
      <AnimatePresence>
        {notifOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
              onClick={() => setNotifOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={SPRING_SNAPPY}
              className="relative z-10 w-full max-w-md bg-white/92 backdrop-blur-2xl h-[100dvh] shadow-2xl border-l border-white/75 flex flex-col"
            >
              <div className="h-0.5 w-full mesh-hairline shrink-0" aria-hidden="true" />
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/70 bg-white/60 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Notifications</h2>
                  <p className="text-xs text-slate-500">
                    {unreadNotificationsCount} unread alert{unreadNotificationsCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadNotificationsCount > 0 && (
                    <button
                      type="button"
                      disabled={markingAllRead}
                      onClick={() => void handleMarkAllRead()}
                      className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap min-h-[36px] sm:min-h-0"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      {markingAllRead ? 'Updating...' : 'Mark all read'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    aria-label="Close notifications"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 clean-scroll safe-pb">
                {roleNotifications.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No notifications for your role yet.
                  </div>
                ) : (
                  roleNotifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => void handleOpenNotification(n.id, n.isRead, n.linkPath)}
                      className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors cursor-pointer ${
                        !n.isRead ? 'bg-teal-50/45' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                        <span
                          className={`font-semibold ${
                            n.severity === 'critical'
                              ? 'text-red-700'
                              : n.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-teal-700'
                          }`}
                        >
                          {n.severity.charAt(0).toUpperCase() + n.severity.slice(1)} · {n.category}
                        </span>
                        <span className="tabular-nums">{formatTimestamp(n.createdAt)}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                      <div className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Global Quick Search Modal (Cmd+K / Ctrl+K) */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Box,
  CheckCheck,
  ClipboardCheck,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from './Toast';
import { GlobalSearchModal } from './GlobalSearchModal';
import { MobileApprovalsSheet } from './MobileApprovalsSheet';
import { SchoolChatbot } from './SchoolChatbot';
import { replayBrandIntro } from './BrandIntroSplash';
import { clearReadNotifications, markNotificationRead } from '../services/firestoreService';
import type { UserRole } from '../types/models';
import { formatTimestamp, roleLabel } from '../utils/formatters';
import { EASE_SETTLE, SPRING_SNAPPY } from './ui/VisualKit';
import { BRAND_LOGO_URL, BRAND_NAME, BRAND_TAGLINE } from '../constants/branding';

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

const MOBILE_ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/staff': 'Staff',
  '/students': 'Students',
  '/complaints': 'Queries',
  '/fees': 'Fees',
  '/campus-3d': '3D Campus',
  '/settings': 'Settings',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appUser, activeSchool, operationalSchool, isDemoMode, switchWorkspace, logout } = useAuth();
  const {
    data,
    loading,
    error,
    isOffline,
    refreshData,
    unreadNotificationsCount,
    pendingApprovalsCount,
    browserAlertsEnabled,
    toggleBrowserAlerts,
  } = useSchoolData();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('psms_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<
    'all' | 'unread' | 'critical' | 'leave' | 'complaint' | 'fee' | 'attendance'
  >('all');
  const [clearingRead, setClearingRead] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('psms_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          toggleSidebarCollapsed();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!appUser) return null;

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(appUser.role));
  const currentTitle = ROUTE_TITLES[location.pathname] || 'Overview';

  const canApprove = appUser.role === 'school_admin' || appUser.role === 'principal';

  const roleNotifications = [...data.notifications]
    .filter((n) => n.targetRoles.includes(appUser.role))
    .sort((a, b) => {
      const aMs = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const bMs = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return bMs - aMs;
    })
    .slice(0, 50);

  const filteredNotifications = roleNotifications.filter((n) => {
    if (notifFilter === 'unread') return !n.isRead;
    if (notifFilter === 'critical') return n.severity === 'critical';
    if (notifFilter === 'all') return true;
    return n.category === notifFilter;
  });

  const readNotificationsCount = roleNotifications.filter((n) => n.isRead).length;

  const handleOpenNotification = async (id: string, isRead: boolean, linkPath?: string) => {
    if (!isRead) {
      try {
        await markNotificationRead(id);
      } catch {
        // non-blocking
      }
    }
    setNotifOpen(false);
    if (linkPath) navigate(linkPath);
  };

  const handleMarkSingleRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await markNotificationRead(id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to mark as read.', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    const unread = roleNotifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    setMarkingAllRead(true);
    try {
      await Promise.all(unread.map((n) => markNotificationRead(n.id)));
      showToast('All notifications marked as read.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update notifications.', 'error');
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleClearRead = async () => {
    const readIds = roleNotifications.filter((n) => n.isRead).map((n) => n.id);
    if (readIds.length === 0 || !canApprove) return;
    setClearingRead(true);
    try {
      await clearReadNotifications(readIds);
      showToast('Cleared read notifications.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clear notifications.', 'error');
    } finally {
      setClearingRead(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    const res = await toggleBrowserAlerts();
    showToast(res.message, res.ok ? 'success' : 'error');
  };

  const initials = appUser.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (layoutPrefix: string, collapsed = false) => (
    <div className="relative flex flex-col h-full bg-[#0B1220] text-slate-200 border-r border-white/10">
      {/* Brand Lockup */}
      <div
        className={`py-5 border-b border-white/10 flex items-center ${
          collapsed ? 'px-3 justify-center' : 'px-4 justify-between gap-2'
        }`}
      >
        <Link
          to="/dashboard"
          onClick={() => setMobileOpen(false)}
          title={collapsed ? `${BRAND_NAME} — ${BRAND_TAGLINE}` : undefined}
          className={`flex items-center text-white group min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}
        >
          <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-lg shadow-black/25 transition-transform duration-200 group-hover:scale-105 overflow-hidden">
            <img
              src={BRAND_LOGO_URL}
              alt={`${BRAND_NAME} logo`}
              className="w-full h-full object-contain"
            />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold tracking-[0.06em] leading-tight text-white truncate font-display">
                {BRAND_NAME}
              </div>
              <div className="text-[9px] font-semibold tracking-[0.08em] text-teal-300 leading-tight mt-0.5 truncate">
                {BRAND_TAGLINE}
              </div>
              {activeSchool?.name && (
                <div className="text-[10px] text-slate-400 truncate leading-snug mt-0.5">
                  {activeSchool.name}
                </div>
              )}
            </div>
          )}
        </Link>

        {/* Close drawer button on mobile */}
        {layoutPrefix === 'mobile' && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Links with smooth animated active indicator */}
      <nav
        className={`flex-1 py-4 space-y-1 ${
          collapsed ? 'px-2.5 overflow-visible' : 'px-3 overflow-y-auto clean-scroll'
        }`}
        aria-label="Main Navigation"
      >
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={`group relative flex items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                collapsed ? 'justify-center h-11 w-full px-0' : 'gap-3 px-3.5 py-2.5'
              } ${isActive ? 'text-white' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'}`}
            >
              {isActive && (
                <motion.div
                  layoutId={`${layoutPrefix}-nav-active`}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-teal-600/90 to-teal-700/80 shadow-md shadow-teal-950/40"
                />
              )}
              <Icon
                className={`relative z-10 w-[18px] h-[18px] shrink-0 transition-colors ${
                  isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'
                }`}
              />
              {!collapsed ? (
                <span className="relative z-10 truncate">{item.label}</span>
              ) : (
                <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs font-medium text-white whitespace-nowrap shadow-xl opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all z-50">
                  {item.label}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Authenticated User Footer */}
      <div className={`border-t border-white/10 bg-white/[0.025] ${collapsed ? 'p-3' : 'p-4'}`}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2.5">
            <div
              className="group relative flex items-center justify-center"
              title={`${appUser.displayName} · ${roleLabel(appUser.role)}`}
            >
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
              <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-left whitespace-nowrap shadow-xl opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all z-50">
                <span className="block text-[11px] font-semibold text-white">{appUser.displayName}</span>
                <span className="block text-[10px] text-teal-400">{roleLabel(appUser.role)}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                replayBrandIntro();
              }}
              aria-label="Replay Intro"
              className="group relative w-10 h-9 flex items-center justify-center text-teal-300 bg-teal-500/10 border border-teal-400/20 hover:bg-teal-500/20 hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-[11px] font-medium text-white whitespace-nowrap shadow-xl opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all z-50">
                Replay Intro
              </span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign Out"
              className="group relative w-10 h-9 flex items-center justify-center text-slate-300 bg-white/5 border border-white/10 hover:bg-white/10 hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-[11px] font-medium text-white whitespace-nowrap shadow-xl opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all z-50">
                Sign Out
              </span>
            </button>
          </div>
        ) : (
          <>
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
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  replayBrandIntro();
                }}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-teal-200 bg-teal-500/10 border border-teal-400/20 hover:bg-teal-500/20 hover:text-white rounded-xl transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                <span>Intro</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-300 bg-white/5 border border-white/10 hover:bg-white/10 hover:text-white rounded-xl transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Collapsible Deep Navy Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent('desktop', sidebarCollapsed)}
        {/* Pro Floating Edge Collapse/Expand Handle */}
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
          title={sidebarCollapsed ? 'Open sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
          className="hidden lg:flex items-center justify-center w-6 h-6 rounded-full bg-white text-slate-600 hover:text-teal-700 border border-slate-200 shadow-sm hover:shadow-md hover:border-teal-300 transition-all cursor-pointer absolute top-6 -right-3 z-40"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-3.5 h-3.5" />
          ) : (
            <PanelLeftClose className="w-3.5 h-3.5" />
          )}
        </button>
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
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Contextual Frosted Glass Top Header */}
        <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-xl border-b border-white/70 shadow-[0_1px_16px_-8px_rgba(15,23,42,0.16)] px-3 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-2 sm:gap-4 safe-pt">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 -ml-1 text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100/80 transition-colors cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-500 min-w-0">
                <span className="truncate">{activeSchool?.name || 'School Workspace'}</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <span className="hidden sm:inline tabular-nums shrink-0">
                  {activeSchool?.academicSession || '2026-27'}
                </span>
              </div>
              <h1 className="text-[15px] sm:text-lg font-bold text-slate-900 truncate leading-tight">
                <span className="sm:hidden">
                  {MOBILE_ROUTE_TITLES[location.pathname] || currentTitle}
                </span>
                <span className="hidden sm:inline">{currentTitle}</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center justify-center sm:gap-2.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 text-xs font-medium text-slate-600 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-teal-600/40 hover:text-slate-900 rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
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
              className="inline-flex items-center justify-center sm:gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-slate-300 rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
              title="Refresh data from Firestore"
              aria-label="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin text-teal-700' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </motion.button>

            {canApprove && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setApprovalsOpen(true)}
                className="relative inline-flex items-center justify-center sm:gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-teal-600/40 rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
                title="Quick Approvals"
                aria-label={`Open approvals${pendingApprovalsCount > 0 ? ` (${pendingApprovalsCount} pending)` : ''}`}
              >
                <ClipboardCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-teal-700" />
                <span className="hidden md:inline">Approvals</span>
                {pendingApprovalsCount > 0 && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={SPRING_SNAPPY}
                    className="absolute -top-1 -right-1 sm:static sm:ml-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm"
                  >
                    {pendingApprovalsCount > 9 ? '9+' : pendingApprovalsCount}
                  </motion.span>
                )}
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setNotifOpen((v) => !v)}
              className="relative inline-flex items-center justify-center w-9 h-9 text-slate-700 bg-white/80 backdrop-blur-sm border border-slate-200/80 hover:bg-white hover:border-slate-300 rounded-xl transition-all cursor-pointer shadow-xs"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={SPRING_SNAPPY}
                  className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm"
                >
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </motion.span>
              )}
            </motion.button>
          </div>
        </header>

        {/* Demo Campus Indicator Banner (strictly shown only inside isolated demo workspace) */}
        {isDemoMode && (
          <div
            role="status"
            className="bg-teal-900 text-white px-3.5 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs border-b border-teal-800"
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <GraduationCap className="w-4 h-4 text-teal-300 shrink-0 mt-0.5 sm:mt-0" />
              <span className="leading-snug min-w-0">
                <strong>Demo Mode:</strong> {activeSchool?.name || 'St. Joseph Senior Secondary School'}
                <span className="hidden min-[440px]:inline"> — isolated sample data</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => void switchWorkspace('operational')}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-lg font-medium transition-colors max-w-full sm:max-w-[270px] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Exit Demo</span>
              <span className="hidden sm:inline truncate">
                Exit to {operationalSchool?.name || 'My School'}
              </span>
            </button>
          </div>
        )}

        {/* Offline Connectivity Notice */}
        {isOffline && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 sm:px-6 py-2 flex items-center gap-2 text-xs"
          >
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              You are offline. Changes and live alerts will automatically sync when your connection returns.
            </span>
          </div>
        )}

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
        <main className="flex-1 p-3.5 pb-28 sm:p-6 sm:pb-24 lg:p-7 lg:pb-7 max-w-[1440px] w-full mx-auto min-w-0">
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
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-2xl border-t border-slate-200/80 shadow-[0_-8px_28px_-12px_rgba(15,23,42,0.18)] pb-[max(0.45rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-stretch justify-around px-1.5 pt-1 gap-0.5">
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
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/70 bg-white/70 space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Notifications</h2>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {unreadNotificationsCount} unread alert{unreadNotificationsCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleBrowserAlerts()}
                      title={browserAlertsEnabled ? 'Disable device alerts' : 'Enable device alerts'}
                      aria-label={browserAlertsEnabled ? 'Disable device alerts' : 'Enable device alerts'}
                      className={`inline-flex items-center gap-1 px-2.5 py-2 sm:py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] sm:min-h-0 cursor-pointer ${
                        browserAlertsEnabled
                          ? 'text-teal-800 bg-teal-50 border border-teal-200'
                          : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {browserAlertsEnabled ? (
                        <BellRing className="w-3.5 h-3.5" />
                      ) : (
                        <BellOff className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {browserAlertsEnabled ? 'Alerts On' : 'Alerts Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                      aria-label="Close notifications"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Action-needed approvals banner inside Notifications */}
                {canApprove && pendingApprovalsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      setApprovalsOpen(true);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100/80 text-xs text-amber-950 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold tabular-nums">
                      <ClipboardCheck className="w-4 h-4 text-amber-700 shrink-0" />
                      {pendingApprovalsCount} pending approval{pendingApprovalsCount === 1 ? '' : 's'}
                    </span>
                    <span className="font-semibold text-amber-800 whitespace-nowrap">
                      Review now →
                    </span>
                  </button>
                )}

                {/* Filter chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {(
                    [
                      ['all', 'All'],
                      ['unread', 'Unread'],
                      ['critical', 'Critical'],
                      ['leave', 'Leaves'],
                      ['complaint', 'Queries'],
                      ['fee', 'Fees'],
                      ['attendance', 'Attendance'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setNotifFilter(key)}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        notifFilter === key
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Bulk actions */}
                {(unreadNotificationsCount > 0 || (canApprove && readNotificationsCount > 0)) && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {unreadNotificationsCount > 0 ? (
                      <button
                        type="button"
                        disabled={markingAllRead}
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        {markingAllRead ? 'Updating...' : 'Mark all read'}
                      </button>
                    ) : (
                      <span />
                    )}
                    {canApprove && readNotificationsCount > 0 && (
                      <button
                        type="button"
                        disabled={clearingRead}
                        onClick={() => void handleClearRead()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {clearingRead ? 'Clearing...' : 'Clear read'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 clean-scroll safe-pb">
                {filteredNotifications.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    {notifFilter === 'all'
                      ? 'No notifications for your role yet.'
                      : 'No alerts match this filter.'}
                  </div>
                ) : (
                  filteredNotifications.map((n) => (
                    <div
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => void handleOpenNotification(n.id, n.isRead, n.linkPath)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleOpenNotification(n.id, n.isRead, n.linkPath);
                        }
                      }}
                      className={`w-full text-left px-4 sm:px-5 py-4 hover:bg-slate-50 transition-colors cursor-pointer flex items-start gap-3 ${
                        !n.isRead ? 'bg-teal-50/45' : ''
                      }`}
                    >
                      <span
                        className={`mt-2 w-2 h-2 rounded-full shrink-0 ${
                          !n.isRead
                            ? n.severity === 'critical'
                              ? 'bg-red-600'
                              : n.severity === 'warning'
                              ? 'bg-amber-500'
                              : 'bg-teal-600'
                            : 'bg-transparent'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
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
                          <span className="tabular-nums shrink-0">{formatTimestamp(n.createdAt)}</span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900 leading-snug">{n.title}</div>
                        <div className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</div>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={(e) => void handleMarkSingleRead(n.id, e)}
                          title="Mark as read"
                          aria-label="Mark as read"
                          className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-teal-700 hover:bg-teal-50 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <CheckCheck className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile-First Quick Approvals Bottom Sheet / Slide-Over */}
      <MobileApprovalsSheet open={approvalsOpen} onClose={() => setApprovalsOpen(false)} />

      {/* Global Quick Search Modal (Cmd+K / Ctrl+K) */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Multi-turn School AI Assistant */}
      <SchoolChatbot />
    </div>
  );
};

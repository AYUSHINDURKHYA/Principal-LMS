import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  MessageSquareWarning,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { getEffectiveFeeStatus, getFeeBalance } from '../utils/analytics';
import { formatINR, todayISO } from '../utils/formatters';
import type { UserRole } from '../types/models';

interface SearchResultItem {
  id: string;
  category: 'Page' | 'Student' | 'Staff' | 'Complaint' | 'Fee Account';
  title: string;
  subtitle: string;
  meta?: string;
  path: string;
}

const QUICK_PAGES: Array<{
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  path: string;
  roles: UserRole[];
}> = [
  {
    id: 'page-dashboard',
    title: 'Principal Dashboard',
    subtitle: 'KPIs, AI suggestions & priority alerts',
    keywords: 'home overview dashboard kpi alerts ai suggestions',
    path: '/dashboard',
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    id: 'page-staff',
    title: 'Staff & Teachers',
    subtitle: 'Directory, attendance, leaves & substitutes',
    keywords: 'staff teachers leave attendance substitute tasks',
    path: '/staff',
    roles: ['school_admin', 'principal', 'teacher'],
  },
  {
    id: 'page-students',
    title: 'Students & Academics',
    subtitle: 'Directory, attendance, exams & early flags',
    keywords: 'students academics attendance exams marks flagged',
    path: '/students',
    roles: ['school_admin', 'principal', 'teacher'],
  },
  {
    id: 'page-complaints',
    title: 'Parent Complaints',
    subtitle: 'Tickets, response deadlines & escalations',
    keywords: 'complaints queries tickets parent escalations',
    path: '/complaints',
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    id: 'page-fees',
    title: 'Fees & Finance',
    subtitle: 'INR ledgers, structures & receipts',
    keywords: 'fees finance inr ledger receipts overdue dues',
    path: '/fees',
    roles: ['school_admin', 'principal', 'accounts_staff'],
  },
  {
    id: 'page-campus',
    title: '3D Campus',
    subtitle: 'Interactive campus view',
    keywords: '3d campus map view building',
    path: '/campus-3d',
    roles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
  },
  {
    id: 'page-settings',
    title: 'School Settings',
    subtitle: 'Profile, thresholds, users & webhook logs',
    keywords: 'settings admin users invites webhook automation audit',
    path: '/settings',
    roles: ['school_admin', 'principal'],
  },
];

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ open, onClose }) => {
  const { appUser } = useAuth();
  const { data } = useSchoolData();
  const navigate = useNavigate();

  const [queryText, setQueryText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const canSeeFinance =
    appUser?.role === 'school_admin' ||
    appUser?.role === 'principal' ||
    appUser?.role === 'accounts_staff';
  const canSeeAcademics =
    appUser?.role === 'school_admin' ||
    appUser?.role === 'principal' ||
    appUser?.role === 'teacher';

  const classMap = useMemo(() => new Map(data.classes.map((c) => [c.id, c.name])), [data.classes]);
  const sectionMap = useMemo(() => new Map(data.sections.map((s) => [s.id, s.name])), [data.sections]);

  useEffect(() => {
    if (open) {
      setQueryText('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];

    const items: SearchResultItem[] = [];
    const today = todayISO();

    // 0. Navigation Pages
    if (appUser) {
      for (const page of QUICK_PAGES) {
        if (!page.roles.includes(appUser.role)) continue;
        const hay = `${page.title} ${page.subtitle} ${page.keywords}`.toLowerCase();
        if (hay.includes(q)) {
          items.push({
            id: page.id,
            category: 'Page',
            title: page.title,
            subtitle: page.subtitle,
            path: page.path,
          });
        }
      }
    }

    // 1. Students
    if (canSeeAcademics) {
      for (const s of data.students) {
        const hay = `${s.name} ${s.admissionNo} ${s.rollNo} ${s.guardianName} ${s.guardianPhone}`.toLowerCase();
        if (hay.includes(q)) {
          const cls = classMap.get(s.classId) || 'Class';
          const sec = sectionMap.get(s.sectionId) || '';
          items.push({
            id: `stu-${s.id}`,
            category: 'Student',
            title: s.name,
            subtitle: `${cls}${sec ? `-${sec}` : ''} · Adm ${s.admissionNo} · Roll ${s.rollNo}`,
            meta: s.guardianName,
            path: `/students?tab=directory&student=${s.id}`,
          });
        }
        if (items.length >= 8) break;
      }
    }

    // 2. Staff
    if (canSeeAcademics) {
      let staffMatches = 0;
      for (const st of data.staff) {
        const hay = `${st.name} ${st.employeeCode} ${st.department} ${st.designation} ${st.email || ''}`.toLowerCase();
        if (hay.includes(q)) {
          items.push({
            id: `stf-${st.id}`,
            category: 'Staff',
            title: st.name,
            subtitle: `${st.designation} · ${st.department} · ${st.employeeCode}`,
            meta: st.status.replace('_', ' '),
            path: `/staff?tab=directory`,
          });
          staffMatches++;
        }
        if (staffMatches >= 5) break;
      }
    }

    // 3. Parent Complaints
    let cmpMatches = 0;
    for (const c of data.complaints) {
      const hay = `${c.ticketNumber} ${c.subject} ${c.parentName} ${c.studentName} ${c.assignedDepartment} ${c.category}`.toLowerCase();
      if (hay.includes(q)) {
        items.push({
          id: `cmp-${c.id}`,
          category: 'Complaint',
          title: `${c.ticketNumber} — ${c.subject}`,
          subtitle: `Parent: ${c.parentName} (${c.studentName}) · ${c.assignedDepartment}`,
          meta: c.status,
          path: `/complaints?ticket=${c.id}`,
        });
        cmpMatches++;
      }
      if (cmpMatches >= 5) break;
    }

    // 4. Fee Accounts & Receipts
    if (canSeeFinance) {
      let feeMatches = 0;
      for (const f of data.feePayments) {
        const receiptList = (f.transactions || []).map((t) => `${t.receiptNumber} ${t.referenceNo}`).join(' ');
        const hay = `${f.studentName} ${f.admissionNo || ''} ${receiptList}`.toLowerCase();
        if (hay.includes(q)) {
          const bal = getFeeBalance(f);
          const status = getEffectiveFeeStatus(f, today);
          items.push({
            id: `fee-${f.id}`,
            category: 'Fee Account',
            title: `${f.studentName} (${f.admissionNo || 'Fee Ledger'})`,
            subtitle: `Paid ${formatINR(f.paidAmount)} · Balance ${formatINR(bal)}`,
            meta: status.toUpperCase(),
            path: `/fees?student=${f.studentId}`,
          });
          feeMatches++;
        }
        if (feeMatches >= 6) break;
      }
    }

    return items;
  }, [queryText, data.students, data.staff, data.complaints, data.feePayments, classMap, sectionMap, canSeeAcademics, canSeeFinance]);

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText]);

  const handleSelect = (item: SearchResultItem) => {
    navigate(item.path);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        handleSelect(results[activeIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, onClose]);

  const categoryIcon = (cat: SearchResultItem['category']) => {
    switch (cat) {
      case 'Page':
        return <LayoutDashboard className="w-4 h-4 text-teal-700" />;
      case 'Student':
        return <GraduationCap className="w-4 h-4 text-teal-700" />;
      case 'Staff':
        return <Users className="w-4 h-4 text-slate-700" />;
      case 'Complaint':
        return <MessageSquareWarning className="w-4 h-4 text-amber-700" />;
      case 'Fee Account':
        return <IndianRupee className="w-4 h-4 text-emerald-700" />;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="global-search-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 backdrop-blur-xs p-3.5 sm:p-4 pt-[7vh] sm:pt-[11vh]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Global Quick Search"
        >
          <motion.div
            key="global-search-panel"
            initial={{ opacity: 0, scale: 0.94, y: -14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.75 }}
            className="w-full max-w-2xl glass-modal rounded-2xl overflow-hidden"
          >
            <div className="h-0.5 w-full mesh-hairline" aria-hidden="true" />
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200/60 bg-white/55">
              <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                <Search className="w-4 h-4" />
              </div>
              <input
                ref={inputRef}
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search pages, students, staff, tickets, or receipts..."
                className="flex-1 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent min-w-0"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="sm:hidden inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" />
              </button>
              <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono text-slate-500 bg-slate-100/80 border border-slate-200 rounded-md">
                ESC
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto clean-scroll">
              {!queryText.trim() ? (
                <div className="p-5 space-y-3 text-xs text-slate-500">
                  <div className="font-semibold text-slate-800">Quick Links</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {canSeeAcademics && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          navigate('/students?tab=attention');
                          onClose();
                        }}
                        className="group flex items-center justify-between p-3 rounded-xl border border-slate-200/70 bg-white/60 hover:border-teal-600/60 hover:bg-teal-50/50 text-left text-slate-800 transition-all cursor-pointer"
                      >
                        <span className="font-medium">Flagged Students</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
                      </motion.button>
                    )}
                    {canSeeAcademics && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          navigate('/staff?tab=leave');
                          onClose();
                        }}
                        className="group flex items-center justify-between p-3 rounded-xl border border-slate-200/70 bg-white/60 hover:border-teal-600/60 hover:bg-teal-50/50 text-left text-slate-800 transition-all cursor-pointer"
                      >
                        <span className="font-medium">Pending Leave Approvals</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
                      </motion.button>
                    )}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        navigate('/complaints');
                        onClose();
                      }}
                      className="group flex items-center justify-between p-3 rounded-xl border border-slate-200/70 bg-white/60 hover:border-teal-600/60 hover:bg-teal-50/50 text-left text-slate-800 transition-all cursor-pointer"
                    >
                      <span className="font-medium">Open Parent Complaints</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
                    </motion.button>
                    {canSeeFinance && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          navigate('/fees?status=overdue');
                          onClose();
                        }}
                        className="group flex items-center justify-between p-3 rounded-xl border border-slate-200/70 bg-white/60 hover:border-teal-600/60 hover:bg-teal-50/50 text-left text-slate-800 transition-all cursor-pointer"
                      >
                        <span className="font-medium">Overdue Fee Accounts</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
                      </motion.button>
                    )}
                  </div>
                </div>
              ) : results.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No matching records found for <strong className="text-slate-800">&ldquo;{queryText}&rdquo;</strong>.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 py-1.5">
                  {results.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                        idx === activeIndex ? 'bg-teal-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                          {categoryIcon(item.category)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{item.title}</div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{item.subtitle}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px]">
                        <span className="font-medium text-slate-500">
                          {item.category}
                        </span>
                        {item.meta && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="hidden sm:inline font-semibold text-teal-800">
                              {item.meta}
                            </span>
                          </>
                        )}
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Use ↑ ↓ to navigate · Enter to open</span>
              <span className="hidden sm:inline">⌘B toggles sidebar</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

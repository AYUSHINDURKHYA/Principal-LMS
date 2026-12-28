import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from './Toast';
import {
  createAuditLog,
  createSchoolNotification,
  updateEntityDoc,
} from '../services/firestoreService';
import { formatDisplayDate, roleLabel, todayISO } from '../utils/formatters';
import { SPRING_SNAPPY } from './ui/VisualKit';
import type { Complaint, LeaveRequest } from '../types/models';

interface MobileApprovalsSheetProps {
  open: boolean;
  onClose: () => void;
}

type ApprovalTab = 'leaves' | 'complaints';

export const MobileApprovalsSheet: React.FC<MobileApprovalsSheetProps> = ({ open, onClose }) => {
  const { appUser, activeSchool } = useAuth();
  const { data } = useSchoolData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<ApprovalTab>('leaves');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const schoolId = activeSchool?.id || '';
  const canApprove = appUser?.role === 'school_admin' || appUser?.role === 'principal';

  const pendingLeaves = useMemo(
    () =>
      data.leaveRequests
        .filter((l) => l.status === 'pending')
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [data.leaveRequests]
  );

  const escalatedComplaints = useMemo(
    () =>
      data.complaints
        .filter((c) => c.status === 'Escalated')
        .sort((a, b) => a.responseDeadline.localeCompare(b.responseDeadline)),
    [data.complaints]
  );

  const totalPending = pendingLeaves.length + escalatedComplaints.length;

  const handleLeaveDecision = async (lr: LeaveRequest, decision: 'approved' | 'rejected') => {
    if (!schoolId || !appUser || !canApprove) return;
    setBusyId(`leave-${lr.id}`);
    try {
      const note = (notesById[lr.id] || '').trim();
      const reviewNotes =
        note ||
        (decision === 'approved'
          ? 'Approved via Quick Approvals.'
          : 'Rejected via Quick Approvals.');

      await updateEntityDoc('leaveRequests', lr.id, {
        status: decision,
        reviewedBy: appUser.uid,
        reviewNotes,
      });

      await createSchoolNotification({
        schoolId,
        title: `Leave ${decision === 'approved' ? 'Approved' : 'Rejected'}: ${lr.staffName}`,
        message: `${lr.leaveType} leave (${formatDisplayDate(lr.startDate)} – ${formatDisplayDate(lr.endDate)}) was ${decision}.`,
        category: 'leave',
        severity: decision === 'approved' ? 'info' : 'warning',
        targetRoles: ['school_admin', 'principal', 'teacher'],
        linkPath: '/staff?tab=leave',
      });

      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Staff & Leave',
        action: decision === 'approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
        summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} ${lr.staffName}'s ${lr.leaveType} leave (${lr.startDate} to ${lr.endDate}).`,
        targetId: lr.id,
      });

      setNotesById((prev) => {
        const next = { ...prev };
        delete next[lr.id];
        return next;
      });
      showToast(`${lr.staffName}'s leave ${decision}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update leave request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveComplaint = async (c: Complaint) => {
    if (!schoolId || !appUser || !canApprove) return;
    setBusyId(`complaint-${c.id}`);
    try {
      const note = (notesById[c.id] || '').trim() || 'Resolved via Principal Quick Approvals.';
      const nextHistory = [
        ...(c.history || []),
        {
          date: todayISO(),
          actorName: appUser.displayName,
          actorRole: roleLabel(appUser.role),
          status: 'Resolved',
          note,
        },
      ].slice(-30);

      await updateEntityDoc('complaints', c.id, {
        status: 'Resolved',
        history: nextHistory,
      });

      await createSchoolNotification({
        schoolId,
        title: `Complaint Resolved (${c.ticketNumber})`,
        message: `${c.subject} has been resolved.`,
        category: 'complaint',
        severity: 'info',
        targetRoles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
        linkPath: `/complaints?ticket=${c.id}`,
      });

      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Parent Complaints',
        action: 'COMPLAINT_RESOLVED',
        summary: `Resolved escalated complaint ${c.ticketNumber} (${c.subject}).`,
        targetId: c.id,
      });

      setNotesById((prev) => {
        const next = { ...prev };
        delete next[c.id];
        return next;
      });
      showToast(`Ticket ${c.ticketNumber} marked Resolved.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to resolve complaint.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AnimatePresence>
      {open && canApprove && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Approvals"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={SPRING_SNAPPY}
            className="relative z-10 w-full sm:max-w-md max-h-[88dvh] sm:max-h-none sm:h-[100dvh] bg-white rounded-t-3xl sm:rounded-none shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200/80 flex flex-col overflow-hidden"
          >
            {/* Mobile grab handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-slate-300" />
            </div>

            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Quick Approvals
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {totalPending === 0
                    ? 'All caught up'
                    : `${totalPending} item${totalPending === 1 ? '' : 's'} waiting for your decision`}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close approvals"
                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/70 bg-slate-50/70 grid grid-cols-2 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('leaves')}
                className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer tabular-nums ${
                  activeTab === 'leaves'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200/80'
                }`}
              >
                Leaves ({pendingLeaves.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('complaints')}
                className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer tabular-nums ${
                  activeTab === 'complaints'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200/80'
                }`}
              >
                Escalations ({escalatedComplaints.length})
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 clean-scroll safe-pb">
              {activeTab === 'leaves' ? (
                pendingLeaves.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">No pending leave requests</p>
                    <p className="text-xs text-slate-500">New staff requests will appear here live.</p>
                  </div>
                ) : (
                  pendingLeaves.map((lr) => {
                    const busy = busyId === `leave-${lr.id}`;
                    return (
                      <div
                        key={lr.id}
                        className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/60 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                            <CalendarClock className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {lr.staffName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {lr.department || 'Staff'} · {lr.leaveType} Leave ({lr.daysCount}d)
                            </div>
                            <div className="text-xs font-medium text-slate-700 mt-1 tabular-nums">
                              {formatDisplayDate(lr.startDate)} – {formatDisplayDate(lr.endDate)}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{lr.reason}</p>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={notesById[lr.id] || ''}
                          onChange={(e) =>
                            setNotesById((prev) => ({ ...prev, [lr.id]: e.target.value }))
                          }
                          placeholder="Optional note (e.g. Arrange substitute)"
                          maxLength={240}
                          className="w-full px-3 py-2 text-base sm:text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleLeaveDecision(lr, 'approved')}
                            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            {busy ? 'Saving...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleLeaveDecision(lr, 'rejected')}
                            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })
                )
              ) : escalatedComplaints.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">No escalated queries</p>
                  <p className="text-xs text-slate-500">Escalated parent queries appear here instantly.</p>
                </div>
              ) : (
                escalatedComplaints.map((c) => {
                  const busy = busyId === `complaint-${c.id}`;
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-2xl border border-red-200/80 bg-red-50/40 space-y-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                          <AlertOctagon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-red-800">
                            <span>{c.ticketNumber}</span>
                            <span className="tabular-nums">Due {formatDisplayDate(c.responseDeadline)}</span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                            {c.subject}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {c.parentName} ({c.studentName}) · {c.assignedDepartment}
                          </div>
                          {c.escalationReason && (
                            <p className="text-xs text-red-900/90 mt-1.5 leading-relaxed">
                              {c.escalationReason}
                            </p>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={notesById[c.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        placeholder="Resolution note (optional)"
                        maxLength={240}
                        className="w-full px-3 py-2 text-base sm:text-xs bg-white border border-red-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResolveComplaint(c)}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          {busy ? 'Saving...' : 'Resolve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            navigate(`/complaints?ticket=${c.id}`);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                        >
                          Open
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Award,
  Box,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  FlaskConical,
  GraduationCap,
  IndianRupee,
  MessageSquareWarning,
  RotateCcw,
  Scale,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import {
  AnimatedNumber,
  DashboardSkeleton,
  MiniSparkBars,
  ModernChartTooltip,
  ProgressMeter,
  RadialGauge,
  StaggerGrid,
  StaggerItem,
} from '../components/ui/VisualKit';
import dashboardMorningBanner from '../assets/images/dashboard_morning_banner_1797930556444.jpg';
import emptyStateCampus from '../assets/images/empty_state_campus_1797930556406.jpg';
import {
  createAuditLog,
  createEntityDoc,
  createSchoolNotification,
  updateEntityDoc,
} from '../services/firestoreService';
import type {
  Complaint,
  FollowUpStatus,
  LeaveRequest,
  PriorityAlert,
  StudentAttentionFlag,
} from '../types/models';
import {
  buildOperationalSummary,
  buildPriorityAlerts,
  getEffectiveFeeStatus,
  getEffectiveTaskStatus,
  getFeeBalance,
} from '../utils/analytics';
import {
  addDaysISO,
  formatDisplayDate,
  formatINR,
  formatINRPlain,
  roleLabel,
  todayISO,
} from '../utils/formatters';
import { downloadExecutiveReportPDF } from '../utils/pdfGenerator';

export const DashboardPage: React.FC = () => {
  const { appUser, activeSchool, isDemoMode, switchWorkspace } = useAuth();
  const { data, loading, studentFlags } = useSchoolData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [selectedClassId, setSelectedClassId] = useState('all');
  const [selectedSectionId, setSelectedSectionId] = useState('all');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [launchingDemo, setLaunchingDemo] = useState(false);

  // Inline Priority Alert action states & slide-over detail drawer
  const [selectedAlert, setSelectedAlert] = useState<PriorityAlert | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [quickFollowUpFlag, setQuickFollowUpFlag] = useState<StudentAttentionFlag | null>(null);
  const [quickFollowUpSaving, setQuickFollowUpSaving] = useState(false);
  const [quickFollowUpForm, setQuickFollowUpForm] = useState({
    assignedStaffId: '',
    assignedStaffName: '',
    notes: '',
    supportProvided: false,
    status: 'open' as FollowUpStatus,
    dueDate: todayISO(),
  });

  const schoolId = activeSchool?.id || '';
  const isPrincipalOrAdmin = appUser?.role === 'school_admin' || appUser?.role === 'principal';
  const isTeacher = appUser?.role === 'teacher';
  const isAccountsStaff = appUser?.role === 'accounts_staff';
  const canRecordAcademics = isPrincipalOrAdmin || isTeacher;
  const canSeeFinance =
    appUser?.role === 'school_admin' ||
    appUser?.role === 'principal' ||
    appUser?.role === 'accounts_staff';
  const canSwitchDemo = isPrincipalOrAdmin;

  const departments = useMemo(() => {
    const set = new Set<string>();
    data.staff.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [data.staff]);

  const availableSections = useMemo(() => {
    if (selectedClassId === 'all') return data.sections;
    return data.sections.filter((s) => s.classId === selectedClassId);
  }, [data.sections, selectedClassId]);

  // Filtered datasets
  const filteredStudents = useMemo(() => {
    return data.students.filter((s) => {
      if (s.status !== 'active') return false;
      if (selectedClassId !== 'all' && s.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && s.sectionId !== selectedSectionId) return false;
      return true;
    });
  }, [data.students, selectedClassId, selectedSectionId]);

  const filteredStaff = useMemo(() => {
    return data.staff.filter((s) => {
      if (s.status === 'inactive') return false;
      if (selectedDepartment !== 'all' && s.department !== selectedDepartment) return false;
      return true;
    });
  }, [data.staff, selectedDepartment]);

  const teachingCount = filteredStaff.filter((s) => s.category === 'teaching').length;
  const nonTeachingCount = filteredStaff.filter((s) => s.category === 'non_teaching').length;

  // Attendance calculations for selectedDate
  const studentAttToday = useMemo(() => {
    const idSet = new Set(filteredStudents.map((s) => s.id));
    const records = data.attendance.filter(
      (a) => a.entityType === 'student' && a.date === selectedDate && idSet.has(a.entityId)
    );
    const present = records.filter((a) => a.status === 'present' || a.status === 'late' || a.status === 'half_day').length;
    const absent = records.filter((a) => a.status === 'absent').length;
    const pct = records.length > 0 ? Math.round((present / records.length) * 100) : null;
    return { totalMarked: records.length, present, absent, pct };
  }, [data.attendance, filteredStudents, selectedDate]);

  const prevDateAttPct = useMemo(() => {
    const prevDate = addDaysISO(selectedDate, -1);
    const idSet = new Set(filteredStudents.map((s) => s.id));
    const records = data.attendance.filter(
      (a) => a.entityType === 'student' && a.date === prevDate && idSet.has(a.entityId)
    );
    if (records.length === 0) return null;
    const present = records.filter((a) => a.status !== 'absent').length;
    return Math.round((present / records.length) * 100);
  }, [data.attendance, filteredStudents, selectedDate]);

  const staffAttToday = useMemo(() => {
    const idSet = new Set(filteredStaff.map((s) => s.id));
    const records = data.attendance.filter(
      (a) => a.entityType === 'staff' && a.date === selectedDate && idSet.has(a.entityId)
    );
    const present = records.filter((a) => a.status !== 'absent').length;
    const late = records.filter((a) => a.status === 'late').length;
    const absent = records.filter((a) => a.status === 'absent').length;
    const pct = records.length > 0 ? Math.round((present / records.length) * 100) : null;
    return { totalMarked: records.length, present, late, absent, pct };
  }, [data.attendance, filteredStaff, selectedDate]);

  // Finance KPIs (filtered by class/section, using canonical balance & overdue status)
  const feeSummary = useMemo(() => {
    const relevant = data.feePayments.filter((f) => {
      if (selectedClassId !== 'all' && f.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && f.sectionId !== selectedSectionId) return false;
      return true;
    });
    const expected = relevant.reduce((sum, f) => sum + Math.max(0, f.expectedAmount - f.concessionAmount), 0);
    const collected = relevant.reduce((sum, f) => sum + f.paidAmount, 0);
    const outstanding = relevant.reduce((sum, f) => sum + getFeeBalance(f), 0);
    const overdueCount = relevant.filter((f) => getEffectiveFeeStatus(f, selectedDate) === 'overdue').length;
    const ratePct = expected > 0 ? Math.round((collected / expected) * 100) : 0;
    return { expected, collected, outstanding, overdueCount, ratePct };
  }, [data.feePayments, selectedClassId, selectedSectionId, selectedDate]);

  const filteredStudentFlags = useMemo(() => {
    return studentFlags.filter((f) => {
      if (selectedClassId !== 'all' && f.student.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && f.student.sectionId !== selectedSectionId) return false;
      return true;
    });
  }, [studentFlags, selectedClassId, selectedSectionId]);

  // Academic performance overview
  const academicOverview = useMemo(() => {
    const latestExam = data.examinations[data.examinations.length - 1];
    const relevant = data.academicResults.filter((r) => {
      if (latestExam && r.examId !== latestExam.id) return false;
      if (selectedClassId !== 'all' && r.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && r.sectionId !== selectedSectionId) return false;
      return r.maxMarks > 0;
    });
    const avgPct =
      relevant.length > 0
        ? Math.round(relevant.reduce((sum, r) => sum + (r.marksObtained / r.maxMarks) * 100, 0) / relevant.length)
        : null;
    return {
      latestExamName: latestExam?.name || 'Latest Assessment',
      avgPct,
      flaggedCount: filteredStudentFlags.length,
    };
  }, [data.examinations, data.academicResults, filteredStudentFlags, selectedClassId, selectedSectionId]);

  const pendingLeavesCount = useMemo(
    () =>
      data.leaveRequests.filter(
        (l) => l.status === 'pending' && (selectedDepartment === 'all' || l.department === selectedDepartment)
      ).length,
    [data.leaveRequests, selectedDepartment]
  );

  const substituteSlotsToday = useMemo(
    () =>
      data.substituteAssignments.filter((s) => {
        if (s.date !== selectedDate || s.status === 'cancelled') return false;
        if (selectedClassId !== 'all' && s.classId !== selectedClassId) return false;
        if (selectedSectionId !== 'all' && s.sectionId && s.sectionId !== selectedSectionId) return false;
        return true;
      }).length,
    [data.substituteAssignments, selectedDate, selectedClassId, selectedSectionId]
  );

  const complaintStats = useMemo(() => {
    const unresolved = data.complaints.filter((c) => {
      if (c.status === 'Resolved') return false;
      if (selectedClassId !== 'all' && c.classId && c.classId !== selectedClassId) return false;
      return true;
    });
    const escalated = unresolved.filter((c) => c.status === 'Escalated').length;
    return { unresolvedCount: unresolved.length, escalatedCount: escalated };
  }, [data.complaints, selectedClassId]);

  const overdueTasksCount = useMemo(
    () =>
      data.academicTasks.filter((t) => {
        if (selectedDepartment !== 'all' && t.department && t.department !== selectedDepartment) return false;
        if (selectedClassId !== 'all' && t.classId && t.classId !== selectedClassId) return false;
        return getEffectiveTaskStatus(t, selectedDate) === 'overdue';
      }).length,
    [data.academicTasks, selectedDate, selectedDepartment, selectedClassId]
  );

  // Filter-aware, role-aware priority alerts
  const filteredPriorityAlerts = useMemo(() => {
    const scopedFees = data.feePayments.filter((f) => {
      if (selectedClassId !== 'all' && f.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && f.sectionId !== selectedSectionId) return false;
      return true;
    });
    const allAlerts = buildPriorityAlerts({
      today: selectedDate,
      school: activeSchool,
      studentFlags: filteredStudentFlags,
      leaveRequests: data.leaveRequests,
      academicTasks: data.academicTasks,
      complaints: data.complaints,
      feePayments: scopedFees,
      staff: data.staff,
      classes: data.classes,
      sections: data.sections,
    });
    return allAlerts.filter((alert) => {
      if (!canSeeFinance && alert.category === 'Fee Overdue') return false;
      if (selectedClassId !== 'all' && alert.classId && alert.classId !== selectedClassId) return false;
      if (selectedSectionId !== 'all' && alert.sectionId && alert.sectionId !== selectedSectionId) return false;
      if (selectedDepartment !== 'all' && alert.department && alert.department !== selectedDepartment) return false;
      return true;
    });
  }, [
    selectedDate,
    activeSchool,
    filteredStudentFlags,
    data.leaveRequests,
    data.academicTasks,
    data.complaints,
    data.feePayments,
    data.staff,
    data.classes,
    data.sections,
    canSeeFinance,
    selectedClassId,
    selectedSectionId,
    selectedDepartment,
  ]);

  const summary = useMemo(
    () =>
      buildOperationalSummary({
        todayAttPct: studentAttToday.pct,
        prevAttPct: prevDateAttPct,
        pendingLeaves: pendingLeavesCount,
        unresolvedComplaints: complaintStats.unresolvedCount,
        escalatedComplaints: complaintStats.escalatedCount,
        unreviewedFlags: filteredStudentFlags.filter((f) => !f.activeFollowUp).length,
        collectionRatePct: feeSummary.ratePct,
        overdueTasks: overdueTasksCount,
      }),
    [
      studentAttToday.pct,
      prevDateAttPct,
      pendingLeavesCount,
      complaintStats,
      filteredStudentFlags,
      feeSummary.ratePct,
      overdueTasksCount,
    ]
  );

  // Chart 1: 6-day Attendance Trend
  const attendanceTrendData = useMemo(() => {
    const stuIds = new Set(filteredStudents.map((s) => s.id));
    const stfIds = new Set(filteredStaff.map((s) => s.id));
    const days = [-5, -4, -3, -2, -1, 0].map((offset) => addDaysISO(selectedDate, offset));
    return days.map((d) => {
      const sRecs = data.attendance.filter((a) => a.entityType === 'student' && a.date === d && stuIds.has(a.entityId));
      const tRecs = data.attendance.filter((a) => a.entityType === 'staff' && a.date === d && stfIds.has(a.entityId));
      const sPct = sRecs.length > 0 ? Math.round((sRecs.filter((r) => r.status !== 'absent').length / sRecs.length) * 100) : 0;
      const tPct = tRecs.length > 0 ? Math.round((tRecs.filter((r) => r.status !== 'absent').length / tRecs.length) * 100) : 0;
      return {
        date: d.slice(5),
        fullDate: d,
        Students: sPct,
        Staff: tPct,
      };
    });
  }, [data.attendance, filteredStudents, filteredStaff, selectedDate]);

  // Chart 2: Class-wise Fee Collection vs Outstanding (INR) — honors Class & Section filters
  const classFeeChartData = useMemo(() => {
    const targetClasses =
      selectedClassId === 'all' ? data.classes : data.classes.filter((c) => c.id === selectedClassId);
    return targetClasses.map((cls) => {
      const rows = data.feePayments.filter(
        (f) => f.classId === cls.id && (selectedSectionId === 'all' || f.sectionId === selectedSectionId)
      );
      const collected = rows.reduce((sum, f) => sum + f.paidAmount, 0);
      const outstanding = rows.reduce((sum, f) => sum + getFeeBalance(f), 0);
      return {
        classId: cls.id,
        className: cls.name,
        Collected: collected,
        Outstanding: outstanding,
      };
    });
  }, [data.classes, data.feePayments, selectedClassId, selectedSectionId]);

  // Chart 3: Subject-wise academic performance average — honors Class & Section filters
  const subjectPerfChartData = useMemo(() => {
    const latestExam = data.examinations[data.examinations.length - 1];
    const map = new Map<string, { sum: number; count: number }>();
    for (const r of data.academicResults) {
      if (latestExam && r.examId !== latestExam.id) continue;
      if (selectedClassId !== 'all' && r.classId !== selectedClassId) continue;
      if (selectedSectionId !== 'all' && r.sectionId !== selectedSectionId) continue;
      if (r.maxMarks <= 0) continue;
      const entry = map.get(r.subjectName) ?? { sum: 0, count: 0 };
      entry.sum += (r.marksObtained / r.maxMarks) * 100;
      entry.count += 1;
      map.set(r.subjectName, entry);
    }
    return Array.from(map.entries()).map(([subject, val]) => ({
      subject,
      Average: Math.round(val.sum / val.count),
    }));
  }, [data.examinations, data.academicResults, selectedClassId, selectedSectionId]);

  const hasActiveFilters =
    selectedDate !== todayISO() ||
    selectedClassId !== 'all' ||
    selectedSectionId !== 'all' ||
    selectedDepartment !== 'all';

  const resetFilters = () => {
    setSelectedDate(todayISO());
    setSelectedClassId('all');
    setSelectedSectionId('all');
    setSelectedDepartment('all');
  };

  const handleDownloadPDF = () => {
    downloadExecutiveReportPDF({
      school: activeSchool,
      reportTitle: 'Principal Daily Executive Summary',
      summaryRows: [
        ['Total Active Students', String(filteredStudents.length)],
        ['Total Staff (Teaching / Non-Teaching)', `${filteredStaff.length} (${teachingCount} / ${nonTeachingCount})`],
        [`Student Attendance (${formatDisplayDate(selectedDate)})`, studentAttToday.pct !== null ? `${studentAttToday.pct}% (${studentAttToday.present}/${studentAttToday.totalMarked})` : 'Not marked'],
        [`Staff Attendance (${formatDisplayDate(selectedDate)})`, staffAttToday.pct !== null ? `${staffAttToday.pct}% (${staffAttToday.present}/${staffAttToday.totalMarked})` : 'Not marked'],
        ['Total Fees Collected (INR)', canSeeFinance ? formatINRPlain(feeSummary.collected) : 'Restricted'],
        ['Outstanding Fees (INR)', canSeeFinance ? formatINRPlain(feeSummary.outstanding) : 'Restricted'],
        ['Academic Performance Average', academicOverview.avgPct !== null ? `${academicOverview.avgPct}% (${academicOverview.latestExamName})` : 'No exam data'],
        ['Students Flagged for Review', String(academicOverview.flaggedCount)],
        ['Pending Leave Approvals', String(pendingLeavesCount)],
        ['Unresolved Parent Complaints', `${complaintStats.unresolvedCount} (${complaintStats.escalatedCount} escalated)`],
      ],
      tableHead: ['Category', 'Issue / Event', 'Responsible', 'Action Needed', 'Status'],
      tableRows: filteredPriorityAlerts.slice(0, 15).map((a) => [
        a.category,
        a.whatHappened,
        a.responsible,
        a.actionNeeded,
        a.statusLabel,
      ]),
      filename: `Principal_Executive_Summary_${selectedDate}.pdf`,
    });
    showToast('Executive Summary PDF downloaded.');
  };

  const handleLaunchDemo = async () => {
    setLaunchingDemo(true);
    try {
      await switchWorkspace('demo');
      showToast('Demo School Workspace loaded with sample school data.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to launch demo school.', 'error');
    } finally {
      setLaunchingDemo(false);
    }
  };

  // Lookup maps for inline Dashboard alert actions
  const leaveMap = useMemo(() => new Map(data.leaveRequests.map((l) => [l.id, l])), [data.leaveRequests]);
  const complaintMap = useMemo(() => new Map(data.complaints.map((c) => [c.id, c])), [data.complaints]);
  const flagByStudentMap = useMemo(
    () => new Map(filteredStudentFlags.map((f) => [f.student.id, f])),
    [filteredStudentFlags]
  );

  // Role-tailored queue metrics
  const pendingLeavesQueue = useMemo(
    () =>
      data.leaveRequests
        .filter((l) => l.status === 'pending' && (selectedDepartment === 'all' || l.department === selectedDepartment))
        .slice(0, 3),
    [data.leaveRequests, selectedDepartment]
  );

  const escalatedComplaintsQueue = useMemo(
    () => data.complaints.filter((c) => c.status === 'Escalated').slice(0, 3),
    [data.complaints]
  );

  const teacherQueueMetrics = useMemo(() => {
    const openFollowUps = data.studentFollowUps.filter((f) => f.status !== 'reviewed_closed').length;
    const activeTasks = data.academicTasks.filter(
      (t) => t.status !== 'submitted' && t.status !== 'verified'
    ).length;
    const openQueries = data.complaints.filter((c) => c.status !== 'Resolved').length;
    return { openFollowUps, activeTasks, openQueries };
  }, [data.studentFollowUps, data.academicTasks, data.complaints]);

  const accountsQueueMetrics = useMemo(() => {
    const overdueFees = data.feePayments.filter((f) => getEffectiveFeeStatus(f, selectedDate) === 'overdue');
    const overdueAmount = overdueFees.reduce((sum, f) => sum + getFeeBalance(f), 0);
    const awaitingReminder = data.feePayments.filter(
      (f) => getFeeBalance(f) > 0 && f.followUpStatus === 'none'
    ).length;
    const ledgerStudentIds = new Set(data.feePayments.map((f) => f.studentId));
    const missingLedgers = data.students.filter(
      (s) => s.status === 'active' && !ledgerStudentIds.has(s.id)
    ).length;
    const feeQueries = data.complaints.filter(
      (c) => c.status !== 'Resolved' && (c.category === 'Fees' || c.assignedDepartment === 'Accounts')
    ).length;
    return {
      overdueCount: overdueFees.length,
      overdueAmount,
      awaitingReminder,
      missingLedgers,
      feeQueries,
    };
  }, [data.feePayments, data.students, data.complaints, selectedDate]);

  // Inline Action 1: Approve / Reject Leave Request directly from Dashboard
  const handleQuickLeaveDecision = async (lr: LeaveRequest, decision: 'approved' | 'rejected') => {
    if (!schoolId || !appUser || !isPrincipalOrAdmin) return;
    setBusyAlertId(`leave-${lr.id}`);
    try {
      const reviewNotes =
        decision === 'approved'
          ? 'Approved directly from Principal Dashboard.'
          : 'Rejected directly from Principal Dashboard.';
      await updateEntityDoc('leaveRequests', lr.id, {
        status: decision,
        reviewedBy: appUser.uid,
        reviewNotes,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Staff & Leave',
        action: decision === 'approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
        summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} ${lr.staffName}'s ${lr.leaveType} leave (${lr.startDate} to ${lr.endDate}) from Dashboard.`,
        targetId: lr.id,
      });
      showToast(
        `${lr.staffName}'s leave ${decision === 'approved' ? 'approved' : 'rejected'}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update leave request.', 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  // Inline Action 2: Escalate or Resolve Parent Complaint directly from Dashboard
  const handleQuickComplaintAction = async (c: Complaint, action: 'resolve' | 'escalate') => {
    if (!schoolId || !appUser) return;
    if (action === 'escalate' && !isPrincipalOrAdmin) return;
    setBusyAlertId(`complaint-${c.id}`);
    try {
      const nextStatus = action === 'escalate' ? 'Escalated' : 'Resolved';
      const note =
        action === 'escalate'
          ? 'Escalated to Principal Office directly from Dashboard alert queue.'
          : 'Marked Resolved directly from Dashboard alert queue.';
      const nextHistory = [
        ...(c.history || []),
        {
          date: todayISO(),
          actorName: appUser.displayName,
          actorRole: roleLabel(appUser.role),
          status: nextStatus,
          note,
        },
      ].slice(-30);

      if (action === 'escalate') {
        await updateEntityDoc('complaints', c.id, {
          assignedDepartment: c.assignedDepartment,
          assignedStaffId: c.assignedStaffId || '',
          assignedStaffName: c.assignedStaffName || c.assignedDepartment,
          responseDeadline: c.responseDeadline,
          priority: 'Critical',
          status: 'Escalated',
          escalationReason: 'Escalated from Principal Dashboard for urgent attention.',
          history: nextHistory,
        });
        await createSchoolNotification({
          schoolId,
          title: `Complaint Escalated (${c.ticketNumber})`,
          message: `${c.subject} escalated from Principal Dashboard.`,
          category: 'complaint',
          severity: 'critical',
          targetRoles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
          linkPath: `/complaints?ticket=${c.id}`,
        });
      } else {
        await updateEntityDoc('complaints', c.id, {
          status: 'Resolved',
          history: nextHistory,
        });
      }

      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Parent Complaints',
        action: action === 'escalate' ? 'COMPLAINT_ESCALATED' : 'COMPLAINT_RESOLVED',
        summary: `${action === 'escalate' ? 'Escalated' : 'Resolved'} ${c.ticketNumber} (${c.subject}) from Dashboard.`,
        targetId: c.id,
      });
      showToast(
        `Ticket ${c.ticketNumber} ${action === 'escalate' ? 'escalated to Principal Office' : 'marked Resolved'}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update complaint.', 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  // Inline Action 3: Quick Assign Student Follow-Up Modal directly from Dashboard
  const openQuickFollowUp = (flag: StudentAttentionFlag) => {
    setQuickFollowUpFlag(flag);
    if (flag.activeFollowUp) {
      setQuickFollowUpForm({
        assignedStaffId: flag.activeFollowUp.assignedStaffId || '',
        assignedStaffName: flag.activeFollowUp.assignedStaffName,
        notes: flag.activeFollowUp.notes,
        supportProvided: flag.activeFollowUp.supportProvided,
        status: flag.activeFollowUp.status,
        dueDate: flag.activeFollowUp.dueDate || todayISO(),
      });
    } else {
      const defaultTeacher = data.staff.find((s) => s.category === 'teaching');
      setQuickFollowUpForm({
        assignedStaffId: defaultTeacher?.id || '',
        assignedStaffName: defaultTeacher?.name || 'Class Teacher',
        notes: '',
        supportProvided: false,
        status: 'open',
        dueDate: addDaysISO(todayISO(), 3),
      });
    }
  };

  const handleSaveQuickFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickFollowUpFlag || !schoolId || !appUser) return;
    setQuickFollowUpSaving(true);
    try {
      const matchedStaff = data.staff.find((s) => s.id === quickFollowUpForm.assignedStaffId);
      const staffName = matchedStaff?.name || quickFollowUpForm.assignedStaffName || 'Assigned Teacher';
      const existing = quickFollowUpFlag.activeFollowUp;

      if (existing) {
        await updateEntityDoc('studentFollowUps', existing.id, {
          assignedStaffId: matchedStaff?.id || '',
          assignedStaffName: staffName,
          notes: quickFollowUpForm.notes.trim(),
          supportProvided: quickFollowUpForm.supportProvided,
          status: quickFollowUpForm.status,
          dueDate: quickFollowUpForm.dueDate,
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Support',
          action: 'FOLLOWUP_UPDATED',
          summary: `Updated follow-up for ${quickFollowUpFlag.student.name} from Dashboard.`,
          targetId: existing.id,
        });
        showToast(`Follow-up updated for ${quickFollowUpFlag.student.name}.`);
      } else {
        const triggerRule = quickFollowUpFlag.reasons.join(' | ').slice(0, 200);
        const id = await createEntityDoc('studentFollowUps', 'fu', {
          schoolId,
          studentId: quickFollowUpFlag.student.id,
          studentName: quickFollowUpFlag.student.name,
          classId: quickFollowUpFlag.student.classId,
          sectionId: quickFollowUpFlag.student.sectionId || undefined,
          triggerRule,
          assignedStaffId: matchedStaff?.id || undefined,
          assignedStaffName: staffName,
          notes: quickFollowUpForm.notes.trim(),
          supportProvided: quickFollowUpForm.supportProvided,
          status: quickFollowUpForm.status,
          dueDate: quickFollowUpForm.dueDate,
          createdBy: appUser.uid,
        });
        await createSchoolNotification({
          schoolId,
          title: `Student Follow-Up Assigned: ${quickFollowUpFlag.student.name}`,
          message: `Assigned to ${staffName} (${triggerRule}).`,
          category: 'academic',
          severity: 'warning',
          targetRoles: ['school_admin', 'principal', 'teacher'],
          linkPath: `/students?tab=attention&student=${quickFollowUpFlag.student.id}`,
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Support',
          action: 'FOLLOWUP_ASSIGNED',
          summary: `Assigned follow-up for ${quickFollowUpFlag.student.name} to ${staffName} from Dashboard.`,
          targetId: id,
        });
        showToast(`Follow-up assigned to ${staffName} for ${quickFollowUpFlag.student.name}.`);
      }
      setQuickFollowUpFlag(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save follow-up.', 'error');
    } finally {
      setQuickFollowUpSaving(false);
    }
  };

  const isEmptySchool = !loading && data.students.length === 0 && data.staff.length === 0;
  const firstName = (appUser?.displayName || 'Principal').trim().split(/\s+/)[0];
  const hourNow = new Date().getHours();
  const greeting = hourNow < 12 ? 'Good morning' : hourNow < 17 ? 'Good afternoon' : 'Good evening';
  const studentAttSpark = attendanceTrendData.map((d) => d.Students);
  const staffAttSpark = attendanceTrendData.map((d) => d.Staff);
  const trendLabels = attendanceTrendData.map((d) => d.date);
  const minAttThreshold = activeSchool?.minAttendancePct ?? 75;

  if (loading && data.students.length === 0 && data.staff.length === 0) {
    return <DashboardSkeleton />;
  }

  const drawerLeaveItem = selectedAlert?.id.startsWith('leave-')
    ? leaveMap.get(selectedAlert.id.slice('leave-'.length))
    : undefined;
  const drawerComplaintItem = selectedAlert?.id.startsWith('complaint-')
    ? complaintMap.get(selectedAlert.id.slice('complaint-'.length))
    : undefined;
  const drawerStudentFlag = selectedAlert?.id.startsWith('student-')
    ? flagByStudentMap.get(selectedAlert.id.slice('student-'.length))
    : undefined;

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner with Live Animated Radial Gauges */}
      <section className="relative rounded-2xl overflow-hidden bg-[#09101E] text-white shadow-sm border border-slate-800/40">
        <img
          src={dashboardMorningBanner}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#09101E]/95 via-[#0B1220]/82 to-[#0F766E]/68"
          aria-hidden="true"
        />
        <div className="absolute inset-0 bg-arch-grid opacity-30 pointer-events-none" aria-hidden="true" />

        <div className="relative z-10 p-4 sm:p-6 lg:p-7 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 sm:gap-6">
          <div className="space-y-2 sm:space-y-2.5 max-w-xl">
            <div className="text-[11px] sm:text-xs font-medium text-teal-200/95 tracking-wide">
              {activeSchool?.name || 'School Workspace'}
              <span className="mx-1.5 sm:mx-2 text-white/35">·</span>
              {activeSchool?.academicSession || 'Current Session'}
              <span className="mx-1.5 sm:mx-2 text-white/35">·</span>
              {formatDisplayDate(selectedDate)}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {greeting}, {firstName}
            </h1>
            <p className="text-sm text-slate-200/90">
              {filteredPriorityAlerts.length > 0
                ? `${filteredPriorityAlerts.length} priority item${filteredPriorityAlerts.length === 1 ? '' : 's'} need attention today.`
                : 'Everything is on track for the selected filters.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPDF}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1220] bg-white hover:bg-teal-50 rounded-xl transition-colors shadow-sm whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-teal-700" />
                Executive PDF
              </button>
              <Link
                to="/campus-3d"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap"
              >
                <Box className="w-3.5 h-3.5 text-teal-300" />
                3D Campus
              </Link>
              {canSwitchDemo && !isDemoMode && isEmptySchool && (
                <button
                  type="button"
                  disabled={launchingDemo}
                  onClick={() => void handleLaunchDemo()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-600/90 hover:bg-teal-500 border border-white/15 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  {launchingDemo ? 'Loading Demo...' : 'Demo School'}
                </button>
              )}
            </div>
          </div>

          <StaggerGrid staggerDelay={0.07} className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
            <StaggerItem>
              <div className="glass-dark rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 h-full">
                <RadialGauge
                  value={studentAttToday.pct}
                  size={52}
                  strokeWidth={5}
                  color={
                    studentAttToday.pct !== null && studentAttToday.pct < minAttThreshold
                      ? '#F87171'
                      : '#2DD4BF'
                  }
                  dark
                  label="Attendance"
                  sublabel={`${studentAttToday.present}/${studentAttToday.totalMarked || 0} present`}
                />
              </div>
            </StaggerItem>

            <StaggerItem>
              {canSeeFinance ? (
                <div className="glass-dark rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 h-full">
                  <RadialGauge
                    value={feeSummary.expected > 0 ? feeSummary.ratePct : null}
                    size={52}
                    strokeWidth={5}
                    color="#34D399"
                    dark
                    label="Fee Collection"
                    sublabel={formatINR(feeSummary.collected)}
                  />
                </div>
              ) : (
                <div className="glass-dark rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 h-full">
                  <RadialGauge
                    value={staffAttToday.pct}
                    size={52}
                    strokeWidth={5}
                    color="#38BDF8"
                    dark
                    label="Staff Present"
                    sublabel={`${staffAttToday.present}/${staffAttToday.totalMarked || 0} staff`}
                  />
                </div>
              )}
            </StaggerItem>

            <StaggerItem className="col-span-2 sm:col-span-1">
              <div className="glass-dark rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 h-full">
                <RadialGauge
                  value={academicOverview.avgPct}
                  size={52}
                  strokeWidth={5}
                  color="#FBBF24"
                  dark
                  label="Academics"
                  sublabel={`${academicOverview.flaggedCount} flagged`}
                />
              </div>
            </StaggerItem>
          </StaggerGrid>
        </div>
      </section>

      {/* Filters Toolbar */}
      <section className="surface-card rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-end sm:justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2.5 sm:gap-3 w-full sm:w-auto">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full pl-8 pr-2.5 py-2 text-xs font-mono border border-slate-200 rounded-xl bg-slate-50/70 hover:bg-white focus:bg-white text-slate-800 focus:outline-none focus:border-teal-600 transition-colors"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Class</label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedSectionId('all');
              }}
              className="w-full px-2.5 sm:px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/70 hover:bg-white focus:bg-white text-slate-800 focus:outline-none focus:border-teal-600 transition-colors"
            >
              <option value="all">All Classes</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Section</label>
            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="w-full px-2.5 sm:px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/70 hover:bg-white focus:bg-white text-slate-800 focus:outline-none focus:border-teal-600 transition-colors"
            >
              <option value="all">All Sections</option>
              {availableSections.map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Department</label>
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="w-full px-2.5 sm:px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/70 hover:bg-white focus:bg-white text-slate-800 focus:outline-none focus:border-teal-600 transition-colors"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Showing <span className="font-mono font-semibold text-slate-800 tabular-nums">{filteredStudents.length}</span> students
          <span className="mx-1.5 text-slate-300">·</span>
          <span className="font-mono font-semibold text-slate-800 tabular-nums">{filteredStaff.length}</span> staff
        </div>
      </section>

      {/* Empty Operational School Onboarding Prompt */}
      {isEmptySchool && (
        <section className="surface-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 relative min-h-[200px]">
            <img
              src={emptyStateCampus}
              alt="Modern school campus library and study atrium"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Ready for setup
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Add classes, staff, and students for <strong>{activeSchool?.name}</strong> — or explore the Demo School.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {canSwitchDemo && !isDemoMode && (
                <button
                  type="button"
                  disabled={launchingDemo}
                  onClick={() => void handleLaunchDemo()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shadow-xs cursor-pointer"
                >
                  <FlaskConical className="w-4 h-4" />
                  {launchingDemo ? 'Preparing Demo...' : 'Open Demo School'}
                </button>
              )}
              <Link
                to="/settings"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap"
              >
                <Settings className="w-4 h-4" />
                Configure School
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Role-Tailored Action Queue Strip */}
      {!isEmptySchool && isPrincipalOrAdmin && (pendingLeavesQueue.length > 0 || escalatedComplaintsQueue.length > 0) && (
        <section className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">Quick Approvals &amp; Escalations</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                One-tap decisions synced live.
              </p>
            </div>
            <Link to="/staff?tab=leave" className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1">
              All Leave Requests ({pendingLeavesCount}) <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {pendingLeavesQueue.map((lr) => {
              const busy = busyAlertId === `leave-${lr.id}`;
              return (
                <div
                  key={lr.id}
                  className="surface-card-interactive p-4 rounded-xl bg-slate-50/60 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                          <CalendarClock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{lr.staffName}</div>
                          <div className="text-[11px] text-slate-500">{lr.department}</div>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-slate-700 mt-2.5 font-medium">
                      {lr.leaveType} Leave · {formatDisplayDate(lr.startDate)} – {formatDisplayDate(lr.endDate)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{lr.reason}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickLeaveDecision(lr, 'approved')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickLeaveDecision(lr, 'rejected')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
            {escalatedComplaintsQueue.map((c) => (
              <Link
                key={c.id}
                to={`/complaints?ticket=${c.id}`}
                className="group p-4 rounded-xl border border-red-200/80 bg-red-50/40 hover:bg-red-50/80 hover:border-red-300 transition-all flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-red-800 inline-flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5" /> Escalated · {c.ticketNumber}
                    </span>
                    <span className="text-[11px] font-mono text-red-700">Due {formatDisplayDate(c.responseDeadline)}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 mt-2 line-clamp-1">{c.subject}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {c.parentName} ({c.studentName}) · {c.assignedDepartment}
                  </div>
                </div>
                <div className="text-xs font-semibold text-red-800 inline-flex items-center gap-1">
                  Review Escalation <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!isEmptySchool && isTeacher && (
        <section className="surface-card rounded-2xl p-5 space-y-3.5">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">My Daily Teaching Queue</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct shortcuts for attendance roll call, early student follow-ups, academic tasks, and parent queries.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Link
              to="/students?tab=attendance"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center mb-2.5">
                <UserCheck className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Today&apos;s Student Roll</div>
              <div className="mt-1 text-lg font-bold font-mono text-slate-900 tabular-nums">
                {studentAttToday.pct !== null ? `${studentAttToday.pct}% marked` : 'Mark Roll'}
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Open Attendance <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/students?tab=attention"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center mb-2.5">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Student Support Follow-Ups</div>
              <div className="mt-1 text-lg font-bold font-mono text-amber-700 tabular-nums">
                {teacherQueueMetrics.openFollowUps} open
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Review Flagged Students <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/staff?tab=tasks"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mb-2.5">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Academic Responsibilities</div>
              <div className="mt-1 text-lg font-bold font-mono text-slate-900 tabular-nums">
                {teacherQueueMetrics.activeTasks} pending
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Update Tasks <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/complaints"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center mb-2.5">
                <MessageSquareWarning className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Unresolved Parent Queries</div>
              <div className="mt-1 text-lg font-bold font-mono text-slate-900 tabular-nums">
                {teacherQueueMetrics.openQueries} active
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                View Tickets <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          </div>
        </section>
      )}

      {!isEmptySchool && isAccountsStaff && (
        <section className="surface-card rounded-2xl p-5 space-y-3.5">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">Today&apos;s Fee Collection Desk</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Priority fee follow-ups, overdue dues, missing session ledgers, and fee-related parent queries.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Link
              to="/fees?status=overdue"
              className="group p-4 rounded-xl border border-red-200/80 hover:border-red-300 bg-red-50/40 transition-all"
            >
              <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center mb-2.5">
                <IndianRupee className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-red-800">Overdue Fee Accounts</div>
              <div className="mt-1 text-lg font-bold font-mono text-red-700 tabular-nums">
                {accountsQueueMetrics.overdueCount} · {formatINR(accountsQueueMetrics.overdueAmount)}
              </div>
              <div className="mt-1.5 text-xs text-red-800 font-semibold inline-flex items-center gap-1">
                Send Notices / Record Pay <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/fees?status=pending"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center mb-2.5">
                <Clock3 className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Awaiting First Reminder</div>
              <div className="mt-1 text-lg font-bold font-mono text-amber-700 tabular-nums">
                {accountsQueueMetrics.awaitingReminder} accounts
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Open Follow-Up List <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/fees"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mb-2.5">
                <Users className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Students Without Ledger</div>
              <div className="mt-1 text-lg font-bold font-mono text-slate-900 tabular-nums">
                {accountsQueueMetrics.missingLedgers} active
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Bulk Generate Ledgers <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
            <Link
              to="/complaints"
              className="group surface-card-interactive p-4 rounded-xl bg-slate-50/60"
            >
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center mb-2.5">
                <MessageSquareWarning className="w-4 h-4" />
              </div>
              <div className="text-xs font-medium text-slate-600">Accounts &amp; Fee Queries</div>
              <div className="mt-1 text-lg font-bold font-mono text-slate-900 tabular-nums">
                {accountsQueueMetrics.feeQueries} open
              </div>
              <div className="mt-1.5 text-xs text-teal-700 font-semibold inline-flex items-center gap-1">
                Respond to Parents <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* 9 Core Principal KPIs (Animated Counters, Sparklines & Progress Meters) */}
      <section aria-label="Key School Indicators">
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="surface-card rounded-2xl p-4 sm:p-5 animate-pulse h-28 sm:h-32" />
            ))}
          </div>
        ) : (
          <StaggerGrid className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <StaggerItem>
              <Link
                to="/students"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <GraduationCap className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Total Students</span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div className="mt-3 sm:mt-4 text-2xl sm:text-3xl font-bold text-slate-900 font-mono">
                  <AnimatedNumber value={filteredStudents.length} />
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500">
                  {data.classes.length} classes · {data.sections.length} sections
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem>
              <Link
                to="/staff"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Staff Strength</span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div className="mt-3 sm:mt-4 text-2xl sm:text-3xl font-bold text-slate-900 font-mono">
                  <AnimatedNumber value={filteredStaff.length} />
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  {teachingCount} teaching · {nonTeachingCount} support
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem>
              <Link
                to="/students?tab=attendance"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        studentAttToday.pct !== null && studentAttToday.pct < minAttThreshold
                          ? 'bg-red-50 text-red-700'
                          : 'bg-teal-50 text-teal-700'
                      }`}
                    >
                      <UserCheck className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">
                      Student Attendance
                    </span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div className="mt-3 flex items-end justify-between gap-2 sm:gap-3">
                  <div
                    className={`text-xl sm:text-3xl font-bold font-mono tabular-nums ${
                      studentAttToday.pct !== null && studentAttToday.pct < minAttThreshold
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {studentAttToday.pct !== null ? (
                      <AnimatedNumber value={studentAttToday.pct} formatter={(v) => `${v}%`} />
                    ) : (
                      'Unmarked'
                    )}
                  </div>
                  <div className="hidden sm:block w-24 pb-0.5 shrink-0">
                    <MiniSparkBars
                      values={studentAttSpark}
                      labels={trendLabels}
                      barColor="#0D9488"
                      alertBelow={minAttThreshold}
                      height={30}
                    />
                  </div>
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  {studentAttToday.present} present · {studentAttToday.absent} absent
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem>
              <Link
                to="/staff?tab=attendance"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                      <CalendarClock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">
                      Staff Attendance
                    </span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div className="mt-3 flex items-end justify-between gap-2 sm:gap-3">
                  <div className="text-xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
                    {staffAttToday.pct !== null ? (
                      <AnimatedNumber value={staffAttToday.pct} formatter={(v) => `${v}%`} />
                    ) : (
                      'Unmarked'
                    )}
                  </div>
                  <div className="hidden sm:block w-24 pb-0.5 shrink-0">
                    <MiniSparkBars
                      values={staffAttSpark}
                      labels={trendLabels}
                      barColor="#1E293B"
                      height={30}
                    />
                  </div>
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  {staffAttToday.absent} absent · {staffAttToday.late} late
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem>
              {canSeeFinance ? (
                <Link
                  to="/fees"
                  className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                      </div>
                      <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Fees Collected</span>
                    </div>
                    <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <div className="mt-3 sm:mt-4 text-lg sm:text-[26px] font-bold text-emerald-700 font-mono truncate">
                    <AnimatedNumber value={feeSummary.collected} formatter={formatINR} />
                  </div>
                  <div className="mt-2 space-y-1">
                    <ProgressMeter percent={feeSummary.ratePct} colorClass="bg-emerald-600" />
                    <div className="text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
                      {feeSummary.ratePct}% of {formatINR(feeSummary.expected)}
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="surface-card rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between bg-slate-50/80">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-600">Fees Collected</span>
                  </div>
                  <div className="mt-3 sm:mt-4 text-xs sm:text-sm font-medium text-slate-500">Restricted</div>
                  <div className="mt-1 text-[11px] sm:text-xs text-slate-400">Accounts &amp; Principal</div>
                </div>
              )}
            </StaggerItem>

            <StaggerItem>
              {canSeeFinance ? (
                <Link
                  to="/fees?status=overdue"
                  className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          feeSummary.overdueCount > 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <IndianRupee className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                      </div>
                      <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Outstanding Fees</span>
                    </div>
                    <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <div
                    className={`mt-3 sm:mt-4 text-lg sm:text-[26px] font-bold font-mono truncate ${
                      feeSummary.overdueCount > 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    <AnimatedNumber value={feeSummary.outstanding} formatter={formatINR} />
                  </div>
                  <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                    {feeSummary.overdueCount} overdue account{feeSummary.overdueCount === 1 ? '' : 's'}
                  </div>
                </Link>
              ) : (
                <div className="surface-card rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between bg-slate-50/80">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                      <IndianRupee className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-600">Outstanding Fees</span>
                  </div>
                  <div className="mt-3 sm:mt-4 text-xs sm:text-sm font-medium text-slate-500">Restricted</div>
                  <div className="mt-1 text-[11px] sm:text-xs text-slate-400">Accounts &amp; Principal</div>
                </div>
              )}
            </StaggerItem>

            <StaggerItem>
              <Link
                to="/students?tab=attention"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <Award className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Academics</span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div className="mt-3 sm:mt-4 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
                  {academicOverview.avgPct !== null ? (
                    <AnimatedNumber value={academicOverview.avgPct} formatter={(v) => `${v}%`} />
                  ) : (
                    '—'
                  )}
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  <span className={academicOverview.flaggedCount > 0 ? 'text-amber-700 font-semibold' : ''}>
                    {academicOverview.flaggedCount} flagged
                  </span>
                  <span className="hidden sm:inline"> · {academicOverview.latestExamName}</span>
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem>
              <Link
                to="/staff?tab=leave"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        pendingLeavesCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <ClipboardList className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2 sm:truncate">Pending Leaves</span>
                  </div>
                  <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div
                  className={`mt-3 sm:mt-4 text-2xl sm:text-3xl font-bold font-mono ${
                    pendingLeavesCount > 0 ? 'text-amber-700' : 'text-slate-900'
                  }`}
                >
                  <AnimatedNumber value={pendingLeavesCount} />
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  {substituteSlotsToday} substitute slot{substituteSlotsToday === 1 ? '' : 's'}
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem className="col-span-2 lg:col-span-1">
              <Link
                to="/complaints"
                className="group surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        complaintStats.escalatedCount > 0
                          ? 'bg-red-50 text-red-700'
                          : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      <MessageSquareWarning className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight truncate">Parent Complaints</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div
                  className={`mt-3 sm:mt-4 text-2xl sm:text-3xl font-bold font-mono ${
                    complaintStats.escalatedCount > 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  <AnimatedNumber value={complaintStats.unresolvedCount} />
                </div>
                <div className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                  {complaintStats.escalatedCount} escalated to Principal Office
                </div>
              </Link>
            </StaggerItem>
          </StaggerGrid>
        )}
      </section>

      {/* Priority Alerts Table (Action-Oriented: What Happened, Who, Action, Status) */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Priority Alerts</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Attendance, leaves, tasks, fees &amp; complaints.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 shrink-0">
            {filteredPriorityAlerts.length} active
          </span>
        </div>

        {filteredPriorityAlerts.length === 0 ? (
          <div className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">All clear</p>
            <p className="text-xs text-slate-500 mt-1">
              No priority alerts for these filters.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Action-Oriented Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Category &amp; What Happened</th>
                    <th>Responsible</th>
                    <th>Action Needed</th>
                    <th>Status</th>
                    <th className="text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPriorityAlerts.slice(0, 12).map((alert) => {
                    const isBusy = busyAlertId === alert.id;
                    const leaveItem = alert.id.startsWith('leave-')
                      ? leaveMap.get(alert.id.slice('leave-'.length))
                      : undefined;
                    const complaintItem = alert.id.startsWith('complaint-')
                      ? complaintMap.get(alert.id.slice('complaint-'.length))
                      : undefined;
                    const studentFlagItem = alert.id.startsWith('student-')
                      ? flagByStudentMap.get(alert.id.slice('student-'.length))
                      : undefined;

                    return (
                      <tr
                        key={alert.id}
                        onClick={() => setSelectedAlert(alert)}
                        className="cursor-pointer"
                      >
                        <td>
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            <div
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                alert.severity === 'critical'
                                  ? 'bg-red-50 text-red-600'
                                  : 'bg-amber-50 text-amber-600'
                              }`}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </div>
                            <span>{alert.category}</span>
                          </div>
                          <div className="text-slate-600 mt-1 leading-snug pl-8">{alert.whatHappened}</div>
                        </td>
                        <td className="text-slate-700 whitespace-nowrap font-medium">{alert.responsible}</td>
                        <td className="text-slate-600">{alert.actionNeeded}</td>
                        <td className="whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              alert.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {alert.statusLabel}
                          </span>
                        </td>
                        <td className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {leaveItem && leaveItem.status === 'pending' && isPrincipalOrAdmin && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickLeaveDecision(leaveItem, 'approved')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Check className="w-3 h-3" /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickLeaveDecision(leaveItem, 'rejected')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <X className="w-3 h-3" /> Reject
                                </button>
                              </>
                            )}
                            {complaintItem && complaintItem.status !== 'Resolved' && (
                              <>
                                {isPrincipalOrAdmin && complaintItem.status !== 'Escalated' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleQuickComplaintAction(complaintItem, 'escalate')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <AlertOctagon className="w-3 h-3" /> Escalate
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickComplaintAction(complaintItem, 'resolve')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Check className="w-3 h-3" /> Resolve
                                </button>
                              </>
                            )}
                            {studentFlagItem && canRecordAcademics && (
                              <button
                                type="button"
                                onClick={() => openQuickFollowUp(studentFlagItem)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
                              >
                                <ClipboardList className="w-3 h-3" />
                                {studentFlagItem.activeFollowUp ? 'Update' : 'Assign'}
                              </button>
                            )}
                            <Link
                              to={alert.linkPath}
                              className="inline-flex items-center gap-1 px-2 py-1 font-semibold text-teal-700 hover:text-teal-900"
                            >
                              Open <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile-Friendly Priority Alert Cards */}
            <div className="md:hidden divide-y divide-slate-200/80">
              {filteredPriorityAlerts.slice(0, 12).map((alert) => {
                const isBusy = busyAlertId === alert.id;
                const leaveItem = alert.id.startsWith('leave-')
                  ? leaveMap.get(alert.id.slice('leave-'.length))
                  : undefined;
                const complaintItem = alert.id.startsWith('complaint-')
                  ? complaintMap.get(alert.id.slice('complaint-'.length))
                  : undefined;
                const studentFlagItem = alert.id.startsWith('student-')
                  ? flagByStudentMap.get(alert.id.slice('student-'.length))
                  : undefined;

                return (
                  <div
                    key={alert.id}
                    onClick={() => setSelectedAlert(alert)}
                    className="p-4 space-y-2.5 text-xs hover:bg-teal-50/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            alert.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                        {alert.category}
                      </span>
                      <span
                        className={`font-semibold ${
                          alert.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {alert.statusLabel}
                      </span>
                    </div>
                    <p className="text-slate-800 leading-snug">{alert.whatHappened}</p>
                    <div className="text-slate-500">
                      Owner: <strong className="text-slate-700">{alert.responsible}</strong> · {alert.actionNeeded}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                      {leaveItem && leaveItem.status === 'pending' && isPrincipalOrAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickLeaveDecision(leaveItem, 'approved')}
                            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickLeaveDecision(leaveItem, 'rejected')}
                            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                      {complaintItem && complaintItem.status !== 'Resolved' && (
                        <>
                          {isPrincipalOrAdmin && complaintItem.status !== 'Escalated' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickComplaintAction(complaintItem, 'escalate')}
                              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
                            >
                              <AlertOctagon className="w-3.5 h-3.5" /> Escalate
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickComplaintAction(complaintItem, 'resolve')}
                            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" /> Resolve
                          </button>
                        </>
                      )}
                      {studentFlagItem && canRecordAcademics && (
                        <button
                          type="button"
                          onClick={() => openQuickFollowUp(studentFlagItem)}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          {studentFlagItem.activeFollowUp ? 'Update Follow-Up' : 'Assign Follow-Up'}
                        </button>
                      )}
                      <Link
                        to={alert.linkPath}
                        className="ml-auto min-h-[38px] inline-flex items-center gap-1 px-2 font-semibold text-teal-700 hover:text-teal-900"
                      >
                        Open <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Daily / Weekly Operational Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">What Has Improved</h3>
          </div>
          <ul className="mt-3.5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
            {summary.improved.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold mt-px" aria-hidden="true">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Clock3 className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">What Is Pending</h3>
          </div>
          <ul className="mt-3.5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
            {summary.pending.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-amber-600 font-bold mt-px" aria-hidden="true">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900">Requires Principal&apos;s Decision</h3>
          </div>
          <ul className="mt-3.5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
            {summary.decisionsRequired.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-red-600 font-bold mt-px" aria-hidden="true">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Actionable Operational Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Smooth Gradient Area Chart: Attendance Trend */}
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">6-Day Attendance Trend (%)</h3>
              <p className="text-xs text-slate-500 mt-0.5">Click a day to inspect full roll call</p>
            </div>
            <Link to="/students?tab=attendance" className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap">
              Full Roll
            </Link>
          </div>
          <div className="h-56 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={attendanceTrendData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                className="cursor-pointer"
                onClick={(state) => {
                  const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const clicked = idx >= 0 ? attendanceTrendData[idx] : undefined;
                  navigate(clicked?.fullDate ? `/students?tab=attendance&date=${clicked.fullDate}` : '/students?tab=attendance');
                }}
              >
                <defs>
                  <linearGradient id="studentAttGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="staffAttGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1E293B" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1E293B" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ModernChartTooltip valueFormatter={(v) => `${v}%`} />} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Area
                  type="monotone"
                  dataKey="Students"
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  fill="url(#studentAttGrad)"
                  dot={{ r: 3.5, fill: '#0D9488', strokeWidth: 2, stroke: '#fff' }}
                  activeDot={{ r: 5.5, strokeWidth: 2, stroke: '#fff' }}
                />
                <Area
                  type="monotone"
                  dataKey="Staff"
                  stroke="#1E293B"
                  strokeWidth={2.2}
                  fill="url(#staffAttGrad)"
                  dot={{ r: 3, fill: '#1E293B', strokeWidth: 2, stroke: '#fff' }}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Fee Collection by Class (or Subject Performance for Teachers) */}
        {canSeeFinance ? (
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Class-Wise Fee Collection vs. Dues (INR)</h3>
                <p className="text-xs text-slate-500 mt-0.5">Click any class bar to open its fee ledger</p>
              </div>
              <Link to="/fees" className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap">
                Fee Ledger
              </Link>
            </div>
            <div className="h-56 sm:h-64 w-full">
              {classFeeChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No fee data recorded for the selected class/section filter.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={classFeeChartData}
                    margin={{ top: 10, right: 12, left: 6, bottom: 0 }}
                    className="cursor-pointer"
                    onClick={(state) => {
                      const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                      const row = idx >= 0 ? classFeeChartData[idx] : undefined;
                      navigate(row?.classId ? `/fees?classId=${row.classId}` : '/fees');
                    }}
                  >
                    <defs>
                      <linearGradient id="feeCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0D9488" />
                        <stop offset="100%" stopColor="#0F766E" />
                      </linearGradient>
                      <linearGradient id="feeDueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F87171" />
                        <stop offset="100%" stopColor="#DC2626" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="className" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ModernChartTooltip valueFormatter={(v) => formatINR(v)} />} />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                    <Bar dataKey="Collected" fill="url(#feeCollectedGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    <Bar dataKey="Outstanding" fill="url(#feeDueGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        ) : (
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Subject-Wise Academic Averages (%)</h3>
                <p className="text-xs text-slate-500 mt-0.5">{academicOverview.latestExamName}</p>
              </div>
              <Link to="/students?tab=exams" className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap">
                Exam Marks
              </Link>
            </div>
            <div className="h-56 sm:h-64 w-full">
              {subjectPerfChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No exam marks recorded for the selected filters yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={subjectPerfChartData}
                    margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                    className="cursor-pointer"
                    onClick={() => navigate('/students?tab=exams')}
                  >
                    <defs>
                      <linearGradient id="subjectAvgTealGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#14B8A6" />
                        <stop offset="100%" stopColor="#0F766E" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ModernChartTooltip valueFormatter={(v) => `${v}%`} />} />
                    <Bar dataKey="Average" fill="url(#subjectAvgTealGrad)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Subject Performance Bar Chart (for Admin/Principal below Finance chart) */}
      {canSeeFinance && subjectPerfChartData.length > 0 && (
        <section className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Subject-Wise Academic Performance ({academicOverview.latestExamName})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mean percentage score across recorded student assessments
              </p>
            </div>
            <Link to="/students?tab=exams" className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap">
              Explore Academic Insights
            </Link>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={subjectPerfChartData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                className="cursor-pointer"
                onClick={() => navigate('/students?tab=exams')}
              >
                <defs>
                  <linearGradient id="subjectAvgNavyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#334155" />
                    <stop offset="100%" stopColor="#0F172A" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ModernChartTooltip valueFormatter={(v) => `${v}%`} />} />
                <Bar dataKey="Average" fill="url(#subjectAvgNavyGrad)" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Modal: Quick Assign Student Follow-Up directly from Dashboard */}
      <Modal
        open={Boolean(quickFollowUpFlag)}
        title={`Assign Student Follow-Up — ${quickFollowUpFlag?.student.name || ''}`}
        subtitle={
          quickFollowUpFlag
            ? `${quickFollowUpFlag.className} - Sec ${quickFollowUpFlag.sectionName} · ${quickFollowUpFlag.reasons.join(' · ')}`
            : ''
        }
        onClose={() => setQuickFollowUpFlag(null)}
        size="md"
      >
        <form onSubmit={handleSaveQuickFollowUp} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Teacher / Counsellor *</label>
              <select
                value={quickFollowUpForm.assignedStaffId}
                onChange={(e) => {
                  const stf = data.staff.find((s) => s.id === e.target.value);
                  setQuickFollowUpForm({
                    ...quickFollowUpForm,
                    assignedStaffId: e.target.value,
                    assignedStaffName: stf?.name || quickFollowUpForm.assignedStaffName,
                  });
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select staff member...</option>
                {data.staff
                  .filter((s) => s.category === 'teaching')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.designation})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status *</label>
              <select
                value={quickFollowUpForm.status}
                onChange={(e) =>
                  setQuickFollowUpForm({ ...quickFollowUpForm, status: e.target.value as FollowUpStatus })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="support_provided">Support Provided</option>
                <option value="reviewed_closed">Reviewed &amp; Closed</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Follow-Up Date</label>
            <input
              type="date"
              value={quickFollowUpForm.dueDate}
              onChange={(e) => setQuickFollowUpForm({ ...quickFollowUpForm, dueDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Action Plan / Review Notes *</label>
            <textarea
              required
              minLength={3}
              maxLength={800}
              rows={3}
              placeholder="Assign parent call, remedial session, or counsellor check-in..."
              value={quickFollowUpForm.notes}
              onChange={(e) => setQuickFollowUpForm({ ...quickFollowUpForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={quickFollowUpForm.supportProvided}
              onChange={(e) =>
                setQuickFollowUpForm({ ...quickFollowUpForm, supportProvided: e.target.checked })
              }
              className="rounded border-slate-300 text-teal-700"
            />
            Academic or counselling support already provided
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setQuickFollowUpFlag(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={quickFollowUpSaving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
            >
              {quickFollowUpSaving ? 'Saving...' : 'Save Follow-Up'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Slide-Over Detail Drawer for Priority Alerts */}
      <SlideOverDrawer
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title={selectedAlert?.category || 'Alert Details'}
        subtitle={selectedAlert ? `Responsible: ${selectedAlert.responsible}` : undefined}
        badge={
          selectedAlert ? (
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                selectedAlert.severity === 'critical'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {selectedAlert.statusLabel}
            </span>
          ) : null
        }
        footer={
          selectedAlert ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {drawerLeaveItem && drawerLeaveItem.status === 'pending' && isPrincipalOrAdmin && (
                  <>
                    <button
                      type="button"
                      disabled={busyAlertId === selectedAlert.id}
                      onClick={async () => {
                        await handleQuickLeaveDecision(drawerLeaveItem, 'approved');
                        setSelectedAlert(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyAlertId === selectedAlert.id}
                      onClick={async () => {
                        await handleQuickLeaveDecision(drawerLeaveItem, 'rejected');
                        setSelectedAlert(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-xl cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </>
                )}
                {drawerComplaintItem && drawerComplaintItem.status !== 'Resolved' && (
                  <>
                    {isPrincipalOrAdmin && drawerComplaintItem.status !== 'Escalated' && (
                      <button
                        type="button"
                        disabled={busyAlertId === selectedAlert.id}
                        onClick={async () => {
                          await handleQuickComplaintAction(drawerComplaintItem, 'escalate');
                          setSelectedAlert(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-xl cursor-pointer"
                      >
                        <AlertOctagon className="w-3.5 h-3.5" /> Escalate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAlertId === selectedAlert.id}
                      onClick={async () => {
                        await handleQuickComplaintAction(drawerComplaintItem, 'resolve');
                        setSelectedAlert(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Resolve
                    </button>
                  </>
                )}
                {drawerStudentFlag && canRecordAcademics && (
                  <button
                    type="button"
                    onClick={() => {
                      const flag = drawerStudentFlag;
                      setSelectedAlert(null);
                      openQuickFollowUp(flag);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    {drawerStudentFlag.activeFollowUp ? 'Update Follow-Up' : 'Assign Follow-Up'}
                  </button>
                )}
              </div>
              <Link
                to={selectedAlert.linkPath}
                onClick={() => setSelectedAlert(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200/70 rounded-xl"
              >
                Open Module <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : undefined
        }
      >
        {selectedAlert && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/70 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                What Happened
              </div>
              <p className="text-sm font-medium text-slate-900 leading-relaxed">
                {selectedAlert.whatHappened}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-white border border-slate-200/70">
                <div className="text-[11px] text-slate-400 font-medium">Owner</div>
                <div className="text-slate-900 font-semibold mt-1">{selectedAlert.responsible}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-slate-200/70">
                <div className="text-[11px] text-slate-400 font-medium">Action Needed</div>
                <div className="text-slate-900 font-semibold mt-1">{selectedAlert.actionNeeded}</div>
              </div>
            </div>

            {drawerLeaveItem && (
              <div className="p-4 rounded-2xl bg-teal-50/50 border border-teal-200/60 space-y-2">
                <div className="font-semibold text-teal-900">Leave Request Context</div>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div><span className="text-slate-500">Type:</span> {drawerLeaveItem.leaveType}</div>
                  <div><span className="text-slate-500">Days:</span> {drawerLeaveItem.daysCount}</div>
                  <div><span className="text-slate-500">From:</span> {drawerLeaveItem.startDate}</div>
                  <div><span className="text-slate-500">To:</span> {drawerLeaveItem.endDate}</div>
                </div>
                <div className="text-slate-700 pt-1">
                  <span className="text-slate-500">Reason:</span> {drawerLeaveItem.reason}
                </div>
              </div>
            )}

            {drawerComplaintItem && (
              <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/60 space-y-2">
                <div className="font-semibold text-amber-900">
                  Ticket {drawerComplaintItem.ticketNumber} · {drawerComplaintItem.category}
                </div>
                <div className="text-slate-700">
                  <span className="text-slate-500">Parent:</span> {drawerComplaintItem.parentName}
                  {drawerComplaintItem.parentPhone ? ` (${drawerComplaintItem.parentPhone})` : ''}
                </div>
                <div className="text-slate-700">
                  <span className="text-slate-500">Deadline:</span> {drawerComplaintItem.responseDeadline}
                </div>
                <p className="text-slate-800 bg-white/80 rounded-xl p-3 border border-amber-100 leading-relaxed">
                  {drawerComplaintItem.description}
                </p>
              </div>
            )}

            {drawerStudentFlag && (
              <div className="p-4 rounded-2xl bg-red-50/40 border border-red-200/60 space-y-2">
                <div className="font-semibold text-red-900">
                  {drawerStudentFlag.className} - Sec {drawerStudentFlag.sectionName}
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div>
                    <span className="text-slate-500">Attendance:</span>{' '}
                    {drawerStudentFlag.attendancePct !== null ? `${drawerStudentFlag.attendancePct}%` : '—'}
                  </div>
                  <div>
                    <span className="text-slate-500">Latest Score:</span>{' '}
                    {drawerStudentFlag.latestAvgPct !== null ? `${drawerStudentFlag.latestAvgPct}%` : '—'}
                  </div>
                </div>
                <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                  {drawerStudentFlag.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
};

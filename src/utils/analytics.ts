import type {
  AcademicResult,
  AcademicTask,
  AcademicTaskStatus,
  AttendanceRecord,
  Complaint,
  Examination,
  FeePayment,
  FeePaymentStatus,
  LeaveRequest,
  PriorityAlert,
  School,
  SchoolClass,
  Section,
  StaffMember,
  Student,
  StudentAttentionFlag,
  StudentFollowUp,
} from '../types/models';
import { daysBetween, formatINR, todayISO } from './formatters';

export function getFeeBalance(fee: Pick<FeePayment, 'expectedAmount' | 'concessionAmount' | 'paidAmount'>): number {
  const net = Math.max(0, fee.expectedAmount - fee.concessionAmount);
  return Math.max(0, net - fee.paidAmount);
}

export function getEffectiveFeeStatus(
  fee: Pick<FeePayment, 'expectedAmount' | 'concessionAmount' | 'paidAmount' | 'dueDate'> & {
    status?: FeePaymentStatus;
  },
  referenceDate: string = todayISO()
): FeePaymentStatus {
  const net = Math.max(0, fee.expectedAmount - fee.concessionAmount);
  if (net === 0 || fee.paidAmount >= net) return 'paid';
  if (fee.status === 'overdue' || daysBetween(referenceDate, fee.dueDate) < 0) return 'overdue';
  if (fee.paidAmount > 0) return 'partial';
  return 'pending';
}

export function getEffectiveTaskStatus(
  task: Pick<AcademicTask, 'status' | 'dueDate'>,
  referenceDate: string = todayISO()
): AcademicTaskStatus {
  if (task.status === 'verified' || task.status === 'submitted') return task.status;
  if (task.status === 'overdue' || daysBetween(referenceDate, task.dueDate) < 0) return 'overdue';
  return 'pending';
}

export function computeStudentFlags(params: {
  school: School | null;
  students: Student[];
  classes: SchoolClass[];
  sections: Section[];
  attendance: AttendanceRecord[];
  examinations: Examination[];
  results: AcademicResult[];
  followUps: StudentFollowUp[];
}): StudentAttentionFlag[] {
  const { school, students, classes, sections, attendance, examinations, results, followUps } = params;
  const minAttPct = school?.minAttendancePct ?? 75;
  const minPassPct = school?.minPassMarksPct ?? 40;
  const maxConsecAbsent = school?.consecutiveAbsenceDays ?? 3;

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
  const sortedExams = [...examinations].sort((a, b) => a.order - b.order);

  const studentAttMap = new Map<string, AttendanceRecord[]>();
  for (const rec of attendance) {
    if (rec.entityType !== 'student') continue;
    const list = studentAttMap.get(rec.entityId) ?? [];
    list.push(rec);
    studentAttMap.set(rec.entityId, list);
  }

  const studentResultMap = new Map<string, AcademicResult[]>();
  for (const res of results) {
    const list = studentResultMap.get(res.studentId) ?? [];
    list.push(res);
    studentResultMap.set(res.studentId, list);
  }

  const followUpMap = new Map<string, StudentFollowUp>();
  for (const fu of followUps) {
    if (fu.status !== 'reviewed_closed') {
      followUpMap.set(fu.studentId, fu);
    }
  }

  const flags: StudentAttentionFlag[] = [];

  for (const student of students) {
    if (student.status !== 'active') continue;

    const attList = (studentAttMap.get(student.id) ?? []).sort((a, b) => a.date.localeCompare(b.date));
    const totalDaysMarked = attList.length;
    const attendedDays = attList.filter((a) => a.status === 'present' || a.status === 'late' || a.status === 'half_day').length;
    const attendancePct = totalDaysMarked > 0 ? Math.round((attendedDays / totalDaysMarked) * 100) : null;

    // Count trailing consecutive absences from latest date backwards
    let consecutiveAbsences = 0;
    for (let i = attList.length - 1; i >= 0; i--) {
      if (attList[i].status === 'absent') {
        consecutiveAbsences++;
      } else {
        break;
      }
    }

    // Also compute maximum consecutive absence streak in recorded period
    let maxStreak = 0;
    let runningStreak = 0;
    for (const r of attList) {
      if (r.status === 'absent') {
        runningStreak++;
        if (runningStreak > maxStreak) maxStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
    }
    const effectiveConsecutive = Math.max(consecutiveAbsences, maxStreak);

    // Academic results across exams
    const resList = studentResultMap.get(student.id) ?? [];
    const examAverages: { examId: string; avgPct: number }[] = [];
    for (const exam of sortedExams) {
      const examRes = resList.filter((r) => r.examId === exam.id && r.maxMarks > 0);
      if (examRes.length > 0) {
        const avg = Math.round(
          examRes.reduce((sum, r) => sum + (r.marksObtained / r.maxMarks) * 100, 0) / examRes.length
        );
        examAverages.push({ examId: exam.id, avgPct: avg });
      }
    }

    const latestAvgPct = examAverages.length > 0 ? examAverages[examAverages.length - 1].avgPct : null;
    const previousAvgPct = examAverages.length > 1 ? examAverages[examAverages.length - 2].avgPct : null;
    const scoreDropPct =
      latestAvgPct !== null && previousAvgPct !== null ? previousAvgPct - latestAvgPct : null;

    const reasons: string[] = [];
    if (attendancePct !== null && attendancePct < minAttPct) {
      reasons.push(`Attendance ${attendancePct}% (below ${minAttPct}% threshold)`);
    }
    if (effectiveConsecutive >= maxConsecAbsent) {
      reasons.push(`${effectiveConsecutive} consecutive absences (limit: ${maxConsecAbsent})`);
    }
    if (latestAvgPct !== null && latestAvgPct < minPassPct) {
      reasons.push(`Latest exam avg ${latestAvgPct}% (below ${minPassPct}% pass mark)`);
    }
    if (scoreDropPct !== null && scoreDropPct >= 10) {
      reasons.push(`Marks dropped ${scoreDropPct}% (${previousAvgPct}% to ${latestAvgPct}%)`);
    }

    if (reasons.length > 0) {
      const severity: 'high' | 'medium' =
        reasons.length >= 2 ||
        (attendancePct !== null && attendancePct < minAttPct - 10) ||
        (latestAvgPct !== null && latestAvgPct < minPassPct)
          ? 'high'
          : 'medium';

      flags.push({
        student,
        className: classMap.get(student.classId) ?? 'Unassigned',
        sectionName: sectionMap.get(student.sectionId) ?? '',
        attendancePct,
        totalDaysMarked,
        consecutiveAbsences: effectiveConsecutive,
        latestAvgPct,
        previousAvgPct,
        scoreDropPct,
        reasons,
        severity,
        activeFollowUp: followUpMap.get(student.id),
      });
    }
  }

  return flags.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return b.reasons.length - a.reasons.length;
  });
}

export function buildPriorityAlerts(params: {
  today?: string;
  school?: School | null;
  studentFlags: StudentAttentionFlag[];
  leaveRequests: LeaveRequest[];
  academicTasks: AcademicTask[];
  complaints: Complaint[];
  feePayments: FeePayment[];
  staff: StaffMember[];
  classes: SchoolClass[];
  sections: Section[];
}): PriorityAlert[] {
  const {
    today = todayISO(),
    school = null,
    studentFlags,
    leaveRequests,
    academicTasks,
    complaints,
    feePayments,
    staff,
    classes,
    sections,
  } = params;

  const minAttPct = school?.minAttendancePct ?? 75;
  const maxConsecAbsent = school?.consecutiveAbsenceDays ?? 3;

  const alerts: PriorityAlert[] = [];
  const staffMap = new Map(staff.map((s) => [s.id, s.name]));
  const sectionTeacherMap = new Map(sections.map((s) => [s.id, s.classTeacherId ? staffMap.get(s.classTeacherId) : undefined]));
  const classMap = new Map(classes.map((c) => [c.id, c.name]));

  // 1. Escalated or deadline-near/overdue parent complaints
  for (const c of complaints) {
    if (c.status === 'Resolved') continue;
    const daysLeft = daysBetween(today, c.responseDeadline);
    if (c.status === 'Escalated' || daysLeft <= 2) {
      alerts.push({
        id: `complaint-${c.id}`,
        category: 'Parent Complaint',
        severity: c.status === 'Escalated' || daysLeft < 0 ? 'critical' : 'warning',
        whatHappened: `${c.ticketNumber}: ${c.subject} (${c.studentName})`,
        responsible: c.assignedStaffName || c.assignedDepartment,
        actionNeeded:
          c.status === 'Escalated'
            ? 'Principal review & direct parent resolution required'
            : daysLeft < 0
            ? `Response overdue by ${Math.abs(daysLeft)} day(s) — follow up or escalate`
            : `Response deadline in ${daysLeft} day(s) (${c.responseDeadline})`,
        statusLabel: c.status,
        linkPath: `/complaints?ticket=${c.id}`,
        dateContext: c.responseDeadline,
        classId: c.classId,
        department: c.assignedDepartment,
      });
    }
  }

  // 2. Pending staff leave approvals
  for (const lr of leaveRequests.filter((l) => l.status === 'pending')) {
    alerts.push({
      id: `leave-${lr.id}`,
      category: 'Leave Approval',
      severity: daysBetween(today, lr.startDate) <= 1 ? 'critical' : 'warning',
      whatHappened: `${lr.staffName} requested ${lr.daysCount}d ${lr.leaveType} leave (${lr.startDate})`,
      responsible: 'Principal',
      actionNeeded: 'Approve or reject leave and arrange substitute coverage',
      statusLabel: 'Pending Approval',
      linkPath: `/staff?tab=leave`,
      dateContext: lr.startDate,
      department: lr.department,
    });
  }

  // 3. Student early-support flags (using configured school thresholds)
  for (const flag of studentFlags.slice(0, 12)) {
    const teacherName = sectionTeacherMap.get(flag.student.sectionId) || 'Class Teacher';
    const isAttendanceTrigger =
      flag.consecutiveAbsences >= maxConsecAbsent ||
      (flag.attendancePct !== null && flag.attendancePct < minAttPct);
    alerts.push({
      id: `student-${flag.student.id}`,
      category: isAttendanceTrigger ? 'Attendance' : 'Student Support',
      severity: flag.severity === 'high' ? 'critical' : 'warning',
      whatHappened: `${flag.student.name} (${flag.className}${flag.sectionName ? `-${flag.sectionName}` : ''}): ${flag.reasons.join('; ')}`,
      responsible: flag.activeFollowUp?.assignedStaffName || teacherName,
      actionNeeded: flag.activeFollowUp
        ? `Follow-up in progress (${flag.activeFollowUp.status.replace('_', ' ')})`
        : 'Requires human review & teacher/counsellor assignment',
      statusLabel: flag.activeFollowUp ? 'Assigned' : 'Unreviewed Flag',
      linkPath: `/students?tab=attention&student=${flag.student.id}`,
      classId: flag.student.classId,
      sectionId: flag.student.sectionId,
    });
  }

  // 4. Overdue academic tasks (lesson plans / marks entry / report cards)
  for (const task of academicTasks) {
    if (getEffectiveTaskStatus(task, today) !== 'overdue') continue;
    alerts.push({
      id: `task-${task.id}`,
      category: 'Academic Task',
      severity: 'warning',
      whatHappened: `${task.taskType} overdue: ${task.title} (${task.staffName})`,
      responsible: task.staffName,
      actionNeeded: 'Follow up on submission before academic deadline',
      statusLabel: 'Overdue',
      linkPath: `/staff?tab=tasks`,
      dateContext: task.dueDate,
      classId: task.classId,
      department: task.department,
    });
  }

  // 5. Overdue fee summary alert
  const overdueFees = feePayments.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue');
  if (overdueFees.length > 0) {
    const totalOverdueAmt = overdueFees.reduce((sum, f) => sum + getFeeBalance(f), 0);
    const affectedClasses = Array.from(new Set(overdueFees.map((f) => classMap.get(f.classId) || 'Class'))).slice(0, 3);
    alerts.push({
      id: 'fees-overdue-summary',
      category: 'Fee Overdue',
      severity: overdueFees.length >= 3 ? 'critical' : 'warning',
      whatHappened: `${overdueFees.length} student fee account(s) overdue totaling ${formatINR(totalOverdueAmt)} (${affectedClasses.join(', ')})`,
      responsible: 'Accounts Department',
      actionNeeded: 'Review overdue accounts and update parent payment follow-ups',
      statusLabel: `${overdueFees.length} Overdue`,
      linkPath: '/fees?status=overdue',
      department: 'Accounts',
    });
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    return 0;
  });
}

export function buildOperationalSummary(params: {
  todayAttPct: number | null;
  prevAttPct: number | null;
  pendingLeaves: number;
  unresolvedComplaints: number;
  escalatedComplaints: number;
  unreviewedFlags: number;
  collectionRatePct: number;
  overdueTasks: number;
}): {
  improved: string[];
  pending: string[];
  decisionsRequired: string[];
} {
  const {
    todayAttPct,
    prevAttPct,
    pendingLeaves,
    unresolvedComplaints,
    escalatedComplaints,
    unreviewedFlags,
    collectionRatePct,
    overdueTasks,
  } = params;

  const improved: string[] = [];
  if (todayAttPct !== null && prevAttPct !== null && todayAttPct >= prevAttPct) {
    improved.push(
      `Student attendance is at ${todayAttPct}% (${todayAttPct > prevAttPct ? `+${todayAttPct - prevAttPct}% vs prior day` : 'steady vs prior day'}).`
    );
  } else if (todayAttPct !== null && todayAttPct >= 85) {
    improved.push(`Student attendance remains healthy at ${todayAttPct}% today.`);
  }
  if (collectionRatePct >= 60) {
    improved.push(`Fee collection has reached ${collectionRatePct}% of net expected dues.`);
  }
  if (improved.length === 0) {
    improved.push('All operational modules are synced live with school Firestore records.');
  }

  const pending: string[] = [];
  if (overdueTasks > 0) pending.push(`${overdueTasks} teacher academic submission(s) past due date.`);
  if (unresolvedComplaints > 0) pending.push(`${unresolvedComplaints} parent concern(s) open across departments.`);
  if (unreviewedFlags > 0) pending.push(`${unreviewedFlags} flagged student(s) awaiting human review and follow-up assignment.`);
  if (pending.length === 0) pending.push('No overdue operational backlogs across departments.');

  const decisionsRequired: string[] = [];
  if (pendingLeaves > 0) decisionsRequired.push(`Review ${pendingLeaves} pending staff leave request(s) and confirm substitute coverage.`);
  if (escalatedComplaints > 0) decisionsRequired.push(`Step in on ${escalatedComplaints} escalated parent complaint(s) requiring Principal resolution.`);
  if (decisionsRequired.length === 0) decisionsRequired.push('No immediate Principal escalations or pending approvals.');

  return { improved, pending, decisionsRequired };
}

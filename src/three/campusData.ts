import type { SchoolDataset } from '../context/SchoolDataContext';
import type { School, StudentAttentionFlag } from '../types/models';
import { getEffectiveFeeStatus, getFeeBalance } from '../utils/analytics';
import { formatINR, todayISO } from '../utils/formatters';

export type CampusLens = 'overview' | 'attendance' | 'academics' | 'fees' | 'complaints';
export type CampusTimeOfDay = 'morning' | 'noon' | 'golden';
export type CampusCameraPresetId = 'aerial' | 'courtyard' | 'academics' | 'finance' | 'gate';

export interface CampusCameraPreset {
  id: CampusCameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CampusCameraPreset[] = [
  { id: 'aerial', label: 'Aerial', position: [34, 24, 34], target: [0, 1.5, 0] },
  { id: 'courtyard', label: 'Courtyard', position: [0, 8.5, 19], target: [0, 2.2, -3] },
  { id: 'academics', label: 'Academics', position: [-20, 13, -16], target: [-6, 2.6, -7] },
  { id: 'finance', label: 'Finance', position: [24, 11, 14], target: [12, 2.0, 4] },
  { id: 'gate', label: 'Gate', position: [14, 7, 29], target: [0, 1.8, 12] },
];

export interface CampusNodeMetric {
  id: string;
  kind: 'main' | 'class' | 'staff' | 'finance' | 'complaints';
  title: string;
  subtitle: string;
  primaryStatLabel: string;
  primaryStatValue: string;
  secondaryStatLabel: string;
  secondaryStatValue: string;
  tertiaryStatLabel?: string;
  tertiaryStatValue?: string;
  /** 0..1 health score for each lens */
  scores: Record<CampusLens, number>;
  /** Status tone derived from live thresholds */
  status: 'good' | 'warn' | 'critical';
  route: string;
  routeLabel: string;
  classId?: string;
  countBadge?: number;
}

export function scoreToHex(score: number, lens: CampusLens): number {
  if (lens === 'overview') return 0x0d9488;
  if (score >= 0.78) return 0x10b981; // Emerald healthy
  if (score >= 0.55) return 0xf59e0b; // Amber warning
  return 0xef4444; // Red critical
}

export function scoreToStatus(score: number): 'good' | 'warn' | 'critical' {
  if (score >= 0.78) return 'good';
  if (score >= 0.55) return 'warn';
  return 'critical';
}

export interface CampusSnapshot {
  nodes: CampusNodeMetric[];
  summary: {
    studentsCount: number;
    staffCount: number;
    attendancePct: number | null;
    staffAttendancePct: number | null;
    feeCollectionPct: number;
    overdueCount: number;
    openComplaints: number;
    escalatedComplaints: number;
    pendingLeaves: number;
    flaggedStudents: number;
  };
}

export function buildCampusSnapshot(
  data: SchoolDataset,
  studentFlags: StudentAttentionFlag[],
  school: School | null
): CampusSnapshot {
  const today = todayISO();
  const minAtt = school?.minAttendancePct ?? 75;
  const minPass = school?.minPassMarksPct ?? 40;

  // Overall student attendance
  const stuAttAll = data.attendance.filter((a) => a.entityType === 'student');
  const latestStuDate =
    stuAttAll.length > 0
      ? stuAttAll.reduce((m, r) => (r.date > m ? r.date : m), stuAttAll[0].date)
      : today;
  const stuAttToday = stuAttAll.filter((a) => a.date === latestStuDate);
  const overallStuAttPct =
    stuAttToday.length > 0
      ? Math.round((stuAttToday.filter((a) => a.status !== 'absent').length / stuAttToday.length) * 100)
      : null;

  // Overall staff attendance
  const stfAttAll = data.attendance.filter((a) => a.entityType === 'staff');
  const latestStfDate =
    stfAttAll.length > 0
      ? stfAttAll.reduce((m, r) => (r.date > m ? r.date : m), stfAttAll[0].date)
      : today;
  const stfAttToday = stfAttAll.filter((a) => a.date === latestStfDate);
  const overallStfAttPct =
    stfAttToday.length > 0
      ? Math.round((stfAttToday.filter((a) => a.status !== 'absent').length / stfAttToday.length) * 100)
      : null;

  // Overall academics
  const latestExam = data.examinations[data.examinations.length - 1];
  const examRes = data.academicResults.filter(
    (r) => (!latestExam || r.examId === latestExam.id) && r.maxMarks > 0
  );
  const overallAvgPct =
    examRes.length > 0
      ? Math.round((examRes.reduce((s, r) => s + r.marksObtained / r.maxMarks, 0) / examRes.length) * 100)
      : null;

  // Overall fees
  const totalNet = data.feePayments.reduce(
    (s, f) => s + Math.max(0, f.expectedAmount - f.concessionAmount),
    0
  );
  const totalPaid = data.feePayments.reduce((s, f) => s + f.paidAmount, 0);
  const feeCollectionPct = totalNet > 0 ? Math.round((totalPaid / totalNet) * 100) : 100;
  const overdueCount = data.feePayments.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue').length;
  const outstandingTotal = data.feePayments.reduce((s, f) => s + getFeeBalance(f), 0);

  // Complaints & leaves
  const openComplaints = data.complaints.filter((c) => c.status !== 'Resolved').length;
  const escalatedComplaints = data.complaints.filter((c) => c.status === 'Escalated').length;
  const pendingLeaves = data.leaveRequests.filter((l) => l.status === 'pending').length;

  const mainAttScore = overallStuAttPct !== null ? Math.min(1, overallStuAttPct / 100) : 0.85;
  const mainAcadScore = overallAvgPct !== null ? Math.min(1, overallAvgPct / 100) : 0.8;
  const mainFeeScore = Math.min(1, feeCollectionPct / 100);
  const compScore = Math.max(0.15, 1 - openComplaints * 0.12 - escalatedComplaints * 0.25);
  const staffScore =
    overallStfAttPct !== null
      ? Math.max(0.2, Math.min(1, overallStfAttPct / 100 - pendingLeaves * 0.04))
      : Math.max(0.4, 1 - pendingLeaves * 0.1);

  const nodes: CampusNodeMetric[] = [
    {
      id: 'main_block',
      kind: 'main',
      title: school?.name || 'Main Academic Block',
      subtitle: `${data.students.length} Students · ${data.classes.length} Classes`,
      primaryStatLabel: 'Attendance',
      primaryStatValue: overallStuAttPct !== null ? `${overallStuAttPct}%` : '—',
      secondaryStatLabel: 'Exam Avg',
      secondaryStatValue: overallAvgPct !== null ? `${overallAvgPct}%` : '—',
      tertiaryStatLabel: 'Support Flags',
      tertiaryStatValue: String(studentFlags.length),
      scores: {
        overview: (mainAttScore + mainAcadScore) / 2,
        attendance: mainAttScore,
        academics: mainAcadScore,
        fees: mainFeeScore,
        complaints: compScore,
      },
      status: scoreToStatus(
        overallStuAttPct !== null && overallStuAttPct < minAtt ? 0.45 : (mainAttScore + mainAcadScore) / 2
      ),
      route: '/dashboard',
      routeLabel: 'Open Dashboard',
    },
    {
      id: 'staff_villa',
      kind: 'staff',
      title: 'Staff & Admin Wing',
      subtitle: `${data.staff.length} Staff Members`,
      primaryStatLabel: 'Staff Present',
      primaryStatValue: overallStfAttPct !== null ? `${overallStfAttPct}%` : '—',
      secondaryStatLabel: 'Pending Leaves',
      secondaryStatValue: String(pendingLeaves),
      tertiaryStatLabel: 'Substitutes',
      tertiaryStatValue: String(data.substituteAssignments.length),
      scores: {
        overview: staffScore,
        attendance: overallStfAttPct !== null ? overallStfAttPct / 100 : 0.85,
        academics: 0.82,
        fees: mainFeeScore,
        complaints: Math.max(0.25, 1 - pendingLeaves * 0.15),
      },
      status: scoreToStatus(staffScore),
      route: '/staff',
      routeLabel: 'Open Staff Module',
      countBadge: pendingLeaves,
    },
    {
      id: 'finance_atrium',
      kind: 'finance',
      title: 'Accounts & Finance Atrium',
      subtitle: `${data.feePayments.length} Fee Ledgers`,
      primaryStatLabel: 'Collection',
      primaryStatValue: `${feeCollectionPct}%`,
      secondaryStatLabel: 'Outstanding',
      secondaryStatValue: formatINR(outstandingTotal),
      tertiaryStatLabel: 'Overdue',
      tertiaryStatValue: String(overdueCount),
      scores: {
        overview: mainFeeScore,
        attendance: mainAttScore,
        academics: mainAcadScore,
        fees: mainFeeScore,
        complaints: Math.max(0.2, 1 - overdueCount * 0.08),
      },
      status: scoreToStatus(overdueCount > 5 ? Math.min(mainFeeScore, 0.52) : mainFeeScore),
      route: '/fees',
      routeLabel: 'Open Fee Ledger',
      countBadge: overdueCount,
    },
    {
      id: 'complaints_lodge',
      kind: 'complaints',
      title: 'Parent Helpdesk Lodge',
      subtitle: `${data.complaints.length} Total Queries`,
      primaryStatLabel: 'Open Tickets',
      primaryStatValue: String(openComplaints),
      secondaryStatLabel: 'Escalated',
      secondaryStatValue: String(escalatedComplaints),
      tertiaryStatLabel: 'Resolved',
      tertiaryStatValue: String(data.complaints.length - openComplaints),
      scores: {
        overview: compScore,
        attendance: mainAttScore,
        academics: mainAcadScore,
        fees: mainFeeScore,
        complaints: compScore,
      },
      status: scoreToStatus(escalatedComplaints > 0 ? 0.38 : compScore),
      route: '/complaints',
      routeLabel: 'Open Complaints',
      countBadge: openComplaints,
    },
  ];

  // Up to 8 Class Pavilions positioned neatly around the courtyard avenues
  data.classes.slice(0, 8).forEach((cls) => {
    const classStudents = data.students.filter((s) => s.classId === cls.id);
    const stuIds = new Set(classStudents.map((s) => s.id));
    const clsAtt = stuAttToday.filter((a) => stuIds.has(a.entityId));
    const attPct =
      clsAtt.length > 0
        ? Math.round((clsAtt.filter((a) => a.status !== 'absent').length / clsAtt.length) * 100)
        : null;
    const clsRes = examRes.filter((r) => r.classId === cls.id);
    const avgPct =
      clsRes.length > 0
        ? Math.round((clsRes.reduce((s, r) => s + r.marksObtained / r.maxMarks, 0) / clsRes.length) * 100)
        : null;
    const clsFees = data.feePayments.filter((f) => f.classId === cls.id);
    const net = clsFees.reduce((s, f) => s + Math.max(0, f.expectedAmount - f.concessionAmount), 0);
    const paid = clsFees.reduce((s, f) => s + f.paidAmount, 0);
    const feePct = net > 0 ? Math.round((paid / net) * 100) : 100;
    const clsComplaints = data.complaints.filter((c) => c.classId === cls.id && c.status !== 'Resolved').length;
    const clsFlags = studentFlags.filter((f) => f.student.classId === cls.id).length;

    const aScore = attPct !== null ? Math.min(1, attPct / 100) : 0.84;
    const eScore = avgPct !== null ? Math.min(1, avgPct / 100) : 0.78;
    const fScore = Math.min(1, feePct / 100);
    const cScore = Math.max(0.2, 1 - clsComplaints * 0.25);

    const isAttAlert = attPct !== null && attPct < minAtt;
    const isAcadAlert = avgPct !== null && avgPct < minPass;

    nodes.push({
      id: `class_${cls.id}`,
      kind: 'class',
      title: cls.name,
      subtitle: `${classStudents.length} Students · ${clsFlags} Flag${clsFlags === 1 ? '' : 's'}`,
      primaryStatLabel: 'Attendance',
      primaryStatValue: attPct !== null ? `${attPct}%` : '—',
      secondaryStatLabel: 'Avg Score',
      secondaryStatValue: avgPct !== null ? `${avgPct}%` : '—',
      tertiaryStatLabel: 'Fees Paid',
      tertiaryStatValue: `${feePct}%`,
      scores: {
        overview: (aScore + eScore + fScore) / 3,
        attendance: aScore,
        academics: eScore,
        fees: fScore,
        complaints: cScore,
      },
      status: scoreToStatus(isAttAlert || isAcadAlert ? 0.45 : (aScore + eScore + fScore) / 3),
      route: `/fees?classId=${cls.id}`,
      routeLabel: 'Open Class Fees',
      classId: cls.id,
      countBadge: clsFlags,
    });
  });

  return {
    nodes,
    summary: {
      studentsCount: data.students.length,
      staffCount: data.staff.length,
      attendancePct: overallStuAttPct,
      staffAttendancePct: overallStfAttPct,
      feeCollectionPct,
      overdueCount,
      openComplaints,
      escalatedComplaints,
      pendingLeaves,
      flaggedStudents: studentFlags.length,
    },
  };
}

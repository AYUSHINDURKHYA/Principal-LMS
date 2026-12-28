import type { SchoolDataset } from '../context/SchoolDataContext';
import type { School, StudentAttentionFlag } from '../types/models';
import { getEffectiveFeeStatus, getFeeBalance } from '../utils/analytics';
import { formatINR, todayISO } from '../utils/formatters';

export type CampusLens = 'overview' | 'attendance' | 'academics' | 'fees' | 'complaints';
export type CampusTimeOfDay = 'morning' | 'noon' | 'golden';
export type CampusCameraPresetId =
  | 'aerial'
  | 'gate'
  | 'courtyard'
  | 'playground'
  | 'library'
  | 'academics';

export interface CampusCameraPreset {
  id: CampusCameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CampusCameraPreset[] = [
  { id: 'aerial', label: 'Aerial', position: [46, 32, 46], target: [0, 1.5, -2] },
  { id: 'gate', label: 'Arrival Gate', position: [12, 5.2, 34], target: [0, 2.0, 16] },
  { id: 'courtyard', label: 'Courtyard', position: [0, 9.5, 22], target: [0, 2.2, -3] },
  { id: 'playground', label: 'Playground', position: [30, 11.5, 26], target: [16, 1.2, 13.5] },
  { id: 'library', label: 'Library', position: [-28, 9.5, 19], target: [-16, 2.4, 8] },
  { id: 'academics', label: 'Class Wings', position: [0, 19, 10], target: [0, 2.5, -21] },
];

export interface CampusSectionMeta {
  id: string;
  name: string;
  studentCount: number;
  teacherName: string;
  attendancePct: number | null;
}

export type CampusNodeKind =
  | 'main'
  | 'class'
  | 'staff'
  | 'finance'
  | 'complaints'
  | 'library'
  | 'lab_canteen'
  | 'playground';

export interface CampusNodeMetric {
  id: string;
  kind: CampusNodeKind;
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
  wingTier?: 'primary' | 'middle' | 'senior';
  sections?: CampusSectionMeta[];
  studentCount?: number;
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
  classNodes: CampusNodeMetric[];
  summary: {
    studentsCount: number;
    staffCount: number;
    classesCount: number;
    sectionsCount: number;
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

function classRank(name: string, order?: number): number {
  if (typeof order === 'number' && Number.isFinite(order)) return order;
  const lower = name.toLowerCase();
  if (lower.includes('nursery') || lower.includes('pre-nursery')) return -3;
  if (lower.includes('lkg') || lower.includes('kg1') || lower.includes('lower kg')) return -2;
  if (lower.includes('ukg') || lower.includes('kg2') || lower.includes('upper kg')) return -1;
  const match = name.match(/\d+/);
  if (match) return parseInt(match[0], 10);
  return 99;
}

function getWingTier(name: string, index: number): 'primary' | 'middle' | 'senior' {
  const rank = classRank(name);
  if (rank <= 4) return 'primary';
  if (rank <= 8) return 'middle';
  if (rank <= 12) return 'senior';
  if (index < 6) return 'primary';
  if (index < 11) return 'middle';
  return 'senior';
}

export function buildCampusSnapshot(
  data: SchoolDataset,
  studentFlags: StudentAttentionFlag[],
  school: School | null
): CampusSnapshot {
  const today = todayISO();
  const minAtt = school?.minAttendancePct ?? 75;
  const minPass = school?.minPassMarksPct ?? 40;

  // Overall student attendance (use latest marked date so demo data always reads live)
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

  const teachingStaff = data.staff.filter((s) => s.category === 'teaching');

  const mainAttScore = overallStuAttPct !== null ? Math.min(1, overallStuAttPct / 100) : 0.88;
  const mainAcadScore = overallAvgPct !== null ? Math.min(1, overallAvgPct / 100) : 0.82;
  const mainFeeScore = Math.min(1, feeCollectionPct / 100);
  const compScore = Math.max(0.15, 1 - openComplaints * 0.1 - escalatedComplaints * 0.2);
  const staffScore =
    overallStfAttPct !== null
      ? Math.max(0.2, Math.min(1, overallStfAttPct / 100 - pendingLeaves * 0.03))
      : Math.max(0.45, 1 - pendingLeaves * 0.08);

  const nodes: CampusNodeMetric[] = [
    {
      id: 'main_block',
      kind: 'main',
      title: school?.name || 'Main Academic Block',
      subtitle: `${data.students.length} Students · ${data.classes.length} Classes · ${data.sections.length} Sections`,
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
      title: 'Staff & Faculty Wing',
      subtitle: `${data.staff.length} Staff (${teachingStaff.length} Teaching)`,
      primaryStatLabel: 'Staff Present',
      primaryStatValue: overallStfAttPct !== null ? `${overallStfAttPct}%` : '—',
      secondaryStatLabel: 'Pending Leaves',
      secondaryStatValue: String(pendingLeaves),
      tertiaryStatLabel: 'Substitutes',
      tertiaryStatValue: String(data.substituteAssignments.length),
      scores: {
        overview: staffScore,
        attendance: overallStfAttPct !== null ? overallStfAttPct / 100 : 0.88,
        academics: 0.85,
        fees: mainFeeScore,
        complaints: Math.max(0.25, 1 - pendingLeaves * 0.12),
      },
      status: scoreToStatus(staffScore),
      route: '/staff',
      routeLabel: 'Open Staff Module',
      countBadge: pendingLeaves,
    },
    {
      id: 'library_hall',
      kind: 'library',
      title: 'Central Library & Reading Hall',
      subtitle: 'Digital Archive · Study Atrium',
      primaryStatLabel: 'Reading Seats',
      primaryStatValue: String(Math.max(48, Math.round(data.students.length * 0.25))),
      secondaryStatLabel: 'Academic Avg',
      secondaryStatValue: overallAvgPct !== null ? `${overallAvgPct}%` : '—',
      tertiaryStatLabel: 'Active Classes',
      tertiaryStatValue: String(data.classes.length),
      scores: {
        overview: 0.92,
        attendance: mainAttScore,
        academics: mainAcadScore,
        fees: 0.9,
        complaints: 0.95,
      },
      status: 'good',
      route: '/students?tab=exams',
      routeLabel: 'Open Academics',
    },
    {
      id: 'lab_canteen',
      kind: 'lab_canteen',
      title: 'Science Labs & Cafeteria',
      subtitle: 'Physics · Chem · Bio · Dining Patio',
      primaryStatLabel: 'Students Served',
      primaryStatValue: String(data.students.length),
      secondaryStatLabel: 'Exam Avg',
      secondaryStatValue: overallAvgPct !== null ? `${overallAvgPct}%` : '—',
      tertiaryStatLabel: 'Open Tasks',
      tertiaryStatValue: String(data.academicTasks.filter((t) => t.status !== 'verified').length),
      scores: {
        overview: 0.86,
        attendance: mainAttScore,
        academics: mainAcadScore,
        fees: mainFeeScore,
        complaints: compScore,
      },
      status: 'good',
      route: '/students?tab=exams',
      routeLabel: 'View Lab & Exams',
    },
    {
      id: 'playground',
      kind: 'playground',
      title: 'Sports Ground & Playground',
      subtitle: 'Football Pitch · Basketball · Swings',
      primaryStatLabel: 'Present Today',
      primaryStatValue: overallStuAttPct !== null ? `${overallStuAttPct}%` : '—',
      secondaryStatLabel: 'Active Zones',
      secondaryStatValue: '3',
      tertiaryStatLabel: 'Students',
      tertiaryStatValue: String(data.students.length),
      scores: {
        overview: 0.94,
        attendance: mainAttScore,
        academics: 0.88,
        fees: 0.9,
        complaints: 0.95,
      },
      status: 'good',
      route: '/students?tab=attendance',
      routeLabel: 'Open Attendance',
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
        complaints: Math.max(0.2, 1 - overdueCount * 0.05),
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

  // ALL live classes sorted cleanly (Nursery -> LKG -> UKG -> Class 1 -> Class 12 -> beyond!)
  const sortedClasses = [...data.classes].sort((a, b) => {
    const ra = classRank(a.name, a.order);
    const rb = classRank(b.name, b.order);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });

  const classNodes: CampusNodeMetric[] = [];

  sortedClasses.forEach((cls, idx) => {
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

    const rawSections = data.sections
      .filter((s) => s.classId === cls.id)
      .sort((a, b) => a.name.localeCompare(b.name));

    const sections: CampusSectionMeta[] =
      rawSections.length > 0
        ? rawSections.map((sec, sIdx) => {
            const secStudents = classStudents.filter((st) => st.sectionId === sec.id);
            const secIds = new Set(secStudents.map((st) => st.id));
            const secAtt = stuAttToday.filter((a) => secIds.has(a.entityId));
            const secAttPct =
              secAtt.length > 0
                ? Math.round((secAtt.filter((a) => a.status !== 'absent').length / secAtt.length) * 100)
                : attPct;
            const teacher =
              teachingStaff[(idx * 2 + sIdx) % Math.max(1, teachingStaff.length)]?.name ||
              'Class Teacher';
            return {
              id: sec.id,
              name: sec.name,
              studentCount: secStudents.length,
              teacherName: teacher,
              attendancePct: secAttPct,
            };
          })
        : [
            {
              id: 'default',
              name: 'A',
              studentCount: classStudents.length,
              teacherName:
                teachingStaff[idx % Math.max(1, teachingStaff.length)]?.name || 'Class Teacher',
              attendancePct: attPct,
            },
          ];

    const aScore = attPct !== null ? Math.min(1, attPct / 100) : 0.86;
    const eScore = avgPct !== null ? Math.min(1, avgPct / 100) : 0.8;
    const fScore = Math.min(1, feePct / 100);
    const cScore = Math.max(0.2, 1 - clsComplaints * 0.25);

    const isAttAlert = attPct !== null && attPct < minAtt;
    const isAcadAlert = avgPct !== null && avgPct < minPass;

    const sectionSummary =
      sections.length === 1 ? `Sec ${sections[0].name}` : `${sections.length} Sections`;

    const node: CampusNodeMetric = {
      id: `class_${cls.id}`,
      kind: 'class',
      title: cls.name,
      subtitle: `${classStudents.length} Students · ${sectionSummary}`,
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
      wingTier: getWingTier(cls.name, idx),
      sections,
      studentCount: classStudents.length,
      countBadge: clsFlags,
    };

    nodes.push(node);
    classNodes.push(node);
  });

  return {
    nodes,
    classNodes,
    summary: {
      studentsCount: data.students.length,
      staffCount: data.staff.length,
      classesCount: data.classes.length,
      sectionsCount: data.sections.length,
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

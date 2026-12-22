import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'school_admin' | 'principal' | 'teacher' | 'accounts_staff' | 'pending';
export type OperationalUserRole = 'school_admin' | 'principal' | 'teacher' | 'accounts_staff';
export type UserStatus = 'active' | 'pending_approval' | 'disabled';

export interface School {
  id: string;
  name: string;
  code: string;
  board?: string;
  academicSession: string;
  address?: string;
  phone?: string;
  email?: string;
  principalName?: string;
  minAttendancePct: number;
  minPassMarksPct: number;
  consecutiveAbsenceDays: number;
  isDemo: boolean;
  ownerUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  schoolId: string;
  schoolName?: string;
  registrationMethod?: string;
  role: UserRole;
  status: UserStatus;
  assignedClassIds: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserInvite {
  id: string;
  email: string;
  schoolId: string;
  role: UserRole;
  assignedClassIds: string[];
  status: 'pending' | 'accepted';
  invitedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SchoolClass {
  id: string;
  schoolId: string;
  name: string;
  order: number;
  academicSession: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Section {
  id: string;
  schoolId: string;
  classId: string;
  name: string;
  classTeacherId?: string;
  roomNumber?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Subject {
  id: string;
  schoolId: string;
  name: string;
  code: string;
  department: string;
  maxMarks: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffMember {
  id: string;
  schoolId: string;
  employeeCode: string;
  name: string;
  category: 'teaching' | 'non_teaching';
  designation: string;
  department: string;
  email?: string;
  phone?: string;
  assignedClasses?: string[];
  subjects?: string[];
  joinDate?: string;
  status: 'active' | 'on_leave' | 'inactive';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Student {
  id: string;
  schoolId: string;
  admissionNo: string;
  rollNo: string;
  name: string;
  classId: string;
  sectionId: string;
  gender?: 'Male' | 'Female' | 'Other';
  guardianName: string;
  guardianPhone: string;
  guardianEmail?: string;
  feeCategory?: 'Regular' | 'Scholarship' | 'Concession';
  status: 'active' | 'transferred' | 'inactive';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'half_day';

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  entityType: 'student' | 'staff';
  entityId: string;
  entityName: string;
  classId?: string;
  sectionId?: string;
  department?: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  arrivalTime?: string;
  remarks?: string;
  recordedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type LeaveType = 'Casual' | 'Medical' | 'Earned' | 'Emergency' | 'Official Duty';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveRequest {
  id: string;
  schoolId: string;
  staffId: string;
  staffName: string;
  department?: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  supportingInfo?: string;
  status: LeaveStatus;
  reviewedBy?: string;
  reviewNotes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SubstituteAssignment {
  id: string;
  schoolId: string;
  date: string;
  absentStaffId: string;
  absentStaffName: string;
  substituteStaffId: string;
  substituteStaffName: string;
  classId: string;
  sectionId?: string;
  period: string;
  subjectName: string;
  status: 'assigned' | 'completed' | 'cancelled';
  notes?: string;
  assignedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AcademicTaskType = 'Lesson Plan' | 'Marks Entry' | 'Report Card' | 'Syllabus Review';
export type AcademicTaskStatus = 'pending' | 'submitted' | 'overdue' | 'verified';

export interface AcademicTask {
  id: string;
  schoolId: string;
  staffId: string;
  staffName: string;
  department?: string;
  taskType: AcademicTaskType;
  title: string;
  classId?: string;
  subjectName?: string;
  dueDate: string;
  status: AcademicTaskStatus;
  remarks?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Examination {
  id: string;
  schoolId: string;
  name: string;
  term: string;
  academicSession?: string;
  startDate: string;
  endDate?: string;
  maxMarks: number;
  order: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AcademicResult {
  id: string;
  schoolId: string;
  examId: string;
  examName: string;
  studentId: string;
  studentName: string;
  classId: string;
  sectionId: string;
  subjectId?: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  remarks?: string;
  recordedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type FollowUpStatus = 'open' | 'in_progress' | 'support_provided' | 'reviewed_closed';

export interface StudentFollowUp {
  id: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  classId: string;
  sectionId?: string;
  triggerRule: string;
  assignedStaffId?: string;
  assignedStaffName: string;
  notes: string;
  supportProvided: boolean;
  status: FollowUpStatus;
  dueDate?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ComplaintCategory = 'Academic' | 'Transport' | 'Fees' | 'Discipline' | 'Facilities' | 'General';
export type ComplaintDepartment = 'Class Teacher' | 'Accounts' | 'Transport' | 'Administration' | 'Principal Office';
export type ComplaintStatus = 'New' | 'In Progress' | 'Waiting for Parent' | 'Resolved' | 'Escalated';
export type ComplaintPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export interface ComplaintHistoryEntry {
  date: string;
  actorName: string;
  actorRole: string;
  status: ComplaintStatus;
  note: string;
}

export interface Complaint {
  id: string;
  schoolId: string;
  ticketNumber: string;
  parentName: string;
  parentPhone?: string;
  studentId?: string;
  studentName: string;
  classId?: string;
  category: ComplaintCategory;
  subject: string;
  description: string;
  dateReceived: string;
  responseDeadline: string;
  assignedDepartment: ComplaintDepartment;
  assignedStaffId?: string;
  assignedStaffName?: string;
  priority?: ComplaintPriority;
  status: ComplaintStatus;
  escalationReason?: string;
  history: ComplaintHistoryEntry[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FeeStructure {
  id: string;
  schoolId: string;
  classId: string;
  className: string;
  academicSession: string;
  tuitionFee: number;
  transportFee?: number;
  activityFee?: number;
  labFee?: number;
  totalAnnualFee: number;
  instalmentsCount: number;
  dueDate: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type FeePaymentStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type FeeFollowUpStatus = 'none' | 'reminder_sent' | 'promised_date' | 'escalated';

export interface FeeTransaction {
  receiptNumber: string;
  date: string;
  amount: number;
  mode: 'Cash' | 'UPI Reference' | 'Cheque' | 'Bank Transfer';
  referenceNo: string;
  instalmentLabel: string;
  recordedByName: string;
  notes?: string;
}

export interface FeePayment {
  id: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  admissionNo?: string;
  classId: string;
  sectionId?: string;
  academicSession?: string;
  expectedAmount: number;
  concessionAmount: number;
  concessionReason?: string;
  paidAmount: number;
  dueDate: string;
  instalmentPlan?: string;
  status: FeePaymentStatus;
  followUpStatus: FeeFollowUpStatus;
  followUpNotes?: string;
  transactions: FeeTransaction[];
  recordedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SchoolNotification {
  id: string;
  schoolId: string;
  title: string;
  message: string;
  category: 'attendance' | 'leave' | 'complaint' | 'fee' | 'academic' | 'system';
  severity: 'info' | 'warning' | 'critical';
  targetRoles: UserRole[];
  linkPath?: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  schoolId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  module: string;
  action: string;
  summary: string;
  targetId?: string;
  createdAt?: Timestamp;
}

export interface StudentAttentionFlag {
  student: Student;
  className: string;
  sectionName: string;
  attendancePct: number | null;
  totalDaysMarked: number;
  consecutiveAbsences: number;
  latestAvgPct: number | null;
  previousAvgPct: number | null;
  scoreDropPct: number | null;
  reasons: string[];
  severity: 'high' | 'medium';
  activeFollowUp?: StudentFollowUp;
}

export interface PriorityAlert {
  id: string;
  category: 'Attendance' | 'Leave Approval' | 'Academic Task' | 'Parent Complaint' | 'Fee Overdue' | 'Student Support';
  severity: 'critical' | 'warning';
  whatHappened: string;
  responsible: string;
  actionNeeded: string;
  statusLabel: string;
  linkPath: string;
  dateContext?: string;
  classId?: string;
  sectionId?: string;
  department?: string;
}

export type AutomationTaskStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'accepted'
  | 'delivered'
  | 'bounced'
  | 'failed';
export type AutomationOverallStatus = 'processing' | 'completed' | 'partial_failure' | 'failed';

export type TimestampLike = Timestamp | string | null;

export interface AutomationStepRecord {
  status: AutomationTaskStatus;
  attempts: number;
  completedAt?: TimestampLike;
  lastAttemptAt?: TimestampLike;
  errorMessage?: string | null;
  externalId?: string | null;
  details?: string | null;
  lastWebhookEvent?: string | null;
}

export interface SignupAutomationRecord {
  uid: string;
  email: string;
  fullName: string;
  registrationMethod: string;
  schoolId: string;
  schoolName?: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationUtcIso?: string | null;
  overallStatus: AutomationOverallStatus;
  googleSheets: AutomationStepRecord;
  welcomeEmail: AutomationStepRecord;
  lastEventId?: string;
  lastExecutionAt?: TimestampLike;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export type GoogleSheetAccessStatus =
  | 'verified'
  | 'unconfigured'
  | 'permission_denied'
  | 'not_found'
  | 'error';

export interface AutomationHealthStatus {
  runtime: 'vercel_serverless';
  architecture: 'spark_apps_script_resend';
  deployed: boolean;
  appsScriptConfigured: boolean;
  appsScriptSecretConfigured: boolean;
  googleSheetConfigured: boolean;
  googleSheetId: string;
  googleSheetTabName: string;
  googleSheetAccessStatus?: GoogleSheetAccessStatus;
  googleSheetAccessMessage?: string;
  resendApiKeyConfigured: boolean;
  resendFromEmailConfigured: boolean;
  resendFromEmailPreview?: string;
  resendWebhookSecretConfigured: boolean;
  resendWebhookUrl?: string;
  cronSecretConfigured: boolean;
  displayTimezone: string;
  firestoreDatabaseId: string;
  missingRequirements: string[];
}

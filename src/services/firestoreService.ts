import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  AcademicResult,
  AcademicTask,
  AppUser,
  AttendanceRecord,
  AuditLog,
  Complaint,
  Examination,
  FeePayment,
  FeeStructure,
  LeaveRequest,
  School,
  SchoolClass,
  SchoolNotification,
  Section,
  StaffMember,
  Student,
  StudentFollowUp,
  Subject,
  SubstituteAssignment,
  UserInvite,
  UserRole,
} from '../types/models';

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export async function fetchSchoolCollection<T>(
  collectionName: string,
  schoolId: string,
  maxDocs = 500
): Promise<T[]> {
  try {
    const q = query(
      collection(db, collectionName),
      where('schoolId', '==', schoolId),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function getSchoolById(schoolId: string): Promise<School | null> {
  try {
    const snap = await getDoc(doc(db, 'schools', schoolId));
    if (!snap.exists()) return null;
    return { ...(snap.data() as School), id: snap.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `schools/${schoolId}`);
  }
}

export async function createSchoolRecord(
  schoolId: string,
  data: Omit<School, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'schools', schoolId),
      stripUndefined({
        ...data,
        id: schoolId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolId}`);
  }
}

export async function updateSchoolRecord(
  schoolId: string,
  patch: Partial<
    Pick<
      School,
      | 'name'
      | 'code'
      | 'board'
      | 'academicSession'
      | 'address'
      | 'phone'
      | 'email'
      | 'principalName'
      | 'minAttendancePct'
      | 'minPassMarksPct'
      | 'consecutiveAbsenceDays'
    >
  >
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'schools', schoolId),
      stripUndefined({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolId}`);
  }
}

export async function createAuditLog(params: {
  schoolId: string;
  actorName: string;
  actorRole: UserRole;
  module: string;
  action: string;
  summary: string;
  targetId?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = generateDocId('log');
  try {
    await setDoc(
      doc(db, 'auditLogs', id),
      stripUndefined({
        schoolId: params.schoolId,
        actorUid: uid,
        actorName: params.actorName.slice(0, 120),
        actorRole: params.actorRole,
        module: params.module.slice(0, 64),
        action: params.action.slice(0, 80),
        summary: params.summary.slice(0, 400),
        targetId: params.targetId?.slice(0, 128),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    // Non-blocking fallback log if audit write fails, but still report structured context
    console.warn('Audit log write skipped:', error);
  }
}

export async function createSchoolNotification(params: {
  schoolId: string;
  title: string;
  message: string;
  category: SchoolNotification['category'];
  severity: SchoolNotification['severity'];
  targetRoles: UserRole[];
  linkPath?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = generateDocId('ntf');
  try {
    await setDoc(
      doc(db, 'notifications', id),
      stripUndefined({
        schoolId: params.schoolId,
        title: params.title.slice(0, 140),
        message: params.message.slice(0, 400),
        category: params.category,
        severity: params.severity,
        targetRoles: params.targetRoles.slice(0, 4),
        linkPath: params.linkPath?.slice(0, 160),
        isRead: false,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    console.warn('Notification create warning:', error);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function clearReadNotifications(notificationIds: string[]): Promise<void> {
  const targets = notificationIds.slice(0, 50);
  if (targets.length === 0) return;
  try {
    const batch = writeBatch(db);
    targets.forEach((id) => {
      batch.delete(doc(db, 'notifications', id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'notifications');
  }
}

// Generic create/update/delete for standard school collections
export async function createEntityDoc(
  collectionName: string,
  idPrefix: string,
  payload: Record<string, unknown>,
  explicitId?: string
): Promise<string> {
  const id = explicitId || generateDocId(idPrefix);
  try {
    await setDoc(
      doc(db, collectionName, id),
      stripUndefined({
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${collectionName}/${id}`);
  }
}

export async function updateEntityDoc(
  collectionName: string,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, collectionName, id),
      stripUndefined({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${id}`);
  }
}

export async function deleteEntityDoc(collectionName: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, collectionName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${id}`);
  }
}

// User & Invite Management
export async function createUserInvite(params: {
  email: string;
  schoolId: string;
  role: UserRole;
  assignedClassIds: string[];
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  const normalizedEmail = params.email.trim().toLowerCase();
  const ref = doc(db, 'userInvites', normalizedEmail);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        role: params.role,
        assignedClassIds: params.assignedClassIds.slice(0, 30),
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: normalizedEmail,
        schoolId: params.schoolId,
        role: params.role,
        assignedClassIds: params.assignedClassIds.slice(0, 30),
        status: 'pending',
        invitedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userInvites/${normalizedEmail}`);
  }
}

export async function deleteUserInvite(emailId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'userInvites', emailId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userInvites/${emailId}`);
  }
}

export async function updateSchoolUserRole(
  uid: string,
  patch: Partial<Pick<AppUser, 'role' | 'status' | 'assignedClassIds' | 'displayName'>>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefined({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// Batch Attendance Upsert
export async function saveAttendanceBatch(
  entries: {
    id: string;
    exists: boolean;
    schoolId: string;
    entityType: 'student' | 'staff';
    entityId: string;
    entityName: string;
    classId?: string;
    sectionId?: string;
    department?: string;
    date: string;
    status: AttendanceRecord['status'];
    arrivalTime?: string;
    remarks?: string;
  }[]
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  try {
    const chunkSize = 350;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(db, 'attendance', item.id);
        if (item.exists) {
          batch.update(
            ref,
            stripUndefined({
              status: item.status,
              arrivalTime: item.arrivalTime ?? '',
              remarks: item.remarks ?? '',
              recordedBy: uid,
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          batch.set(
            ref,
            stripUndefined({
              schoolId: item.schoolId,
              entityType: item.entityType,
              entityId: item.entityId,
              entityName: item.entityName.slice(0, 120),
              classId: item.classId,
              sectionId: item.sectionId,
              department: item.department,
              date: item.date,
              status: item.status,
              arrivalTime: item.arrivalTime ?? '',
              remarks: item.remarks ?? '',
              recordedBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'attendance');
  }
}

// Batch Fee Ledger Creation (Zero Duplicates, Strictly Validated for firestore.rules)
export async function createFeeLedgersBatch(
  ledgers: {
    schoolId: string;
    studentId: string;
    studentName: string;
    admissionNo?: string;
    classId: string;
    sectionId?: string;
    academicSession: string;
    expectedAmount: number;
    concessionAmount: number;
    concessionReason?: string;
    dueDate: string;
    instalmentPlan?: string;
    status: FeePayment['status'];
  }[]
): Promise<{ createdCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  if (ledgers.length === 0) return { createdCount: 0 };

  try {
    const chunkSize = 350;
    for (let i = 0; i < ledgers.length; i += chunkSize) {
      const chunk = ledgers.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = generateDocId('fp');
        const ref = doc(db, 'feePayments', id);
        batch.set(
          ref,
          stripUndefined({
            schoolId: item.schoolId,
            studentId: item.studentId,
            studentName: item.studentName.slice(0, 120),
            admissionNo: item.admissionNo?.slice(0, 32),
            classId: item.classId,
            sectionId: item.sectionId,
            academicSession: item.academicSession.slice(0, 32),
            expectedAmount: item.expectedAmount,
            concessionAmount: item.concessionAmount,
            concessionReason: (item.concessionReason || '').slice(0, 200),
            paidAmount: 0,
            dueDate: item.dueDate.slice(0, 16),
            instalmentPlan: (item.instalmentPlan || 'Quarterly (4 Instalments)').slice(0, 100),
            status: item.status,
            followUpStatus: 'none',
            followUpNotes: '',
            transactions: [],
            recordedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      await batch.commit();
    }
    return { createdCount: ledgers.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'feePayments');
  }
}

// Generic chunked batch create for CSV imports (students, staff, academicResults)
export async function createEntitiesBatch(
  collectionName: string,
  idPrefix: string,
  items: Record<string, unknown>[],
  attachRecordedBy = false
): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  if (items.length === 0) return 0;

  try {
    const chunkSize = 350;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(db, collectionName, generateDocId(idPrefix));
        batch.set(
          ref,
          stripUndefined({
            ...item,
            ...(attachRecordedBy ? { recordedBy: uid } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      await batch.commit();
    }
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionName);
  }
}

// Batch mark fee reminders as sent (strictly obeys firestore.rules affectedKeys)
export async function markFeeRemindersBatch(
  updates: { id: string; followUpNotes: string }[]
): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  if (updates.length === 0) return 0;

  try {
    const chunkSize = 350;
    for (let i = 0; i < updates.length; i += chunkSize) {
      const chunk = updates.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(db, 'feePayments', item.id);
        batch.update(ref, {
          followUpStatus: 'reminder_sent',
          followUpNotes: item.followUpNotes.slice(0, 300),
          recordedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return updates.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'feePayments');
  }
}

// Convenience typed collection fetchers
export const loadAllSchoolData = async (schoolId: string, role: UserRole) => {
  const canSeeFinance = role === 'school_admin' || role === 'principal' || role === 'accounts_staff';
  const canSeeAdminLogs = role === 'school_admin' || role === 'principal';
  const canSeeInvites = role === 'school_admin';

  const [
    classes,
    sections,
    subjects,
    staff,
    students,
    attendance,
    leaveRequests,
    substituteAssignments,
    academicTasks,
    examinations,
    academicResults,
    studentFollowUps,
    complaints,
    feeStructures,
    feePayments,
    notifications,
    auditLogs,
    users,
    userInvites,
  ] = await Promise.all([
    fetchSchoolCollection<SchoolClass>('classes', schoolId, 100),
    fetchSchoolCollection<Section>('sections', schoolId, 200),
    fetchSchoolCollection<Subject>('subjects', schoolId, 100),
    fetchSchoolCollection<StaffMember>('staff', schoolId, 250),
    fetchSchoolCollection<Student>('students', schoolId, 500),
    fetchSchoolCollection<AttendanceRecord>('attendance', schoolId, 2500),
    fetchSchoolCollection<LeaveRequest>('leaveRequests', schoolId, 200),
    fetchSchoolCollection<SubstituteAssignment>('substituteAssignments', schoolId, 200),
    fetchSchoolCollection<AcademicTask>('academicTasks', schoolId, 200),
    fetchSchoolCollection<Examination>('examinations', schoolId, 50),
    fetchSchoolCollection<AcademicResult>('academicResults', schoolId, 2500),
    fetchSchoolCollection<StudentFollowUp>('studentFollowUps', schoolId, 250),
    fetchSchoolCollection<Complaint>('complaints', schoolId, 250),
    canSeeFinance ? fetchSchoolCollection<FeeStructure>('feeStructures', schoolId, 100) : Promise.resolve([]),
    canSeeFinance ? fetchSchoolCollection<FeePayment>('feePayments', schoolId, 500) : Promise.resolve([]),
    fetchSchoolCollection<SchoolNotification>('notifications', schoolId, 100),
    canSeeAdminLogs ? fetchSchoolCollection<AuditLog>('auditLogs', schoolId, 200) : Promise.resolve([]),
    canSeeAdminLogs && !schoolId.startsWith('demo_')
      ? fetchSchoolCollection<AppUser>('users', schoolId, 100)
      : Promise.resolve([]),
    canSeeInvites && !schoolId.startsWith('demo_')
      ? fetchSchoolCollection<UserInvite>('userInvites', schoolId, 100)
      : Promise.resolve([]),
  ]);

  return {
    classes: classes.sort((a, b) => a.order - b.order),
    sections,
    subjects,
    staff,
    students,
    attendance,
    leaveRequests,
    substituteAssignments,
    academicTasks,
    examinations: examinations.sort((a, b) => a.order - b.order),
    academicResults,
    studentFollowUps,
    complaints,
    feeStructures,
    feePayments,
    notifications,
    auditLogs,
    users,
    userInvites,
  };
};

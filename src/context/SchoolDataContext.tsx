import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from './AuthContext';
import { loadAllSchoolData } from '../services/firestoreService';
import { buildPriorityAlerts, computeStudentFlags } from '../utils/analytics';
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
  PriorityAlert,
  SchoolClass,
  SchoolNotification,
  Section,
  StaffMember,
  Student,
  StudentAttentionFlag,
  StudentFollowUp,
  Subject,
  SubstituteAssignment,
  UserInvite,
} from '../types/models';

export interface SchoolDataset {
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  staff: StaffMember[];
  students: Student[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  substituteAssignments: SubstituteAssignment[];
  academicTasks: AcademicTask[];
  examinations: Examination[];
  academicResults: AcademicResult[];
  studentFollowUps: StudentFollowUp[];
  complaints: Complaint[];
  feeStructures: FeeStructure[];
  feePayments: FeePayment[];
  notifications: SchoolNotification[];
  auditLogs: AuditLog[];
  users: AppUser[];
  userInvites: UserInvite[];
}

const EMPTY_DATA: SchoolDataset = {
  classes: [],
  sections: [],
  subjects: [],
  staff: [],
  students: [],
  attendance: [],
  leaveRequests: [],
  substituteAssignments: [],
  academicTasks: [],
  examinations: [],
  academicResults: [],
  studentFollowUps: [],
  complaints: [],
  feeStructures: [],
  feePayments: [],
  notifications: [],
  auditLogs: [],
  users: [],
  userInvites: [],
};

interface SchoolDataContextValue {
  data: SchoolDataset;
  loading: boolean;
  error: string | null;
  lastSyncedAt: Date | null;
  refreshData: () => Promise<void>;
  studentFlags: StudentAttentionFlag[];
  priorityAlerts: PriorityAlert[];
  unreadNotificationsCount: number;
}

const SchoolDataContext = createContext<SchoolDataContextValue | null>(null);

export const SchoolDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeSchool, appUser, gateState } = useAuth();
  const [data, setData] = useState<SchoolDataset>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const activeSchoolId = activeSchool?.id ?? null;
  const userRole = appUser?.role ?? null;

  const refreshData = useCallback(async () => {
    if (!activeSchoolId || !userRole || gateState !== 'authorized') {
      setData(EMPTY_DATA);
      setLastSyncedAt(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const loaded = await loadAllSchoolData(activeSchoolId, userRole);
      setData(loaded);
      setLastSyncedAt(new Date());
    } catch (err) {
      console.error('Failed loading school data:', err);
      setError(err instanceof Error ? err.message : 'Unable to load school records from Firestore.');
    } finally {
      setLoading(false);
    }
  }, [activeSchoolId, userRole, gateState]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Real-time Firestore sync for high-velocity operational collections (alerts, leaves, complaints, tasks, follow-ups, fees)
  useEffect(() => {
    if (!activeSchoolId || !userRole || gateState !== 'authorized') {
      return;
    }

    const canSeeFinance =
      userRole === 'school_admin' || userRole === 'principal' || userRole === 'accounts_staff';

    const unsubscribers: (() => void)[] = [];

    const subscribeCollection = <K extends keyof SchoolDataset>(
      collectionName: string,
      key: K,
      maxDocs: number
    ) => {
      const q = query(
        collection(db, collectionName),
        where('schoolId', '==', activeSchoolId),
        limit(maxDocs)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })
          ) as SchoolDataset[K];
          setData((prev) => ({ ...prev, [key]: items }));
          setLastSyncedAt(new Date());
        },
        (err) => {
          console.error(`Live sync error on ${collectionName}:`, err);
          setError((prev) => prev || `Live sync warning (${collectionName}): ${err.message}`);
        }
      );
      unsubscribers.push(unsub);
    };

    subscribeCollection('leaveRequests', 'leaveRequests', 200);
    subscribeCollection('complaints', 'complaints', 250);
    subscribeCollection('notifications', 'notifications', 100);
    subscribeCollection('academicTasks', 'academicTasks', 200);
    subscribeCollection('studentFollowUps', 'studentFollowUps', 250);
    if (canSeeFinance) {
      subscribeCollection('feePayments', 'feePayments', 500);
    }

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [activeSchoolId, userRole, gateState]);

  const studentFlags = useMemo(
    () =>
      computeStudentFlags({
        school: activeSchool,
        students: data.students,
        classes: data.classes,
        sections: data.sections,
        attendance: data.attendance,
        examinations: data.examinations,
        results: data.academicResults,
        followUps: data.studentFollowUps,
      }),
    [
      activeSchool,
      data.students,
      data.classes,
      data.sections,
      data.attendance,
      data.examinations,
      data.academicResults,
      data.studentFollowUps,
    ]
  );

  const priorityAlerts = useMemo(
    () =>
      buildPriorityAlerts({
        school: activeSchool,
        studentFlags,
        leaveRequests: data.leaveRequests,
        academicTasks: data.academicTasks,
        complaints: data.complaints,
        feePayments: data.feePayments,
        staff: data.staff,
        classes: data.classes,
        sections: data.sections,
      }),
    [
      activeSchool,
      studentFlags,
      data.leaveRequests,
      data.academicTasks,
      data.complaints,
      data.feePayments,
      data.staff,
      data.classes,
      data.sections,
    ]
  );

  const unreadNotificationsCount = useMemo(() => {
    if (!userRole) return 0;
    return data.notifications.filter((n) => !n.isRead && n.targetRoles.includes(userRole)).length;
  }, [data.notifications, userRole]);

  return (
    <SchoolDataContext.Provider
      value={{
        data,
        loading,
        error,
        lastSyncedAt,
        refreshData,
        studentFlags,
        priorityAlerts,
        unreadNotificationsCount,
      }}
    >
      {children}
    </SchoolDataContext.Provider>
  );
};

export function useSchoolData(): SchoolDataContextValue {
  const ctx = useContext(SchoolDataContext);
  if (!ctx) throw new Error('useSchoolData must be used inside SchoolDataProvider');
  return ctx;
}

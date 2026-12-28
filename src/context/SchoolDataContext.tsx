import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useAuth } from './AuthContext';
import { useToast } from '../components/Toast';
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

const BROWSER_ALERTS_KEY = 'psms_browser_alerts_enabled';

interface SchoolDataContextValue {
  data: SchoolDataset;
  loading: boolean;
  error: string | null;
  isOffline: boolean;
  lastSyncedAt: Date | null;
  refreshData: () => Promise<void>;
  studentFlags: StudentAttentionFlag[];
  priorityAlerts: PriorityAlert[];
  unreadNotificationsCount: number;
  pendingApprovalsCount: number;
  browserAlertsEnabled: boolean;
  toggleBrowserAlerts: () => Promise<{ ok: boolean; message: string }>;
}

const SchoolDataContext = createContext<SchoolDataContextValue | null>(null);

export const SchoolDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeSchool, appUser, gateState } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<SchoolDataset>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        localStorage.getItem(BROWSER_ALERTS_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });

  const activeSchoolId = activeSchool?.id ?? null;
  const userRole = appUser?.role ?? null;

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifBootstrappedRef = useRef(false);
  const browserAlertsRef = useRef(browserAlertsEnabled);
  browserAlertsRef.current = browserAlertsEnabled;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const collectionErrorsRef = useRef<Map<string, string>>(new Map());

  const syncErrorState = useCallback(() => {
    const first = collectionErrorsRef.current.values().next().value;
    setError(first || null);
  }, []);

  const refreshData = useCallback(async () => {
    if (!activeSchoolId || !userRole || gateState !== 'authorized') {
      setData(EMPTY_DATA);
      setLastSyncedAt(null);
      collectionErrorsRef.current.clear();
      setError(null);
      return;
    }
    setLoading(true);
    collectionErrorsRef.current.delete('__load__');
    try {
      const loaded = await loadAllSchoolData(activeSchoolId, userRole);
      setData(loaded);
      setLastSyncedAt(new Date());
      syncErrorState();
    } catch (err) {
      console.error('Failed loading school data:', err);
      collectionErrorsRef.current.set(
        '__load__',
        err instanceof Error ? err.message : 'Unable to load school records from Firestore.'
      );
      syncErrorState();
    } finally {
      setLoading(false);
    }
  }, [activeSchoolId, userRole, gateState, syncErrorState]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Track phone/browser connectivity and automatically resync when back online
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      void refreshData();
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshData]);

  const toggleBrowserAlerts = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return {
        ok: false,
        message: 'Browser notifications are not supported on this device.',
      };
    }
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      try {
        localStorage.setItem(BROWSER_ALERTS_KEY, 'false');
      } catch {
        // ignore storage errors
      }
      return { ok: true, message: 'Device alerts turned off.' };
    }
    try {
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        return {
          ok: false,
          message: 'Please allow notifications in your browser settings to receive live alerts.',
        };
      }
      setBrowserAlertsEnabled(true);
      try {
        localStorage.setItem(BROWSER_ALERTS_KEY, 'true');
      } catch {
        // ignore storage errors
      }
      return { ok: true, message: 'Live device alerts enabled for urgent actions.' };
    } catch {
      return { ok: false, message: 'Could not enable browser alerts.' };
    }
  }, [browserAlertsEnabled]);

  // Real-time Firestore sync across core operational collections (scoped strictly to activeSchoolId)
  useEffect(() => {
    if (!activeSchoolId || !userRole || gateState !== 'authorized') {
      return;
    }

    seenNotifIdsRef.current = new Set();
    notifBootstrappedRef.current = false;
    collectionErrorsRef.current.clear();

    const canSeeFinance =
      userRole === 'school_admin' || userRole === 'principal' || userRole === 'accounts_staff';

    const unsubscribers: (() => void)[] = [];

    const subscribeCollection = <K extends keyof SchoolDataset>(
      collectionName: string,
      key: K,
      maxDocs: number,
      options?: {
        sortByOrder?: boolean;
        onItems?: (items: SchoolDataset[K]) => void;
      }
    ) => {
      const q = query(
        collection(db, collectionName),
        where('schoolId', '==', activeSchoolId),
        limit(maxDocs)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          let items = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })
          ) as SchoolDataset[K];
          if (options?.sortByOrder) {
            items = [...(items as Array<{ order?: number }>)].sort(
              (a, b) => (a.order ?? 0) - (b.order ?? 0)
            ) as SchoolDataset[K];
          }
          if (collectionErrorsRef.current.delete(collectionName)) {
            syncErrorState();
          }
          setData((prev) => ({ ...prev, [key]: items }));
          setLastSyncedAt(new Date());
          options?.onItems?.(items);
        },
        (err) => {
          console.error(`Live sync error on ${collectionName}:`, err);
          collectionErrorsRef.current.set(
            collectionName,
            `Live sync warning (${collectionName}): ${err.message}`
          );
          syncErrorState();
        }
      );
      unsubscribers.push(unsub);
    };

    // Core structure & directory (live across devices)
    subscribeCollection('classes', 'classes', 100, { sortByOrder: true });
    subscribeCollection('sections', 'sections', 200);
    subscribeCollection('subjects', 'subjects', 100);
    subscribeCollection('staff', 'staff', 250);
    subscribeCollection('students', 'students', 500);
    subscribeCollection('examinations', 'examinations', 50, { sortByOrder: true });
    subscribeCollection('substituteAssignments', 'substituteAssignments', 200);

    // High-velocity operational workflows & approvals
    subscribeCollection('leaveRequests', 'leaveRequests', 200);
    subscribeCollection('complaints', 'complaints', 250);
    subscribeCollection('academicTasks', 'academicTasks', 200);
    subscribeCollection('studentFollowUps', 'studentFollowUps', 250);

    // Live notifications with instant toast & opt-in native alert for newly arriving items
    subscribeCollection('notifications', 'notifications', 100, {
      onItems: (items) => {
        const roleItems = items.filter((n) => n.targetRoles.includes(userRole));
        if (!notifBootstrappedRef.current) {
          roleItems.forEach((n) => seenNotifIdsRef.current.add(n.id));
          notifBootstrappedRef.current = true;
          return;
        }
        const newlyArrived = roleItems.filter(
          (n) => !n.isRead && !seenNotifIdsRef.current.has(n.id)
        );
        roleItems.forEach((n) => seenNotifIdsRef.current.add(n.id));

        if (newlyArrived.length === 0) return;
        const latest = newlyArrived[0];
        const toastType =
          latest.severity === 'critical'
            ? 'error'
            : latest.severity === 'warning'
            ? 'info'
            : 'success';
        showToastRef.current(
          newlyArrived.length === 1
            ? `${latest.title} — ${latest.message}`
            : `${newlyArrived.length} new alerts: ${latest.title}`,
          toastType
        );

        if (
          browserAlertsRef.current &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(latest.title, {
              body: latest.message,
              tag: latest.id,
            });
          } catch {
            // Ignore browser Notification runtime restrictions
          }
        }
      },
    });

    if (canSeeFinance) {
      subscribeCollection('feeStructures', 'feeStructures', 100);
      subscribeCollection('feePayments', 'feePayments', 500);
    }

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [activeSchoolId, userRole, gateState, syncErrorState]);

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

  const pendingApprovalsCount = useMemo(() => {
    if (userRole !== 'school_admin' && userRole !== 'principal') return 0;
    const pendingLeaves = data.leaveRequests.filter((l) => l.status === 'pending').length;
    const escalatedComplaints = data.complaints.filter((c) => c.status === 'Escalated').length;
    return pendingLeaves + escalatedComplaints;
  }, [data.leaveRequests, data.complaints, userRole]);

  return (
    <SchoolDataContext.Provider
      value={{
        data,
        loading,
        error,
        isOffline,
        lastSyncedAt,
        refreshData,
        studentFlags,
        priorityAlerts,
        unreadNotificationsCount,
        pendingApprovalsCount,
        browserAlertsEnabled,
        toggleBrowserAlerts,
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

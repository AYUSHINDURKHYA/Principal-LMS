import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  db,
  FIRESTORE_DATABASE_ID,
  FUNCTIONS_REGION,
  functions,
  handleFirestoreError,
  OperationType,
} from '../firebase/config';
import type {
  AutomationHealthStatus,
  AutomationOverallStatus,
  AutomationTaskStatus,
  SignupAutomationRecord,
} from '../types/models';

export interface RetryAutomationResponse {
  uid: string;
  overallStatus: AutomationOverallStatus;
  makeWebhookStatus: AutomationTaskStatus;
  makeWebhookSkipped: boolean;
  makeWebhookError: string | null;
}

/**
 * Loads signup automation records accessible to a School Administrator:
 * - Signups belonging to the administrator's operational schoolId
 * - Newly self-registered signups in 'unassigned' pending_approval state
 */
export async function fetchSignupAutomations(schoolId: string): Promise<SignupAutomationRecord[]> {
  try {
    const colRef = collection(db, 'signupAutomations');
    const [schoolSnap, unassignedSnap] = await Promise.all([
      getDocs(query(colRef, where('schoolId', '==', schoolId), limit(100))),
      getDocs(query(colRef, where('schoolId', '==', 'unassigned'), limit(100))),
    ]);

    const merged = new Map<string, SignupAutomationRecord>();
    for (const d of [...schoolSnap.docs, ...unassignedSnap.docs]) {
      const record = { uid: d.id, ...(d.data() as Record<string, unknown>) } as SignupAutomationRecord;
      merged.set(record.uid, record);
    }

    return Array.from(merged.values()).sort((a, b) => {
      const aTime = a.lastExecutionAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
      const bTime = b.lastExecutionAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
      return bTime - aTime;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'signupAutomations');
  }
}

export async function checkSignupAutomationHealth(): Promise<AutomationHealthStatus> {
  try {
    const callable = httpsCallable<Record<string, never>, AutomationHealthStatus>(
      functions,
      'getSignupAutomationHealth'
    );
    const res = await callable({});
    return res.data;
  } catch {
    return {
      deployed: false,
      makeWebhookConfigured: false,
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      missingRequirements: [
        `Cloud Functions (2nd Gen) are not yet deployed in region "${FUNCTIONS_REGION}".`,
        'Configure MAKE_WEBHOOK_URL in functions/.env and run `firebase deploy --only functions` on a Blaze-enabled Firebase project.',
      ],
    };
  }
}

export async function retrySignupAutomationAction(params: {
  uid: string;
}): Promise<RetryAutomationResponse> {
  const callable = httpsCallable<{ uid: string }, RetryAutomationResponse>(
    functions,
    'retrySignupAutomation'
  );
  const res = await callable(params);
  return res.data;
}

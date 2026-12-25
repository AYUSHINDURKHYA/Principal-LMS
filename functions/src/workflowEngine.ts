import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { type NormalizedSignupPayload } from './config';
import {
  sendSignupToMakeWebhook,
  type MakeWebhookResult,
} from './makeService';

export type AutomationTaskStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type AutomationOverallStatus = 'processing' | 'completed' | 'failed';

export interface AutomationStepDoc {
  status: AutomationTaskStatus;
  attempts: number;
  completedAt: Timestamp | FieldValue | null;
  lastAttemptAt: Timestamp | FieldValue | null;
  errorMessage: string | null;
  externalId: string | null;
  details: string | null;
}

export interface SignupAutomationDoc {
  uid: string;
  email: string;
  fullName: string;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  overallStatus: AutomationOverallStatus;
  makeWebhook: AutomationStepDoc;
  lastEventId?: string;
  lastExecutionAt: Timestamp | FieldValue;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export interface WorkflowExecutors {
  sendMakeWebhook: (
    payload: NormalizedSignupPayload,
    eventId?: string
  ) => Promise<MakeWebhookResult>;
}

const DEFAULT_EXECUTORS: WorkflowExecutors = {
  sendMakeWebhook: sendSignupToMakeWebhook,
};

const STALE_LOCK_MS = 120_000; // 2 minutes

export function computeOverallStatus(makeStatus: AutomationTaskStatus): AutomationOverallStatus {
  if (makeStatus === 'completed') return 'completed';
  if (makeStatus === 'failed') return 'failed';
  return 'processing';
}

function isStaleProcessing(step?: Partial<AutomationStepDoc>): boolean {
  if (!step || step.status !== 'processing') return false;
  const last = step.lastAttemptAt as { toMillis?: () => number } | null | undefined;
  if (!last || typeof last.toMillis !== 'function') return true;
  return Date.now() - last.toMillis() > STALE_LOCK_MS;
}

function createInitialStep(): AutomationStepDoc {
  return {
    status: 'pending',
    attempts: 0,
    completedAt: null,
    lastAttemptAt: null,
    errorMessage: null,
    externalId: null,
    details: null,
  };
}

export interface WorkflowExecutionSummary {
  uid: string;
  overallStatus: AutomationOverallStatus;
  makeWebhookStatus: AutomationTaskStatus;
  makeWebhookSkipped: boolean;
  makeWebhookError: string | null;
}

/**
 * Ensures the persistent operation record signupAutomations/{uid} exists atomically.
 * Never resets an already-completed webhook status on duplicate Firestore event deliveries.
 */
async function ensureAutomationRecord(
  db: Firestore,
  payload: NormalizedSignupPayload,
  eventId?: string
): Promise<void> {
  const docRef = db.collection('signupAutomations').doc(payload.uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      const initial: SignupAutomationDoc = {
        uid: payload.uid,
        email: payload.email,
        fullName: payload.fullName,
        registrationMethod: payload.registrationMethod,
        schoolId: payload.schoolId,
        schoolName: payload.schoolName,
        accountStatus: payload.accountStatus,
        registrationDate: payload.registrationDate,
        registrationTime: payload.registrationTime,
        overallStatus: 'processing',
        makeWebhook: createInitialStep(),
        lastEventId: eventId || 'manual',
        lastExecutionAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      tx.set(docRef, initial);
    } else if (eventId) {
      tx.update(docRef, {
        lastEventId: eventId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });
}

/**
 * Atomically claims an execution lock for the Make.com webhook task.
 * Returns false if the task is already completed or currently locked by another in-flight execution.
 */
async function claimMakeWebhookLock(
  db: Firestore,
  uid: string
): Promise<{ claimed: boolean; currentStatus: AutomationTaskStatus }> {
  const docRef = db.collection('signupAutomations').doc(uid);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error(`Missing signupAutomations/${uid} record.`);
    }
    const data = snap.data() as SignupAutomationDoc;
    const step = data.makeWebhook || createInitialStep();

    if (step.status === 'completed') {
      return { claimed: false, currentStatus: 'completed' as AutomationTaskStatus };
    }

    if (step.status === 'processing' && !isStaleProcessing(step)) {
      return { claimed: false, currentStatus: 'processing' as AutomationTaskStatus };
    }

    const updatedStep: AutomationStepDoc = {
      status: 'processing',
      attempts: (step.attempts || 0) + 1,
      completedAt: null,
      lastAttemptAt: FieldValue.serverTimestamp(),
      errorMessage: null,
      externalId: step.externalId || null,
      details: 'Sending signup event to Make.com webhook...',
    };

    tx.update(docRef, {
      makeWebhook: updatedStep,
      overallStatus: 'processing',
      lastExecutionAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { claimed: true, currentStatus: 'processing' as AutomationTaskStatus };
  });
}

async function finalizeMakeWebhookOutcome(
  db: Firestore,
  uid: string,
  outcome:
    | { ok: true; externalId: string; details: string }
    | { ok: false; errorMessage: string }
): Promise<void> {
  const docRef = db.collection('signupAutomations').doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return;
    const data = snap.data() as SignupAutomationDoc;
    const prev = data.makeWebhook || createInitialStep();

    const nextStep: AutomationStepDoc = outcome.ok
      ? {
          status: 'completed',
          attempts: prev.attempts || 1,
          completedAt: FieldValue.serverTimestamp(),
          lastAttemptAt: prev.lastAttemptAt || FieldValue.serverTimestamp(),
          errorMessage: null,
          externalId: outcome.externalId,
          details: outcome.details,
        }
      : {
          status: 'failed',
          attempts: prev.attempts || 1,
          completedAt: null,
          lastAttemptAt: prev.lastAttemptAt || FieldValue.serverTimestamp(),
          errorMessage: outcome.errorMessage.slice(0, 600),
          externalId: prev.externalId || null,
          details: null,
        };

    tx.update(docRef, {
      makeWebhook: nextStep,
      overallStatus: computeOverallStatus(nextStep.status),
      lastExecutionAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

/**
 * Executes the Make.com webhook signup automation with strict per-UID idempotency.
 * Duplicate Firestore event delivery for the same UID will never resend a completed webhook.
 */
export async function executeSignupAutomationWorkflow(params: {
  db: Firestore;
  payload: NormalizedSignupPayload;
  eventId?: string;
  executors?: WorkflowExecutors;
}): Promise<WorkflowExecutionSummary> {
  const { db, payload, eventId, executors = DEFAULT_EXECUTORS } = params;

  await ensureAutomationRecord(db, payload, eventId);

  const lock = await claimMakeWebhookLock(db, payload.uid);
  if (!lock.claimed) {
    const snap = await db.collection('signupAutomations').doc(payload.uid).get();
    const docData = snap.data() as SignupAutomationDoc | undefined;
    return {
      uid: payload.uid,
      overallStatus: computeOverallStatus(lock.currentStatus),
      makeWebhookStatus: lock.currentStatus,
      makeWebhookSkipped: true,
      makeWebhookError: docData?.makeWebhook?.errorMessage ?? null,
    };
  }

  try {
    const result = await executors.sendMakeWebhook(payload, eventId);
    await finalizeMakeWebhookOutcome(db, payload.uid, {
      ok: true,
      externalId: result.externalId,
      details: result.details,
    });
    return {
      uid: payload.uid,
      overallStatus: 'completed',
      makeWebhookStatus: 'completed',
      makeWebhookSkipped: false,
      makeWebhookError: null,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    await finalizeMakeWebhookOutcome(db, payload.uid, {
      ok: false,
      errorMessage,
    });
    return {
      uid: payload.uid,
      overallStatus: 'failed',
      makeWebhookStatus: 'failed',
      makeWebhookSkipped: false,
      makeWebhookError: errorMessage,
    };
  }
}

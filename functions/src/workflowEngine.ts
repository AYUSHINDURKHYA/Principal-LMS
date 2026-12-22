import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { type NormalizedSignupPayload } from './config';
import {
  syncSignupToGoogleSheets,
  type GoogleSheetsSyncResult,
} from './sheetsService';
import {
  sendWelcomeEmailViaResend,
  type WelcomeEmailResult,
} from './emailService';

export type AutomationTaskStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type AutomationOverallStatus = 'processing' | 'completed' | 'partial_failure' | 'failed';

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
  googleSheets: AutomationStepDoc;
  welcomeEmail: AutomationStepDoc;
  lastEventId?: string;
  lastExecutionAt: Timestamp | FieldValue;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export interface WorkflowExecutors {
  syncSheets: (payload: NormalizedSignupPayload) => Promise<GoogleSheetsSyncResult>;
  sendEmail: (payload: NormalizedSignupPayload) => Promise<WelcomeEmailResult>;
}

const DEFAULT_EXECUTORS: WorkflowExecutors = {
  syncSheets: syncSignupToGoogleSheets,
  sendEmail: sendWelcomeEmailViaResend,
};

const STALE_LOCK_MS = 120_000; // 2 minutes

export function computeOverallStatus(
  sheetsStatus: AutomationTaskStatus,
  emailStatus: AutomationTaskStatus
): AutomationOverallStatus {
  if (sheetsStatus === 'completed' && emailStatus === 'completed') {
    return 'completed';
  }
  if (sheetsStatus === 'failed' && emailStatus === 'failed') {
    return 'failed';
  }
  if (
    (sheetsStatus === 'completed' && emailStatus === 'failed') ||
    (sheetsStatus === 'failed' && emailStatus === 'completed')
  ) {
    return 'partial_failure';
  }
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
  googleSheetsStatus: AutomationTaskStatus;
  welcomeEmailStatus: AutomationTaskStatus;
  googleSheetsSkipped: boolean;
  welcomeEmailSkipped: boolean;
  googleSheetsError: string | null;
  welcomeEmailError: string | null;
}

/**
 * Ensures the persistent operation record signupAutomations/{uid} exists atomically.
 * Never resets already-completed task statuses on duplicate Firestore event deliveries.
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
        googleSheets: createInitialStep(),
        welcomeEmail: createInitialStep(),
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
 * Atomically claims an independent execution lock for one task ('googleSheets' or 'welcomeEmail').
 * Returns false if the task is already completed or currently locked by another in-flight execution.
 */
async function claimTaskLock(
  db: Firestore,
  uid: string,
  taskKey: 'googleSheets' | 'welcomeEmail'
): Promise<{ claimed: boolean; currentStatus: AutomationTaskStatus }> {
  const docRef = db.collection('signupAutomations').doc(uid);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error(`Missing signupAutomations/${uid} record.`);
    }
    const data = snap.data() as SignupAutomationDoc;
    const step = data[taskKey] || createInitialStep();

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
      details: 'Executing automation...',
    };

    tx.update(docRef, {
      [taskKey]: updatedStep,
      lastExecutionAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { claimed: true, currentStatus: 'processing' as AutomationTaskStatus };
  });
}

async function finalizeTaskOutcome(
  db: Firestore,
  uid: string,
  taskKey: 'googleSheets' | 'welcomeEmail',
  outcome:
    | { ok: true; externalId: string; details: string }
    | { ok: false; errorMessage: string }
): Promise<void> {
  const docRef = db.collection('signupAutomations').doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return;
    const data = snap.data() as SignupAutomationDoc;
    const prev = data[taskKey] || createInitialStep();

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

    const nextSheetsStatus =
      taskKey === 'googleSheets' ? nextStep.status : data.googleSheets?.status || 'pending';
    const nextEmailStatus =
      taskKey === 'welcomeEmail' ? nextStep.status : data.welcomeEmail?.status || 'pending';

    tx.update(docRef, {
      [taskKey]: nextStep,
      overallStatus: computeOverallStatus(nextSheetsStatus, nextEmailStatus),
      lastExecutionAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

async function runGoogleSheetsTask(
  db: Firestore,
  payload: NormalizedSignupPayload,
  executors: WorkflowExecutors
): Promise<{ skipped: boolean; status: AutomationTaskStatus; error: string | null }> {
  const lock = await claimTaskLock(db, payload.uid, 'googleSheets');
  if (!lock.claimed) {
    return { skipped: true, status: lock.currentStatus, error: null };
  }

  try {
    const result = await executors.syncSheets(payload);
    await finalizeTaskOutcome(db, payload.uid, 'googleSheets', {
      ok: true,
      externalId: result.updatedRange,
      details: result.details,
    });
    return { skipped: false, status: 'completed', error: null };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    await finalizeTaskOutcome(db, payload.uid, 'googleSheets', {
      ok: false,
      errorMessage,
    });
    return { skipped: false, status: 'failed', error: errorMessage };
  }
}

async function runWelcomeEmailTask(
  db: Firestore,
  payload: NormalizedSignupPayload,
  executors: WorkflowExecutors
): Promise<{ skipped: boolean; status: AutomationTaskStatus; error: string | null }> {
  const lock = await claimTaskLock(db, payload.uid, 'welcomeEmail');
  if (!lock.claimed) {
    return { skipped: true, status: lock.currentStatus, error: null };
  }

  try {
    const result = await executors.sendEmail(payload);
    await finalizeTaskOutcome(db, payload.uid, 'welcomeEmail', {
      ok: true,
      externalId: result.messageId,
      details: result.details,
    });
    return { skipped: false, status: 'completed', error: null };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    await finalizeTaskOutcome(db, payload.uid, 'welcomeEmail', {
      ok: false,
      errorMessage,
    });
    return { skipped: false, status: 'failed', error: errorMessage };
  }
}

/**
 * Executes both signup automations independently with full idempotency and duplicate protection.
 * - If Google Sheets fails, Welcome Email still executes.
 * - If Welcome Email fails, Google Sheets is not repeated on retry.
 * - Duplicate Firestore event delivery for the same UID will not duplicate either action.
 */
export async function executeSignupAutomationWorkflow(params: {
  db: Firestore;
  payload: NormalizedSignupPayload;
  eventId?: string;
  target?: 'all' | 'googleSheets' | 'welcomeEmail';
  executors?: WorkflowExecutors;
}): Promise<WorkflowExecutionSummary> {
  const {
    db,
    payload,
    eventId,
    target = 'all',
    executors = DEFAULT_EXECUTORS,
  } = params;

  await ensureAutomationRecord(db, payload, eventId);

  const shouldRunSheets = target === 'all' || target === 'googleSheets';
  const shouldRunEmail = target === 'all' || target === 'welcomeEmail';

  const [sheetsOutcome, emailOutcome] = await Promise.all([
    shouldRunSheets
      ? runGoogleSheetsTask(db, payload, executors)
      : Promise.resolve(null),
    shouldRunEmail
      ? runWelcomeEmailTask(db, payload, executors)
      : Promise.resolve(null),
  ]);

  const finalSnap = await db.collection('signupAutomations').doc(payload.uid).get();
  const finalDoc = finalSnap.data() as SignupAutomationDoc | undefined;

  const googleSheetsStatus =
    sheetsOutcome?.status ?? finalDoc?.googleSheets?.status ?? 'pending';
  const welcomeEmailStatus =
    emailOutcome?.status ?? finalDoc?.welcomeEmail?.status ?? 'pending';

  return {
    uid: payload.uid,
    overallStatus: computeOverallStatus(googleSheetsStatus, welcomeEmailStatus),
    googleSheetsStatus,
    welcomeEmailStatus,
    googleSheetsSkipped: sheetsOutcome ? sheetsOutcome.skipped : true,
    welcomeEmailSkipped: emailOutcome ? emailOutcome.skipped : true,
    googleSheetsError:
      sheetsOutcome?.error ?? finalDoc?.googleSheets?.errorMessage ?? null,
    welcomeEmailError:
      emailOutcome?.error ?? finalDoc?.welcomeEmail?.errorMessage ?? null,
  };
}

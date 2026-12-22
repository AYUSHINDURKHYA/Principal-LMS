import crypto from 'crypto';
import type { NormalizedSignupPayload } from './config';
import {
  isTransientResendError,
  sendWelcomeEmailViaResend,
  type WelcomeEmailResult,
} from './emailService';
import {
  applyEmailEventInSheet,
  finalizeEmailInSheet,
  isTransientAppsScriptError,
  listPendingAutomationRecordsFromSheet,
  recordSignupAndClaimEmail,
  type ApplyEmailEventResult,
  type AutomationOverallStatus,
  type AutomationTaskStatus,
  type FinalizeEmailResult,
  type LedgerRecord,
  type RecordAndClaimResult,
} from './sheetsService';

export interface WorkflowExecutors {
  recordAndClaim: (params: {
    payload: NormalizedSignupPayload;
    claimEmail: boolean;
    lockToken: string;
  }) => Promise<RecordAndClaimResult>;
  sendEmail: (payload: NormalizedSignupPayload) => Promise<WelcomeEmailResult>;
  finalizeEmail: (params: {
    uid: string;
    lockToken: string;
    ok: boolean;
    status?: AutomationTaskStatus;
    messageId?: string;
    details?: string;
    errorMessage?: string;
  }) => Promise<FinalizeEmailResult>;
  applyEmailEvent: (params: {
    emailId: string;
    eventType: string;
    uidHint?: string;
    reason?: string;
  }) => Promise<ApplyEmailEventResult>;
  listPending: (limit?: number) => Promise<{ totalScanned: number; records: LedgerRecord[] }>;
}

const DEFAULT_EXECUTORS: WorkflowExecutors = {
  recordAndClaim: recordSignupAndClaimEmail,
  sendEmail: sendWelcomeEmailViaResend,
  finalizeEmail: finalizeEmailInSheet,
  applyEmailEvent: applyEmailEventInSheet,
  listPending: listPendingAutomationRecordsFromSheet,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isSheetStepComplete(status?: AutomationTaskStatus): boolean {
  return status === 'completed';
}

export function isEmailStepLocked(status?: AutomationTaskStatus): boolean {
  // Never re-send completed, accepted, delivered, or bounced welcome emails automatically
  return (
    status === 'completed' ||
    status === 'accepted' ||
    status === 'delivered' ||
    status === 'bounced'
  );
}

export function isEmailStepSucceeded(status?: AutomationTaskStatus): boolean {
  return status === 'completed' || status === 'accepted' || status === 'delivered';
}

export function isStepFailedOrBounced(status?: AutomationTaskStatus): boolean {
  return status === 'failed' || status === 'bounced';
}

export function computeOverallStatus(
  sheetsStatus: AutomationTaskStatus,
  emailStatus: AutomationTaskStatus
): AutomationOverallStatus {
  const sheetOk = isSheetStepComplete(sheetsStatus);
  const emailOk = isEmailStepSucceeded(emailStatus);
  const sheetBad = isStepFailedOrBounced(sheetsStatus);
  const emailBad = isStepFailedOrBounced(emailStatus);

  if (sheetOk && emailOk) return 'completed';
  if (sheetBad && emailBad) return 'failed';
  if ((sheetOk && emailBad) || (sheetBad && emailOk)) return 'partial_failure';
  return 'processing';
}

async function withTransientRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    isTransient: (err: unknown) => boolean;
  }
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 500;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !options.isTransient(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 200);
      await sleep(baseDelayMs * Math.pow(2, attempt - 1) + jitter);
    }
  }
  throw lastError;
}

export function ledgerRecordToPayload(rec: LedgerRecord): NormalizedSignupPayload {
  return {
    uid: rec.uid,
    fullName: rec.fullName || 'New User',
    email: rec.email,
    registrationMethod: rec.registrationMethod || 'Google Sign-In',
    schoolId: rec.schoolId || 'unassigned',
    schoolName: rec.schoolName || 'Not Assigned Yet',
    accountStatus: rec.accountStatus || 'Pending Administrator Approval',
    registrationDate: rec.registrationDate || '',
    registrationTime: rec.registrationTime || '',
    registrationUtcIso: rec.registrationUtcIso || rec.createdAt || new Date().toISOString(),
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
  record?: LedgerRecord;
}

/**
 * Zero-key signup automation workflow backed by Google Apps Script Web App + Resend API.
 * 1. Atomically records/deduplicates the signup row in the Signups sheet and claims the email lock.
 * 2. If claimed, sends exactly one welcome email via Resend (Idempotency-Key: signup-welcome-<uid>).
 * 3. Writes the final email status (accepted or failed) back into the Signups sheet ledger.
 */
export async function executeSignupAutomationWorkflow(params: {
  payload: NormalizedSignupPayload;
  target?: 'all' | 'googleSheets' | 'welcomeEmail';
  executors?: WorkflowExecutors;
}): Promise<WorkflowExecutionSummary> {
  const { payload, target = 'all', executors = DEFAULT_EXECUTORS } = params;
  const shouldAttemptEmail = target === 'all' || target === 'welcomeEmail';
  const candidateLockToken = crypto.randomUUID();

  let claimResult: RecordAndClaimResult;
  try {
    claimResult = await withTransientRetry(
      () =>
        executors.recordAndClaim({
          payload,
          claimEmail: shouldAttemptEmail,
          lockToken: candidateLockToken,
        }),
      { maxAttempts: 3, baseDelayMs: 600, isTransient: isTransientAppsScriptError }
    );
  } catch (err) {
    const sheetsError = err instanceof Error ? err.message : String(err);
    return {
      uid: payload.uid,
      overallStatus: 'failed',
      googleSheetsStatus: 'failed',
      welcomeEmailStatus: 'pending',
      googleSheetsSkipped: false,
      welcomeEmailSkipped: true,
      googleSheetsError: sheetsError,
      welcomeEmailError: null,
    };
  }

  const sheetStatus: AutomationTaskStatus = claimResult.record.googleSheets?.status || 'completed';
  const currentEmailStatus: AutomationTaskStatus = claimResult.record.welcomeEmail?.status || 'pending';

  if (!shouldAttemptEmail || !claimResult.emailClaimed || !claimResult.lockToken) {
    return {
      uid: payload.uid,
      overallStatus: computeOverallStatus(sheetStatus, currentEmailStatus),
      googleSheetsStatus: sheetStatus,
      welcomeEmailStatus: currentEmailStatus,
      googleSheetsSkipped: claimResult.deduplicated,
      welcomeEmailSkipped: true,
      googleSheetsError: null,
      welcomeEmailError: claimResult.record.welcomeEmail?.errorMessage || null,
      record: claimResult.record,
    };
  }

  // Always prefer the canonical row timestamp from the Sheet when retrying an earlier signup.
  const canonicalPayload = ledgerRecordToPayload(claimResult.record);

  try {
    const emailResult = await withTransientRetry(() => executors.sendEmail(canonicalPayload), {
      maxAttempts: 3,
      baseDelayMs: 600,
      isTransient: isTransientResendError,
    });

    const finalized = await withTransientRetry(
      () =>
        executors.finalizeEmail({
          uid: payload.uid,
          lockToken: claimResult.lockToken!,
          ok: true,
          status: emailResult.status || 'accepted',
          messageId: emailResult.messageId,
          details: emailResult.details,
        }),
      { maxAttempts: 3, baseDelayMs: 600, isTransient: isTransientAppsScriptError }
    );

    const finalEmailStatus = finalized.record.welcomeEmail?.status || emailResult.status || 'accepted';
    return {
      uid: payload.uid,
      overallStatus: computeOverallStatus(sheetStatus, finalEmailStatus),
      googleSheetsStatus: sheetStatus,
      welcomeEmailStatus: finalEmailStatus,
      googleSheetsSkipped: claimResult.deduplicated,
      welcomeEmailSkipped: false,
      googleSheetsError: null,
      welcomeEmailError: null,
      record: finalized.record,
    };
  } catch (err) {
    const errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 600);
    let updatedRecord = claimResult.record;

    try {
      const finalized = await withTransientRetry(
        () =>
          executors.finalizeEmail({
            uid: payload.uid,
            lockToken: claimResult.lockToken!,
            ok: false,
            errorMessage,
          }),
        { maxAttempts: 2, baseDelayMs: 400, isTransient: isTransientAppsScriptError }
      );
      updatedRecord = finalized.record;
    } catch {
      // Lock expires automatically after 2 minutes so recovery can retry safely.
    }

    const finalEmailStatus = updatedRecord.welcomeEmail?.status || 'failed';
    return {
      uid: payload.uid,
      overallStatus: computeOverallStatus(sheetStatus, finalEmailStatus),
      googleSheetsStatus: sheetStatus,
      welcomeEmailStatus: finalEmailStatus,
      googleSheetsSkipped: claimResult.deduplicated,
      welcomeEmailSkipped: false,
      googleSheetsError: null,
      welcomeEmailError: errorMessage,
      record: updatedRecord,
    };
  }
}

export async function applyEmailDeliveryEvent(params: {
  emailId: string;
  eventType: string;
  uidHint?: string;
  reason?: string;
  executors?: WorkflowExecutors;
}): Promise<ApplyEmailEventResult> {
  const { executors = DEFAULT_EXECUTORS, ...eventPayload } = params;
  return withTransientRetry(() => executors.applyEmailEvent(eventPayload), {
    maxAttempts: 3,
    baseDelayMs: 500,
    isTransient: isTransientAppsScriptError,
  });
}

export interface RecoverySummary {
  scanSource: 'apps_script_ledger';
  scannedUsers: number;
  missingRecordsCreated: number;
  scannedAutomations: number;
  processedCount: number;
  completedCount: number;
  failedCount: number;
  skippedCount: number;
}

/**
 * Recovers pending, stale-processing, or failed welcome emails recorded in the Signups sheet ledger.
 * Note: Without a GCP service-account key, Vercel Cron cannot scan Firestore users/ directly;
 * brand-new signups whose browser closed before calling /api/signup-automation are recovered
 * automatically on the user's next sign-in.
 */
export async function recoverPendingSignups(params: {
  maxItems?: number;
  schoolIdFilter?: string | null;
  executors?: WorkflowExecutors;
}): Promise<RecoverySummary> {
  const { maxItems = 25, schoolIdFilter = null, executors = DEFAULT_EXECUTORS } = params;
  const pendingRes = await executors.listPending(maxItems);

  const filtered = schoolIdFilter
    ? pendingRes.records.filter(
        (rec) => rec.schoolId === 'unassigned' || rec.schoolId === schoolIdFilter
      )
    : pendingRes.records;

  let processedCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const rec of filtered) {
    if (isEmailStepLocked(rec.welcomeEmail?.status)) {
      skippedCount++;
      continue;
    }

    const summary = await executeSignupAutomationWorkflow({
      payload: ledgerRecordToPayload(rec),
      target: 'welcomeEmail',
      executors,
    });

    processedCount++;
    if (summary.overallStatus === 'completed') {
      completedCount++;
    } else if (summary.welcomeEmailSkipped) {
      skippedCount++;
    } else {
      failedCount++;
    }
  }

  return {
    scanSource: 'apps_script_ledger',
    scannedUsers: 0,
    missingRecordsCreated: 0,
    scannedAutomations: pendingRes.totalScanned,
    processedCount,
    completedCount,
    failedCount,
    skippedCount,
  };
}

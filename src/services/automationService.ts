import type { User as FirebaseUser } from 'firebase/auth';
import { collection, getDocs, limit, query, Timestamp, where } from 'firebase/firestore';
import { auth, db, FIRESTORE_DATABASE_ID } from '../firebase/config';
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

export interface SignupProfileDetails {
  fullName?: string;
  age?: number | null;
  gender?: string;
  phone?: string;
  requestedRole?: string;
  department?: string;
  schoolName?: string;
  city?: string;
  address?: string;
  notes?: string;
}

export interface SignupProfileStatus {
  profileSubmitted: boolean;
  webhookStatus: AutomationTaskStatus | null;
  submittedAt: string | null;
  fullName: string | null;
}

const SIGNUP_DRAFT_STORAGE_KEY = 'psms_pending_signup_draft';

export function savePendingSignupDraft(details: SignupProfileDetails): void {
  try {
    sessionStorage.setItem(SIGNUP_DRAFT_STORAGE_KEY, JSON.stringify(details));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function readPendingSignupDraft(): SignupProfileDetails | null {
  try {
    const raw = sessionStorage.getItem(SIGNUP_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SignupProfileDetails;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingSignupDraft(): void {
  try {
    sessionStorage.removeItem(SIGNUP_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

interface RawServerStep {
  status: AutomationTaskStatus;
  attempts: number;
  completedAt?: string | null;
  lastAttemptAt?: string | null;
  errorMessage?: string | null;
  externalId?: string | null;
  details?: string | null;
}

interface RawServerRecord {
  uid: string;
  email: string;
  fullName: string;
  age?: number | null;
  gender?: string;
  phone?: string;
  requestedRole?: string;
  department?: string;
  city?: string;
  address?: string;
  notes?: string;
  profileSubmitted?: boolean;
  registrationMethod: string;
  schoolId: string;
  schoolName?: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  overallStatus: AutomationOverallStatus;
  makeWebhook?: RawServerStep;
  lastEventId?: string;
  lastExecutionAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

function toTimestamp(iso?: string | null): Timestamp | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return Timestamp.fromMillis(ms);
}

function mapServerRecord(raw: RawServerRecord): SignupAutomationRecord {
  return {
    uid: raw.uid,
    email: raw.email,
    fullName: raw.fullName,
    age: raw.age ?? null,
    gender: raw.gender,
    phone: raw.phone,
    requestedRole: raw.requestedRole,
    department: raw.department,
    city: raw.city,
    address: raw.address,
    notes: raw.notes,
    profileSubmitted: Boolean(raw.profileSubmitted),
    registrationMethod: raw.registrationMethod,
    schoolId: raw.schoolId,
    schoolName: raw.schoolName,
    accountStatus: raw.accountStatus,
    registrationDate: raw.registrationDate,
    registrationTime: raw.registrationTime,
    overallStatus: raw.overallStatus,
    makeWebhook: raw.makeWebhook
      ? {
          status: raw.makeWebhook.status,
          attempts: raw.makeWebhook.attempts,
          completedAt: toTimestamp(raw.makeWebhook.completedAt),
          lastAttemptAt: toTimestamp(raw.makeWebhook.lastAttemptAt),
          errorMessage: raw.makeWebhook.errorMessage ?? null,
          externalId: raw.makeWebhook.externalId ?? null,
          details: raw.makeWebhook.details ?? null,
        }
      : undefined,
    lastEventId: raw.lastEventId,
    lastExecutionAt: toTimestamp(raw.lastExecutionAt) ?? undefined,
    createdAt: toTimestamp(raw.createdAt) ?? undefined,
    updatedAt: toTimestamp(raw.updatedAt) ?? undefined,
  };
}

async function getCurrentIdToken(fbUser?: FirebaseUser | null): Promise<string | null> {
  const user = fbUser ?? auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function fetchSignupProfileStatus(
  fbUser: FirebaseUser
): Promise<SignupProfileStatus | null> {
  try {
    const idToken = await fbUser.getIdToken();
    const resp = await fetch('/api/signup-profile-status', {
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as SignupProfileStatus;
  } catch {
    return null;
  }
}

/**
 * Triggers the server-side Make.com signup webhook once for the authenticated new user.
 * Works immediately on Firebase Spark (no Cloud Functions or Blaze plan required).
 */
export async function triggerSignupWebhook(
  fbUser: FirebaseUser,
  options?: {
    profileDetails?: SignupProfileDetails;
    requireCompleteProfile?: boolean;
    profileSubmitted?: boolean;
  }
): Promise<{ ok: boolean; error?: string; skipped?: boolean }> {
  try {
    const idToken = await fbUser.getIdToken();
    const resp = await fetch('/api/signup-webhook', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(options || {}),
    });
    const body = (await resp.json().catch(() => ({}))) as {
      error?: string;
      makeWebhookError?: string | null;
      makeWebhookSkipped?: boolean;
      overallStatus?: string;
    };
    if (!resp.ok) {
      const msg = body.makeWebhookError || body.error || `Server returned HTTP ${resp.status}`;
      console.warn('Make.com signup webhook returned non-OK status:', resp.status, msg);
      return { ok: false, error: msg };
    }
    return { ok: true, skipped: Boolean(body.makeWebhookSkipped) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach /api/signup-webhook.';
    console.warn('Could not reach /api/signup-webhook:', msg);
    return { ok: false, error: msg };
  }
}

/**
 * Loads signup automation records accessible to a School Administrator:
 * Merges server-side webhook logs (/api/automation-records) with any Firestore
 * signupAutomations records (if Cloud Functions are also deployed).
 */
export async function fetchSignupAutomations(schoolId: string): Promise<SignupAutomationRecord[]> {
  const merged = new Map<string, SignupAutomationRecord>();

  // 1. Fetch server-side webhook delivery records (works on Spark plan)
  try {
    const idToken = await getCurrentIdToken();
    if (idToken) {
      const resp = await fetch(
        `/api/automation-records?schoolId=${encodeURIComponent(schoolId)}`,
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
            Accept: 'application/json',
          },
        }
      );
      if (resp.ok) {
        const data = (await resp.json()) as { records?: RawServerRecord[] };
        for (const raw of data.records || []) {
          merged.set(raw.uid, mapServerRecord(raw));
        }
      }
    }
  } catch {
    // Continue to Firestore fallback
  }

  // 2. Also merge any Cloud-Function-written Firestore records (if present)
  try {
    const colRef = collection(db, 'signupAutomations');
    const [schoolSnap, unassignedSnap] = await Promise.all([
      getDocs(query(colRef, where('schoolId', '==', schoolId), limit(100))),
      getDocs(query(colRef, where('schoolId', '==', 'unassigned'), limit(100))),
    ]);

    for (const d of [...schoolSnap.docs, ...unassignedSnap.docs]) {
      const record = { uid: d.id, ...(d.data() as Record<string, unknown>) } as SignupAutomationRecord;
      if (!merged.has(record.uid)) {
        merged.set(record.uid, record);
      }
    }
  } catch {
    // Non-fatal if Cloud Functions collection is empty/inaccessible
  }

  return Array.from(merged.values()).sort((a, b) => {
    const aTime = a.lastExecutionAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
    const bTime = b.lastExecutionAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
    return bTime - aTime;
  });
}

export async function checkSignupAutomationHealth(): Promise<AutomationHealthStatus> {
  try {
    const idToken = await getCurrentIdToken();
    if (!idToken) {
      throw new Error('Authentication required.');
    }
    const resp = await fetch('/api/automation-health', {
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      const body = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || `Server returned HTTP ${resp.status}`);
    }
    return (await resp.json()) as AutomationHealthStatus;
  } catch (err) {
    return {
      deployed: false,
      makeWebhookConfigured: false,
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      missingRequirements: [
        err instanceof Error
          ? err.message
          : 'Unable to reach /api/automation-health server endpoint.',
        'Ensure MAKE_WEBHOOK_URL is configured in the server environment (.env) and restart the server.',
      ],
    };
  }
}

export async function retrySignupAutomationAction(params: {
  uid: string;
}): Promise<RetryAutomationResponse> {
  const idToken = await getCurrentIdToken();
  if (!idToken) {
    throw new Error('Authentication is required to retry webhooks.');
  }
  const resp = await fetch('/api/automation-retry', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uid: params.uid }),
  });

  const data = (await resp.json().catch(() => ({}))) as Partial<RetryAutomationResponse> & {
    error?: string;
  };
  if (!resp.ok && !data.makeWebhookStatus) {
    throw new Error(data.error || `Retry request failed (HTTP ${resp.status}).`);
  }
  return {
    uid: data.uid || params.uid,
    overallStatus: data.overallStatus || 'failed',
    makeWebhookStatus: data.makeWebhookStatus || 'failed',
    makeWebhookSkipped: Boolean(data.makeWebhookSkipped),
    makeWebhookError: data.makeWebhookError ?? data.error ?? null,
  };
}

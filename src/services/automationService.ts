import type { User as FirebaseUser } from 'firebase/auth';
import { auth, FIRESTORE_DATABASE_ID } from '../firebase/config';
import type {
  AutomationHealthStatus,
  AutomationOverallStatus,
  AutomationTaskStatus,
  SignupAutomationRecord,
} from '../types/models';

export interface RetryAutomationResponse {
  uid: string;
  overallStatus: AutomationOverallStatus;
  googleSheetsStatus: AutomationTaskStatus;
  welcomeEmailStatus: AutomationTaskStatus;
  googleSheetsSkipped: boolean;
  welcomeEmailSkipped: boolean;
  googleSheetsError: string | null;
  welcomeEmailError: string | null;
}

export interface RecoverSignupsResponse {
  ok: boolean;
  scanSource?: 'apps_script_ledger';
  scannedUsers: number;
  missingRecordsCreated: number;
  scannedAutomations: number;
  processedCount: number;
  completedCount: number;
  failedCount: number;
  skippedCount: number;
}

const DEFAULT_SHEET_ID = '1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc';

async function getAuthHeaders(userOverride?: FirebaseUser | null): Promise<Record<string, string>> {
  const user = userOverride || auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in with Google.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Triggers the zero-key Vercel Serverless signup automation workflow for the authenticated user.
 * Uses keepalive: true so the request can finish server-side even if the tab closes right after signup.
 * Strictly idempotent: safe to call on new signups and returning logins alike.
 */
export async function triggerSignupAutomation(fbUser: FirebaseUser): Promise<void> {
  try {
    const headers = await getAuthHeaders(fbUser);
    const resp = await fetch('/api/signup-automation', {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid: fbUser.uid }),
      keepalive: true,
    });
    if (!resp.ok && resp.status !== 503) {
      const payload = (await resp.json().catch(() => ({}))) as { error?: string };
      console.warn('Signup automation endpoint returned non-OK status:', resp.status, payload.error);
    }
  } catch {
    // Non-blocking: interrupted requests are recovered on next sign-in or via /api/recover-signups cron
  }
}

/**
 * Loads tenant-isolated signup automation records from GET /api/automation-records
 * (backed by the Google Apps Script Signups sheet ledger — zero service-account keys).
 */
export async function fetchSignupAutomations(_schoolId: string): Promise<SignupAutomationRecord[]> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/automation-records', {
    method: 'GET',
    headers,
  });

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return [];
  }

  const data = (await resp.json().catch(() => ({}))) as {
    configured?: boolean;
    records?: SignupAutomationRecord[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || `Unable to load signup automation records (HTTP ${resp.status}).`);
  }
  return Array.isArray(data.records) ? data.records : [];
}

export async function checkSignupAutomationHealth(): Promise<AutomationHealthStatus> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/automation-health', {
      method: 'GET',
      headers,
    });

    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        runtime: 'vercel_serverless',
        architecture: 'spark_apps_script_resend',
        deployed: false,
        appsScriptConfigured: false,
        appsScriptSecretConfigured: false,
        googleSheetConfigured: true,
        googleSheetId: DEFAULT_SHEET_ID,
        googleSheetTabName: 'Signups',
        googleSheetAccessStatus: 'unconfigured',
        resendApiKeyConfigured: false,
        resendFromEmailConfigured: false,
        resendWebhookSecretConfigured: false,
        cronSecretConfigured: false,
        displayTimezone: 'Asia/Kolkata',
        firestoreDatabaseId: FIRESTORE_DATABASE_ID,
        missingRequirements: [
          'Vercel Serverless API routes (/api/*) are not reachable on this host yet. Deploy this project to Vercel (Firebase Spark plan supported — zero service-account keys or Blaze upgrade needed).',
          'Deploy the bound Google Apps Script Web App from google-apps-script/SignupAutomation.gs and save GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET in Vercel.',
          'Configure RESEND_API_KEY, RESEND_FROM_EMAIL, APP_BASE_URL, and CRON_SECRET in Vercel Environment Variables.',
        ],
      };
    }

    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        runtime: 'vercel_serverless',
        architecture: 'spark_apps_script_resend',
        deployed: true,
        appsScriptConfigured: false,
        appsScriptSecretConfigured: false,
        googleSheetConfigured: true,
        googleSheetId: DEFAULT_SHEET_ID,
        googleSheetTabName: 'Signups',
        googleSheetAccessStatus: 'error',
        resendApiKeyConfigured: false,
        resendFromEmailConfigured: false,
        resendWebhookSecretConfigured: false,
        cronSecretConfigured: false,
        displayTimezone: 'Asia/Kolkata',
        firestoreDatabaseId: FIRESTORE_DATABASE_ID,
        missingRequirements: [
          errData.error || `Automation health check returned HTTP ${resp.status}.`,
        ],
      };
    }

    return (await resp.json()) as AutomationHealthStatus;
  } catch (err) {
    return {
      runtime: 'vercel_serverless',
      architecture: 'spark_apps_script_resend',
      deployed: false,
      appsScriptConfigured: false,
      appsScriptSecretConfigured: false,
      googleSheetConfigured: true,
      googleSheetId: DEFAULT_SHEET_ID,
      googleSheetTabName: 'Signups',
      googleSheetAccessStatus: 'unconfigured',
      resendApiKeyConfigured: false,
      resendFromEmailConfigured: false,
      resendWebhookSecretConfigured: false,
      cronSecretConfigured: false,
      displayTimezone: 'Asia/Kolkata',
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      missingRequirements: [
        err instanceof Error
          ? err.message
          : 'Vercel Serverless API routes (/api/*) are not reachable on this host yet.',
      ],
    };
  }
}

export async function retrySignupAutomationAction(params: {
  uid: string;
  target: 'all' | 'googleSheets' | 'welcomeEmail';
}): Promise<RetryAutomationResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/automation-retry', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as RetryAutomationResponse & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Unable to retry signup automation (HTTP ${resp.status}).`);
  }
  return data;
}

export async function recoverPendingSignupsAction(): Promise<RecoverSignupsResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/recover-signups', {
    method: 'POST',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as RecoverSignupsResponse & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Unable to recover pending signups (HTTP ${resp.status}).`);
  }
  return data;
}

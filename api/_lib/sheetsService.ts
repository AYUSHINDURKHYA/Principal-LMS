import {
  getAppsScriptConfig,
  getGoogleSheetConfig,
  type NormalizedSignupPayload,
} from './config';

export type AutomationTaskStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'accepted'
  | 'delivered'
  | 'bounced'
  | 'failed';

export type AutomationOverallStatus = 'processing' | 'completed' | 'partial_failure' | 'failed';

export interface LedgerStep {
  status: AutomationTaskStatus;
  attempts: number;
  completedAt: string | null;
  lastAttemptAt: string | null;
  errorMessage: string | null;
  externalId: string | null;
  details: string | null;
  lastWebhookEvent?: string | null;
}

export interface LedgerRecord {
  rowNum?: number;
  uid: string;
  email: string;
  fullName: string;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationUtcIso: string | null;
  overallStatus: AutomationOverallStatus;
  googleSheets: LedgerStep;
  welcomeEmail: LedgerStep;
  lastExecutionAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GoogleSheetAccessCheck {
  status: 'verified' | 'unconfigured' | 'permission_denied' | 'not_found' | 'error';
  tabExists: boolean;
  headersValid: boolean;
  rowCount?: number;
  message: string;
  emailProvider?: 'gmail_apps_script';
  gmailAuthorized?: boolean;
  gmailRemainingQuota?: number | null;
  gmailSenderEmail?: string | null;
  gmailError?: string | null;
}

export interface RecordAndSendResult {
  ok: true;
  deduplicated: boolean;
  emailSent: boolean;
  emailSkipped: boolean;
  emailError: string | null;
  remainingDailyQuota: number | null;
  rowNum: number;
  updatedRange: string;
  record: LedgerRecord;
}

interface AppsScriptErrorResponse {
  ok: false;
  code?: string;
  error?: string;
}

export function isTransientAppsScriptError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: string };
  if (anyErr?.code === 'busy' || anyErr?.status === 429) return true;
  if (typeof anyErr?.status === 'number' && anyErr.status >= 500 && anyErr.status <= 599) {
    return true;
  }
  if (
    anyErr?.code === 'unauthorized' ||
    anyErr?.code === 'missing_script_secret' ||
    anyErr?.code === 'header_mismatch' ||
    anyErr?.code === 'invalid_uid' ||
    anyErr?.code === 'unknown_action' ||
    anyErr?.status === 400 ||
    anyErr?.status === 401 ||
    anyErr?.status === 403 ||
    anyErr?.status === 404
  ) {
    return false;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('busy') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up')
  );
}

/**
 * Calls the bound Google Apps Script Web App over HTTPS POST.
 * Sends SHEETS_WEBHOOK_SECRET in the JSON body because Apps Script doPost(e)
 * does not expose custom HTTP Authorization headers.
 */
async function callAppsScript<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { webAppUrl, webhookSecret, urlValid } = getAppsScriptConfig();
  if (!webAppUrl) {
    const err = new Error(
      'Missing GOOGLE_APPS_SCRIPT_WEB_APP_URL in Vercel environment variables.'
    );
    (err as { status?: number }).status = 503;
    throw err;
  }
  if (!urlValid) {
    const err = new Error(
      'GOOGLE_APPS_SCRIPT_WEB_APP_URL must be an https://script.google.com/macros/s/.../exec URL.'
    );
    (err as { status?: number }).status = 400;
    throw err;
  }
  if (!webhookSecret) {
    const err = new Error(
      'Missing SHEETS_WEBHOOK_SECRET in Vercel environment variables.'
    );
    (err as { status?: number }).status = 503;
    throw err;
  }

  const resp = await fetch(webAppUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      action,
      secret: webhookSecret,
      payload,
    }),
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
  });

  if (!resp.ok) {
    const httpErr = new Error(
      `Apps Script Web App returned HTTP ${resp.status}. Verify deployment is set to "Who has access: Anyone".`
    );
    (httpErr as { status?: number }).status = resp.status;
    throw httpErr;
  }

  const rawText = await resp.text();
  let parsed: (T & { ok?: boolean }) | AppsScriptErrorResponse;
  try {
    parsed = JSON.parse(rawText) as (T & { ok?: boolean }) | AppsScriptErrorResponse;
  } catch {
    const parseErr = new Error(
      'Apps Script returned HTML instead of JSON. Confirm the Web App URL ends with /exec and access is set to "Anyone".'
    );
    (parseErr as { status?: number }).status = 502;
    throw parseErr;
  }

  if (!parsed || parsed.ok === false) {
    const errBody = parsed as AppsScriptErrorResponse;
    const msg = errBody?.error || `Apps Script action "${action}" failed.`;
    const scriptErr = new Error(msg);
    (scriptErr as { code?: string; status?: number }).code = errBody?.code || 'script_error';
    if (errBody?.code === 'unauthorized') (scriptErr as { status?: number }).status = 401;
    if (errBody?.code === 'busy') (scriptErr as { status?: number }).status = 429;
    throw scriptErr;
  }

  return parsed as T;
}

/**
 * Non-mutating health check against the bound Google Apps Script Web App.
 */
export async function verifyGoogleSheetAccess(): Promise<GoogleSheetAccessCheck> {
  const { webAppUrl, webhookSecret, urlValid } = getAppsScriptConfig();
  const { tabName } = getGoogleSheetConfig();

  if (!webAppUrl || !webhookSecret) {
    return {
      status: 'unconfigured',
      tabExists: false,
      headersValid: false,
      message: !webAppUrl
        ? 'GOOGLE_APPS_SCRIPT_WEB_APP_URL is not configured in Vercel environment variables.'
        : 'SHEETS_WEBHOOK_SECRET is not configured in Vercel environment variables.',
    };
  }

  if (!urlValid) {
    return {
      status: 'error',
      tabExists: false,
      headersValid: false,
      message: 'GOOGLE_APPS_SCRIPT_WEB_APP_URL must start with https://script.google.com/macros/s/ and end with /exec.',
    };
  }

  try {
    const res = await callAppsScript<{
      ok: true;
      spreadsheetId: string;
      spreadsheetName: string;
      tabName: string;
      tabExists: boolean;
      headersValid: boolean;
      headersError?: boolean;
      rowCount: number;
      emailProvider?: 'gmail_apps_script';
      gmailAuthorized?: boolean;
      gmailRemainingQuota?: number | null;
      gmailSenderEmail?: string | null;
      gmailError?: string | null;
      message: string;
    }>('health');

    if (res.headersError) {
      return {
        status: 'error',
        tabExists: res.tabExists,
        headersValid: false,
        rowCount: res.rowCount,
        emailProvider: res.emailProvider,
        gmailAuthorized: res.gmailAuthorized,
        gmailRemainingQuota:
          typeof res.gmailRemainingQuota === 'number' ? res.gmailRemainingQuota : null,
        gmailSenderEmail: res.gmailSenderEmail || null,
        gmailError: res.gmailError || null,
        message: res.message,
      };
    }

    return {
      status: 'verified',
      tabExists: res.tabExists,
      headersValid: res.headersValid,
      rowCount: res.rowCount,
      emailProvider: res.emailProvider,
      gmailAuthorized: res.gmailAuthorized,
      gmailRemainingQuota:
        typeof res.gmailRemainingQuota === 'number' ? res.gmailRemainingQuota : null,
      gmailSenderEmail: res.gmailSenderEmail || null,
      gmailError: res.gmailError || null,
      message: `${res.message} (${res.rowCount} signup row(s) recorded in "${res.tabName || tabName}").`,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : String(err);

    if (code === 'unauthorized' || status === 401 || status === 403) {
      return {
        status: 'permission_denied',
        tabExists: false,
        headersValid: false,
        message,
      };
    }
    if (status === 404) {
      return {
        status: 'not_found',
        tabExists: false,
        headersValid: false,
        message,
      };
    }
    return {
      status: 'error',
      tabExists: false,
      headersValid: false,
      message,
    };
  }
}

export async function recordAndSendSignup(params: {
  payload: NormalizedSignupPayload;
  sendEmail: boolean;
  lockToken: string;
  appBaseUrl?: string;
  senderName?: string;
}): Promise<RecordAndSendResult> {
  return callAppsScript<RecordAndSendResult>('record_and_send', {
    ...params.payload,
    sendEmail: params.sendEmail,
    lockToken: params.lockToken,
    appBaseUrl: params.appBaseUrl || '',
    senderName: params.senderName || '',
  });
}

export async function getAutomationRecordFromSheet(uid: string): Promise<LedgerRecord | null> {
  const res = await callAppsScript<{ ok: true; record: LedgerRecord | null }>('get_record', { uid });
  return res.record || null;
}

export async function listAutomationRecordsFromSheet(limit = 150): Promise<LedgerRecord[]> {
  const res = await callAppsScript<{ ok: true; records: LedgerRecord[] }>('list_status', { limit });
  return Array.isArray(res.records) ? res.records : [];
}

export async function listPendingAutomationRecordsFromSheet(
  limit = 25
): Promise<{ totalScanned: number; records: LedgerRecord[] }> {
  const res = await callAppsScript<{ ok: true; totalScanned: number; records: LedgerRecord[] }>(
    'list_pending',
    { limit }
  );
  return {
    totalScanned: Number(res.totalScanned) || 0,
    records: Array.isArray(res.records) ? res.records : [],
  };
}

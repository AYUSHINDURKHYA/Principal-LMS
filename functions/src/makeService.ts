import { getMakeWebhookConfig, type NormalizedSignupPayload } from './config';

export interface MakeWebhookResult {
  externalId: string;
  details: string;
}

export interface MakeWebhookPayload {
  event: 'user.signup';
  source: 'principal-lms-firebase';
  eventId: string;
  idempotencyKey: string;
  uid: string;
  fullName: string;
  email: string;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationDateIST: string;
  registrationTimeIST: string;
  registrationUtcIso: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTransientMakeError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number') {
    if (status === 429 || (status >= 500 && status <= 599)) return true;
    if (status >= 400 && status < 500) return false;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up')
  );
}

export function buildMakeWebhookPayload(
  payload: NormalizedSignupPayload,
  eventId?: string
): MakeWebhookPayload {
  return {
    event: 'user.signup',
    source: 'principal-lms-firebase',
    eventId: eventId || `signup-${payload.uid}`,
    idempotencyKey: `signup-${payload.uid}`,
    uid: payload.uid,
    fullName: payload.fullName,
    email: payload.email,
    registrationMethod: payload.registrationMethod,
    schoolId: payload.schoolId,
    schoolName: payload.schoolName,
    accountStatus: payload.accountStatus,
    registrationDate: payload.registrationDate,
    registrationTime: payload.registrationTime,
    registrationDateIST: payload.registrationDateIST,
    registrationTimeIST: payload.registrationTimeIST,
    registrationUtcIso: payload.registrationUtcIso,
  };
}

/**
 * Sends a single structured signup event to the configured Make.com custom webhook.
 * Strictly validates the webhook host (https://hook.<region>.make.com/...) and never logs
 * or persists the secret webhook path token or optional API key.
 */
export async function sendSignupToMakeWebhook(
  payload: NormalizedSignupPayload,
  eventId?: string
): Promise<MakeWebhookResult> {
  const { webhookUrl, apiKey, urlValid, host } = getMakeWebhookConfig();

  if (!webhookUrl) {
    throw new Error(
      'Missing MAKE_WEBHOOK_URL configuration on Cloud Functions server. Set MAKE_WEBHOOK_URL in functions/.env and redeploy functions.'
    );
  }
  if (!urlValid || !host) {
    throw new Error(
      'MAKE_WEBHOOK_URL must be a valid HTTPS Make.com webhook URL (https://hook.<region>.make.com/...).'
    );
  }

  const body = JSON.stringify(buildMakeWebhookPayload(payload, eventId));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain',
    'User-Agent': 'Principal-LMS-Firebase-Functions/1.0',
  };
  if (apiKey) {
    headers['x-make-apikey'] = apiKey;
  }

  const maxAttempts = 3;
  const baseDelayMs = 500;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });

      if (!resp.ok) {
        const err = new Error(
          `Make.com webhook (${host}) returned HTTP ${resp.status}.`
        );
        (err as { status?: number }).status = resp.status;
        throw err;
      }

      const rawText = (await resp.text().catch(() => '')).trim().slice(0, 80);
      const ackLabel = rawText ? ` — response: "${rawText}"` : '';
      return {
        externalId: `make:${payload.uid}:${Date.now()}`,
        details: `Sent to Make.com webhook (${host}, HTTP ${resp.status})${ackLabel}.`,
      };
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientMakeError(err)) {
        break;
      }
      const jitter = Math.floor(Math.random() * 200);
      await sleep(baseDelayMs * Math.pow(2, attempt - 1) + jitter);
    }
  }

  const safeMessage =
    lastError instanceof Error ? lastError.message : `Failed to reach Make.com webhook (${host}).`;
  // Redact full webhook URL if an underlying network error echoed it
  throw new Error(safeMessage.split(webhookUrl).join(`https://${host}/[redacted]`));
}

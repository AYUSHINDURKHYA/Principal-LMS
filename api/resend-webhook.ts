import {
  getResendWebhookSecret,
  hasAppsScriptCredentials,
} from './_lib/config';
import { verifyResendWebhookSignature } from './_lib/emailService';
import {
  getHeaderValue,
  readRawBody,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { applyEmailDeliveryEvent } from './_lib/workflowEngine';

export const config = {
  api: {
    bodyParser: false,
  },
};

/**
 * POST /api/resend-webhook
 * Receives signature-verified Resend delivery/bounce events (Svix HMAC-SHA256)
 * and updates the Signups sheet ledger via Google Apps Script.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  const webhookSecret = getResendWebhookSecret();
  if (!webhookSecret) {
    sendJson(res, 503, { error: 'RESEND_WEBHOOK_SECRET is not configured on Vercel.' });
    return;
  }
  if (!hasAppsScriptCredentials()) {
    sendJson(res, 503, {
      error: 'GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET are not configured on Vercel.',
    });
    return;
  }

  const rawBody = await readRawBody(req);
  const isValid = verifyResendWebhookSignature({
    rawBody,
    svixId: getHeaderValue(req, 'svix-id'),
    svixTimestamp: getHeaderValue(req, 'svix-timestamp'),
    svixSignature: getHeaderValue(req, 'svix-signature'),
    webhookSecret,
  });

  if (!isValid) {
    sendJson(res, 401, { error: 'Invalid webhook signature.' });
    return;
  }

  let body: {
    type?: unknown;
    data?: {
      email_id?: unknown;
      bounce?: { message?: unknown };
      tags?: Array<{ name?: string; value?: string }> | Record<string, string>;
    };
  };
  try {
    body = JSON.parse(rawBody.toString('utf8'));
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON webhook body.' });
    return;
  }

  const eventType = typeof body.type === 'string' ? body.type : '';
  const emailId = typeof body.data?.email_id === 'string' ? body.data.email_id.trim() : '';

  if (!eventType || !emailId) {
    sendJson(res, 400, { error: 'Missing webhook event type or email_id.' });
    return;
  }

  let uidHint: string | undefined;
  const tags = body.data?.tags;
  if (Array.isArray(tags)) {
    uidHint = tags.find((t) => t?.name === 'uid' && typeof t.value === 'string')?.value;
  } else if (tags && typeof tags === 'object' && typeof tags.uid === 'string') {
    uidHint = tags.uid;
  }

  const reason =
    typeof body.data?.bounce?.message === 'string' ? body.data.bounce.message : undefined;

  try {
    const result = await applyEmailDeliveryEvent({
      emailId,
      eventType,
      uidHint,
      reason,
    });
    sendJson(res, 200, { ok: true, updated: result.updated });
  } catch (err) {
    console.error('resend-webhook error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, { error: 'Internal error processing webhook event.' });
  }
}

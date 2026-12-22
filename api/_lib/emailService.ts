import crypto from 'crypto';
import { Resend } from 'resend';
import { getResendConfig, type NormalizedSignupPayload } from './config';

export const WELCOME_EMAIL_SUBJECT = 'Welcome to Principal’s School Management System!';

export interface WelcomeEmailResult {
  messageId: string;
  status: 'accepted';
  details: string;
}

const RESEND_NON_TRANSIENT_ERRORS = new Set([
  'validation_error',
  'missing_required_field',
  'invalid_api_key',
  'restricted_api_key',
  'missing_api_key',
  'invalid_from_address',
  'invalid_access',
  'not_found',
  'method_not_allowed',
  'invalid_idempotency_key',
  'invalid_idempotent_request',
  'concurrent_idempotent_requests',
]);

export function isTransientResendError(err: unknown): boolean {
  const anyErr = err as { statusCode?: number; name?: string; message?: string };
  const statusCode = anyErr?.statusCode;
  if (typeof statusCode === 'number') {
    if (statusCode === 429 || (statusCode >= 500 && statusCode <= 599)) return true;
    if (statusCode >= 400 && statusCode < 500) return false;
  }
  const name = String(anyErr?.name || '').toLowerCase();
  if (RESEND_NON_TRANSIENT_ERRORS.has(name)) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('missing resend_api_key') || msg.includes('missing resend_from_email')) {
    return false;
  }
  if (
    msg.includes('invalid_api_key') ||
    msg.includes('validation_error') ||
    msg.includes('not verified') ||
    msg.includes('domain')
  ) {
    return false;
  }
  return (
    msg.includes('rate_limit') ||
    msg.includes('too many requests') ||
    msg.includes('timeout') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('eai_again') ||
    msg.includes('fetch failed') ||
    msg.includes('internal_server_error') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

/**
 * Verifies Resend (Svix) webhook HMAC-SHA256 signatures against raw request bytes
 * with a +/- 5 minute replay protection window.
 */
export function verifyResendWebhookSignature(params: {
  rawBody: Buffer | string;
  svixId?: string;
  svixTimestamp?: string;
  svixSignature?: string;
  webhookSecret: string;
  toleranceSeconds?: number;
}): boolean {
  const {
    rawBody,
    svixId,
    svixTimestamp,
    svixSignature,
    webhookSecret,
    toleranceSeconds = 300,
  } = params;

  if (!svixId || !svixTimestamp || !svixSignature || !webhookSecret) {
    return false;
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSeconds) {
    return false;
  }

  const base64Secret = webhookSecret.startsWith('whsec_')
    ? webhookSecret.slice('whsec_'.length)
    : webhookSecret;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(base64Secret, 'base64');
  } catch {
    return false;
  }
  if (secretBytes.length === 0) return false;

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const signedPayload = `${svixId}.${svixTimestamp}.${bodyStr}`;
  const expectedSig = crypto
    .createHmac('sha256', secretBytes)
    .update(signedPayload, 'utf8')
    .digest('base64');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  const candidates = svixSignature
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const [version, sig] = candidate.split(',');
    if (version !== 'v1' || !sig) continue;
    const candidateBuf = Buffer.from(sig, 'utf8');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildWelcomeEmailContent(
  payload: NormalizedSignupPayload,
  appBaseUrl: string
): { html: string; text: string } {
  const safeName = escapeHtml(payload.fullName);
  const safeEmail = escapeHtml(payload.email);
  const safeMethod = escapeHtml(payload.registrationMethod);
  const safeSchool = escapeHtml(payload.schoolName);
  const safeDate = escapeHtml(payload.registrationDate);
  const safeTime = escapeHtml(payload.registrationTime);
  const safeStatus = escapeHtml(payload.accountStatus);
  const isPending = payload.accountStatus.toLowerCase().includes('pending');

  const safeUrl =
    appBaseUrl && /^https?:\/\//i.test(appBaseUrl) ? escapeHtml(appBaseUrl) : '';

  const approvalCopy = isPending
    ? 'Your account is currently <strong>Pending Administrator Approval</strong>. Your School Administrator will assign your institutional role (Principal, Teacher, or Accounts Staff) under School Settings &rarr; Users &amp; Role Permissions. Once approved, sign in again to access your school workspace.'
    : `Your account is <strong>${safeStatus}</strong>. You can sign in directly to your assigned school workspace using your institutional Google account.`;

  const approvalPlain = isPending
    ? 'Account Approval Status: Pending Administrator Approval. Your School Administrator will assign your institutional role (Principal, Teacher, or Accounts Staff) shortly.'
    : `Account Approval Status: ${payload.accountStatus}. You can sign in directly to your assigned school workspace.`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${WELCOME_EMAIL_SUBJECT}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:28px 32px;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#2dd4bf;font-weight:700;">
                School Command Centre
              </div>
              <h1 style="margin:8px 0 0 0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:700;">
                Principal&rsquo;s School Management System
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 16px 0;font-size:16px;font-weight:600;color:#0f172a;">
                Dear ${safeName},
              </p>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.65;color:#334155;">
                Welcome! Your registration with <strong>Principal&rsquo;s School Management System</strong> was completed successfully, and your signup details have been securely recorded in our system.
              </p>
              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.65;color:#334155;">
                Principal&rsquo;s School Management System brings your school&rsquo;s five essential operational workflows into one unified platform: the Smart Principal Dashboard, Staff &amp; Teacher Management, Student Performance &amp; Attendance Insights, Parent Complaint &amp; Query Management, and Fee &amp; Financial Overview.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;background-color:${isPending ? '#fffbeb' : '#ecfdf5'};border:1px solid ${isPending ? '#fde68a' : '#a7f3d0'};border-radius:8px;">
                <tr>
                  <td style="padding:16px 18px;font-size:13px;line-height:1.6;color:${isPending ? '#78350f' : '#065f46'};">
                    <div style="font-weight:700;margin-bottom:4px;">Account Approval Status</div>
                    <div>${approvalCopy}</div>
                  </td>
                </tr>
              </table>
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:8px;">
                Recorded Registration Summary
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;font-size:13px;">
                <tr>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:40%;">Full Name</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;">${safeName}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registered Email</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${safeEmail}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registration Method</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${safeMethod}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">School</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${safeSchool}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registration Date</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${safeDate} at ${safeTime}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;color:#64748b;">Account Status</td>
                  <td style="padding:10px 14px;color:#0f172a;font-weight:600;">${safeStatus}</td>
                </tr>
              </table>
              ${
                safeUrl
                  ? `<div style="margin-top:24px;text-align:center;">
                      <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">
                        Open School Management System
                      </a>
                    </div>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:18px 32px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">
              This is an automated confirmation email sent upon first-time account registration in Principal&rsquo;s School Management System. If you did not initiate this registration, please contact your School Administrator.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Dear ${payload.fullName},`,
    '',
    'Welcome! Your registration with Principal’s School Management System was completed successfully, and your signup details have been securely recorded.',
    '',
    'About Principal’s School Management System:',
    'A unified command centre covering the Smart Principal Dashboard, Staff & Teacher Management, Student Performance & Attendance Insights, Parent Complaint & Query Management, and Fee & Financial Overview.',
    '',
    approvalPlain,
    '',
    'Recorded Registration Summary:',
    `- Full Name: ${payload.fullName}`,
    `- Registered Email: ${payload.email}`,
    `- Registration Method: ${payload.registrationMethod}`,
    `- School: ${payload.schoolName}`,
    `- Registration Date: ${payload.registrationDate} at ${payload.registrationTime}`,
    `- Account Status: ${payload.accountStatus}`,
    safeUrl ? `\nSign in: ${appBaseUrl}` : '',
    '',
    'Regards,',
    'Principal’s School Management System',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return { html, text };
}

export async function sendWelcomeEmailViaResend(
  payload: NormalizedSignupPayload
): Promise<WelcomeEmailResult> {
  const { apiKey, fromEmail, appBaseUrl } = getResendConfig();

  if (!apiKey) {
    throw new Error('Missing RESEND_API_KEY in Vercel environment variables.');
  }
  if (!fromEmail) {
    throw new Error(
      'Missing RESEND_FROM_EMAIL in Vercel environment variables (use a Resend-verified sender domain).'
    );
  }

  const resend = new Resend(apiKey);
  const { html, text } = buildWelcomeEmailContent(payload, appBaseUrl);

  const response = await resend.emails.send(
    {
      from: fromEmail,
      to: [payload.email],
      subject: WELCOME_EMAIL_SUBJECT,
      html,
      text,
      tags: [
        { name: 'workflow', value: 'new_user_signup' },
        { name: 'uid', value: payload.uid.slice(0, 64) },
      ],
    },
    {
      // Provider-level idempotency key guarantees Resend never duplicates this welcome email for the same UID
      idempotencyKey: `signup-welcome-${payload.uid}`,
    }
  );

  if (response.error) {
    const apiErr = new Error(
      `Resend API rejected email (${response.error.name || 'error'}): ${response.error.message}`
    );
    (apiErr as { name: string; statusCode?: number }).name = response.error.name || 'ResendError';
    const maybeStatus = (response.error as { statusCode?: number }).statusCode;
    if (typeof maybeStatus === 'number') {
      (apiErr as { statusCode?: number }).statusCode = maybeStatus;
    }
    throw apiErr;
  }

  const messageId = response.data?.id;
  if (!messageId) {
    throw new Error('Resend API returned an empty message ID without confirmation.');
  }

  return {
    messageId,
    status: 'accepted',
    details: `Accepted by Resend API (queued for delivery, Message ID: ${messageId}).`,
  };
}

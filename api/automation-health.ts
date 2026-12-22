import {
  assertSchoolAdminCaller,
  getAppsScriptConfig,
  getCronSecret,
  getDisplayTimezone,
  getFirestoreDatabaseId,
  getGoogleSheetConfig,
  getResendConfig,
  getResendWebhookSecret,
} from './_lib/config';
import {
  getHeaderValue,
  HttpStatusError,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { verifyGoogleSheetAccess } from './_lib/sheetsService';

/**
 * GET /api/automation-health
 * Returns non-sensitive readiness flags and a read-only Apps Script ping against the Signups sheet.
 * Never exposes SHEETS_WEBHOOK_SECRET, RESEND_API_KEY, RESEND_WEBHOOK_SECRET, or CRON_SECRET.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    await assertSchoolAdminCaller(req);

    const { sheetId, tabName } = getGoogleSheetConfig();
    const appsScript = getAppsScriptConfig();
    const { apiKey, fromEmail, appBaseUrl } = getResendConfig();
    const webhookSecretConfigured = Boolean(getResendWebhookSecret());
    const cronSecretConfigured = Boolean(getCronSecret());
    const sheetAccess = await verifyGoogleSheetAccess();

    const host = getHeaderValue(req, 'x-forwarded-host') || getHeaderValue(req, 'host') || '';
    const proto = getHeaderValue(req, 'x-forwarded-proto') || 'https';
    const baseOrigin =
      appBaseUrl && /^https?:\/\//i.test(appBaseUrl)
        ? appBaseUrl.replace(/\/+$/, '')
        : host
        ? `${proto}://${host}`
        : '';
    const resendWebhookUrl = baseOrigin ? `${baseOrigin}/api/resend-webhook` : undefined;

    const missingRequirements: string[] = [];
    if (!appsScript.webAppUrl) {
      missingRequirements.push(
        'Deploy the Google Apps Script Web App bound to your Signups spreadsheet and set GOOGLE_APPS_SCRIPT_WEB_APP_URL in Vercel Environment Variables.'
      );
    } else if (!appsScript.urlValid) {
      missingRequirements.push(
        'GOOGLE_APPS_SCRIPT_WEB_APP_URL must start with https://script.google.com/macros/s/ and end with /exec.'
      );
    }
    if (!appsScript.webhookSecret) {
      missingRequirements.push(
        'Set SHEETS_WEBHOOK_SECRET in both Apps Script (Project Settings -> Script Properties) and Vercel Environment Variables.'
      );
    }
    if (
      appsScript.urlValid &&
      appsScript.webhookSecret &&
      sheetAccess.status !== 'verified'
    ) {
      missingRequirements.push(`Apps Script / Sheet check failed: ${sheetAccess.message}`);
    }
    if (!apiKey) {
      missingRequirements.push('Set RESEND_API_KEY in Vercel Environment Variables.');
    }
    if (!fromEmail) {
      missingRequirements.push(
        'Set RESEND_FROM_EMAIL in Vercel Environment Variables using a verified Resend sender domain.'
      );
    }
    if (!cronSecretConfigured) {
      missingRequirements.push(
        'Recommended: Set CRON_SECRET in Vercel Environment Variables to protect scheduled /api/recover-signups runs.'
      );
    }

    sendJson(res, 200, {
      runtime: 'vercel_serverless',
      architecture: 'spark_apps_script_resend',
      deployed: true,
      appsScriptConfigured: appsScript.urlValid,
      appsScriptSecretConfigured: Boolean(appsScript.webhookSecret),
      googleSheetConfigured: Boolean(sheetId),
      googleSheetId: sheetId,
      googleSheetTabName: tabName,
      googleSheetAccessStatus: sheetAccess.status,
      googleSheetAccessMessage: sheetAccess.message,
      resendApiKeyConfigured: Boolean(apiKey),
      resendFromEmailConfigured: Boolean(fromEmail),
      resendFromEmailPreview: fromEmail || undefined,
      resendWebhookSecretConfigured: webhookSecretConfigured,
      resendWebhookUrl,
      cronSecretConfigured,
      displayTimezone: getDisplayTimezone(),
      firestoreDatabaseId: getFirestoreDatabaseId(),
      missingRequirements,
    });
  } catch (err) {
    if (err instanceof HttpStatusError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    console.error('automation-health error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      error: 'Unable to check automation health status.',
      code: 'internal-error',
    });
  }
}

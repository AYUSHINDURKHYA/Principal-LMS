import {
  assertSchoolAdminCaller,
  getAppBaseUrl,
  getAppsScriptConfig,
  getCronSecret,
  getDisplayTimezone,
  getFirestoreDatabaseId,
  getGoogleSheetConfig,
} from './_lib/config';
import {
  HttpStatusError,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { verifyGoogleSheetAccess } from './_lib/sheetsService';

/**
 * GET /api/automation-health
 * Returns non-sensitive readiness flags and a read-only Apps Script ping against the Signups sheet
 * and MailApp daily Gmail sending quota. Never exposes SHEETS_WEBHOOK_SECRET or CRON_SECRET.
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
    const appBaseUrl = getAppBaseUrl();
    const cronSecretConfigured = Boolean(getCronSecret());
    const sheetAccess = await verifyGoogleSheetAccess();

    const gmailAuthorized = Boolean(sheetAccess.gmailAuthorized);
    const gmailRemainingQuota =
      typeof sheetAccess.gmailRemainingQuota === 'number'
        ? sheetAccess.gmailRemainingQuota
        : null;
    const gmailConfigured = sheetAccess.status === 'verified' && gmailAuthorized;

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
    if (sheetAccess.status === 'verified' && !gmailAuthorized) {
      const detail = sheetAccess.gmailError ? ` (${sheetAccess.gmailError})` : '';
      missingRequirements.push(
        `Authorize Gmail sending in Apps Script: open your script editor, select "authorizeAndCheckGmail", click Run to approve MailApp, then deploy a New Version of the Web App.${detail}`
      );
    } else if (sheetAccess.status === 'verified' && gmailRemainingQuota === 0) {
      missingRequirements.push(
        'Gmail daily sending quota is exhausted (0 remaining today). Pending welcome emails can be retried after Google resets the rolling 24-hour quota.'
      );
    }
    if (!cronSecretConfigured) {
      missingRequirements.push(
        'Recommended: Set CRON_SECRET in Vercel Environment Variables to protect scheduled /api/recover-signups runs.'
      );
    }

    sendJson(res, 200, {
      runtime: 'vercel_serverless',
      architecture: 'spark_apps_script_gmail',
      deployed: true,
      appsScriptConfigured: appsScript.urlValid,
      appsScriptSecretConfigured: Boolean(appsScript.webhookSecret),
      googleSheetConfigured: Boolean(sheetId),
      googleSheetId: sheetId,
      googleSheetTabName: tabName,
      googleSheetAccessStatus: sheetAccess.status,
      googleSheetAccessMessage: sheetAccess.message,
      gmailConfigured,
      gmailRemainingQuota,
      gmailSenderEmail: sheetAccess.gmailSenderEmail || undefined,
      appBaseUrlConfigured: Boolean(appBaseUrl),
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

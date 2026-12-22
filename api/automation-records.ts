import { assertSchoolAdminCaller, hasAppsScriptCredentials } from './_lib/config';
import {
  HttpStatusError,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { listAutomationRecordsFromSheet } from './_lib/sheetsService';

/**
 * GET /api/automation-records
 * Returns signup automation execution logs from the bound Google Sheet ledger
 * strictly filtered to the School Administrator's own school and unassigned self-registrations.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const caller = await assertSchoolAdminCaller(req);

    if (!hasAppsScriptCredentials()) {
      sendJson(res, 200, {
        configured: false,
        records: [],
        message:
          'Configure GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET in Vercel to load signup automation records.',
      });
      return;
    }

    const allRecords = await listAutomationRecordsFromSheet(200);
    const scopedRecords = caller.schoolId
      ? allRecords.filter(
          (rec) => !rec.schoolId || rec.schoolId === 'unassigned' || rec.schoolId === caller.schoolId
        )
      : allRecords;

    sendJson(res, 200, {
      configured: true,
      records: scopedRecords,
    });
  } catch (err) {
    if (err instanceof HttpStatusError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    console.error('automation-records error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      error: 'Unable to load signup automation records from Google Sheets.',
      code: 'internal-error',
    });
  }
}

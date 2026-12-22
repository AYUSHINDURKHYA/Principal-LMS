import { assertSchoolAdminCaller, hasAppsScriptCredentials } from './_lib/config';
import {
  HttpStatusError,
  parseJsonBody,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { getAutomationRecordFromSheet } from './_lib/sheetsService';
import {
  executeSignupAutomationWorkflow,
  ledgerRecordToPayload,
} from './_lib/workflowEngine';

/**
 * POST /api/automation-retry
 * Allows an authorized School Administrator to safely retry incomplete/failed steps
 * for a given Firebase UID within their own school or unassigned self-registrations.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const caller = await assertSchoolAdminCaller(req);

    if (!hasAppsScriptCredentials()) {
      sendJson(res, 503, {
        error:
          'Google Apps Script webhook is not configured yet on Vercel. Set GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET.',
        code: 'missing-server-credentials',
      });
      return;
    }

    const body = await parseJsonBody(req);
    const targetUid = typeof body.uid === 'string' ? body.uid.trim() : '';
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(targetUid)) {
      throw new HttpStatusError(400, 'A valid target Firebase User ID (uid) is required.', 'invalid-argument');
    }

    const rawTarget = typeof body.target === 'string' ? body.target : 'all';
    if (rawTarget !== 'all' && rawTarget !== 'googleSheets' && rawTarget !== 'welcomeEmail') {
      throw new HttpStatusError(
        400,
        'target must be one of "all", "googleSheets", or "welcomeEmail".',
        'invalid-argument'
      );
    }

    const record = await getAutomationRecordFromSheet(targetUid);
    if (!record) {
      throw new HttpStatusError(
        404,
        `Signup automation record for UID ${targetUid} was not found in the Signups sheet.`,
        'not-found'
      );
    }

    const recordSchoolId = record.schoolId || 'unassigned';
    // Tenant isolation: School Admin may only retry records in their school or unassigned signups
    if (caller.schoolId && recordSchoolId !== 'unassigned' && recordSchoolId !== caller.schoolId) {
      throw new HttpStatusError(
        403,
        'You do not have permission to retry signup automations for another school.',
        'permission-denied'
      );
    }

    const payload = ledgerRecordToPayload(record);
    const summary = await executeSignupAutomationWorkflow({
      payload,
      target: rawTarget,
    });

    sendJson(res, 200, summary);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    console.error('automation-retry error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      error: 'Internal error retrying signup automation.',
      code: 'internal-error',
    });
  }
}

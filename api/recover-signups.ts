import {
  assertSchoolAdminCaller,
  hasAppsScriptCredentials,
  isValidCronRequest,
} from './_lib/config';
import {
  HttpStatusError,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { recoverPendingSignups } from './_lib/workflowEngine';

/**
 * GET or POST /api/recover-signups
 * Recovers pending, stale-processing, or failed welcome emails logged in the Signups sheet ledger.
 *
 * Authentication (either required):
 * - Vercel Cron / external scheduler: Authorization: Bearer <CRON_SECRET>
 * - School Administrator manual trigger: valid Firebase ID token for an active school_admin
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    let schoolIdFilter: string | null = null;
    const isCronAuthorized = isValidCronRequest(req);
    if (!isCronAuthorized) {
      const caller = await assertSchoolAdminCaller(req);
      schoolIdFilter = caller.schoolId;
    }

    if (!hasAppsScriptCredentials()) {
      sendJson(res, 503, {
        error:
          'Google Apps Script webhook is not configured yet on Vercel. Set GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET.',
        code: 'missing-server-credentials',
      });
      return;
    }

    const summary = await recoverPendingSignups({ maxItems: 25, schoolIdFilter });
    sendJson(res, 200, { ok: true, ...summary });
  } catch (err) {
    if (err instanceof HttpStatusError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    console.error('recover-signups error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      error: 'Internal error recovering pending signup automations.',
      code: 'internal-error',
    });
  }
}

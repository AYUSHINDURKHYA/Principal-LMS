import {
  hasAppsScriptCredentials,
  validateAndNormalizeUserSignup,
  verifyFirebaseBearerToken,
} from './_lib/config';
import {
  fetchFirestoreDocument,
  resolveSchoolNameWithToken,
} from './_lib/firestoreRest';
import {
  HttpStatusError,
  parseJsonBody,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_lib/http';
import { executeSignupAutomationWorkflow } from './_lib/workflowEngine';

/**
 * POST /api/signup-automation
 * Zero-key Vercel Serverless route triggered right after Google Sign-In profile creation
 * (and safely idempotent on repeat logins to recover interrupted first-time signups).
 *
 * Security:
 * - Verifies Firebase ID token strictly on the server (no service-account key required).
 * - Reads users/{uid} via Firestore REST API using the caller's own token (obeys firestore.rules).
 * - Writes one UID-deduplicated row via Google Apps Script Web App and sends one Gmail (MailApp) welcome email.
 */
export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const { decoded, token } = await verifyFirebaseBearerToken(req);
    const body = await parseJsonBody(req);

    // Prevent any authenticated user from triggering automation for another user's UID
    if (typeof body.uid === 'string' && body.uid.trim() && body.uid.trim() !== decoded.uid) {
      throw new HttpStatusError(
        403,
        'You can only trigger signup automation for your own authenticated account.',
        'permission-denied'
      );
    }

    if (!hasAppsScriptCredentials()) {
      sendJson(res, 503, {
        error:
          'Google Apps Script webhook is not configured yet on Vercel. Set GOOGLE_APPS_SCRIPT_WEB_APP_URL and SHEETS_WEBHOOK_SECRET.',
        code: 'missing-server-credentials',
      });
      return;
    }

    const userData = await fetchFirestoreDocument('users', decoded.uid, token);
    if (!userData) {
      sendJson(res, 404, {
        error: `User profile users/${decoded.uid} was not found in Firestore yet.`,
        code: 'profile-not-found',
      });
      return;
    }

    const schoolId = typeof userData.schoolId === 'string' ? userData.schoolId : 'unassigned';
    const resolvedSchoolName = await resolveSchoolNameWithToken(schoolId, token);
    const payload = validateAndNormalizeUserSignup(decoded.uid, userData, resolvedSchoolName);

    const summary = await executeSignupAutomationWorkflow({
      payload,
      target: 'all',
    });

    sendJson(res, 200, summary);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    console.error('signup-automation error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      error: 'Internal error executing signup automation workflow.',
      code: 'internal-error',
    });
  }
}

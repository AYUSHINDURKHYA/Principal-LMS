import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  FIRESTORE_DATABASE_ID,
  FUNCTIONS_REGION,
  getAdminDb,
  getMakeWebhookConfig,
  validateAndNormalizeUserSignup,
} from './config';
import { executeSignupAutomationWorkflow } from './workflowEngine';

async function resolveSchoolName(schoolId: string): Promise<string> {
  if (!schoolId || schoolId === 'unassigned') return '';
  try {
    const db = getAdminDb();
    const schoolSnap = await db.collection('schools').doc(schoolId).get();
    if (schoolSnap.exists) {
      const name = schoolSnap.data()?.name;
      if (typeof name === 'string') return name.trim();
    }
  } catch (err) {
    logger.warn('Could not resolve school name for signup automation', { schoolId, err });
  }
  return '';
}

async function assertSchoolAdminCaller(
  auth?: { uid: string; token: Record<string, unknown> }
): Promise<{ uid: string; schoolId: string | null }> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const emailVerified = auth.token?.email_verified === true;
  const callerEmail = typeof auth.token?.email === 'string' ? auth.token.email.toLowerCase() : '';
  if (!emailVerified) {
    throw new HttpsError('permission-denied', 'A verified Google account is required.');
  }

  const db = getAdminDb();
  const userSnap = await db.collection('users').doc(auth.uid).get();
  if (userSnap.exists) {
    const profile = userSnap.data() as { role?: string; status?: string; schoolId?: string };
    if (profile.status === 'active' && profile.role === 'school_admin') {
      return { uid: auth.uid, schoolId: profile.schoolId || null };
    }
    throw new HttpsError(
      'permission-denied',
      'Only active School Administrators can manage or retry signup automations.'
    );
  }

  if (callerEmail && callerEmail === BOOTSTRAP_ADMIN_EMAIL) {
    return { uid: auth.uid, schoolId: null };
  }

  throw new HttpsError(
    'permission-denied',
    'Only active School Administrators can manage or retry signup automations.'
  );
}

/**
 * FIRESTORE TRIGGER (2nd Gen): Fires automatically whenever a brand-new user profile is created at users/{uid}.
 * Sends one idempotent signup payload to the configured Make.com custom webhook.
 */
export const onUserProfileCreated = onDocumentCreated(
  {
    document: 'users/{uid}',
    database: FIRESTORE_DATABASE_ID,
    region: FUNCTIONS_REGION,
    retry: false, // Idempotent failure state is persisted in signupAutomations/{uid} for safe targeted retries
  },
  async (event) => {
    const snap = event.data;
    if (!snap) {
      logger.warn('onUserProfileCreated invoked with empty snapshot', { eventId: event.id });
      return;
    }

    const uid = event.params.uid;
    const userData = snap.data() as Record<string, unknown>;

    try {
      const schoolId = typeof userData.schoolId === 'string' ? userData.schoolId : 'unassigned';
      const resolvedSchoolName = await resolveSchoolName(schoolId);
      const payload = validateAndNormalizeUserSignup(uid, userData, resolvedSchoolName);

      const db = getAdminDb();
      const summary = await executeSignupAutomationWorkflow({
        db,
        payload,
        eventId: event.id,
      });

      logger.info('Completed Make.com signup webhook workflow', {
        eventId: event.id,
        uid: summary.uid,
        overallStatus: summary.overallStatus,
        makeWebhookStatus: summary.makeWebhookStatus,
        makeWebhookSkipped: summary.makeWebhookSkipped,
      });
    } catch (err) {
      logger.error('Failed to validate or execute Make.com signup webhook', {
        eventId: event.id,
        uid,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
);

/**
 * HTTPS CALLABLE (2nd Gen): Allows an authorized School Administrator to safely retry
 * a failed or pending Make.com signup webhook for a given Firebase UID.
 * Already-completed webhook deliveries are skipped automatically (strict idempotency).
 */
export const retrySignupAutomation = onCall(
  {
    region: FUNCTIONS_REGION,
  },
  async (request) => {
    const caller = await assertSchoolAdminCaller(request.auth);

    const data = (request.data || {}) as {
      uid?: unknown;
    };

    const targetUid = typeof data.uid === 'string' ? data.uid.trim() : '';
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(targetUid)) {
      throw new HttpsError('invalid-argument', 'A valid target Firebase User ID (uid) is required.');
    }

    const db = getAdminDb();
    const userSnap = await db.collection('users').doc(targetUid).get();
    if (!userSnap.exists) {
      throw new HttpsError('not-found', `User profile users/${targetUid} was not found.`);
    }

    const userData = userSnap.data() as Record<string, unknown>;
    const userSchoolId = typeof userData.schoolId === 'string' ? userData.schoolId : 'unassigned';

    // Enforce tenant isolation: School Admin may only retry records in their own school or unassigned signups
    if (caller.schoolId && userSchoolId !== 'unassigned' && userSchoolId !== caller.schoolId) {
      throw new HttpsError(
        'permission-denied',
        'You do not have permission to retry signup automations for another school.'
      );
    }

    const resolvedSchoolName = await resolveSchoolName(userSchoolId);
    const payload = validateAndNormalizeUserSignup(targetUid, userData, resolvedSchoolName);

    const summary = await executeSignupAutomationWorkflow({
      db,
      payload,
      eventId: `manual_retry_${Date.now()}`,
    });

    return summary;
  }
);

/**
 * HTTPS CALLABLE (2nd Gen): Returns non-sensitive Make.com webhook configuration readiness
 * for the Administrator Settings -> Automation Status panel. Never returns the webhook path token or API key.
 */
export const getSignupAutomationHealth = onCall(
  {
    region: FUNCTIONS_REGION,
  },
  async (request) => {
    await assertSchoolAdminCaller(request.auth);

    const makeCfg = getMakeWebhookConfig();
    const missingRequirements: string[] = [];

    if (!makeCfg.webhookUrl) {
      missingRequirements.push(
        'MAKE_WEBHOOK_URL is not configured in functions/.env (add your https://hook.<region>.make.com/... URL to trigger Make.com on new signups).'
      );
    } else if (!makeCfg.urlValid) {
      missingRequirements.push(
        'MAKE_WEBHOOK_URL must be a valid HTTPS Make.com webhook URL (https://hook.<region>.make.com/...).'
      );
    }

    return {
      deployed: true,
      makeWebhookConfigured: makeCfg.configured,
      makeWebhookHost: makeCfg.host,
      makeWebhookAuthConfigured: Boolean(makeCfg.apiKey),
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      missingRequirements,
    };
  }
);

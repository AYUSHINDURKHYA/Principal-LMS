import {
  executeIdempotentWebhook,
  fetchFirestoreDocWithUserToken,
  getBootstrapAdminEmail,
  getMakeWebhookConfig,
  getWebhookRecordByUid,
  listWebhookRecordsForSchool,
  loadFirebaseConfig,
  normalizeSignupPayload,
  sanitizeProfileDetails,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from '../../server/makeWebhookCore.js';
import {
  generateDashboardAiSuggestions,
  sanitizeMetricsSnapshot,
} from '../../server/aiSuggestionsCore.js';

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const MAX_JSON_BYTES = 64 * 1024;

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS,
  });
}

function errorResponse(err: unknown): Response {
  const status = (err as { status?: number })?.status || 500;
  const message = err instanceof Error ? err.message : 'Internal server error.';
  return jsonResponse({ error: message }, status);
}

function createHttpError(message: string, status: number): Error {
  const err = new Error(message);
  (err as { status?: number }).status = status;
  return err;
}

function getFirebaseRuntimeConfig() {
  return loadFirebaseConfig();
}

function extractBearerToken(request: Request): string {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

async function authenticateRequest(
  request: Request,
  options?: { requireEmailVerified?: boolean }
): Promise<{ verified: VerifiedFirebaseToken; projectId: string; databaseId: string }> {
  const { projectId, databaseId } = getFirebaseRuntimeConfig();
  const requireEmailVerified = options?.requireEmailVerified !== false;
  const token = extractBearerToken(request);
  if (!token) {
    throw createHttpError('Missing Authorization Bearer token.', 401);
  }
  try {
    const verified = await verifyFirebaseIdToken(token, projectId);
    if (requireEmailVerified && !verified.emailVerified) {
      throw createHttpError('A verified email account is required.', 403);
    }
    return { verified, projectId, databaseId };
  } catch (err) {
    const status = (err as { status?: number })?.status || 401;
    const message = err instanceof Error ? err.message : 'Invalid authentication token.';
    throw createHttpError(message, status);
  }
}

async function assertSchoolAdmin(
  verified: VerifiedFirebaseToken,
  projectId: string,
  databaseId: string
): Promise<{ uid: string; schoolId: string | null }> {
  const profile = await fetchFirestoreDocWithUserToken(
    projectId,
    databaseId,
    `users/${verified.uid}`,
    verified.idToken
  );

  if (profile) {
    if (profile.status === 'active' && profile.role === 'school_admin') {
      return {
        uid: verified.uid,
        schoolId: typeof profile.schoolId === 'string' ? profile.schoolId : null,
      };
    }
    throw createHttpError('Only active School Administrators can access signup automation controls.', 403);
  }

  if (verified.email && verified.email === getBootstrapAdminEmail()) {
    return { uid: verified.uid, schoolId: null };
  }

  throw createHttpError('Only active School Administrators can access signup automation controls.', 403);
}

async function resolveSchoolName(
  projectId: string,
  databaseId: string,
  schoolId: string,
  idToken: string
): Promise<string> {
  if (!schoolId || schoolId === 'unassigned') return '';
  try {
    const school = await fetchFirestoreDocWithUserToken(
      projectId,
      databaseId,
      `schools/${schoolId}`,
      idToken
    );
    return typeof school?.name === 'string' ? school.name.trim() : '';
  } catch {
    return '';
  }
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
      throw createHttpError('Request payload is too large.', 413);
    }
  }

  const rawText = await request.text();
  if (!rawText.trim()) return {};
  if (Buffer.byteLength(rawText, 'utf8') > MAX_JSON_BYTES) {
    throw createHttpError('Request payload is too large.', 413);
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw createHttpError('Request body must be a JSON object.', 400);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if ((err as { status?: number })?.status) throw err;
    throw createHttpError('Invalid JSON request body.', 400);
  }
}

export function methodNotAllowed(allowed: string): Response {
  return jsonResponse({ error: `Method not allowed. Use ${allowed}.` }, 405, { Allow: allowed });
}

export async function handleSignupProfileStatus(request: Request): Promise<Response> {
  try {
    const { verified } = await authenticateRequest(request, { requireEmailVerified: false });
    const record = getWebhookRecordByUid(verified.uid);
    return jsonResponse({
      profileSubmitted: Boolean(record?.profileSubmitted),
      webhookStatus: record?.makeWebhook?.status || null,
      submittedAt: record?.makeWebhook?.completedAt || null,
      fullName: record?.fullName || null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleSignupWebhook(request: Request): Promise<Response> {
  try {
    const { verified, projectId, databaseId } = await authenticateRequest(request, {
      requireEmailVerified: false,
    });
    const body = await readJsonBody(request);

    let userDoc: Record<string, unknown> | null = null;
    if (verified.emailVerified) {
      try {
        userDoc = await fetchFirestoreDocWithUserToken(
          projectId,
          databaseId,
          `users/${verified.uid}`,
          verified.idToken
        );
      } catch {
        userDoc = null;
      }
    }

    const registrationMethod =
      verified.signInProvider === 'password'
        ? 'Email & Password'
        : verified.signInProvider === 'google.com'
        ? 'Google Sign-In'
        : 'Firebase Auth';

    const effectiveUserDoc: Record<string, unknown> = userDoc
      ? { ...userDoc, emailVerified: verified.emailVerified }
      : {
          uid: verified.uid,
          email: verified.email,
          displayName: verified.name || verified.email.split('@')[0] || 'New User',
          schoolId: 'unassigned',
          role: 'pending',
          status: verified.emailVerified
            ? 'pending_approval'
            : 'Pending Email Verification & Admin Approval',
          registrationMethod,
          emailVerified: verified.emailVerified,
        };

    const rawProfile = body.profileDetails;
    const hasProfileDetails = Boolean(rawProfile && typeof rawProfile === 'object');
    const profileDetails = hasProfileDetails ? sanitizeProfileDetails(rawProfile) : undefined;

    if (hasProfileDetails && body.requireCompleteProfile === true) {
      if (!profileDetails?.fullName) {
        return jsonResponse({ error: 'Full name is required.' }, 400);
      }
      if (profileDetails.age === null || profileDetails.age === undefined) {
        return jsonResponse({ error: 'Age is required.' }, 400);
      }
      if (!profileDetails.gender) {
        return jsonResponse({ error: 'Please select your gender.' }, 400);
      }
      if (!profileDetails.phone) {
        return jsonResponse({ error: 'Phone number is required.' }, 400);
      }
    }

    const schoolId =
      typeof effectiveUserDoc.schoolId === 'string' ? effectiveUserDoc.schoolId : 'unassigned';
    const resolvedSchoolName =
      verified.emailVerified && userDoc
        ? await resolveSchoolName(projectId, databaseId, schoolId, verified.idToken)
        : '';

    const payload = normalizeSignupPayload(
      verified.uid,
      effectiveUserDoc,
      resolvedSchoolName,
      profileDetails,
      Boolean(hasProfileDetails && body.profileSubmitted !== false)
    );

    const summary = await executeIdempotentWebhook({
      payload,
      eventId: `signup_${verified.uid}_${Date.now()}`,
      allowProfileUpdate: true,
    });

    return jsonResponse(
      {
        uid: summary.uid,
        overallStatus: summary.overallStatus,
        makeWebhookStatus: summary.makeWebhookStatus,
        makeWebhookSkipped: summary.makeWebhookSkipped,
        makeWebhookError: summary.makeWebhookError,
      },
      summary.overallStatus === 'failed' ? 502 : 200
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleAutomationHealth(request: Request): Promise<Response> {
  try {
    const { verified, projectId, databaseId } = await authenticateRequest(request);
    await assertSchoolAdmin(verified, projectId, databaseId);

    const makeCfg = getMakeWebhookConfig();
    const missingRequirements: string[] = [];

    if (!makeCfg.webhookUrl) {
      missingRequirements.push(
        'MAKE_WEBHOOK_URL is not configured in server environment variables (.env locally or Vercel Project Settings → Environment Variables). Add your https://hook.<region>.make.com/... URL and redeploy.'
      );
    } else if (!makeCfg.urlValid) {
      missingRequirements.push(
        'MAKE_WEBHOOK_URL must be a valid HTTPS Make.com webhook URL (https://hook.<region>.make.com/...).'
      );
    }

    return jsonResponse({
      deployed: true,
      makeWebhookConfigured: makeCfg.configured,
      makeWebhookHost: makeCfg.host,
      makeWebhookAuthConfigured: Boolean(makeCfg.apiKey),
      firestoreDatabaseId: databaseId,
      missingRequirements,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleAutomationRecords(request: Request): Promise<Response> {
  try {
    const { verified, projectId, databaseId } = await authenticateRequest(request);
    const admin = await assertSchoolAdmin(verified, projectId, databaseId);
    const url = new URL(request.url);
    const requestedSchoolId = (url.searchParams.get('schoolId') || '').trim();

    if (admin.schoolId && requestedSchoolId && requestedSchoolId !== admin.schoolId) {
      return jsonResponse({ error: 'Cannot view automation records for another school.' }, 403);
    }

    const scopeSchoolId = admin.schoolId || requestedSchoolId || '';
    const records = listWebhookRecordsForSchool(scopeSchoolId);
    return jsonResponse({ records });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleAutomationRetry(request: Request): Promise<Response> {
  try {
    const { verified, projectId, databaseId } = await authenticateRequest(request);
    const admin = await assertSchoolAdmin(verified, projectId, databaseId);
    const body = await readJsonBody(request);

    const targetUid = typeof body.uid === 'string' ? body.uid.trim() : '';
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(targetUid)) {
      return jsonResponse({ error: 'A valid target Firebase User ID (uid) is required.' }, 400);
    }

    let payload = null;
    const existingRecord = getWebhookRecordByUid(targetUid);
    try {
      const userDoc = await fetchFirestoreDocWithUserToken(
        projectId,
        databaseId,
        `users/${targetUid}`,
        verified.idToken
      );
      if (userDoc) {
        const userSchoolId = typeof userDoc.schoolId === 'string' ? userDoc.schoolId : 'unassigned';
        if (!admin.schoolId || userSchoolId !== admin.schoolId) {
          return jsonResponse(
            { error: 'You do not have permission to retry signup automations for another school.' },
            403
          );
        }
        const resolvedSchoolName = await resolveSchoolName(
          projectId,
          databaseId,
          userSchoolId,
          verified.idToken
        );
        payload = normalizeSignupPayload(
          targetUid,
          userDoc,
          resolvedSchoolName,
          existingRecord
            ? {
                fullName: existingRecord.fullName,
                age: existingRecord.age ?? null,
                gender: existingRecord.gender || '',
                phone: existingRecord.phone || '',
                requestedRole: existingRecord.requestedRole || '',
                department: existingRecord.department || '',
                schoolName: existingRecord.schoolName || '',
                city: existingRecord.city || '',
                address: existingRecord.address || '',
                notes: existingRecord.notes || '',
              }
            : undefined,
          Boolean(existingRecord?.profileSubmitted)
        );
      }
    } catch {
      // Pending 'unassigned' users are readable only by self under firestore.rules; use snapshot if safely scoped
    }

    if (!payload && existingRecord) {
      if (!admin.schoolId || existingRecord.schoolId !== admin.schoolId) {
        return jsonResponse(
          { error: 'You do not have permission to retry signup automations for another school.' },
          403
        );
      }
      payload = {
        uid: existingRecord.uid,
        fullName: existingRecord.fullName,
        email: existingRecord.email,
        age: existingRecord.age ?? null,
        gender: existingRecord.gender || '',
        phone: existingRecord.phone || '',
        requestedRole: existingRecord.requestedRole || '',
        department: existingRecord.department || '',
        city: existingRecord.city || '',
        address: existingRecord.address || '',
        notes: existingRecord.notes || '',
        profileSubmitted: Boolean(existingRecord.profileSubmitted),
        emailVerified: Boolean(existingRecord.emailVerified),
        registrationMethod: existingRecord.registrationMethod,
        schoolId: existingRecord.schoolId,
        schoolName: existingRecord.schoolName,
        accountStatus: existingRecord.accountStatus,
        registrationDate: existingRecord.registrationDate,
        registrationTime: existingRecord.registrationTime,
        registrationDateIST: existingRecord.registrationDateIST,
        registrationTimeIST: existingRecord.registrationTimeIST,
        registrationUtcIso: existingRecord.registrationUtcIso,
      };
    }

    if (!payload) {
      return jsonResponse({ error: `Signup record for user ${targetUid} was not found.` }, 404);
    }

    const summary = await executeIdempotentWebhook({
      payload,
      eventId: `manual_retry_${Date.now()}`,
    });

    return jsonResponse(
      {
        uid: summary.uid,
        overallStatus: summary.overallStatus,
        makeWebhookStatus: summary.makeWebhookStatus,
        makeWebhookSkipped: summary.makeWebhookSkipped,
        makeWebhookError: summary.makeWebhookError,
      },
      summary.overallStatus === 'failed' ? 502 : 200
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleAiSuggestions(request: Request): Promise<Response> {
  try {
    const { verified, projectId, databaseId } = await authenticateRequest(request);
    let userRole = '';
    const profile = await fetchFirestoreDocWithUserToken(
      projectId,
      databaseId,
      `users/${verified.uid}`,
      verified.idToken
    );

    if (profile && profile.status === 'active' && typeof profile.role === 'string') {
      userRole = profile.role;
    } else if (!profile && verified.email && verified.email === getBootstrapAdminEmail()) {
      userRole = 'school_admin';
    }

    if (!['school_admin', 'principal', 'teacher', 'accounts_staff'].includes(userRole)) {
      return jsonResponse(
        { error: 'Only active school members can request AI suggestions.' },
        403
      );
    }

    const body = await readJsonBody(request);
    const snapshot = sanitizeMetricsSnapshot(body.metrics, userRole);
    const result = await generateDashboardAiSuggestions(snapshot);
    return jsonResponse(result);
  } catch (err) {
    return errorResponse(err);
  }
}

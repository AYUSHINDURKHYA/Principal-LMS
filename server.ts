import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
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
} from './server/makeWebhookCore.ts';
import {
  generateDashboardAiSuggestions,
  sanitizeMetricsSnapshot,
} from './server/aiSuggestionsCore.ts';
import {
  generateSchoolChatReply,
  sanitizeChatPayload,
} from './server/aiChatCore.ts';

const PORT = Number(process.env.PORT || 3000);
const { projectId, databaseId } = loadFirebaseConfig();

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

async function authenticateRequest(
  req: Request,
  options?: { requireEmailVerified?: boolean }
): Promise<VerifiedFirebaseToken> {
  const requireEmailVerified = options?.requireEmailVerified !== false;
  const token = extractBearerToken(req);
  if (!token) {
    const err = new Error('Missing Authorization Bearer token.');
    (err as { status?: number }).status = 401;
    throw err;
  }
  try {
    const verified = await verifyFirebaseIdToken(token, projectId);
    if (requireEmailVerified && !verified.emailVerified) {
      const err = new Error('A verified email account is required.');
      (err as { status?: number }).status = 403;
      throw err;
    }
    return verified;
  } catch (err) {
    const authErr = new Error(err instanceof Error ? err.message : 'Invalid authentication token.');
    (authErr as { status?: number }).status = (err as { status?: number })?.status || 401;
    throw authErr;
  }
}

async function assertSchoolAdmin(
  verified: VerifiedFirebaseToken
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
    const err = new Error('Only active School Administrators can access signup automation controls.');
    (err as { status?: number }).status = 403;
    throw err;
  }

  if (verified.email && verified.email === getBootstrapAdminEmail()) {
    return { uid: verified.uid, schoolId: null };
  }

  const err = new Error('Only active School Administrators can access signup automation controls.');
  (err as { status?: number }).status = 403;
  throw err;
}

async function resolveSchoolName(schoolId: string, idToken: string): Promise<string> {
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

function sendError(res: Response, err: unknown) {
  const status = (err as { status?: number })?.status || 500;
  const message = err instanceof Error ? err.message : 'Internal server error.';
  res.status(status).json({ error: message });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // 0. Check whether the authenticated user has already submitted their first-signup details
  app.get('/api/signup-profile-status', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req, { requireEmailVerified: false });
      const record = getWebhookRecordByUid(verified.uid);
      res.json({
        profileSubmitted: Boolean(record?.profileSubmitted),
        webhookStatus: record?.makeWebhook?.status || null,
        submittedAt: record?.makeWebhook?.completedAt || null,
        fullName: record?.fullName || null,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 1. Trigger Make.com webhook once for the authenticated newly signed-up user
  //    Supports both Google Sign-In and Email/Password signup (even before email verification link is clicked).
  app.post('/api/signup-webhook', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req, { requireEmailVerified: false });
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

      // When an email/password user just signed up, firestore.rules blocks Firestore writes until email verification.
      // Build the trusted base record strictly from their cryptographically verified Firebase ID token.
      const effectiveUserDoc: Record<string, unknown> = userDoc
        ? { ...userDoc, emailVerified: verified.emailVerified }
        : {
            uid: verified.uid,
            email: verified.email,
            displayName: verified.name || verified.email.split('@')[0] || 'New User',
            schoolId: 'unassigned',
            role: 'pending',
            status: verified.emailVerified ? 'pending_approval' : 'Pending Email Verification & Admin Approval',
            registrationMethod,
            emailVerified: verified.emailVerified,
          };

      const rawProfile = req.body?.profileDetails;
      const hasProfileDetails = Boolean(rawProfile && typeof rawProfile === 'object');
      const profileDetails = hasProfileDetails ? sanitizeProfileDetails(rawProfile) : undefined;

      if (hasProfileDetails && req.body?.requireCompleteProfile === true) {
        if (!profileDetails?.fullName) {
          res.status(400).json({ error: 'Full name is required.' });
          return;
        }
        if (profileDetails.age === null || profileDetails.age === undefined) {
          res.status(400).json({ error: 'Age is required.' });
          return;
        }
        if (!profileDetails.gender) {
          res.status(400).json({ error: 'Please select your gender.' });
          return;
        }
        if (!profileDetails.phone) {
          res.status(400).json({ error: 'Phone number is required.' });
          return;
        }
      }

      const schoolId =
        typeof effectiveUserDoc.schoolId === 'string' ? effectiveUserDoc.schoolId : 'unassigned';
      const resolvedSchoolName =
        verified.emailVerified && userDoc ? await resolveSchoolName(schoolId, verified.idToken) : '';
      const payload = normalizeSignupPayload(
        verified.uid,
        effectiveUserDoc,
        resolvedSchoolName,
        profileDetails,
        Boolean(hasProfileDetails && req.body?.profileSubmitted !== false)
      );

      const summary = await executeIdempotentWebhook({
        payload,
        eventId: `signup_${verified.uid}_${Date.now()}`,
        allowProfileUpdate: true,
      });

      res.status(summary.overallStatus === 'failed' ? 502 : 200).json({
        uid: summary.uid,
        overallStatus: summary.overallStatus,
        makeWebhookStatus: summary.makeWebhookStatus,
        makeWebhookSkipped: summary.makeWebhookSkipped,
        makeWebhookError: summary.makeWebhookError,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 2. Administrator health check (never returns webhook URL path token or API key)
  app.get('/api/automation-health', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req);
      await assertSchoolAdmin(verified);

      const makeCfg = getMakeWebhookConfig();
      const missingRequirements: string[] = [];

      if (!makeCfg.webhookUrl) {
        missingRequirements.push(
          'MAKE_WEBHOOK_URL is not configured in server environment (.env). Add your https://hook.<region>.make.com/... URL and restart the server.'
        );
      } else if (!makeCfg.urlValid) {
        missingRequirements.push(
          'MAKE_WEBHOOK_URL must be a valid HTTPS Make.com webhook URL (https://hook.<region>.make.com/...).'
        );
      }

      res.json({
        deployed: true,
        makeWebhookConfigured: makeCfg.configured,
        makeWebhookHost: makeCfg.host,
        makeWebhookAuthConfigured: Boolean(makeCfg.apiKey),
        firestoreDatabaseId: databaseId,
        missingRequirements,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 3. Administrator execution log records scoped to their schoolId + unassigned signups
  app.get('/api/automation-records', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req);
      const admin = await assertSchoolAdmin(verified);
      const requestedSchoolId =
        typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';

      if (admin.schoolId && requestedSchoolId && requestedSchoolId !== admin.schoolId) {
        res.status(403).json({ error: 'Cannot view automation records for another school.' });
        return;
      }

      const scopeSchoolId = admin.schoolId || requestedSchoolId || '';
      const records = listWebhookRecordsForSchool(scopeSchoolId);
      res.json({ records });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 4. Administrator safe retry for a failed/pending Make.com webhook
  app.post('/api/automation-retry', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req);
      const admin = await assertSchoolAdmin(verified);

      const targetUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
      if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'A valid target Firebase User ID (uid) is required.' });
        return;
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
            res.status(403).json({
              error: 'You do not have permission to retry signup automations for another school.',
            });
            return;
          }
          const resolvedSchoolName = await resolveSchoolName(userSchoolId, verified.idToken);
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
        // Pending 'unassigned' users are readable only by self under firestore.rules; use persisted snapshot if scoped safely
      }

      if (!payload && existingRecord) {
        if (!admin.schoolId || existingRecord.schoolId !== admin.schoolId) {
          res.status(403).json({
            error: 'You do not have permission to retry signup automations for another school.',
          });
          return;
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
        res.status(404).json({ error: `Signup record for user ${targetUid} was not found.` });
        return;
      }

      const summary = await executeIdempotentWebhook({
        payload,
        eventId: `manual_retry_${Date.now()}`,
      });

      res.status(summary.overallStatus === 'failed' ? 502 : 200).json({
        uid: summary.uid,
        overallStatus: summary.overallStatus,
        makeWebhookStatus: summary.makeWebhookStatus,
        makeWebhookSkipped: summary.makeWebhookSkipped,
        makeWebhookError: summary.makeWebhookError,
      });
    } catch (err) {
      sendError(res, err);
    }
  });

  // 5. Server-side Gemini AI operational suggestions (aggregated metrics only, zero student PII)
  app.post('/api/ai-suggestions', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req);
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
        res.status(403).json({ error: 'Only active school members can request AI suggestions.' });
        return;
      }

      const snapshot = sanitizeMetricsSnapshot(req.body?.metrics, userRole);
      const result = await generateDashboardAiSuggestions(snapshot);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  // 6. Server-side multi-turn Gemini school assistant chat (stateless step replay, zero student PII)
  app.post('/api/ai-chat', async (req: Request, res: Response) => {
    try {
      const verified = await authenticateRequest(req);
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
        res.status(403).json({ error: 'Only active school members can use the AI assistant.' });
        return;
      }

      const payload = sanitizeChatPayload(req.body, userRole);
      const result = await generateSchoolChatReply(payload);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  // Mount static dist/ in production (or when Vite is unavailable), otherwise Vite middleware in dev
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');

  const serveDist = () => {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  };

  if (isProd && fs.existsSync(distIndex)) {
    serveDist();
  } else {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR !== 'true',
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      if (fs.existsSync(distIndex)) {
        serveDist();
      } else {
        throw err;
      }
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    const makeCfg = getMakeWebhookConfig();
    console.log(
      `Principal LMS server listening on http://0.0.0.0:${PORT} (Make.com webhook: ${
        makeCfg.configured ? `configured (${makeCfg.host})` : 'not configured'
      })`
    );
  });
}

createServer().catch((err) => {
  console.error('Failed to start Principal LMS server:', err);
  process.exit(1);
});

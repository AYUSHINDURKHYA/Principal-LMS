import crypto from 'crypto';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { fetchFirestoreDocument } from './firestoreRest';
import { getBearerToken, HttpStatusError, type VercelLikeRequest } from './http';

export const DEFAULT_FIREBASE_PROJECT_ID = 'civic-scope-wg33w';
export const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-47050fff-f502-4a08-8482-4c98e9e3d5c2';
export const DEFAULT_GOOGLE_SHEET_ID = '1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc';
export const DEFAULT_GOOGLE_SHEET_TAB_NAME = 'Signups';
export const DEFAULT_DISPLAY_TIMEZONE = 'Asia/Kolkata';

export function getFirebaseProjectId(): string {
  return (
    (process.env.FIREBASE_PROJECT_ID || '').trim() ||
    (process.env.VITE_FIREBASE_PROJECT_ID || '').trim() ||
    DEFAULT_FIREBASE_PROJECT_ID
  );
}

export function getFirestoreDatabaseId(): string {
  return (
    (process.env.FIRESTORE_DATABASE_ID || '').trim() ||
    (process.env.VITE_FIREBASE_DATABASE_ID || '').trim() ||
    DEFAULT_FIRESTORE_DATABASE_ID
  );
}

export function getBootstrapAdminEmail(): string {
  return (
    (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim() ||
    (process.env.VITE_BOOTSTRAP_ADMIN_EMAIL || '').trim() ||
    'ayush.indurkhya@gmail.com'
  ).toLowerCase();
}

export function getDisplayTimezone(): string {
  return (process.env.DISPLAY_TIMEZONE || '').trim() || DEFAULT_DISPLAY_TIMEZONE;
}

export function getGoogleSheetConfig() {
  const sheetId = (process.env.GOOGLE_SHEET_ID || '').trim() || DEFAULT_GOOGLE_SHEET_ID;
  const tabName =
    (process.env.GOOGLE_SHEET_TAB_NAME || '').trim() || DEFAULT_GOOGLE_SHEET_TAB_NAME;
  return { sheetId, tabName };
}

export interface AppsScriptConfig {
  webAppUrl: string;
  webhookSecret: string;
  urlValid: boolean;
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.startsWith('/macros/s/') &&
      parsed.pathname.endsWith('/exec')
    );
  } catch {
    return false;
  }
}

export function getAppsScriptConfig(): AppsScriptConfig {
  const webAppUrl = (process.env.GOOGLE_APPS_SCRIPT_WEB_APP_URL || '').trim();
  const webhookSecret = (process.env.SHEETS_WEBHOOK_SECRET || '').trim();
  return {
    webAppUrl,
    webhookSecret,
    urlValid: isValidAppsScriptUrl(webAppUrl),
  };
}

export function hasAppsScriptCredentials(): boolean {
  const cfg = getAppsScriptConfig();
  return cfg.urlValid && cfg.webhookSecret.length > 0;
}

export function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  const appBaseUrl = (process.env.APP_BASE_URL || '').trim();
  return { apiKey, fromEmail, appBaseUrl };
}

export function getResendWebhookSecret(): string {
  return (process.env.RESEND_WEBHOOK_SECRET || '').trim();
}

export function getCronSecret(): string {
  return (process.env.CRON_SECRET || '').trim();
}

/**
 * Initializes Firebase Admin strictly with projectId for ID token verification.
 * Verifying Firebase ID tokens requires NO service-account key and NO IAM permissions.
 */
export function getAdminApp(): App {
  if (getApps().length > 0) return getApp();
  return initializeApp({ projectId: getFirebaseProjectId() });
}

export interface VerifiedCaller {
  decoded: DecodedIdToken;
  token: string;
}

export async function verifyFirebaseBearerToken(
  req: VercelLikeRequest
): Promise<VerifiedCaller> {
  const token = getBearerToken(req);
  if (!token) {
    throw new HttpStatusError(401, 'Missing Authorization Bearer Firebase ID token.', 'unauthenticated');
  }

  try {
    const app = getAdminApp();
    const decoded = await getAuth(app).verifyIdToken(token);
    if (!decoded.uid) {
      throw new HttpStatusError(401, 'Invalid Firebase ID token.', 'unauthenticated');
    }
    if (decoded.email_verified !== true) {
      throw new HttpStatusError(403, 'A verified Google account is required.', 'permission-denied');
    }
    return { decoded, token };
  } catch (err) {
    if (err instanceof HttpStatusError) throw err;
    throw new HttpStatusError(
      401,
      'Firebase ID token could not be verified. Please sign out and sign in again.',
      'unauthenticated'
    );
  }
}

/**
 * Authorizes an active School Administrator strictly using the caller's own verified Firebase
 * ID token against the Firestore REST API (zero service-account keys, obeys firestore.rules).
 */
export async function assertSchoolAdminCaller(
  req: VercelLikeRequest
): Promise<{ uid: string; email: string; schoolId: string | null; token: string }> {
  const { decoded, token } = await verifyFirebaseBearerToken(req);
  const callerEmail = (decoded.email || '').toLowerCase();

  const profile = await fetchFirestoreDocument('users', decoded.uid, token);
  if (profile) {
    const role = typeof profile.role === 'string' ? profile.role : '';
    const status = typeof profile.status === 'string' ? profile.status : '';
    const schoolId = typeof profile.schoolId === 'string' ? profile.schoolId : null;
    if (status === 'active' && role === 'school_admin') {
      return { uid: decoded.uid, email: callerEmail, schoolId, token };
    }
    // Never let bootstrap email bypass an existing disabled or downgraded profile
    throw new HttpStatusError(
      403,
      'Only active School Administrators can view or manage signup automations.',
      'permission-denied'
    );
  }

  // First-time bootstrap only (when users/{uid} does not yet exist)
  if (callerEmail && callerEmail === getBootstrapAdminEmail()) {
    return { uid: decoded.uid, email: callerEmail, schoolId: null, token };
  }

  throw new HttpStatusError(
    403,
    'Only active School Administrators can view or manage signup automations.',
    'permission-denied'
  );
}

/**
 * Constant-time check for scheduled recovery calls using Authorization: Bearer <CRON_SECRET>.
 * Fails closed whenever CRON_SECRET is not configured.
 */
export function isValidCronRequest(req: VercelLikeRequest): boolean {
  const expected = getCronSecret();
  const provided = getBearerToken(req);
  if (!expected || !provided) return false;

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export interface NormalizedSignupPayload {
  uid: string;
  fullName: string;
  email: string;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationUtcIso: string;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const UID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;

export function formatAccountStatusLabel(rawStatus: string, rawRole?: string): string {
  switch (rawStatus) {
    case 'active':
      if (rawRole === 'school_admin') return 'Active (School Administrator)';
      if (rawRole === 'principal') return 'Active (Principal)';
      if (rawRole === 'teacher') return 'Active (Teacher)';
      if (rawRole === 'accounts_staff') return 'Active (Accounts Staff)';
      return 'Active';
    case 'pending_approval':
      return 'Pending Administrator Approval';
    case 'disabled':
      return 'Disabled';
    default:
      return rawStatus || 'Pending Administrator Approval';
  }
}

export function formatRegistrationDateTime(dateInput: Date): {
  registrationDate: string;
  registrationTime: string;
  registrationUtcIso: string;
} {
  const safeTz = getDisplayTimezone();
  // YYYY-MM-DD in Asia/Kolkata for clean spreadsheet sorting
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  // 12-hour clock with seconds in Asia/Kolkata
  const timeFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const tzSuffix = safeTz === 'Asia/Kolkata' ? 'IST' : safeTz;
  return {
    registrationDate: dateFmt.format(dateInput),
    registrationTime: `${timeFmt.format(dateInput).toUpperCase()} ${tzSuffix}`,
    registrationUtcIso: dateInput.toISOString(),
  };
}

function parseCreatedDate(rawCreatedAt: unknown): Date {
  if (rawCreatedAt instanceof Date && !Number.isNaN(rawCreatedAt.getTime())) {
    return rawCreatedAt;
  }
  if (typeof rawCreatedAt === 'string' && rawCreatedAt.trim()) {
    const parsed = new Date(rawCreatedAt);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const maybeTs = rawCreatedAt as { toDate?: () => Date } | undefined;
  if (maybeTs && typeof maybeTs.toDate === 'function') {
    const parsed = maybeTs.toDate();
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function validateAndNormalizeUserSignup(
  uid: string,
  userData: Record<string, unknown>,
  resolvedSchoolName?: string
): NormalizedSignupPayload {
  const safeUid = (uid || '').trim();
  if (!UID_REGEX.test(safeUid)) {
    throw new Error(`Invalid Firebase UID format: "${safeUid.slice(0, 32)}"`);
  }

  const email = typeof userData.email === 'string' ? userData.email.trim().toLowerCase() : '';
  if (!email || email.length > 128 || !EMAIL_REGEX.test(email)) {
    throw new Error(`Invalid or missing registration email address for user ${safeUid}`);
  }

  const rawName = typeof userData.displayName === 'string' ? userData.displayName.trim() : '';
  const fullName = (rawName || email.split('@')[0] || 'New User').slice(0, 120);

  const registrationMethod =
    typeof userData.registrationMethod === 'string' && userData.registrationMethod.trim()
      ? userData.registrationMethod.trim().slice(0, 64)
      : 'Google Sign-In';

  const schoolId =
    typeof userData.schoolId === 'string' && userData.schoolId.trim()
      ? userData.schoolId.trim().slice(0, 128)
      : 'unassigned';

  const rawSchoolName =
    (resolvedSchoolName && resolvedSchoolName.trim()) ||
    (typeof userData.schoolName === 'string' ? userData.schoolName.trim() : '');
  const schoolName = rawSchoolName ? rawSchoolName.slice(0, 160) : 'Not Assigned Yet';

  const rawStatus =
    typeof userData.status === 'string' ? userData.status.trim() : 'pending_approval';
  const rawRole = typeof userData.role === 'string' ? userData.role.trim() : undefined;
  const accountStatus = formatAccountStatusLabel(rawStatus, rawRole);

  const createdDate = parseCreatedDate(userData.createdAt);
  const { registrationDate, registrationTime, registrationUtcIso } =
    formatRegistrationDateTime(createdDate);

  return {
    uid: safeUid,
    fullName,
    email,
    registrationMethod,
    schoolId,
    schoolName,
    accountStatus,
    registrationDate,
    registrationTime,
    registrationUtcIso,
  };
}

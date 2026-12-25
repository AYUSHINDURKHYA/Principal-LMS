import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-47050fff-f502-4a08-8482-4c98e9e3d5c2';
export const FIRESTORE_DATABASE_ID =
  (process.env.FIRESTORE_DATABASE_ID || '').trim() || DEFAULT_FIRESTORE_DATABASE_ID;

export const FUNCTIONS_REGION = (process.env.FUNCTIONS_REGION || '').trim() || 'us-central1';

export const BOOTSTRAP_ADMIN_EMAIL = (
  (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim() || 'ayush.indurkhya@gmail.com'
).toLowerCase();

export function getAdminApp() {
  return getApps().length > 0 ? getApp() : initializeApp();
}

export function getAdminDb(): Firestore {
  const app = getAdminApp();
  if (!FIRESTORE_DATABASE_ID || FIRESTORE_DATABASE_ID === '(default)') {
    return getFirestore(app);
  }
  return getFirestore(app, FIRESTORE_DATABASE_ID);
}

export function isValidMakeWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl || /\s/.test(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      /^hook(\.[a-z0-9-]+)?\.make\.com$/i.test(parsed.hostname) &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

export function getMakeWebhookConfig() {
  const webhookUrl = (process.env.MAKE_WEBHOOK_URL || '').trim();
  const apiKey = (process.env.MAKE_WEBHOOK_API_KEY || '').trim();
  const urlValid = isValidMakeWebhookUrl(webhookUrl);
  let host: string | undefined;
  if (urlValid) {
    try {
      host = new URL(webhookUrl).hostname;
    } catch {
      host = undefined;
    }
  }
  return {
    webhookUrl,
    apiKey,
    urlValid,
    host,
    configured: Boolean(webhookUrl && urlValid),
  };
}

export const DISPLAY_TIMEZONE = (process.env.DISPLAY_TIMEZONE || '').trim() || 'Asia/Kolkata';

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
  registrationDateIST: string;
  registrationTimeIST: string;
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
  registrationDateIST: string;
  registrationTimeIST: string;
  registrationUtcIso: string;
} {
  // Preserve ISO UTC for unambiguous auditability, plus formatted Asia/Kolkata (IST) fields
  const iso = dateInput.toISOString();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: DISPLAY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const tzSuffix = DISPLAY_TIMEZONE === 'Asia/Kolkata' ? 'IST' : DISPLAY_TIMEZONE;
  return {
    registrationDate: iso.slice(0, 10),
    registrationTime: `${iso.slice(11, 19)} UTC`,
    registrationDateIST: dateFmt.format(dateInput),
    registrationTimeIST: `${timeFmt.format(dateInput).toUpperCase()} ${tzSuffix}`,
    registrationUtcIso: iso,
  };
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

  const rawStatus = typeof userData.status === 'string' ? userData.status.trim() : 'pending_approval';
  const rawRole = typeof userData.role === 'string' ? userData.role.trim() : undefined;
  const accountStatus = formatAccountStatusLabel(rawStatus, rawRole);

  let createdDate = new Date();
  const rawCreatedAt = userData.createdAt as { toDate?: () => Date } | undefined;
  if (rawCreatedAt && typeof rawCreatedAt.toDate === 'function') {
    const parsed = rawCreatedAt.toDate();
    if (!Number.isNaN(parsed.getTime())) {
      createdDate = parsed;
    }
  }

  const {
    registrationDate,
    registrationTime,
    registrationDateIST,
    registrationTimeIST,
    registrationUtcIso,
  } = formatRegistrationDateTime(createdDate);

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
    registrationDateIST,
    registrationTimeIST,
    registrationUtcIso,
  };
}

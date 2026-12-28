import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  signInProvider?: string;
  idToken: string;
}

export interface SignupProfileDetails {
  fullName?: string;
  age?: number | null;
  gender?: string;
  phone?: string;
  requestedRole?: string;
  department?: string;
  schoolName?: string;
  city?: string;
  address?: string;
  notes?: string;
}

export interface NormalizedSignupPayload {
  uid: string;
  fullName: string;
  email: string;
  age: number | null;
  gender: string;
  phone: string;
  requestedRole: string;
  department: string;
  city: string;
  address: string;
  notes: string;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationDateIST: string;
  registrationTimeIST: string;
  registrationUtcIso: string;
  profileSubmitted: boolean;
  emailVerified: boolean;
}

export type WebhookTaskStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface StoredWebhookStep {
  status: WebhookTaskStatus;
  attempts: number;
  completedAt: string | null;
  lastAttemptAt: string | null;
  errorMessage: string | null;
  externalId: string | null;
  details: string | null;
}

export interface StoredWebhookRecord {
  uid: string;
  email: string;
  fullName: string;
  age?: number | null;
  gender?: string;
  phone?: string;
  requestedRole?: string;
  department?: string;
  city?: string;
  address?: string;
  notes?: string;
  profileSubmitted?: boolean;
  emailVerified?: boolean;
  registrationMethod: string;
  schoolId: string;
  schoolName: string;
  accountStatus: string;
  registrationDate: string;
  registrationTime: string;
  registrationDateIST: string;
  registrationTimeIST: string;
  registrationUtcIso: string;
  overallStatus: 'processing' | 'completed' | 'failed';
  makeWebhook: StoredWebhookStep;
  lastEventId: string;
  lastExecutionAt: string;
  createdAt: string;
  updatedAt: string;
}

const SECURE_TOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const UID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const STALE_LOCK_MS = 120_000;

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
const inFlightUids = new Set<string>();

export function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  const envProjectId = (process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '').trim();
  const envDbId = (process.env.VITE_FIREBASE_DATABASE_ID || process.env.FIRESTORE_DATABASE_ID || '').trim();

  if (envProjectId) {
    return { projectId: envProjectId, databaseId: envDbId || '(default)' };
  }

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: (parsed.projectId || '').trim(),
      databaseId: (parsed.firestoreDatabaseId || '').trim() || '(default)',
    };
  } catch {
    return { projectId: '', databaseId: '(default)' };
  }
}

export function getBootstrapAdminEmail(): string {
  return (
    (process.env.BOOTSTRAP_ADMIN_EMAIL || process.env.VITE_BOOTSTRAP_ADMIN_EMAIL || '').trim() ||
    'ayush.indurkhya@gmail.com'
  ).toLowerCase();
}

export function getDisplayTimezone(): string {
  return (process.env.DISPLAY_TIMEZONE || '').trim() || 'Asia/Kolkata';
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

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const resp = await fetch(SECURE_TOKEN_CERTS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public signing certificates (HTTP ${resp.status}).`);
  }

  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;
  const certs = (await resp.json()) as Record<string, string>;

  cachedCerts = { certs, expiresAt: Date.now() + maxAgeMs };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const buf = Buffer.from(segment, 'base64url');
  return JSON.parse(buf.toString('utf8')) as T;
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) using Google's public x509 certs.
 * Requires zero IAM permissions and works on Firebase Spark (free) plans.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing Firebase ID token.');
  }
  if (!expectedProjectId) {
    throw new Error('Firebase projectId is not configured on the server.');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase ID token algorithm or key ID.');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown Firebase ID token signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = decodeBase64UrlJson<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    firebase?: { sign_in_provider?: string };
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;

  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid Firebase ID token issuer.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Invalid Firebase ID token audience.');
  }
  if (!payload.sub || !UID_REGEX.test(payload.sub)) {
    throw new Error('Invalid Firebase ID token subject (UID).');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued-at time is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    signInProvider: payload.firebase?.sign_in_provider,
    idToken,
  };
}

function decodeFirestoreValue(value: Record<string, unknown> | undefined): unknown {
  if (!value) return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if ('arrayValue' in value) {
    const arr = (value.arrayValue as { values?: Record<string, unknown>[] })?.values || [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in value) {
    const fields = (value.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = decodeFirestoreValue(v);
    }
    return obj;
  }
  return undefined;
}

/**
 * Fetches a Firestore document using the caller's own verified Firebase ID token,
 * so Firestore security rules remain strictly enforced.
 */
export async function fetchFirestoreDocWithUserToken(
  projectId: string,
  databaseId: string,
  docPath: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  const safePath = docPath.replace(/^\/+/, '');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/${safePath}`;

  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (resp.status === 404) return null;
  if (resp.status === 403) {
    const err = new Error('Firestore permission denied for requested document.');
    (err as { status?: number }).status = 403;
    throw err;
  }
  if (!resp.ok) {
    throw new Error(`Firestore REST API returned HTTP ${resp.status}.`);
  }

  const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(json.fields || {})) {
    result[k] = decodeFirestoreValue(v);
  }
  return result;
}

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

export function formatRegistrationDateTime(dateInput: Date) {
  const tz = getDisplayTimezone();
  const iso = dateInput.toISOString();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const tzSuffix = tz === 'Asia/Kolkata' ? 'IST' : tz;
  return {
    registrationDate: iso.slice(0, 10),
    registrationTime: `${iso.slice(11, 19)} UTC`,
    registrationDateIST: dateFmt.format(dateInput),
    registrationTimeIST: `${timeFmt.format(dateInput).toUpperCase()} ${tzSuffix}`,
    registrationUtcIso: iso,
  };
}

const ALLOWED_GENDERS = new Set(['Male', 'Female', 'Other', 'Prefer not to say']);
const ALLOWED_ROLES = new Set([
  'Principal',
  'Teacher',
  'School Administrator',
  'Accounts Staff',
  'Student',
  'Parent / Guardian',
  'Other',
]);

function cleanOptionalText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeProfileDetails(raw: unknown): SignupProfileDetails {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;

  let age: number | null = null;
  if (input.age !== undefined && input.age !== null && input.age !== '') {
    const num = Number(input.age);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 5 || num > 120) {
      const err = new Error('Please enter a valid age between 5 and 120.');
      (err as { status?: number }).status = 400;
      throw err;
    }
    age = num;
  }

  const rawGender = cleanOptionalText(input.gender, 32);
  const gender = rawGender && ALLOWED_GENDERS.has(rawGender) ? rawGender : '';

  const rawRole = cleanOptionalText(input.requestedRole, 48);
  const requestedRole = rawRole && ALLOWED_ROLES.has(rawRole) ? rawRole : rawRole;

  const phone = cleanOptionalText(input.phone, 32);
  if (phone && !/^[0-9+\-()\s]{6,32}$/.test(phone)) {
    const err = new Error('Please enter a valid phone number.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  return {
    fullName: cleanOptionalText(input.fullName, 120) || undefined,
    age,
    gender,
    phone,
    requestedRole,
    department: cleanOptionalText(input.department, 80),
    schoolName: cleanOptionalText(input.schoolName, 160),
    city: cleanOptionalText(input.city, 80),
    address: cleanOptionalText(input.address, 240),
    notes: cleanOptionalText(input.notes, 500),
  };
}

export function normalizeSignupPayload(
  uid: string,
  userData: Record<string, unknown>,
  resolvedSchoolName?: string,
  extraDetails?: SignupProfileDetails,
  profileSubmitted = false
): NormalizedSignupPayload {
  const safeUid = (uid || '').trim();
  if (!UID_REGEX.test(safeUid)) {
    throw new Error('Invalid Firebase UID format.');
  }

  const email = typeof userData.email === 'string' ? userData.email.trim().toLowerCase() : '';
  if (!email || email.length > 128 || !EMAIL_REGEX.test(email)) {
    throw new Error(`Invalid or missing registration email address for user ${safeUid}.`);
  }

  const rawName =
    (extraDetails?.fullName && extraDetails.fullName.trim()) ||
    (typeof userData.displayName === 'string' ? userData.displayName.trim() : '');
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
    (extraDetails?.schoolName && extraDetails.schoolName.trim()) ||
    (resolvedSchoolName && resolvedSchoolName.trim()) ||
    (typeof userData.schoolName === 'string' ? userData.schoolName.trim() : '');
  const schoolName = rawSchoolName ? rawSchoolName.slice(0, 160) : 'Not Assigned Yet';

  const rawStatus =
    typeof userData.status === 'string' ? userData.status.trim() : 'pending_approval';
  const rawRole = typeof userData.role === 'string' ? userData.role.trim() : undefined;
  const accountStatus = formatAccountStatusLabel(rawStatus, rawRole);

  let createdDate = new Date();
  if (typeof userData.createdAt === 'string') {
    const parsed = new Date(userData.createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      createdDate = parsed;
    }
  }

  return {
    uid: safeUid,
    fullName,
    email,
    age: extraDetails?.age ?? null,
    gender: extraDetails?.gender || '',
    phone: extraDetails?.phone || '',
    requestedRole: extraDetails?.requestedRole || '',
    department: extraDetails?.department || '',
    city: extraDetails?.city || '',
    address: extraDetails?.address || '',
    notes: extraDetails?.notes || '',
    registrationMethod,
    schoolId,
    schoolName,
    accountStatus,
    profileSubmitted,
    emailVerified: userData.emailVerified === true,
    ...formatRegistrationDateTime(createdDate),
  };
}

export function buildMakeWebhookPayload(payload: NormalizedSignupPayload, eventId: string) {
  return {
    event: 'user.signup',
    source: 'principal-lms-firebase',
    eventId,
    idempotencyKey: payload.profileSubmitted ? `signup-profile-${payload.uid}` : `signup-${payload.uid}`,
    uid: payload.uid,
    fullName: payload.fullName,
    name: payload.fullName,
    email: payload.email,
    emailVerified: payload.emailVerified,
    age: payload.age,
    gender: payload.gender,
    phone: payload.phone,
    requestedRole: payload.requestedRole,
    department: payload.department,
    schoolId: payload.schoolId,
    schoolName: payload.schoolName,
    city: payload.city,
    address: payload.address,
    notes: payload.notes,
    registrationMethod: payload.registrationMethod,
    accountStatus: payload.accountStatus,
    profileSubmitted: payload.profileSubmitted,
    registrationDate: payload.registrationDate,
    registrationTime: payload.registrationTime,
    registrationDateIST: payload.registrationDateIST,
    registrationTimeIST: payload.registrationTimeIST,
    registrationUtcIso: payload.registrationUtcIso,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTransientMakeError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number') {
    if (status === 429 || (status >= 500 && status <= 599)) return true;
    if (status >= 400 && status < 500) return false;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up')
  );
}

export async function sendSignupToMakeWebhook(
  payload: NormalizedSignupPayload,
  eventId: string
): Promise<{ externalId: string; details: string }> {
  const { webhookUrl, apiKey, urlValid, host } = getMakeWebhookConfig();

  if (!webhookUrl) {
    throw new Error(
      'MAKE_WEBHOOK_URL is not configured on the server. Add MAKE_WEBHOOK_URL to .env and restart the server.'
    );
  }
  if (!urlValid || !host) {
    throw new Error(
      'MAKE_WEBHOOK_URL must be a valid HTTPS Make.com webhook URL (https://hook.<region>.make.com/...).'
    );
  }

  const body = JSON.stringify(buildMakeWebhookPayload(payload, eventId));
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain',
    'User-Agent': 'Principal-LMS-Server/1.0',
  };
  if (apiKey) {
    headers['x-make-apikey'] = apiKey;
  }

  const maxAttempts = 3;
  const baseDelayMs = 500;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });

      if (!resp.ok) {
        const err = new Error(`Make.com webhook (${host}) returned HTTP ${resp.status}.`);
        (err as { status?: number }).status = resp.status;
        throw err;
      }

      const rawText = (await resp.text().catch(() => '')).trim().slice(0, 80);
      const ackLabel = rawText ? ` — response: "${rawText}"` : '';
      return {
        externalId: `make:${payload.uid}:${Date.now()}`,
        details: `Sent to Make.com webhook (${host}, HTTP ${resp.status})${ackLabel}.`,
      };
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientMakeError(err)) {
        break;
      }
      const jitter = Math.floor(Math.random() * 200);
      await sleep(baseDelayMs * Math.pow(2, attempt - 1) + jitter);
    }
  }

  const safeMessage =
    lastError instanceof Error ? lastError.message : `Failed to reach Make.com webhook (${host}).`;
  throw new Error(safeMessage.split(webhookUrl).join(`https://${host}/[redacted]`));
}

function getStorePath(): string {
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join('/tmp', 'principal-lms', 'make-webhook-log.json');
  }
  return path.resolve(process.cwd(), '.data', 'make-webhook-log.json');
}

function readStore(): Record<string, StoredWebhookRecord> {
  try {
    const file = getStorePath();
    if (!fs.existsSync(file)) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredWebhookRecord>) : {};
  } catch {
    return {};
  }
}

function writeStore(store: Record<string, StoredWebhookRecord>): void {
  const file = getStorePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmpFile = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, file);
}

export function listWebhookRecordsForSchool(schoolId: string): StoredWebhookRecord[] {
  if (!schoolId || schoolId === 'unassigned') return [];
  const store = readStore();
  return Object.values(store)
    .filter((rec) => rec.schoolId === schoolId)
    .sort((a, b) => Date.parse(b.lastExecutionAt || b.createdAt) - Date.parse(a.lastExecutionAt || a.createdAt));
}

export function getWebhookRecordByUid(uid: string): StoredWebhookRecord | null {
  const store = readStore();
  return store[uid] || null;
}

export async function executeIdempotentWebhook(params: {
  payload: NormalizedSignupPayload;
  eventId: string;
  allowProfileUpdate?: boolean;
}): Promise<{
  uid: string;
  overallStatus: 'processing' | 'completed' | 'failed';
  makeWebhookStatus: WebhookTaskStatus;
  makeWebhookSkipped: boolean;
  makeWebhookError: string | null;
  record: StoredWebhookRecord;
}> {
  const { payload, eventId, allowProfileUpdate = false } = params;
  const nowIso = new Date().toISOString();

  const store = readStore();
  const existing = store[payload.uid];

  const isUpgradeToFullProfile =
    allowProfileUpdate && payload.profileSubmitted && !existing?.profileSubmitted;

  if (existing?.makeWebhook?.status === 'completed' && !isUpgradeToFullProfile) {
    return {
      uid: payload.uid,
      overallStatus: 'completed',
      makeWebhookStatus: 'completed',
      makeWebhookSkipped: true,
      makeWebhookError: null,
      record: existing,
    };
  }

  const lastAttemptMs = existing?.makeWebhook?.lastAttemptAt
    ? Date.parse(existing.makeWebhook.lastAttemptAt)
    : 0;
  const isStale = !lastAttemptMs || Date.now() - lastAttemptMs > STALE_LOCK_MS;

  if (
    inFlightUids.has(payload.uid) ||
    (existing?.makeWebhook?.status === 'processing' && !isStale)
  ) {
    return {
      uid: payload.uid,
      overallStatus: 'processing',
      makeWebhookStatus: 'processing',
      makeWebhookSkipped: true,
      makeWebhookError: null,
      record: existing || {
        ...payload,
        overallStatus: 'processing',
        makeWebhook: {
          status: 'processing',
          attempts: 1,
          completedAt: null,
          lastAttemptAt: nowIso,
          errorMessage: null,
          externalId: null,
          details: 'Sending signup event to Make.com webhook...',
        },
        lastEventId: eventId,
        lastExecutionAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  }

  inFlightUids.add(payload.uid);
  const attempts = (existing?.makeWebhook?.attempts || 0) + 1;
  const processingRecord: StoredWebhookRecord = {
    ...payload,
    overallStatus: 'processing',
    makeWebhook: {
      status: 'processing',
      attempts,
      completedAt: null,
      lastAttemptAt: nowIso,
      errorMessage: null,
      externalId: existing?.makeWebhook?.externalId || null,
      details: 'Sending signup event to Make.com webhook...',
    },
    lastEventId: eventId,
    lastExecutionAt: nowIso,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  store[payload.uid] = processingRecord;
  writeStore(store);

  try {
    const result = await sendSignupToMakeWebhook(payload, eventId);
    const doneIso = new Date().toISOString();
    const updatedStore = readStore();
    const completedRecord: StoredWebhookRecord = {
      ...processingRecord,
      overallStatus: 'completed',
      makeWebhook: {
        status: 'completed',
        attempts,
        completedAt: doneIso,
        lastAttemptAt: nowIso,
        errorMessage: null,
        externalId: result.externalId,
        details: result.details,
      },
      lastExecutionAt: doneIso,
      updatedAt: doneIso,
    };
    updatedStore[payload.uid] = completedRecord;
    writeStore(updatedStore);
    return {
      uid: payload.uid,
      overallStatus: 'completed',
      makeWebhookStatus: 'completed',
      makeWebhookSkipped: false,
      makeWebhookError: null,
      record: completedRecord,
    };
  } catch (err) {
    const failIso = new Date().toISOString();
    const errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 600);
    const updatedStore = readStore();
    const failedRecord: StoredWebhookRecord = {
      ...processingRecord,
      overallStatus: 'failed',
      makeWebhook: {
        status: 'failed',
        attempts,
        completedAt: null,
        lastAttemptAt: nowIso,
        errorMessage,
        externalId: existing?.makeWebhook?.externalId || null,
        details: null,
      },
      lastExecutionAt: failIso,
      updatedAt: failIso,
    };
    updatedStore[payload.uid] = failedRecord;
    writeStore(updatedStore);
    return {
      uid: payload.uid,
      overallStatus: 'failed',
      makeWebhookStatus: 'failed',
      makeWebhookSkipped: false,
      makeWebhookError: errorMessage,
      record: failedRecord,
    };
  } finally {
    inFlightUids.delete(payload.uid);
  }
}

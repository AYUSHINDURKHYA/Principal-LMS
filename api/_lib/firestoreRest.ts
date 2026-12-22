import { getFirebaseProjectId, getFirestoreDatabaseId } from './config';
import { HttpStatusError } from './http';

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  bytesValue?: string;
  referenceValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

const DOC_SEGMENT_REGEX = /^[a-zA-Z0-9_.\-@]{1,128}$/;

function decodeFirestoreValue(value: FirestoreValue): unknown {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) {
    const num = Number(value.integerValue);
    return Number.isSafeInteger(num) ? num : value.integerValue;
  }
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('stringValue' in value) return value.stringValue;
  if ('bytesValue' in value) return value.bytesValue;
  if ('referenceValue' in value) return value.referenceValue;
  if ('arrayValue' in value) {
    return (value.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ('mapValue' in value) {
    const out: Record<string, unknown> = {};
    const fields = value.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function buildDocumentUrl(collectionPath: string, docId: string): string {
  if (!DOC_SEGMENT_REGEX.test(docId)) {
    throw new HttpStatusError(400, 'Invalid Firestore document identifier.', 'invalid-argument');
  }
  const projectId = encodeURIComponent(getFirebaseProjectId());
  const dbId = encodeURIComponent(getFirestoreDatabaseId() || '(default)');
  const safeCollection = collectionPath
    .split('/')
    .map((seg) => {
      if (!DOC_SEGMENT_REGEX.test(seg)) {
        throw new HttpStatusError(400, 'Invalid Firestore collection path.', 'invalid-argument');
      }
      return encodeURIComponent(seg);
    })
    .join('/');
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${safeCollection}/${encodeURIComponent(docId)}`;
}

/**
 * Reads a single Firestore document via the REST API using the caller's own Firebase ID token.
 * Requires zero service-account keys or IAM roles, and strictly enforces firestore.rules.
 */
export async function fetchFirestoreDocument(
  collectionPath: string,
  docId: string,
  callerIdToken: string
): Promise<Record<string, unknown> | null> {
  if (!callerIdToken) {
    throw new HttpStatusError(401, 'Missing Firebase ID token for Firestore lookup.', 'unauthenticated');
  }

  const url = buildDocumentUrl(collectionPath, docId);
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${callerIdToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (resp.status === 404) {
    return null;
  }

  if (resp.status === 401) {
    throw new HttpStatusError(
      401,
      'Firebase ID token was rejected by Firestore. Please sign out and sign in again.',
      'unauthenticated'
    );
  }

  if (resp.status === 403) {
    throw new HttpStatusError(
      403,
      `Permission denied reading ${collectionPath}/${docId}.`,
      'permission-denied'
    );
  }

  if (!resp.ok) {
    throw new HttpStatusError(
      502,
      `Firestore REST lookup failed (HTTP ${resp.status}).`,
      'firestore-rest-error'
    );
  }

  const json = (await resp.json()) as FirestoreRestDocument;
  const fields = json.fields || {};
  const decoded: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    decoded[k] = decodeFirestoreValue(v);
  }
  if (!decoded.createdAt && json.createTime) {
    decoded.createdAt = json.createTime;
  }
  return decoded;
}

/**
 * Resolves a school display name using the caller's own ID token.
 * Returns empty string on unassigned schools or non-fatal lookup failures.
 */
export async function resolveSchoolNameWithToken(
  schoolId: string,
  callerIdToken: string
): Promise<string> {
  if (!schoolId || schoolId === 'unassigned') return '';
  try {
    const doc = await fetchFirestoreDocument('schools', schoolId, callerIdToken);
    if (doc && typeof doc.name === 'string') {
      return doc.name.trim();
    }
  } catch {
    // Non-fatal fallback: welcome email and sheet row still succeed with "Not Assigned Yet"
  }
  return '';
}

import { google } from 'googleapis';
import { getGoogleSheetConfig, type NormalizedSignupPayload } from './config';

export const SIGNUP_SHEET_HEADERS = [
  'Firebase User ID',
  'Full Name',
  'Email Address',
  'Registration Method',
  'School Name',
  'Registration Date',
  'Registration Time',
  'Account Status',
] as const;

export interface GoogleSheetsSyncResult {
  updatedRange: string;
  deduplicated: boolean;
  details: string;
}

/**
 * Neutralize spreadsheet formula injection characters (=, +, -, @, tab, CR) on untrusted strings.
 */
export function sanitizeSheetCell(value: string): string {
  const cleaned = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export function buildSignupSheetRow(payload: NormalizedSignupPayload): string[] {
  return [
    sanitizeSheetCell(payload.uid),
    sanitizeSheetCell(payload.fullName),
    sanitizeSheetCell(payload.email),
    sanitizeSheetCell(payload.registrationMethod),
    sanitizeSheetCell(payload.schoolName),
    sanitizeSheetCell(payload.registrationDate),
    sanitizeSheetCell(payload.registrationTime),
    sanitizeSheetCell(payload.accountStatus),
  ];
}

function escapeSheetTabName(tabName: string): string {
  const safe = tabName.replace(/'/g, "''");
  return `'${safe}'`;
}

export async function getRuntimeServiceAccountEmail(): Promise<string | undefined> {
  try {
    const auth = new google.auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const creds = await auth.getCredentials();
    if (creds.client_email) return creds.client_email;
  } catch {
    // Fallback to GCE metadata server when running on Cloud Run / Cloud Functions v2
  }
  try {
    const resp = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email',
      { headers: { 'Metadata-Flavor': 'Google' } }
    );
    if (resp.ok) {
      const email = (await resp.text()).trim();
      if (email) return email;
    }
  } catch {
    // Running outside GCP runtime
  }
  return undefined;
}

export async function syncSignupToGoogleSheets(
  payload: NormalizedSignupPayload
): Promise<GoogleSheetsSyncResult> {
  const { sheetId, tabName } = getGoogleSheetConfig();
  if (!sheetId) {
    throw new Error(
      'Missing GOOGLE_SHEET_ID configuration on Cloud Functions server. Set GOOGLE_SHEET_ID in functions/.env, share the spreadsheet with the Cloud Functions service account as Editor, and redeploy functions.'
    );
  }

  // Uses the Cloud Function's Google Cloud service account identity (ADC) — zero hardcoded keys.
  const auth = new google.auth.GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const quotedTab = escapeSheetTabName(tabName);

  try {
    // 1. Verify spreadsheet metadata & ensure target tab exists
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: sheetId,
      fields: 'sheets.properties.title',
    });

    const existingTabs = (meta.data.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t));

    if (!existingTabs.includes(tabName)) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: tabName,
                },
              },
            },
          ],
        },
      });
    }

    // 2. Ensure header row exists on Row 1
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${quotedTab}!A1:H1`,
    });
    const firstRow = headerRes.data.values?.[0] || [];
    const headersMatch =
      firstRow.length >= SIGNUP_SHEET_HEADERS.length &&
      SIGNUP_SHEET_HEADERS.every((header, idx) => String(firstRow[idx] || '').trim() === header);

    if (!headersMatch) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `${quotedTab}!A1:H1`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[...SIGNUP_SHEET_HEADERS]],
        },
      });
    }

    // 3. Sheet-level UID deduplication guard (protects against crash after append before Firestore status write)
    const uidColRes = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${quotedTab}!A2:A`,
    });
    const existingUids = (uidColRes.data.values || []).map((row) => String(row[0] || '').trim());
    const existingIndex = existingUids.indexOf(payload.uid);
    if (existingIndex !== -1) {
      const existingRowNum = existingIndex + 2;
      return {
        updatedRange: `${quotedTab}!A${existingRowNum}:H${existingRowNum}`,
        deduplicated: true,
        details: `Signup row already exists at row ${existingRowNum} (deduplicated by Firebase UID).`,
      };
    }

    // 4. Append the single signup row via Google Sheets API v4
    const appendRes = await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${quotedTab}!A:H`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: [buildSignupSheetRow(payload)],
      },
    });

    const updatedRange = appendRes.data.updates?.updatedRange;
    if (!updatedRange) {
      throw new Error('Google Sheets API returned an unexpected response without updatedRange.');
    }

    return {
      updatedRange,
      deduplicated: false,
      details: `Appended signup row to ${updatedRange}.`,
    };
  } catch (err: unknown) {
    const status = (err as { code?: number; response?: { status?: number } })?.response?.status ??
      (err as { code?: number })?.code;
    const rawMsg = err instanceof Error ? err.message : String(err);

    if (status === 403) {
      const saEmail = await getRuntimeServiceAccountEmail();
      const saHint = saEmail
        ? `Share Google Sheet (${sheetId}) with ${saEmail} as Editor and ensure Google Sheets API is enabled in Google Cloud Console.`
        : `Share Google Sheet (${sheetId}) with your Cloud Functions runtime service account as Editor and enable Google Sheets API.`;
      throw new Error(`Google Sheets permission denied (HTTP 403). ${saHint}`);
    }
    if (status === 404) {
      throw new Error(
        `Google Sheet not found (HTTP 404). Verify GOOGLE_SHEET_ID (${sheetId}) and confirm the sheet is shared with the service account.`
      );
    }
    throw new Error(`Google Sheets API error: ${rawMsg}`);
  }
}

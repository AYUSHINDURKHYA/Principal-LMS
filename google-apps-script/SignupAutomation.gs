/**
 * Principal's School Management System — Zero-Key Signup Automation Web App (Gmail / MailApp)
 *
 * Attach this script directly to Google Sheet:
 *   ID:  1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc
 *   Tab: Signups
 *
 * Setup (Project Settings -> Script Properties):
 *   SHEETS_WEBHOOK_SECRET = <long random secret matching Vercel env var>
 *   SHEET_TAB_NAME        = Signups       (optional, defaults to "Signups")
 *   DISPLAY_TIMEZONE      = Asia/Kolkata  (optional, defaults to "Asia/Kolkata")
 *
 * One-time Authorization:
 *   Select "authorizeAndCheckGmail" in the editor toolbar and click Run to approve
 *   the "Send email as you" permission (MailApp does NOT request inbox read/delete access).
 *
 * Deploy as Web App:
 *   Execute as: Me (the sheet owner — sends welcome emails from this Google account)
 *   Who has access: Anyone (requests are verified via SHEETS_WEBHOOK_SECRET)
 */

var DEFAULT_SHEET_TAB_NAME = 'Signups';
var DEFAULT_DISPLAY_TIMEZONE = 'Asia/Kolkata';
var DEFAULT_SENDER_NAME = "Principal's School Management System";
var WELCOME_EMAIL_SUBJECT = 'Welcome to Principal’s School Management System!';
var STALE_EMAIL_LOCK_MS = 120000; // 2 minutes
var SCRIPT_LOCK_WAIT_MS = 25000;

// Columns A-H match the original Signups sheet format.
// Columns I-T store server-side status, retry state, and atomic locks.
// Keeping column N's existing header preserves full compatibility with existing Signups sheets.
var CORE_HEADERS = [
  'Firebase User ID',
  'Full Name',
  'Email Address',
  'Registration Method',
  'School Name',
  'Registration Date',
  'Registration Time',
  'Account Status',
];

var LEDGER_HEADERS = [
  'School ID',
  'Registration UTC',
  'Sheets Status',
  'Email Status',
  'Email Attempts',
  'Resend Message ID',
  'Email Details',
  'Last Error',
  'Last Webhook Event',
  'Last Updated (IST)',
  'Last Updated (UTC)',
  'Email Lock',
];

var ALL_HEADERS = CORE_HEADERS.concat(LEDGER_HEADERS);

// 1-based column indexes
var COL = {
  UID: 1,
  FULL_NAME: 2,
  EMAIL: 3,
  METHOD: 4,
  SCHOOL_NAME: 5,
  REG_DATE: 6,
  REG_TIME: 7,
  ACCOUNT_STATUS: 8,
  SCHOOL_ID: 9,
  REG_UTC: 10,
  SHEETS_STATUS: 11,
  EMAIL_STATUS: 12,
  EMAIL_ATTEMPTS: 13,
  RESEND_ID: 14, // Reused for Gmail message ref (e.g. gmail:<uid>:<timestamp>) without renaming column
  EMAIL_DETAILS: 15,
  LAST_ERROR: 16,
  LAST_WEBHOOK: 17,
  UPDATED_IST: 18,
  UPDATED_UTC: 19,
  EMAIL_LOCK: 20,
};

/**
 * Run this once manually from the Apps Script editor to authorize MailApp
 * ("Send email as you") and verify your remaining daily Gmail sending quota.
 */
function authorizeAndCheckGmail() {
  var remaining = MailApp.getRemainingDailyQuota();
  var owner = '';
  try {
    owner = Session.getEffectiveUser().getEmail() || '';
  } catch (_err) {
    owner = '';
  }
  var info = getOrEnsureSheet(false);
  var message =
    'Gmail (MailApp) authorized. Owner: ' +
    (owner || 'connected account') +
    ' | Remaining daily quota: ' +
    remaining +
    ' | Sheet: ' +
    info.ss.getName() +
    ' (tab "' +
    info.tabName +
    '")';
  Logger.log(message);
  return message;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Missing JSON request body.' });
    }

    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (_err) {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' });
    }

    var props = PropertiesService.getScriptProperties();
    var expectedSecret = String(props.getProperty('SHEETS_WEBHOOK_SECRET') || '').trim();
    if (!expectedSecret) {
      return jsonResponse({
        ok: false,
        code: 'missing_script_secret',
        error: 'SHEETS_WEBHOOK_SECRET is not set in Apps Script Project Settings -> Script Properties.',
      });
    }

    var providedSecret = String(body.secret || '').trim();
    if (!timingSafeEqual(expectedSecret, providedSecret)) {
      return jsonResponse({
        ok: false,
        code: 'unauthorized',
        error: 'Invalid webhook secret.',
      });
    }

    var action = String(body.action || '').trim();
    var payload = body.payload || {};

    if (action === 'health') {
      return handleHealth();
    }
    if (action === 'list_status') {
      return handleListStatus(payload);
    }
    if (action === 'list_pending') {
      return handleListPending(payload);
    }
    if (action === 'get_record') {
      return handleGetRecord(payload);
    }

    // All mutating actions acquire a script lock to prevent duplicate rows and double emails.
    var lock = LockService.getScriptLock();
    var acquired = lock.tryLock(SCRIPT_LOCK_WAIT_MS);
    if (!acquired) {
      return jsonResponse({
        ok: false,
        code: 'busy',
        error: 'Spreadsheet is busy processing another signup. Retry safely.',
      });
    }

    try {
      if (action === 'record_and_send' || action === 'record_and_claim') {
        return handleRecordAndSend(payload);
      }
      return jsonResponse({ ok: false, code: 'unknown_action', error: 'Unknown action: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      code: 'script_error',
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Principal LMS Signup Automation Apps Script (Gmail / MailApp)',
    note: 'Use authenticated POST requests from Vercel /api/* routes.',
  });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function timingSafeEqual(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (strA.length !== strB.length || strA.length === 0) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function getConfig() {
  var props = PropertiesService.getScriptProperties();
  var tabName = String(props.getProperty('SHEET_TAB_NAME') || '').trim() || DEFAULT_SHEET_TAB_NAME;
  var timezone = String(props.getProperty('DISPLAY_TIMEZONE') || '').trim() || DEFAULT_DISPLAY_TIMEZONE;
  var sheetId = String(props.getProperty('SHEET_ID') || '').trim();
  var senderName = String(props.getProperty('WELCOME_EMAIL_SENDER_NAME') || '').trim() || DEFAULT_SENDER_NAME;
  return { tabName: tabName, timezone: timezone, sheetId: sheetId, senderName: senderName };
}

function openSpreadsheet() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  var cfg = getConfig();
  if (!cfg.sheetId) {
    throw new Error('This script is not bound to a spreadsheet. Bind it inside Google Sheets or set SHEET_ID in Script Properties.');
  }
  return SpreadsheetApp.openById(cfg.sheetId);
}

function sanitizeCell(value) {
  var str = String(value == null ? '' : value).replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function normalizeUid(value) {
  return String(value == null ? '' : value).trim().replace(/^'+/, '');
}

function unescapeCell(value) {
  var str = String(value == null ? '' : value);
  if (str.length >= 2 && str.charAt(0) === "'" && /^[=+\-@\t]/.test(str.charAt(1))) {
    return str.slice(1);
  }
  return str.trim();
}

function escapeHtml(input) {
  return String(input == null ? '' : input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIstTimestamp(dateObj, tz) {
  var formatted = Utilities.formatDate(dateObj, tz, 'dd MMM yyyy, hh:mm:ss a');
  var suffix = tz === 'Asia/Kolkata' ? 'IST' : tz;
  return formatted.toUpperCase() + ' ' + suffix;
}

function isDateObject(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

/**
 * Safely converts a spreadsheet cell value to string, preserving YYYY-MM-DD,
 * IST clock labels, and ISO UTC strings even if Google Sheets auto-parsed the cell as a Date.
 */
function cellToString(value, kind, tz) {
  if (isDateObject(value)) {
    var safeTz = tz || DEFAULT_DISPLAY_TIMEZONE;
    if (kind === 'date') {
      return Utilities.formatDate(value, safeTz, 'yyyy-MM-dd');
    }
    if (kind === 'utc') {
      return value.toISOString();
    }
    if (kind === 'ist') {
      return formatIstTimestamp(value, safeTz);
    }
    if (kind === 'time') {
      var suffix = safeTz === 'Asia/Kolkata' ? 'IST' : safeTz;
      return Utilities.formatDate(value, safeTz, 'hh:mm:ss a').toUpperCase() + ' ' + suffix;
    }
    return value.toISOString();
  }
  return unescapeCell(value);
}

function ensureSheetColumns(sheet, minCols) {
  var maxCols = sheet.getMaxColumns();
  if (maxCols < minCols) {
    sheet.insertColumnsAfter(maxCols, minCols - maxCols);
  }
}

function readRowValues(sheet, rowNum) {
  var maxCols = sheet.getMaxColumns();
  var colsToRead = Math.min(ALL_HEADERS.length, maxCols);
  var values = colsToRead > 0 ? sheet.getRange(rowNum, 1, 1, colsToRead).getValues()[0] : [];
  while (values.length < ALL_HEADERS.length) {
    values.push('');
  }
  return values;
}

function applyPlainTextDateFormats(sheet, rowNum) {
  sheet.getRange(rowNum, COL.REG_DATE, 1, 2).setNumberFormat('@');
  sheet.getRange(rowNum, COL.REG_UTC, 1, 1).setNumberFormat('@');
  sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
}

function isEmailLockedStatus(status) {
  return status === 'completed' || status === 'accepted' || status === 'delivered' || status === 'bounced';
}

function parseLock(rawLock) {
  var s = String(rawLock || '').trim();
  if (!s) return null;
  var parts = s.split('|');
  if (parts.length !== 2) return null;
  var expiresAt = Number(parts[1]);
  if (!parts[0] || !isFinite(expiresAt)) return null;
  return { token: parts[0], expiresAtMs: expiresAt };
}

function computeOverallStatus(sheetsStatus, emailStatus) {
  var sheetOk = sheetsStatus === 'completed';
  var emailOk = emailStatus === 'completed' || emailStatus === 'accepted' || emailStatus === 'delivered';
  var sheetBad = sheetsStatus === 'failed' || sheetsStatus === 'bounced';
  var emailBad = emailStatus === 'failed' || emailStatus === 'bounced';
  if (sheetOk && emailOk) return 'completed';
  if (sheetBad && emailBad) return 'failed';
  if ((sheetOk && emailBad) || (sheetBad && emailOk)) return 'partial_failure';
  return 'processing';
}

function getEffectiveSenderEmail() {
  try {
    return String(Session.getEffectiveUser().getEmail() || '').trim();
  } catch (_err) {
    return '';
  }
}

function isValidEmailAddress(email) {
  return /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(String(email || '').trim());
}

function buildWelcomeEmailContent(rec, appBaseUrl) {
  var safeName = escapeHtml(rec.fullName);
  var safeEmail = escapeHtml(rec.email);
  var safeMethod = escapeHtml(rec.registrationMethod);
  var safeSchool = escapeHtml(rec.schoolName);
  var safeDate = escapeHtml(rec.registrationDate);
  var safeTime = escapeHtml(rec.registrationTime);
  var safeStatus = escapeHtml(rec.accountStatus);
  var isPending = String(rec.accountStatus || '').toLowerCase().indexOf('pending') !== -1;

  var cleanUrl = String(appBaseUrl || '').trim();
  var safeUrl = /^https?:\/\//i.test(cleanUrl) ? escapeHtml(cleanUrl) : '';

  var approvalCopy = isPending
    ? 'Your account is currently <strong>Pending Administrator Approval</strong>. Your School Administrator will assign your institutional role (Principal, Teacher, or Accounts Staff) under School Settings &rarr; Users &amp; Role Permissions. Once approved, sign in again to access your school workspace.'
    : 'Your account is <strong>' + safeStatus + '</strong>. You can sign in directly to your assigned school workspace using your institutional Google account.';

  var approvalPlain = isPending
    ? 'Account Approval Status: Pending Administrator Approval. Your School Administrator will assign your institutional role (Principal, Teacher, or Accounts Staff) shortly.'
    : 'Account Approval Status: ' + rec.accountStatus + '. You can sign in directly to your assigned school workspace.';

  var ctaHtml = safeUrl
    ? '<div style="margin-top:24px;text-align:center;">' +
      '<a href="' + safeUrl + '" style="display:inline-block;padding:12px 24px;background-color:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">' +
      'Open School Management System</a></div>'
    : '';

  var html =
    '<!doctype html>' +
    '<html lang="en">' +
    '<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
    '<title>' + escapeHtml(WELCOME_EMAIL_SUBJECT) + '</title></head>' +
    '<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">' +
    '<tr><td style="background-color:#0f172a;padding:28px 32px;">' +
    '<div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#2dd4bf;font-weight:700;">School Command Centre</div>' +
    '<h1 style="margin:8px 0 0 0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:700;">Principal&rsquo;s School Management System</h1>' +
    '</td></tr>' +
    '<tr><td style="padding:32px;">' +
    '<p style="margin:0 0 16px 0;font-size:16px;font-weight:600;color:#0f172a;">Dear ' + safeName + ',</p>' +
    '<p style="margin:0 0 16px 0;font-size:14px;line-height:1.65;color:#334155;">' +
    'Welcome! Your registration with <strong>Principal&rsquo;s School Management System</strong> was completed successfully, and your signup details have been securely recorded in our system.</p>' +
    '<p style="margin:0 0 20px 0;font-size:14px;line-height:1.65;color:#334155;">' +
    'Principal&rsquo;s School Management System brings your school&rsquo;s five essential operational workflows into one unified platform: the Smart Principal Dashboard, Staff &amp; Teacher Management, Student Performance &amp; Attendance Insights, Parent Complaint &amp; Query Management, and Fee &amp; Financial Overview.</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;background-color:' + (isPending ? '#fffbeb' : '#ecfdf5') + ';border:1px solid ' + (isPending ? '#fde68a' : '#a7f3d0') + ';border-radius:8px;">' +
    '<tr><td style="padding:16px 18px;font-size:13px;line-height:1.6;color:' + (isPending ? '#78350f' : '#065f46') + ';">' +
    '<div style="font-weight:700;margin-bottom:4px;">Account Approval Status</div>' +
    '<div>' + approvalCopy + '</div></td></tr></table>' +
    '<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:8px;">Recorded Registration Summary</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;font-size:13px;">' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:40%;">Full Name</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;">' + safeName + '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registered Email</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">' + safeEmail + '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registration Method</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">' + safeMethod + '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">School</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">' + safeSchool + '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registration Date</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">' + safeDate + ' at ' + safeTime + '</td></tr>' +
    '<tr><td style="padding:10px 14px;color:#64748b;">Account Status</td><td style="padding:10px 14px;color:#0f172a;font-weight:600;">' + safeStatus + '</td></tr>' +
    '</table>' +
    ctaHtml +
    '</td></tr>' +
    '<tr><td style="background-color:#f8fafc;padding:18px 32px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">' +
    'This is an automated confirmation email sent upon first-time account registration in Principal&rsquo;s School Management System. If you did not initiate this registration, please contact your School Administrator.' +
    '</td></tr></table></td></tr></table></body></html>';

  var textLines = [
    'Dear ' + rec.fullName + ',',
    '',
    'Welcome! Your registration with Principal’s School Management System was completed successfully, and your signup details have been securely recorded.',
    '',
    'About Principal’s School Management System:',
    'A unified command centre covering the Smart Principal Dashboard, Staff & Teacher Management, Student Performance & Attendance Insights, Parent Complaint & Query Management, and Fee & Financial Overview.',
    '',
    approvalPlain,
    '',
    'Recorded Registration Summary:',
    '- Full Name: ' + rec.fullName,
    '- Registered Email: ' + rec.email,
    '- Registration Method: ' + rec.registrationMethod,
    '- School: ' + rec.schoolName,
    '- Registration Date: ' + rec.registrationDate + ' at ' + rec.registrationTime,
    '- Account Status: ' + rec.accountStatus,
  ];
  if (safeUrl) {
    textLines.push('');
    textLines.push('Sign in: ' + cleanUrl);
  }
  textLines.push('');
  textLines.push('Regards,');
  textLines.push('Principal’s School Management System');

  return { html: html, text: textLines.join('\n') };
}

function getOrEnsureSheet(createIfMissing) {
  var cfg = getConfig();
  var ss = openSpreadsheet();
  var sheet = ss.getSheetByName(cfg.tabName);
  if (!sheet) {
    if (!createIfMissing) {
      return { ss: ss, sheet: null, tabName: cfg.tabName, headersValid: false, headersMessage: 'Tab "' + cfg.tabName + '" will be created on the first signup.' };
    }
    sheet = ss.insertSheet(cfg.tabName);
  }

  if (createIfMissing) {
    ensureSheetColumns(sheet, ALL_HEADERS.length);
  }

  var maxCols = sheet.getMaxColumns();
  var colsToRead = Math.min(Math.max(sheet.getLastColumn(), ALL_HEADERS.length), maxCols);
  var firstRow = colsToRead > 0 ? sheet.getRange(1, 1, 1, colsToRead).getValues()[0] : [];
  while (firstRow.length < ALL_HEADERS.length) {
    firstRow.push('');
  }
  var isEmpty = firstRow.every(function (c) { return String(c == null ? '' : c).trim() === ''; });

  if (isEmpty) {
    if (!createIfMissing) {
      return { ss: ss, sheet: sheet, tabName: cfg.tabName, headersValid: false, headersMessage: 'Tab "' + cfg.tabName + '" exists (headers will be initialized on the first signup).' };
    }
    sheet.getRange(1, 1, 1, ALL_HEADERS.length).setValues([ALL_HEADERS]);
    return { ss: ss, sheet: sheet, tabName: cfg.tabName, headersValid: true, headersMessage: 'Headers initialized.' };
  }

  // Verify A1:H1 match expected core columns so we never overwrite custom data.
  var coreMatches = CORE_HEADERS.every(function (expected, idx) {
    return String(firstRow[idx] == null ? '' : firstRow[idx]).trim() === expected;
  });
  if (!coreMatches) {
    return {
      ss: ss,
      sheet: sheet,
      tabName: cfg.tabName,
      headersValid: false,
      headersError: true,
      headersMessage: 'Unexpected header row in A1:H1 of tab "' + cfg.tabName + '". Expected: ' + CORE_HEADERS.join(', ') + '. Existing data was preserved.',
    };
  }

  var ledgerEmpty = LEDGER_HEADERS.every(function (_, idx) {
    return String(firstRow[CORE_HEADERS.length + idx] == null ? '' : firstRow[CORE_HEADERS.length + idx]).trim() === '';
  });

  if (ledgerEmpty && createIfMissing) {
    sheet.getRange(1, CORE_HEADERS.length + 1, 1, LEDGER_HEADERS.length).setValues([LEDGER_HEADERS]);
  }

  var ledgerMatches = LEDGER_HEADERS.every(function (expected, idx) {
    return String(firstRow[CORE_HEADERS.length + idx] == null ? '' : firstRow[CORE_HEADERS.length + idx]).trim() === expected;
  });

  return {
    ss: ss,
    sheet: sheet,
    tabName: cfg.tabName,
    headersValid: ledgerMatches || (ledgerEmpty && createIfMissing),
    headersMessage: ledgerMatches
      ? 'Tab "' + cfg.tabName + '" and all 20 automation columns verified.'
      : 'Tab "' + cfg.tabName + '" A1:H1 headers verified (status columns I1:T1 will be added safely on the first signup).',
  };
}

function findRowByUid(sheet, uid) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var values = sheet.getRange(2, COL.UID, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (normalizeUid(values[i][0]) === uid) {
      return i + 2;
    }
  }
  return -1;
}

function rowToRecord(rowNum, row, tabName, tz) {
  var safeTz = tz || getConfig().timezone;
  var uid = normalizeUid(row[COL.UID - 1]);
  var sheetsStatus = unescapeCell(row[COL.SHEETS_STATUS - 1]) || 'completed';
  var emailStatus = unescapeCell(row[COL.EMAIL_STATUS - 1]) || 'pending';
  var attemptsRaw = Number(row[COL.EMAIL_ATTEMPTS - 1]);
  var emailAttempts = isFinite(attemptsRaw) && attemptsRaw >= 0 ? attemptsRaw : 0;
  var messageRef = unescapeCell(row[COL.RESEND_ID - 1]) || null;
  var emailDetails = unescapeCell(row[COL.EMAIL_DETAILS - 1]) || null;
  var lastError = unescapeCell(row[COL.LAST_ERROR - 1]) || null;
  var lastWebhook = unescapeCell(row[COL.LAST_WEBHOOK - 1]) || null;
  var regUtc = cellToString(row[COL.REG_UTC - 1], 'utc', safeTz) || null;
  var updatedUtc = cellToString(row[COL.UPDATED_UTC - 1], 'utc', safeTz) || regUtc || null;
  var regDate = cellToString(row[COL.REG_DATE - 1], 'date', safeTz) || '';
  var regTime = cellToString(row[COL.REG_TIME - 1], 'time', safeTz) || '';
  var rangeLabel = "'" + tabName.replace(/'/g, "''") + "'!A" + rowNum + ':H' + rowNum;

  return {
    rowNum: rowNum,
    uid: uid,
    fullName: unescapeCell(row[COL.FULL_NAME - 1]) || 'New User',
    email: unescapeCell(row[COL.EMAIL - 1]).toLowerCase(),
    registrationMethod: unescapeCell(row[COL.METHOD - 1]) || 'Google Sign-In',
    schoolName: unescapeCell(row[COL.SCHOOL_NAME - 1]) || 'Not Assigned Yet',
    registrationDate: regDate,
    registrationTime: regTime,
    accountStatus: unescapeCell(row[COL.ACCOUNT_STATUS - 1]) || 'Pending Administrator Approval',
    schoolId: unescapeCell(row[COL.SCHOOL_ID - 1]) || 'unassigned',
    registrationUtcIso: regUtc,
    overallStatus: computeOverallStatus(sheetsStatus, emailStatus),
    googleSheets: {
      status: sheetsStatus,
      attempts: 1,
      externalId: rangeLabel,
      details: 'Synced row ' + rowNum + ' in "' + tabName + '" (UID-deduplicated).',
      errorMessage: null,
      lastAttemptAt: updatedUtc,
      completedAt: sheetsStatus === 'completed' ? updatedUtc : null,
    },
    welcomeEmail: {
      status: emailStatus,
      attempts: emailAttempts,
      externalId: messageRef,
      details: emailDetails,
      errorMessage: lastError,
      lastWebhookEvent: lastWebhook,
      lastAttemptAt: updatedUtc,
      completedAt: isEmailLockedStatus(emailStatus) ? updatedUtc : null,
    },
    lastExecutionAt: updatedUtc,
    createdAt: regUtc || updatedUtc,
    updatedAt: updatedUtc,
    emailLockRaw: unescapeCell(row[COL.EMAIL_LOCK - 1]) || '',
  };
}

function handleHealth() {
  var cfg = getConfig();
  var info = getOrEnsureSheet(false);
  var remainingQuota = null;
  var gmailError = null;
  var senderEmail = getEffectiveSenderEmail();

  try {
    remainingQuota = MailApp.getRemainingDailyQuota();
  } catch (err) {
    gmailError = err && err.message ? String(err.message) : String(err);
  }

  return jsonResponse({
    ok: true,
    spreadsheetId: info.ss.getId(),
    spreadsheetName: info.ss.getName(),
    tabName: info.tabName,
    tabExists: Boolean(info.sheet),
    headersValid: Boolean(info.headersValid),
    headersError: Boolean(info.headersError),
    rowCount: info.sheet ? Math.max(info.sheet.getLastRow() - 1, 0) : 0,
    displayTimezone: cfg.timezone,
    emailProvider: 'gmail_apps_script',
    gmailAuthorized: gmailError === null,
    gmailRemainingQuota: remainingQuota,
    gmailSenderEmail: senderEmail || null,
    gmailError: gmailError,
    message: info.headersMessage,
  });
}

/**
 * Atomic single-lock signup recorder + Gmail welcome email sender.
 * Runs entirely under LockService.getScriptLock() so concurrent logins can never
 * append duplicate rows or send duplicate welcome emails.
 */
function handleRecordAndSend(payload) {
  var uid = String(payload.uid || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
    return jsonResponse({ ok: false, code: 'invalid_uid', error: 'Invalid Firebase UID.' });
  }

  var sendEmailFlag =
    typeof payload.sendEmail === 'boolean'
      ? payload.sendEmail
      : typeof payload.claimEmail === 'boolean'
      ? payload.claimEmail
      : true;
  var lockToken = String(payload.lockToken || '').trim() || ('lock_' + Date.now());
  var appBaseUrl = String(payload.appBaseUrl || '').trim();
  var cfg = getConfig();
  var senderName = String(payload.senderName || '').trim() || cfg.senderName;
  var info = getOrEnsureSheet(true);
  if (info.headersError) {
    return jsonResponse({ ok: false, code: 'header_mismatch', error: info.headersMessage });
  }

  var sheet = info.sheet;
  var now = new Date();
  var nowMs = now.getTime();
  var nowUtc = now.toISOString();
  var nowIst = formatIstTimestamp(now, cfg.timezone);

  var rowNum = findRowByUid(sheet, uid);
  var deduplicated = false;
  var rowValues;

  if (rowNum === -1) {
    var newRow = [
      sanitizeCell(uid),
      sanitizeCell(payload.fullName || 'New User'),
      sanitizeCell(String(payload.email || '').toLowerCase()),
      sanitizeCell(payload.registrationMethod || 'Google Sign-In'),
      sanitizeCell(payload.schoolName || 'Not Assigned Yet'),
      sanitizeCell(payload.registrationDate || ''),
      sanitizeCell(payload.registrationTime || ''),
      sanitizeCell(payload.accountStatus || 'Pending Administrator Approval'),
      sanitizeCell(payload.schoolId || 'unassigned'),
      sanitizeCell(payload.registrationUtcIso || nowUtc),
      'completed',
      'pending',
      0,
      '',
      '',
      '',
      '',
      sanitizeCell(nowIst),
      sanitizeCell(nowUtc),
      '',
    ];
    rowNum = sheet.getLastRow() + 1;
    applyPlainTextDateFormats(sheet, rowNum);
    sheet.getRange(rowNum, 1, 1, ALL_HEADERS.length).setValues([newRow]);
    rowValues = newRow;
  } else {
    deduplicated = true;
    rowValues = readRowValues(sheet, rowNum);
    // Backfill ledger metadata if this row came from an older 8-column signup log.
    if (!unescapeCell(rowValues[COL.SCHOOL_ID - 1])) {
      sheet.getRange(rowNum, COL.SCHOOL_ID).setValue(sanitizeCell(payload.schoolId || 'unassigned'));
      rowValues[COL.SCHOOL_ID - 1] = payload.schoolId || 'unassigned';
    }
    if (!cellToString(rowValues[COL.REG_UTC - 1], 'utc', cfg.timezone)) {
      var utcVal = payload.registrationUtcIso || nowUtc;
      sheet.getRange(rowNum, COL.REG_UTC).setNumberFormat('@');
      sheet.getRange(rowNum, COL.REG_UTC).setValue(sanitizeCell(utcVal));
      rowValues[COL.REG_UTC - 1] = utcVal;
    }
    if (!unescapeCell(rowValues[COL.SHEETS_STATUS - 1])) {
      sheet.getRange(rowNum, COL.SHEETS_STATUS).setValue('completed');
      rowValues[COL.SHEETS_STATUS - 1] = 'completed';
    }
    if (!unescapeCell(rowValues[COL.EMAIL_STATUS - 1])) {
      sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue('pending');
      rowValues[COL.EMAIL_STATUS - 1] = 'pending';
    }
  }

  var emailStatus = unescapeCell(rowValues[COL.EMAIL_STATUS - 1]) || 'pending';
  var existingLock = parseLock(rowValues[COL.EMAIL_LOCK - 1]);
  var isActiveProcessing = emailStatus === 'processing' && existingLock && existingLock.expiresAtMs > nowMs;
  var emailSkipped = true;
  var emailSent = false;
  var emailError = null;
  var remainingQuota = null;

  if (sendEmailFlag && !isEmailLockedStatus(emailStatus) && !isActiveProcessing) {
    emailSkipped = false;
    var attempts = Number(rowValues[COL.EMAIL_ATTEMPTS - 1]);
    var nextAttempts = (isFinite(attempts) && attempts >= 0 ? attempts : 0) + 1;
    var lockValue = lockToken + '|' + String(nowMs + STALE_EMAIL_LOCK_MS);
    var recForEmail = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);

    // Claim processing state first before calling MailApp.
    sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue('processing');
    sheet.getRange(rowNum, COL.EMAIL_ATTEMPTS).setValue(nextAttempts);
    sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue('Sending welcome email via Gmail...');
    sheet.getRange(rowNum, COL.LAST_ERROR).setValue('');
    sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
    sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(nowIst));
    sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(nowUtc));
    sheet.getRange(rowNum, COL.EMAIL_LOCK).setValue(lockValue);

    rowValues[COL.EMAIL_ATTEMPTS - 1] = nextAttempts;
    rowValues[COL.EMAIL_STATUS - 1] = 'processing';
    rowValues[COL.UPDATED_IST - 1] = nowIst;
    rowValues[COL.UPDATED_UTC - 1] = nowUtc;

    try {
      if (!isValidEmailAddress(recForEmail.email)) {
        throw new Error('Invalid recipient email address: "' + recForEmail.email + '".');
      }

      remainingQuota = MailApp.getRemainingDailyQuota();
      if (remainingQuota <= 0) {
        throw new Error('Gmail daily sending quota exhausted (0 remaining). Retry after quota resets.');
      }

      var content = buildWelcomeEmailContent(recForEmail, appBaseUrl);
      MailApp.sendEmail({
        to: recForEmail.email,
        subject: WELCOME_EMAIL_SUBJECT,
        body: content.text,
        htmlBody: content.html,
        name: senderName,
      });

      var finishDate = new Date();
      var finishUtc = finishDate.toISOString();
      var finishIst = formatIstTimestamp(finishDate, cfg.timezone);
      var senderEmail = getEffectiveSenderEmail();
      var messageRef = 'gmail:' + uid + ':' + finishDate.getTime();
      var details =
        'Sent via Gmail (MailApp)' +
        (senderEmail ? ' from ' + senderEmail : '') +
        '.';

      sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue('completed');
      sheet.getRange(rowNum, COL.RESEND_ID).setValue(sanitizeCell(messageRef));
      sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue(sanitizeCell(details));
      sheet.getRange(rowNum, COL.LAST_ERROR).setValue('');
      sheet.getRange(rowNum, COL.LAST_WEBHOOK).setValue('mailapp.sent');
      sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
      sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(finishIst));
      sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(finishUtc));
      sheet.getRange(rowNum, COL.EMAIL_LOCK).setValue('');

      rowValues[COL.EMAIL_STATUS - 1] = 'completed';
      rowValues[COL.RESEND_ID - 1] = messageRef;
      rowValues[COL.EMAIL_DETAILS - 1] = details;
      rowValues[COL.LAST_ERROR - 1] = '';
      rowValues[COL.LAST_WEBHOOK - 1] = 'mailapp.sent';
      rowValues[COL.UPDATED_IST - 1] = finishIst;
      rowValues[COL.UPDATED_UTC - 1] = finishUtc;
      rowValues[COL.EMAIL_LOCK - 1] = '';
      emailSent = true;
      remainingQuota = Math.max(remainingQuota - 1, 0);
    } catch (sendErr) {
      var errDate = new Date();
      var errUtc = errDate.toISOString();
      var errIst = formatIstTimestamp(errDate, cfg.timezone);
      emailError = (sendErr && sendErr.message ? String(sendErr.message) : String(sendErr)).slice(0, 600);

      sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue('failed');
      sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue('');
      sheet.getRange(rowNum, COL.LAST_ERROR).setValue(sanitizeCell(emailError));
      sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
      sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(errIst));
      sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(errUtc));
      sheet.getRange(rowNum, COL.EMAIL_LOCK).setValue('');

      rowValues[COL.EMAIL_STATUS - 1] = 'failed';
      rowValues[COL.EMAIL_DETAILS - 1] = '';
      rowValues[COL.LAST_ERROR - 1] = emailError;
      rowValues[COL.UPDATED_IST - 1] = errIst;
      rowValues[COL.UPDATED_UTC - 1] = errUtc;
      rowValues[COL.EMAIL_LOCK - 1] = '';
    }
  }

  var rec = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);
  delete rec.emailLockRaw;

  return jsonResponse({
    ok: true,
    deduplicated: deduplicated,
    emailSent: emailSent,
    emailSkipped: emailSkipped,
    emailError: emailError,
    remainingDailyQuota: remainingQuota,
    rowNum: rowNum,
    updatedRange: rec.googleSheets.externalId,
    record: rec,
  });
}

function handleGetRecord(payload) {
  var uid = String(payload.uid || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
    return jsonResponse({ ok: false, code: 'invalid_uid', error: 'Invalid Firebase UID.' });
  }
  var info = getOrEnsureSheet(false);
  if (!info.sheet) {
    return jsonResponse({ ok: true, record: null });
  }
  var rowNum = findRowByUid(info.sheet, uid);
  if (rowNum === -1) {
    return jsonResponse({ ok: true, record: null });
  }
  var cfg = getConfig();
  var rowValues = readRowValues(info.sheet, rowNum);
  var rec = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);
  delete rec.emailLockRaw;
  return jsonResponse({ ok: true, record: rec });
}

function readAllRecords(info) {
  if (!info.sheet || info.headersError) return [];
  var lastRow = info.sheet.getLastRow();
  if (lastRow < 2) return [];
  var cfg = getConfig();
  var colsToRead = Math.min(ALL_HEADERS.length, info.sheet.getMaxColumns());
  if (colsToRead < 1) return [];
  var rows = info.sheet.getRange(2, 1, lastRow - 1, colsToRead).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    while (rows[i].length < ALL_HEADERS.length) {
      rows[i].push('');
    }
    var uid = normalizeUid(rows[i][COL.UID - 1]);
    if (!uid) continue;
    out.push(rowToRecord(i + 2, rows[i], info.tabName, cfg.timezone));
  }
  out.sort(function (a, b) {
    var tA = a.lastExecutionAt ? Date.parse(a.lastExecutionAt) : 0;
    var tB = b.lastExecutionAt ? Date.parse(b.lastExecutionAt) : 0;
    return (isFinite(tB) ? tB : 0) - (isFinite(tA) ? tA : 0);
  });
  return out;
}

function handleListStatus(payload) {
  var limit = Math.min(Math.max(Number(payload.limit) || 100, 1), 300);
  var info = getOrEnsureSheet(false);
  var records = readAllRecords(info).slice(0, limit).map(function (rec) {
    delete rec.emailLockRaw;
    return rec;
  });
  return jsonResponse({ ok: true, records: records });
}

function handleListPending(payload) {
  var limit = Math.min(Math.max(Number(payload.limit) || 25, 1), 100);
  var nowMs = Date.now();
  var info = getOrEnsureSheet(false);
  var all = readAllRecords(info);
  var pending = [];

  for (var i = 0; i < all.length && pending.length < limit; i++) {
    var rec = all[i];
    var status = rec.welcomeEmail.status;
    if (isEmailLockedStatus(status)) continue;
    if (status === 'processing') {
      var lockInfo = parseLock(rec.emailLockRaw);
      if (lockInfo && lockInfo.expiresAtMs > nowMs) continue;
    }
    delete rec.emailLockRaw;
    pending.push(rec);
  }

  return jsonResponse({ ok: true, totalScanned: all.length, records: pending });
}

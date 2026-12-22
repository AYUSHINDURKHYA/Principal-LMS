/**
 * Principal's School Management System — Zero-Key Signup Automation Web App
 *
 * Attach this script directly to Google Sheet:
 *   ID:  1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc
 *   Tab: Signups
 *
 * Setup (Project Settings -> Script Properties):
 *   SHEETS_WEBHOOK_SECRET = <long random secret matching Vercel env var>
 *   SHEET_TAB_NAME        = Signups   (optional, defaults to "Signups")
 *   DISPLAY_TIMEZONE      = Asia/Kolkata (optional, defaults to "Asia/Kolkata")
 *
 * Deploy as Web App:
 *   Execute as: Me (the sheet owner)
 *   Who has access: Anyone (requests are verified via SHEETS_WEBHOOK_SECRET)
 */

var DEFAULT_SHEET_TAB_NAME = 'Signups';
var DEFAULT_DISPLAY_TIMEZONE = 'Asia/Kolkata';
var STALE_EMAIL_LOCK_MS = 120000; // 2 minutes
var SCRIPT_LOCK_WAIT_MS = 25000;

// Columns A-H match the original Signups sheet format.
// Columns I-T store server-side status, retry state, and atomic locks.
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
  RESEND_ID: 14,
  EMAIL_DETAILS: 15,
  LAST_ERROR: 16,
  LAST_WEBHOOK: 17,
  UPDATED_IST: 18,
  UPDATED_UTC: 19,
  EMAIL_LOCK: 20,
};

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
      if (action === 'record_and_claim') {
        return handleRecordAndClaim(payload);
      }
      if (action === 'finalize_email') {
        return handleFinalizeEmail(payload);
      }
      if (action === 'apply_email_event') {
        return handleApplyEmailEvent(payload);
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
    service: 'Principal LMS Signup Automation Apps Script',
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
  return { tabName: tabName, timezone: timezone, sheetId: sheetId };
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

function findRowByResendId(sheet, emailId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2 || sheet.getMaxColumns() < COL.RESEND_ID) return -1;
  var values = sheet.getRange(2, COL.RESEND_ID, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (unescapeCell(values[i][0]) === emailId) {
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
  var resendId = unescapeCell(row[COL.RESEND_ID - 1]) || null;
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
      externalId: resendId,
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
    message: info.headersMessage,
  });
}

function handleRecordAndClaim(payload) {
  var uid = String(payload.uid || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
    return jsonResponse({ ok: false, code: 'invalid_uid', error: 'Invalid Firebase UID.' });
  }

  var claimEmail = Boolean(payload.claimEmail);
  var lockToken = String(payload.lockToken || '').trim();
  var cfg = getConfig();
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
    // Append one canonical row for this Firebase UID.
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
  var emailClaimed = false;

  if (claimEmail && lockToken && !isEmailLockedStatus(emailStatus) && !isActiveProcessing) {
    var attempts = Number(rowValues[COL.EMAIL_ATTEMPTS - 1]);
    var nextAttempts = (isFinite(attempts) && attempts >= 0 ? attempts : 0) + 1;
    var lockValue = lockToken + '|' + String(nowMs + STALE_EMAIL_LOCK_MS);

    sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue('processing');
    sheet.getRange(rowNum, COL.EMAIL_ATTEMPTS).setValue(nextAttempts);
    sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue('Sending welcome email via Resend...');
    sheet.getRange(rowNum, COL.LAST_ERROR).setValue('');
    sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
    sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(nowIst));
    sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(nowUtc));
    sheet.getRange(rowNum, COL.EMAIL_LOCK).setValue(lockValue);

    rowValues[COL.EMAIL_STATUS - 1] = 'processing';
    rowValues[COL.EMAIL_ATTEMPTS - 1] = nextAttempts;
    rowValues[COL.EMAIL_DETAILS - 1] = 'Sending welcome email via Resend...';
    rowValues[COL.LAST_ERROR - 1] = '';
    rowValues[COL.UPDATED_IST - 1] = nowIst;
    rowValues[COL.UPDATED_UTC - 1] = nowUtc;
    rowValues[COL.EMAIL_LOCK - 1] = lockValue;
    emailClaimed = true;
  }

  var rec = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);
  delete rec.emailLockRaw;

  return jsonResponse({
    ok: true,
    deduplicated: deduplicated,
    emailClaimed: emailClaimed,
    lockToken: emailClaimed ? lockToken : null,
    rowNum: rowNum,
    updatedRange: rec.googleSheets.externalId,
    record: rec,
  });
}

function handleFinalizeEmail(payload) {
  var uid = String(payload.uid || '').trim();
  var lockToken = String(payload.lockToken || '').trim();
  var okOutcome = Boolean(payload.ok);

  var cfg = getConfig();
  var info = getOrEnsureSheet(true);
  if (info.headersError) {
    return jsonResponse({ ok: false, code: 'header_mismatch', error: info.headersMessage });
  }

  var sheet = info.sheet;
  var rowNum = findRowByUid(sheet, uid);
  if (rowNum === -1) {
    return jsonResponse({ ok: false, code: 'not_found', error: 'Signup row not found for UID.' });
  }

  var rowValues = readRowValues(sheet, rowNum);
  var existingLock = parseLock(rowValues[COL.EMAIL_LOCK - 1]);
  if (existingLock && lockToken && existingLock.token !== lockToken) {
    // Another worker took over a stale lease; preserve its state.
    var currentRec = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);
    delete currentRec.emailLockRaw;
    return jsonResponse({ ok: true, updated: false, record: currentRec });
  }

  var now = new Date();
  var nowUtc = now.toISOString();
  var nowIst = formatIstTimestamp(now, cfg.timezone);

  var nextStatus = okOutcome ? String(payload.status || 'accepted') : 'failed';
  var nextMessageId = okOutcome ? sanitizeCell(payload.messageId || '') : rowValues[COL.RESEND_ID - 1];
  var nextDetails = okOutcome ? sanitizeCell(payload.details || '') : '';
  var nextError = okOutcome ? '' : sanitizeCell(String(payload.errorMessage || 'Unknown email error').slice(0, 600));

  sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue(sanitizeCell(nextStatus));
  sheet.getRange(rowNum, COL.RESEND_ID).setValue(nextMessageId);
  sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue(nextDetails);
  sheet.getRange(rowNum, COL.LAST_ERROR).setValue(nextError);
  sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
  sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(nowIst));
  sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(nowUtc));
  sheet.getRange(rowNum, COL.EMAIL_LOCK).setValue('');

  rowValues[COL.EMAIL_STATUS - 1] = nextStatus;
  rowValues[COL.RESEND_ID - 1] = nextMessageId;
  rowValues[COL.EMAIL_DETAILS - 1] = nextDetails;
  rowValues[COL.LAST_ERROR - 1] = nextError;
  rowValues[COL.UPDATED_IST - 1] = nowIst;
  rowValues[COL.UPDATED_UTC - 1] = nowUtc;
  rowValues[COL.EMAIL_LOCK - 1] = '';

  var rec = rowToRecord(rowNum, rowValues, info.tabName, cfg.timezone);
  delete rec.emailLockRaw;
  return jsonResponse({ ok: true, updated: true, record: rec });
}

function handleApplyEmailEvent(payload) {
  var emailId = String(payload.emailId || '').trim();
  var eventType = String(payload.eventType || '').trim();
  var uidHint = String(payload.uidHint || '').trim();
  var reason = String(payload.reason || '').trim();

  if (!emailId || !eventType) {
    return jsonResponse({ ok: false, code: 'invalid_argument', error: 'Missing emailId or eventType.' });
  }

  var cfg = getConfig();
  var info = getOrEnsureSheet(false);
  if (!info.sheet || info.headersError) {
    return jsonResponse({ ok: true, updated: false });
  }

  var sheet = info.sheet;
  ensureSheetColumns(sheet, ALL_HEADERS.length);
  var rowNum = -1;
  if (uidHint && /^[a-zA-Z0-9_\-]{1,128}$/.test(uidHint)) {
    rowNum = findRowByUid(sheet, uidHint);
  }
  if (rowNum === -1) {
    rowNum = findRowByResendId(sheet, emailId);
  }
  if (rowNum === -1) {
    return jsonResponse({ ok: true, updated: false });
  }

  var rowValues = readRowValues(sheet, rowNum);
  var prevStatus = unescapeCell(rowValues[COL.EMAIL_STATUS - 1]) || 'pending';
  var prevDetails = unescapeCell(rowValues[COL.EMAIL_DETAILS - 1]) || '';
  var prevError = unescapeCell(rowValues[COL.LAST_ERROR - 1]) || '';

  var nextStatus = prevStatus;
  var nextDetails = prevDetails;
  var nextError = prevError;

  if (eventType === 'email.delivered') {
    nextStatus = 'delivered';
    nextDetails = 'Delivered to recipient mail server (Message ID: ' + emailId + ').';
    nextError = '';
  } else if (eventType === 'email.bounced') {
    if (prevStatus === 'delivered') {
      return jsonResponse({ ok: true, updated: false, uid: normalizeUid(rowValues[COL.UID - 1]), status: prevStatus });
    }
    nextStatus = 'bounced';
    nextDetails = '';
    nextError = ('Welcome email bounced' + (reason ? ': ' + reason : ' — verify recipient email address.')).slice(0, 600);
  } else if (eventType === 'email.complained' || eventType === 'email.failed') {
    if (prevStatus === 'delivered') {
      return jsonResponse({ ok: true, updated: false, uid: normalizeUid(rowValues[COL.UID - 1]), status: prevStatus });
    }
    nextStatus = 'failed';
    nextDetails = '';
    nextError = ('Resend event ' + eventType + (reason ? ': ' + reason : '')).slice(0, 600);
  } else if (eventType === 'email.delivery_delayed') {
    if (prevStatus === 'delivered' || prevStatus === 'bounced') {
      return jsonResponse({ ok: true, updated: false, uid: normalizeUid(rowValues[COL.UID - 1]), status: prevStatus });
    }
    nextDetails = 'Delivery delayed by recipient server (Message ID: ' + emailId + ').';
  } else {
    return jsonResponse({ ok: true, updated: false, uid: normalizeUid(rowValues[COL.UID - 1]), status: prevStatus });
  }

  var now = new Date();
  var nowUtc = now.toISOString();
  var nowIst = formatIstTimestamp(now, cfg.timezone);

  sheet.getRange(rowNum, COL.EMAIL_STATUS).setValue(sanitizeCell(nextStatus));
  if (!unescapeCell(rowValues[COL.RESEND_ID - 1])) {
    sheet.getRange(rowNum, COL.RESEND_ID).setValue(sanitizeCell(emailId));
  }
  sheet.getRange(rowNum, COL.EMAIL_DETAILS).setValue(sanitizeCell(nextDetails));
  sheet.getRange(rowNum, COL.LAST_ERROR).setValue(sanitizeCell(nextError));
  sheet.getRange(rowNum, COL.LAST_WEBHOOK).setValue(sanitizeCell(eventType));
  sheet.getRange(rowNum, COL.UPDATED_IST, 1, 2).setNumberFormat('@');
  sheet.getRange(rowNum, COL.UPDATED_IST).setValue(sanitizeCell(nowIst));
  sheet.getRange(rowNum, COL.UPDATED_UTC).setValue(sanitizeCell(nowUtc));

  return jsonResponse({
    ok: true,
    updated: true,
    uid: normalizeUid(rowValues[COL.UID - 1]),
    status: nextStatus,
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

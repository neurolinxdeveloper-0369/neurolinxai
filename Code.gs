/**
 * Neurolinx AI — Exhibition Visitor Registration Backend (Google Apps Script)
 *
 * Stores visitor registrations in Google Sheets with columns:
 * Registration ID | Date and Time | Full Name | Phone Number
 */

const SHEET_NAME = 'Registrations';
const HEADERS = [
  'Registration ID',
  'Date and Time',
  'Full Name',
  'Phone Number',
];

const MAX_NAME_LENGTH = 120;
const MAX_PHONE_INPUT_LENGTH = 25;
const LOCK_TIMEOUT_MS = 10000;
const CACHE_TTL_SECONDS = 21600; // 6 hours for positive-hit returning-visitor fast path
const COLUMN_WIDTHS = [170, 200, 240, 180];

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  return jsonResponse({ ok: true, status: 'ready' });
}

function getSpreadsheet() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const spreadsheetId = String(
    scriptProperties.getProperty('SPREADSHEET_ID') || ''
  ).trim();

  const spreadsheet = spreadsheetId
    ? SpreadsheetApp.openById(spreadsheetId)
    : SpreadsheetApp.getActiveSpreadsheet();

  if (!spreadsheet) {
    throw new Error('Target spreadsheet is unavailable.');
  }
  return spreadsheet;
}

function getOrCreateSheet() {
  const spreadsheet = getSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }
  let lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet
      .getRange(1, 1, 1, HEADERS.length)
      .setValues([HEADERS])
      .setFontWeight('bold');
    for (let i = 0; i < COLUMN_WIDTHS.length; i++) {
      sheet.setColumnWidth(i + 1, COLUMN_WIDTHS[i]);
    }
    lastRow = 1;
  }
  return { sheet: sheet, lastRow: lastRow };
}

function parsePayload(e) {
  if (e && e.postData && e.postData.contents) {
    try {
      const parsed = JSON.parse(e.postData.contents);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (err) {
      // Fall through to form parameters if body is not valid JSON.
    }
  }
  if (e && e.parameter) {
    return {
      fullName: e.parameter.fullName || e.parameter.name || '',
      phone: e.parameter.phone || e.parameter.tel || '',
    };
  }
  return {};
}

function normalizeIndianMobile(rawPhone) {
  const cleaned = String(rawPhone || '')
    .trim()
    .replace(/^'+/, '')
    .replace(/[\s()-]/g, '');
  const match = cleaned.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  return match ? match[1] : null;
}

function sanitizeForSheet(value) {
  const str = String(value || '').trim();
  return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

function validateRegistrationInput(data) {
  const fullName = String(data.fullName || '').trim();
  const rawPhone = String(data.phone || '').trim();

  if (!fullName || !rawPhone) {
    return {
      ok: false,
      error: 'Missing required fields: fullName and phone are required.',
    };
  }

  if (fullName.length < 2 || fullName.length > MAX_NAME_LENGTH) {
    return {
      ok: false,
      error: 'Full name must be between 2 and 120 characters.',
    };
  }

  if (rawPhone.length > MAX_PHONE_INPUT_LENGTH) {
    return {
      ok: false,
      error: 'Phone number exceeds maximum allowed length.',
    };
  }

  const mobile10 = normalizeIndianMobile(rawPhone);
  if (!mobile10) {
    return {
      ok: false,
      error:
        'Please enter a valid 10-digit Indian mobile number (optional +91, 91, or 0 prefix).',
    };
  }

  return {
    ok: true,
    fullName: fullName,
    mobile10: mobile10,
  };
}

function generateNextRegistrationId(sheet, lastRow) {
  let maxId = 0;
  if (lastRow > 1) {
    const idColumn = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < idColumn.length; i++) {
      const raw = String(idColumn[i][0] || '')
        .trim()
        .replace(/^'+/, '');
      if (/^\d+$/.test(raw)) {
        const num = parseInt(raw, 10);
        if (num > maxId) {
          maxId = num;
        }
      }
    }
  }
  return String(maxId + 1).padStart(6, '0');
}

function findExistingRegistration(sheet, lastRow, mobile10) {
  if (lastRow <= 1) {
    return null;
  }

  const phoneRange = sheet.getRange(2, 4, lastRow - 1, 1);

  // Use native Sheets TextFinder when available to avoid transferring all rows.
  if (typeof phoneRange.createTextFinder === 'function') {
    const matchCell = phoneRange.createTextFinder(mobile10).findNext();
    if (matchCell) {
      const matchedRow = matchCell.getRow();
      const registrationId = String(
        sheet.getRange(matchedRow, 1).getValue() || ''
      )
        .trim()
        .replace(/^'+/, '');
      return { registrationId: registrationId };
    }
    return null;
  }

  const phoneColumn = phoneRange.getValues();
  for (let i = 0; i < phoneColumn.length; i++) {
    if (normalizeIndianMobile(phoneColumn[i][0]) === mobile10) {
      const registrationId = String(
        sheet.getRange(i + 2, 1).getValue() || ''
      )
        .trim()
        .replace(/^'+/, '');
      return { registrationId: registrationId };
    }
  }
  return null;
}

function getCachedRegistrationId(mobile10) {
  try {
    const cache = CacheService.getScriptCache();
    return cache.get('reg_' + mobile10) || null;
  } catch (err) {
    return null;
  }
}

function setCachedRegistrationId(mobile10, registrationId) {
  try {
    if (!registrationId) return;
    const cache = CacheService.getScriptCache();
    cache.put('reg_' + mobile10, registrationId, CACHE_TTL_SECONDS);
  } catch (err) {
    // Non-fatal if cache is unavailable.
  }
}

function doPost(e) {
  // Parse and validate before acquiring the script lock to minimize contention.
  const data = parsePayload(e);
  const validation = validateRegistrationInput(data);
  if (!validation.ok) {
    return jsonResponse({
      ok: false,
      error: validation.error,
    });
  }

  // Fast path: positive-only cache hit for returning visitors skips lock & Sheets RPC.
  const cachedId = getCachedRegistrationId(validation.mobile10);
  if (cachedId) {
    return jsonResponse({
      ok: true,
      duplicate: true,
      registrationId: cachedId,
      message: 'Welcome back to Neurolinx AI!',
    });
  }

  const lock = LockService.getScriptLock();
  let hasLock = false;

  try {
    hasLock = lock.tryLock(LOCK_TIMEOUT_MS);
    if (!hasLock) {
      return jsonResponse({
        ok: false,
        error: 'Registration service is busy. Please try again in a moment.',
      });
    }

    const sheetState = getOrCreateSheet();
    const sheet = sheetState.sheet;
    const lastRow = sheetState.lastRow;

    const existing = findExistingRegistration(
      sheet,
      lastRow,
      validation.mobile10
    );
    if (existing) {
      setCachedRegistrationId(validation.mobile10, existing.registrationId);
      return jsonResponse({
        ok: true,
        duplicate: true,
        registrationId: existing.registrationId,
        message: 'Welcome back to Neurolinx AI!',
      });
    }

    const registrationId = generateNextRegistrationId(sheet, lastRow);
    const timestamp = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'yyyy-MM-dd HH:mm:ss'
    );

    sheet
      .getRange(lastRow + 1, 1, 1, HEADERS.length)
      .setValues([
        [
          "'" + registrationId,
          timestamp,
          sanitizeForSheet(validation.fullName),
          "'" + '+91' + validation.mobile10,
        ],
      ]);

    setCachedRegistrationId(validation.mobile10, registrationId);

    return jsonResponse({
      ok: true,
      duplicate: false,
      registrationId: registrationId,
      timestamp: timestamp,
      message: 'Visitor registration saved successfully.',
    });
  } catch (err) {
    console.error('doPost registration error:', err);
    return jsonResponse({
      ok: false,
      error: 'Unable to complete registration right now. Please try again later.',
    });
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

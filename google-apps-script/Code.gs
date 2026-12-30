// ID spreadsheet dari URL sheet: docs.google.com/spreadsheets/d/<ID>/edit
// Boleh dikosongkan jika script dibuat dari Extensions > Apps Script di sheet tujuan.
const SPREADSHEET_ID = "1mv8Mh0sgkRAUjbpQ9sywOqieXb_D5gdZ51FGh26W_-I";

const HEADERS = [
  "Submitted At",
  "Raid Type",
  "IGN",
  "Murid",
  "Rank",
  "Total Score",
  "Difficulty",
  "Light Armor",
  "Heavy Armor",
  "Elastic Armor",
];

// Prefix leading formula characters so Sheets stores values as plain text.
function safeCell(value) {
  const str = String(value ?? "").trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// Standalone scripts have no active spreadsheet, so an explicit ID wins,
// then the SPREADSHEET_ID Script Property, then the bound spreadsheet.
function getTargetSpreadsheet() {
  const id =
    SPREADSHEET_ID ||
    PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (id) return SpreadsheetApp.openById(id);

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error(
      "Script tidak terikat ke spreadsheet. Isi SPREADSHEET_ID di baris atas Code.gs dengan ID dari URL sheet."
    );
  }
  return ss;
}

// Health check: open the /exec URL in a browser to confirm the deployed version.
function doGet() {
  return jsonResponse({ ok: true, service: "raids-sheet", doPost: true });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;

  try {
    lock.waitLock(10000);
    hasLock = true;

    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    const expectedToken =
      PropertiesService.getScriptProperties().getProperty("SHEET_TOKEN");
    if (expectedToken && data.token !== expectedToken) {
      return jsonResponse({ ok: false, error: "Token tidak valid." });
    }

    const sheetName =
      PropertiesService.getScriptProperties().getProperty("SHEET_NAME") ||
      "Sheet1";
    const ss = getTargetSpreadsheet();
    const sheet = ss.getSheetByName(sheetName) || ss.getSheets()[0];

    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
    }

    sheet.appendRow([
      safeCell(data.submittedAt || new Date().toISOString()),
      safeCell(data.raidType || "Grand Assault"),
      safeCell(data.ign),
      safeCell(data.murid),
      safeCell(data.rank),
      safeCell(data.totalScore),
      safeCell(data.difficulty),
      safeCell(data.lightScore),
      safeCell(data.heavyScore),
      safeCell(data.elasticScore),
    ]);

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    if (hasLock) lock.releaseLock();
  }
}

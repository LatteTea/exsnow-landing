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

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const data = JSON.parse(e.postData.contents || "{}");

    const expectedToken =
      PropertiesService.getScriptProperties().getProperty("SHEET_TOKEN");
    if (expectedToken && data.token !== expectedToken) {
      return jsonResponse({ ok: false, error: "Token tidak valid." });
    }

    const sheetName =
      PropertiesService.getScriptProperties().getProperty("SHEET_NAME") ||
      "Sheet1";
    const ss = SpreadsheetApp.getActiveSpreadsheet();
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
    lock.releaseLock();
  }
}

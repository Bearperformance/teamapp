/**
 * Bear Performance — 20m Shuttle Beep Test: Report-Ablage auf Google Drive
 * ------------------------------------------------------------------------
 * Nimmt per POST einen fertigen Report (PDF, optional CSV) entgegen und legt
 * ihn unter  <ROOT>/Testungen/20m Shuttle Run/<Team> <Datum>/  ab.
 * Gibt die Datei-URL zurück, die die App im beeptests-Dokument speichert.
 *
 * DEPLOY (einmalig):
 *   1. script.google.com → Neues Projekt → diesen Code einfügen.
 *   2. Optional ROOT_FOLDER_ID setzen (Ordner-ID, unter dem "Testungen" liegen
 *      soll). Leer = My Drive-Wurzel.
 *   3. Bereitstellen → Neue Bereitstellung → Typ "Web-App".
 *      Ausführen als: Ich.  Zugriff: "Jeder" (anonym; der Code ist der Schutz).
 *   4. Die /exec-URL kopieren und mir schicken → ich trage sie in beeptest.html
 *      als BEEP_REPORT_URL ein.
 *
 * SICHERHEIT: Ein geteiltes Token (SHARED_TOKEN) muss im POST mitkommen, sonst
 *   409. Das Token trage ich ebenfalls in die App ein. Kein personenbezogenes
 *   Datum landet in der URL.
 */

var ROOT_FOLDER_ID = '';                 // leer = My Drive-Wurzel
var SHARED_TOKEN    = 'bear-beep-2026';  // gleiches Token in der App eintragen
var BASE_FOLDER     = 'Testungen';
var SUB_FOLDER      = '20m Shuttle Run';

// Firestore-Rückschreiben: legt die Drive-URL direkt ins beeptests-Dokument,
// damit die Team-App den PDF-Link findet (umgeht CORS im Browser).
var FIRESTORE_PROJECT = 'bear-performance';
var FIRESTORE_KEY     = 'AIzaSyAPMOziUiqio2F2_nkwnWAa0QXeYO-KiM0'; // öffentl. Web-Key (wie in der App)

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    if (body.token !== SHARED_TOKEN) return _json({ ok: false, error: 'bad token' });

    var team = _safe(body.team || 'Team');
    var date = _safe(body.date || _today());          // erwartet TT.MM.JJJJ o. Ä.
    var base = _safe(body.filenameBase || ('Shuttle_' + team + '_' + date));

    var root = ROOT_FOLDER_ID ? DriveApp.getFolderById(ROOT_FOLDER_ID) : DriveApp.getRootFolder();
    var dir  = _childFolder(_childFolder(root, BASE_FOLDER), SUB_FOLDER);
    var sessionDir = _childFolder(dir, team + ' ' + date);

    var out = { ok: true, files: [] };

    if (body.pdfBase64) {
      var pdf = Utilities.newBlob(Utilities.base64Decode(body.pdfBase64), 'application/pdf', base + '.pdf');
      var f = sessionDir.createFile(pdf);
      out.pdfUrl = f.getUrl();
      out.files.push(f.getUrl());
    }
    if (body.csv) {
      var csv = Utilities.newBlob(body.csv, 'text/csv', base + '.csv');
      var c = sessionDir.createFile(csv);
      out.csvUrl = c.getUrl();
      out.files.push(c.getUrl());
    }
    out.folderUrl = sessionDir.getUrl();

    // Drive-URL zurück ins beeptests-Dokument schreiben (nur wenn testId mitkam)
    if (body.testId && out.pdfUrl) {
      try { _patchBeeptest(body.testId, out.pdfUrl, out.folderUrl); out.firestore = 'ok'; }
      catch (e2) { out.firestore = 'err: ' + String(e2); }
    }
    return _json(out);
  } catch (err) {
    return _json({ ok: false, error: String(err) });
  }
}

// PATCH beeptests/{testId} -> setzt driveUrl + driveFolderUrl (nur diese Felder)
function _patchBeeptest(testId, driveUrl, folderUrl) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + FIRESTORE_PROJECT +
            '/databases/(default)/documents/beeptests/' + encodeURIComponent(testId) +
            '?updateMask.fieldPaths=driveUrl&updateMask.fieldPaths=driveFolderUrl&key=' + FIRESTORE_KEY;
  var payload = { fields: {
    driveUrl:       { stringValue: String(driveUrl) },
    driveFolderUrl: { stringValue: String(folderUrl) }
  }};
  var res = UrlFetchApp.fetch(url, {
    method: 'patch',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Firestore ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
}

function doGet() { return _json({ ok: true, service: 'beep-report-drive', version: 2 }); }

function _childFolder(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function _safe(s) { return String(s).replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80); }
function _today() {
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear();
}
function _json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

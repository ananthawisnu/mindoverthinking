/**
 * Google Apps Script (Code.gs) — Mind Overthinking Quiz Receiver & Recap API
 * Kolom Spreadsheet:
 * Timestamp | Nama Siswa | Kelas | Skor | Persentase | Jawaban Benar | Jawaban Salah | Durasi Pengerjaan | Status
 *
 * Setup Wajib (Script Properties):
 * 1. Buka Google Spreadsheet > Extensions > Apps Script
 * 2. Tempel kode ini ke Code.gs dan simpan
 * 3. Buka Project Settings > Script Properties > Add script property:
 *    - Property: API_TOKEN
 *    - Value   : <isi dengan token rahasia acak yang sama dengan APPS_SCRIPT_TOKEN di Vercel>
 * 4. Deploy > Manage deployments (atau New deployment > Web app):
 *    - Execute as: Me
 *    - Who has access: Anyone
 */

var EXPECTED_HEADERS = [
  'Timestamp',
  'Nama Siswa',
  'Kelas',
  'Skor',
  'Persentase',
  'Jawaban Benar',
  'Jawaban Salah',
  'Durasi Pengerjaan',
  'Status'
];

var MAX_TEXT_LEN = 120;

function jsonResponse(ok, message, data) {
  var payload = {
    ok: Boolean(ok),
    message: String(message || '')
  };
  if (data !== undefined) {
    payload.data = data;
  }
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getExpectedApiToken() {
  var prop = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  return prop ? String(prop).trim() : '';
}

function isValidToken(providedToken) {
  var expected = getExpectedApiToken();
  if (!expected) return false;
  var actual = (providedToken !== undefined && providedToken !== null) ? String(providedToken).trim() : '';
  return actual.length > 0 && actual === expected;
}

function sanitizeSheetCell(val) {
  var str = (val !== undefined && val !== null) ? String(val).trim() : '';
  if (str.length > MAX_TEXT_LEN) {
    str = str.substring(0, MAX_TEXT_LEN);
  }
  if (!str) return '';
  if (/^[=+\-@\t\r\n]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function ensureHeaderRow(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(EXPECTED_HEADERS);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return jsonResponse(false, 'Payload JSON tidak valid.');
    }

    if (!isValidToken(data.token)) {
      return jsonResponse(false, 'Token tidak valid atau API_TOKEN belum dikonfigurasi.');
    }

    var namaSiswaRaw = data['Nama Siswa'] || data.namaSiswa || data.nama_siswa || data.nama || data.studentName || data.name || '';
    var kelasRaw = data['Kelas'] || data.kelas || data.studentClass || data.className || data.class || '';
    var namaSiswa = sanitizeSheetCell(namaSiswaRaw);
    var kelas = sanitizeSheetCell(kelasRaw);

    if (!namaSiswa || !kelas) {
      return jsonResponse(false, 'Field wajib Nama Siswa dan Kelas harus diisi.');
    }

    var skor = pickNumber(data['Skor'], data.skor, data.score, data.nilai, null);
    if (skor === null || skor < 0 || skor > 100) {
      return jsonResponse(false, 'Nilai Skor tidak valid (harus 0-100).');
    }

    var persentase = pickNumber(data['Persentase'], data.persentase, data.percentage, data.persen, skor);
    if (persentase < 0 || persentase > 100) {
      return jsonResponse(false, 'Nilai Persentase tidak valid (harus 0-100).');
    }

    var jawabanBenar = pickNumber(data['Jawaban Benar'], data.jawabanBenar, data.jawaban_benar, data.benar, data.correctCount, data.correct, 0);
    var jawabanSalah = pickNumber(data['Jawaban Salah'], data.jawabanSalah, data.jawaban_salah, data.salah, data.wrongCount, data.wrong, 0);
    if (jawabanBenar < 0 || jawabanSalah < 0) {
      return jsonResponse(false, 'Jumlah Jawaban Benar/Salah tidak boleh negatif.');
    }

    var durasiRaw = data['Durasi Pengerjaan'] || data.durasiPengerjaan || data.durasi_pengerjaan || data.durasi || data.durationLabel || data.duration || data.durationSeconds || '';
    var durasiStr = (typeof durasiRaw === 'number' && !isNaN(durasiRaw)) ? formatSeconds(durasiRaw) : String(durasiRaw);
    var durasi = sanitizeSheetCell(durasiStr);

    var status = sanitizeSheetCell(data['Status'] || data.status || 'Selesai') || 'Selesai';
    var timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

    lock.waitLock(10000);
    locked = true;

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    ensureHeaderRow(sheet);
    sheet.appendRow([
      timestamp,
      namaSiswa,
      kelas,
      skor,
      persentase,
      jawabanBenar,
      jawabanSalah,
      durasi,
      status
    ]);

    return jsonResponse(true, 'Data berhasil disimpan', {
      timestamp: timestamp,
      namaSiswa: namaSiswa,
      kelas: kelas,
      skor: skor
    });
  } catch (err) {
    return jsonResponse(false, 'Gagal memproses data: ' + String(err));
  } finally {
    if (locked) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

function doGet(e) {
  try {
    var token = (e && e.parameter && e.parameter.token) ? e.parameter.token : '';
    if (!isValidToken(token)) {
      return jsonResponse(false, 'Akses ditolak: token tidak valid.');
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return jsonResponse(true, 'Belum ada data rekap.', []);
    }

    var values = sheet.getRange(2, 1, lastRow - 1, EXPECTED_HEADERS.length).getValues();
    var rows = [];
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      rows.push({
        timestamp: String(r[0] || ''),
        namaSiswa: String(r[1] || ''),
        kelas: String(r[2] || ''),
        skor: Number(r[3] || 0),
        persentase: Number(r[4] || 0),
        jawabanBenar: Number(r[5] || 0),
        jawabanSalah: Number(r[6] || 0),
        durasi: String(r[7] || ''),
        status: String(r[8] || '')
      });
    }

    return jsonResponse(true, 'Rekap berhasil dimuat.', rows);
  } catch (err) {
    return jsonResponse(false, 'Gagal membaca data: ' + String(err));
  }
}

function pickNumber() {
  var fallback = arguments[arguments.length - 1];
  for (var i = 0; i < arguments.length - 1; i++) {
    var val = arguments[i];
    if (val === undefined || val === null || typeof val === 'boolean') continue;
    if (typeof val === 'string' && val.replace(/\s+/g, '') === '') continue;
    var num = Number(val);
    if (!isNaN(num) && isFinite(num)) {
      return num;
    }
  }
  return fallback;
}

function formatSeconds(totalSec) {
  var sec = Math.max(1, Math.round(Number(totalSec) || 0));
  var mins = Math.floor(sec / 60);
  var rem = sec % 60;
  return mins <= 0 ? (rem + ' detik') : (mins + ' menit ' + rem + ' detik');
}

# Publikasi Hasil Penilaian (Tanpa Login)

## 1. Halaman publik

Setelah kegiatan **dipublikasikan**, hasil dapat dibuka tanpa login:

```
https://smpn2karawangbarat.github.io/app/#/publik/hasil?event=<EVENT_ID>
```

Isi halaman:

- judul rekap PSAS/PTS dan identitas sekolah;
- **tabel per tingkat** (7, 8, 9);
- **11 kolom mapel** selalu tampil: `PAI, PPS, IND, SBP, IPA, SUN, IPS, ING, PJK, MTK, INF`;
- nilai kosong jika mapel belum dijadwalkan/belum ada jawaban;
- tabel **Jumlah Belum Mengirim per Kelas**; mapel yang tidak dijadwalkan pada
  tingkat tersebut ditandai `—` (tidak dihitung sebagai seluruh siswa belum
  mengirim);
- tombol **Cetak** (print-friendly).

## 2. Cara mempublikasikan

1. Login sebagai **Admin/Operator** atau guru yang mengelola kegiatan.
2. Buka **Kegiatan Penilaian** → pilih kegiatan (mis. **PSAS Ganjil 2026/2027**).
3. Klik **Publikasikan Hasil**.
4. Klik **Salin Link Publik** dan bagikan ke wali murid / website sekolah.
5. Untuk menghentikan publikasi, klik **Batalkan Publikasi**.

Halaman publik hanya bisa dibuka jika `assessment_events.is_public = true`.
RPC yang dipakai: `public_assessment_results(event_id)` (SECURITY DEFINER,
grant ke `anon`).

> **Privasi:** halaman memuat nama, NIPD, nomor peserta, kelas, dan nilai.
> Publikasikan hanya jika sekolah sudah mengizinkan.

## 3. Sematkan di website sekolah (iframe)

```html
<iframe
  src="https://smpn2karawangbarat.github.io/app/#/publik/hasil?event=<EVENT_ID>"
  style="width:100%;height:1200px;border:0"
  loading="lazy"
  title="Hasil PSAS SMPN 2 Karawang Barat"
></iframe>
```

GitHub Pages tidak mengirim `X-Frame-Options`, sehingga iframe dapat dipakai.

## 4. Google Sheets (Apps Script)

Google Sheets tidak bisa memanggil RPC POST hanya dengan `IMPORTDATA`.
Gunakan **Apps Script** berikut (menu Extensions → Apps Script), lalu jalankan
`refreshHasil`.

```javascript
const SUPABASE_URL = 'https://ivqytkymppcvhbnvexsj.supabase.co'
// Publishable/anon key (aman untuk baca publik; JANGAN service_role)
const SUPABASE_ANON_KEY = 'ISI_ANON_KEY_DARI_ENV'
const EVENT_ID = '65b853d6-42b8-4944-9233-dc67b22ea9de'

function refreshHasil() {
  const res = UrlFetchApp.fetch(
    SUPABASE_URL + '/rest/v1/rpc/public_assessment_results',
    {
      method: 'post',
      contentType: 'application/json',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
      },
      payload: JSON.stringify({ p_event_id: EVENT_ID }),
      muteHttpExceptions: true,
    },
  )
  if (res.getResponseCode() !== 200) {
    throw new Error('Gagal mengambil hasil: ' + res.getContentText())
  }
  const json = JSON.parse(res.getContentText())
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const subjects = json.subjects || []

  ;[7, 8, 9].forEach((grade) => {
    const rows = (json.rows || []).filter((r) => r.grade === grade)
    const data = [
      ['No', 'Nama Lengkap', 'NIPD', 'No. Peserta', 'Kls'].concat(
        subjects.map((s) => s.code),
      ),
    ]
    rows.forEach((r, i) => {
      data.push([
        i + 1,
        r.name,
        r.nipd,
        r.participant_no || '',
        r.class || '',
      ].concat(subjects.map((s) => r.scores?.[s.code] ?? '')))
    })
    const name = 'Tingkat ' + grade
    const sh = ss.getSheetByName(name) || ss.insertSheet(name)
    sh.clear()
    if (data.length > 1) {
      sh.getRange(1, 1, data.length, data[0].length).setValues(data)
    }
  })
}
```

Agar otomatis diperbarui, buat **trigger waktu** (Apps Script → Triggers →
`refreshHasil` → Time-driven → Every hour).

## 5. Catatan implementasi

- Tabel publik dihitung dari `assessment_participants` + `assessment_answers`
  yang berstatus `submitted`; mapel yang tidak dijadwalkan tetap tampil kosong.
- Nilai yang tampil adalah nilai asli (belum distandarisasi). Standarisasi nilai
  hanya untuk unduhan guru dan tidak mengubah database.
- `assessment_event_set_public` mencatat audit `SET_PUBLIC`.

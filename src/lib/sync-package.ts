/**
 * Parser paket Sinkron Dapodik v2.0 (Opsi A) - Sinkron v1 = Peserta Didik saja.
 * Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1B.
 * Hanya membaca berkas yang diunggah operator (JSON/CSV hasil sinkron.php). Tanpa panggilan jaringan.
 * Daftar putih kolom: kolom di luar daftar ditolak/diabaikan. NIK, email, tinggi/berat badan,
 * kebutuhan khusus, password/token TIDAK PERNAH diteruskan.
 * Import Wizard umum (SENSITIVE_PATTERNS) tidak berubah dan tidak dipakai di sini.
 */
import Papa from 'papaparse'
import { sha256Hex, coerceDate, cleanText, coerceGender } from './import-parser'

export const SYNC_PACKAGE_VERSION = '2.0'

/** Kategori 1: mutlak = Dapodik, terkunci trigger DB. */
export const CAT1_KEYS = [
  'full_name', 'nisd', 'nisn', 'gender', 'birth_place', 'birth_date', 'religion',
] as const

/** Kategori 2: dua nilai (dapodik vs sim), dibandingkan di halaman Pembanding. */
export const CAT2_KEYS = [
  'address', 'previous_school', 'child_order', 'phone_home', 'phone_mobile',
  'father_name', 'father_occupation', 'mother_name', 'mother_occupation',
  'guardian_name', 'guardian_occupation',
] as const

/** Kunci bantu (bukan data profil). */
export const META_KEYS = ['peserta_didik_id', 'semester_code'] as const

export type Cat1Key = (typeof CAT1_KEYS)[number]
export type Cat2Key = (typeof CAT2_KEYS)[number]

export const ALLOWED_STUDENT_KEYS: readonly string[] = [...META_KEYS, ...CAT1_KEYS, ...CAT2_KEYS]

/** Kunci yang tidak boleh muncul di paket mana pun (nama kunci v2.0 maupun kunci mentah Dapodik). */
export const FORBIDDEN_PACKAGE_KEYS: readonly string[] = [
  'nik', 'no_kk', 'npwp', 'password', 'pass', 'sandi', 'token', 'secret', 'email',
  'tinggi_badan', 'berat_badan', 'kebutuhan_khusus', 'lintang', 'bujur', 'nama_ibu_kandung',
]

/** Referensi pekerjaan Dapodik (kode -> label). */
export const REF_PEKERJAAN: Record<string, string> = {
  '1': 'Tidak bekerja', '2': 'Nelayan', '3': 'Petani', '4': 'Peternak', '5': 'PNS/TNI/Polri',
  '6': 'Karyawan Swasta', '7': 'Pedagang Kecil', '8': 'Pedagang Besar', '9': 'Wiraswasta',
  '10': 'Wirausaha', '11': 'Buruh', '12': 'Pensiunan', '13': 'Tenaga Kerja Indonesia',
  '14': 'Karyawan BUMN', '90': 'Tidak dapat diterapkan', '98': 'Sudah Meninggal', '99': 'Lainnya',
}

export interface SyncIssue {
  row: number
  field: string
  severity: 'error' | 'warning'
  code: string
  message: string
}

export interface SyncStudentRow {
  /** ID sumber Dapodik (kunci dapodik_id_map). */
  peserta_didik_id: string
  semester_code: string | null
  cat1: Record<Cat1Key, string | null>
  cat2: Record<Cat2Key, string | null>
}

export interface ParsedSyncPackage {
  fileName: string
  fileHash: string
  version: string
  format: 'json' | 'csv'
  rows: SyncStudentRow[]
  issues: SyncIssue[]
  /** Kunci terlarang/di luar daftar putih yang ditemukan di header (tidak pernah dipakai). */
  droppedKeys: string[]
  rawRowCount: number
}

/** Nilai kosong/placeholder -> null. */
function nz(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = cleanText(String(v))
  return s === '' ? null : s
}

/** Wali/ortu tanpa data: "-", "0", kosong dinormalisasi menjadi null agar tidak memicu selisih palsu. */
export function normalizeAbsent(v: unknown): string | null {
  const s = nz(v)
  if (s === null) return null
  if (/^[-â€“â€”0]+$/.test(s)) return null
  return s
}

/** Pekerjaan: terima kode Dapodik atau label; kode 0/'-' = tidak ada. Hasil selalu label. */
export function normalizeOccupation(v: unknown): string | null {
  const s = normalizeAbsent(v)
  if (s === null) return null
  if (/^\d+$/.test(s)) return REF_PEKERJAAN[String(Number(s))] ?? s
  return s
}

/** Teks bebas untuk pembanding: rapikan spasi agar spasi ganda tidak jadi selisih palsu. */
function normText(v: unknown): string | null {
  const s = nz(v)
  return s === null ? null : s.replace(/\s+/g, ' ')
}

function normPhone(v: unknown): string | null {
  const s = normalizeAbsent(v)
  return s === null ? null : s.replace(/[\s\-().]/g, '')
}

function normChildOrder(v: unknown): string | null {
  const s = normalizeAbsent(v)
  if (s === null) return null
  const m = s.match(/^(\d+)(\.0+)?$/)
  return m ? String(Number(m[1])) : s
}

/** Bangun satu baris ter-normalisasi dari objek mentah. */
export function normalizeStudentRecord(
  raw: Record<string, unknown>,
  rowNo: number,
  issues: SyncIssue[],
): SyncStudentRow | null {
  const pid = nz(raw.peserta_didik_id)
  const nisd = nz(raw.nisd)
  const name = nz(raw.full_name)
  if (!pid) {
    issues.push({ row: rowNo, field: 'peserta_didik_id', severity: 'error', code: 'required_missing', message: 'peserta_didik_id wajib diisi (paket v2.0).' })
  }
  if (!nisd) {
    issues.push({ row: rowNo, field: 'nisd', severity: 'error', code: 'required_missing', message: 'NIPD wajib diisi.' })
  }
  if (!name) {
    issues.push({ row: rowNo, field: 'full_name', severity: 'error', code: 'required_missing', message: 'Nama wajib diisi.' })
  }
  if (!pid || !nisd || !name) return null

  let birth: string | null = null
  const rawBirth = nz(raw.birth_date)
  if (rawBirth) {
    birth = coerceDate(rawBirth)
    if (birth === null) {
      issues.push({ row: rowNo, field: 'birth_date', severity: 'warning', code: 'invalid_date', message: 'Tanggal lahir tidak valid, diabaikan.' })
    }
  }
  const rawGender = nz(raw.gender)
  const gender = rawGender ? coerceGender(rawGender) : null
  if (rawGender && !gender) {
    issues.push({ row: rowNo, field: 'gender', severity: 'warning', code: 'invalid_gender', message: 'Jenis kelamin tidak dikenali, diabaikan.' })
  }

  return {
    peserta_didik_id: pid,
    semester_code: nz(raw.semester_code),
    cat1: {
      full_name: name,
      nisd,
      nisn: nz(raw.nisn),
      gender,
      birth_place: nz(raw.birth_place),
      birth_date: birth,
      religion: nz(raw.religion),
    },
    cat2: {
      address: normText(raw.address),
      previous_school: normText(raw.previous_school),
      child_order: normChildOrder(raw.child_order),
      phone_home: normPhone(raw.phone_home),
      phone_mobile: normPhone(raw.phone_mobile),
      father_name: normalizeAbsent(raw.father_name) && normText(raw.father_name),
      father_occupation: normalizeOccupation(raw.father_occupation),
      mother_name: normalizeAbsent(raw.mother_name) && normText(raw.mother_name),
      mother_occupation: normalizeOccupation(raw.mother_occupation),
      guardian_name: normalizeAbsent(raw.guardian_name) && normText(raw.guardian_name),
      guardian_occupation: normalizeOccupation(raw.guardian_occupation),
    },
  }
}

/** Pisahkan kunci diizinkan vs terlarang/asing dari sebuah daftar kunci. */
export function classifyKeys(keys: string[]): { dropped: string[]; forbidden: string[] } {
  const dropped: string[] = []
  const forbidden: string[] = []
  for (const k of keys) {
    const lk = k.trim().toLowerCase()
    if (FORBIDDEN_PACKAGE_KEYS.includes(lk)) forbidden.push(k)
    if (!ALLOWED_STUDENT_KEYS.includes(lk)) dropped.push(k)
  }
  return { dropped, forbidden }
}

/** Parse isi teks JSON/CSV menjadi paket ter-normalisasi (fungsi murni, mudah diuji). */
export function parseSyncText(
  text: string,
  format: 'json' | 'csv',
  fileName = 'paket',
  fileHash = '',
): ParsedSyncPackage {
  const issues: SyncIssue[] = []
  let version = SYNC_PACKAGE_VERSION
  let records: Record<string, unknown>[] = []

  if (format === 'json') {
    let data: unknown
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ''))
    } catch {
      throw new Error('Berkas JSON tidak dapat dibaca.')
    }
    const obj = data as { version?: unknown; entities?: { student?: unknown } }
    if (Array.isArray(data)) {
      records = data as Record<string, unknown>[]
    } else if (obj && typeof obj === 'object' && obj.entities && Array.isArray(obj.entities.student)) {
      records = obj.entities.student as Record<string, unknown>[]
      if (obj.version !== undefined) version = String(obj.version)
    } else {
      throw new Error('Struktur JSON tidak dikenali: butuh entities.student (paket v2.0) atau array baris.')
    }
  } else {
    const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
    })
    records = parsed.data ?? []
    if (parsed.errors?.length) {
      issues.push({ row: 0, field: 'csv', severity: 'warning', code: 'csv_warning', message: `${parsed.errors.length} peringatan parser CSV.` })
    }
  }

  if (version !== SYNC_PACKAGE_VERSION) {
    throw new Error(`Versi paket ${version} tidak didukung. Gunakan paket v${SYNC_PACKAGE_VERSION} dari sinkron.php.`)
  }

  // Pemeriksaan kunci pada seluruh baris (union kunci).
  const keySet = new Set<string>()
  for (const r of records) {
    if (r && typeof r === 'object') Object.keys(r).forEach((k) => keySet.add(k))
  }
  const { dropped, forbidden } = classifyKeys(Array.from(keySet))
  if (forbidden.length > 0) {
    throw new Error(`Paket ditolak: memuat kolom terlarang (${forbidden.join(', ')}). Buat ulang paket tanpa kolom tersebut.`)
  }
  if (dropped.length > 0) {
    issues.push({ row: 0, field: 'header', severity: 'warning', code: 'columns_dropped', message: `Kolom di luar daftar putih diabaikan: ${dropped.join(', ')}.` })
  }

  const rows: SyncStudentRow[] = []
  const seenPid = new Map<string, number>()
  const seenNisd = new Map<string, number>()
  records.forEach((rec, idx) => {
    const rowNo = idx + 1
    if (!rec || typeof rec !== 'object') return
    // Hanya kunci daftar putih yang dibaca.
    const clean: Record<string, unknown> = {}
    for (const k of ALLOWED_STUDENT_KEYS) clean[k] = (rec as Record<string, unknown>)[k]
    const row = normalizeStudentRecord(clean, rowNo, issues)
    if (!row) return
    const dupPid = seenPid.get(row.peserta_didik_id)
    if (dupPid !== undefined) {
      issues.push({ row: rowNo, field: 'peserta_didik_id', severity: 'error', code: 'duplicate_in_file', message: `peserta_didik_id ganda dengan baris ${dupPid}; baris dilewati.` })
      return
    }
    const dupNisd = seenNisd.get(row.cat1.nisd as string)
    if (dupNisd !== undefined) {
      issues.push({ row: rowNo, field: 'nisd', severity: 'error', code: 'duplicate_nisd', message: `NIPD ganda dengan baris ${dupNisd}; baris dilewati.` })
      return
    }
    seenPid.set(row.peserta_didik_id, rowNo)
    seenNisd.set(row.cat1.nisd as string, rowNo)
    rows.push(row)
  })

  return { fileName, fileHash, version, format, rows, issues, droppedKeys: dropped, rawRowCount: records.length }
}

/** Baca berkas unggahan operator (.json / .csv) dan hitung hash SHA-256. */
export async function parseSyncFile(file: File): Promise<ParsedSyncPackage> {
  const buffer = await file.arrayBuffer()
  const fileHash = await sha256Hex(buffer)
  const lower = file.name.toLowerCase()
  const text = new TextDecoder('utf-8').decode(buffer)
  if (lower.endsWith('.json')) return parseSyncText(text, 'json', file.name, fileHash)
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return parseSyncText(text, 'csv', file.name, fileHash)
  throw new Error('Format berkas tidak didukung. Gunakan .json atau .csv dari sinkron.php.')
}

/** Pecah baris menjadi chunk (default 400 baris per panggilan RPC). */
export function chunkRows<T>(rows: T[], size = 400): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size))
  return out
}

/** Payload JSON datar untuk RPC dapodik_sync_preview/apply (hanya kolom daftar putih). */
export function toRpcRows(rows: SyncStudentRow[]): Record<string, string | null>[] {
  return rows.map((r) => ({
    peserta_didik_id: r.peserta_didik_id,
    semester_code: r.semester_code,
    ...r.cat1,
    ...r.cat2,
  }))
}

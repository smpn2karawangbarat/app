import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { autoMap, isSensitiveHeader, type EntityDef } from './import-config'

export interface ParsedTable {
  sheetName: string
  /** Baris header yang terdeteksi (0-based) */
  headerRowIndex: number
  headers: string[]
  /** Baris data mentah, dipetakan per nama header */
  rows: Record<string, string>[]
  /** Jumlah baris mentah sebelum dibuang */
  rawRowCount: number
}

export interface ParsedFile {
  fileName: string
  fileHash: string
  sheets: ParsedTable[]
  warnings: string[]
  sensitiveHeaders: string[]
}

export interface CellIssue {
  row: number
  field: string
  severity: 'error' | 'warning'
  code: string
  message: string
}

function normalize(h: string) {
  return h.replace(/\s+/g, ' ').replace(/[\n\r]+/g, ' ').trim()
}

/** SHA-256 hex dari ArrayBuffer, memakai Web Crypto. */
export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Cari baris header terbaik: baris dengan paling banyak alias yang cocok. */
export function detectHeaderRow(matrix: string[][], entity: EntityDef): number {
  const aliasSet = new Set(
    entity.fields.flatMap((f) => f.aliases.map((a) => a.toLowerCase().trim())),
  )
  let best = -1
  let bestScore = 0
  const limit = Math.min(matrix.length, 30)
  for (let i = 0; i < limit; i++) {
    const row = matrix[i] ?? []
    let score = 0
    for (const cell of row) {
      const c = normalize(String(cell ?? '')).toLowerCase()
      if (c && aliasSet.has(c)) score++
    }
    if (score > bestScore) {
      bestScore = score
      best = i
    }
  }
  if (best >= 0 && bestScore >= 2) return best

  // Fallback: baris pertama dengan >= 5 sel non-kosong
  for (let i = 0; i < limit; i++) {
    const nonEmpty = (matrix[i] ?? []).filter((c) => String(c ?? '').trim() !== '').length
    if (nonEmpty >= 5) return i
  }
  return 0
}

export function buildTable(
  sheetName: string,
  matrix: string[][],
  entity: EntityDef,
): ParsedTable {
  const headerRowIndex = detectHeaderRow(matrix, entity)
  const rawHeaders = (matrix[headerRowIndex] ?? []).map((h) => normalize(String(h ?? '')))

  // Deduplikasi header kosong / ganda agar kolom tidak saling menimpa.
  const seen = new Map<string, number>()
  const headers = rawHeaders.map((h, idx) => {
    let name = h || `Kolom ${idx + 1}`
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    if (n > 1) name = `${name} (${n})`
    return name
  })

  const rows: Record<string, string>[] = []
  for (let i = headerRowIndex + 1; i < matrix.length; i++) {
    const cells = matrix[i] ?? []
    if (!cells.some((c) => String(c ?? '').trim() !== '')) continue
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      const v = cells[idx]
      obj[h] = v === null || v === undefined ? '' : String(v).trim()
    })
    rows.push(obj)
  }

  return {
    sheetName,
    headerRowIndex,
    headers,
    rows,
    rawRowCount: Math.max(0, matrix.length - headerRowIndex - 1),
  }
}

function pickBestSheet(sheets: ParsedTable[], entity: EntityDef): ParsedTable[] {
  const required = entity.fields.filter((f) => f.required)
  const scored = sheets.map((s) => {
    const aliases = new Set(
      entity.fields.flatMap((f) => f.aliases.map((a) => a.toLowerCase().trim())),
    )
    const matchedHeaders = s.headers.filter((h) => aliases.has(h.toLowerCase().trim())).length
    const map = autoMap(entity, s.headers)
    const requiredMatched = required.filter((f) => map[f.key]).length
    return {
      sheet: s,
      score: requiredMatched * 100 + matchedHeaders * 10 + Math.min(s.rows.length, 999) / 1000,
    }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored.map((x) => x.sheet)
}

export async function parseFile(file: File, entity: EntityDef): Promise<ParsedFile> {
  const buffer = await file.arrayBuffer()
  const fileHash = await sha256Hex(buffer)
  const name = file.name.toLowerCase()
  const warnings: string[] = []
  let sheets: ParsedTable[] = []

  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = new TextDecoder('utf-8').decode(buffer)
    const parsed = Papa.parse<string[]>(text, {
      header: false,
      skipEmptyLines: 'greedy',
    })
    if (parsed.errors?.length) {
      warnings.push(
        `${parsed.errors.length} peringatan parser CSV (contoh: ${parsed.errors[0]?.message ?? '-'})`,
      )
    }
    const matrix = (parsed.data ?? []).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []))
    sheets = [buildTable('CSV', matrix, entity)]
  } else if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
    if (!wb.SheetNames.length) {
      throw new Error('File XLSX tidak memiliki worksheet.')
    }
    sheets = wb.SheetNames.map((sheetName) => {
      const ws = wb.Sheets[sheetName]
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: true,
      }) as unknown[][]
      const strMatrix = matrix.map((row) => row.map((c) => (c === null || c === undefined ? '' : String(c))))
      return buildTable(sheetName, strMatrix, entity)
    })
    if (wb.SheetNames.length > 1) {
      warnings.push(
        `File memiliki ${wb.SheetNames.length} worksheet. Sistem memilih sheet dengan kolom paling cocok; Anda dapat mengganti sheet di pratinjau.`,
      )
    }
  } else {
    throw new Error('Format file tidak didukung. Gunakan .xlsx, .xls, atau .csv.')
  }

  const ordered = pickBestSheet(sheets, entity)
  const safeSheets = ordered.filter((s) => s.rows.length >= 0)
  if (safeSheets.length === 0) {
    throw new Error('Tabel tidak dapat dibaca dari file.')
  }

  const allHeaders = new Set(safeSheets[0]?.headers ?? [])
  const sensitiveHeaders = Array.from(allHeaders).filter(isSensitiveHeader)
  if (sensitiveHeaders.length > 0) {
    warnings.push(
      `Terdeteksi ${sensitiveHeaders.length} kolom sensitif. Kolom tersebut TIDAK dipetakan dan tidak akan disimpan.`,
    )
  }

  return { fileName: file.name, fileHash, sheets: safeSheets, warnings, sensitiveHeaders }
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** Normalisasi nilai tanggal ke YYYY-MM-DD. Mengembalikan null bila tidak valid. */
export function coerceDate(raw: string): string | null {
  const v = raw.trim()
  if (!v || /^(nan|null|undefined|-)$/i.test(v)) return null

  // ISO already
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }

  // dd/mm/yyyy atau dd-mm-yyyy
  m = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/)
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
    if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }

  // Excel serial (mis. 45123)
  if (/^\d{5}$/.test(v)) {
    const serial = Number(v)
    const epoch = Date.UTC(1899, 11, 30)
    const d = new Date(epoch + serial * 86400000)
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
    }
  }

  return null
}

export function coerceInt(raw: string): number | null {
  const v = raw.trim().replace(/\s/g, '')
  if (!v || /^(nan|null|undefined|-)$/i.test(v)) return null
  if (!/^-?\d+(\.0+)?$/.test(v)) return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

export function coerceBool(raw: string): boolean | null {
  const v = raw.trim().toLowerCase()
  if (!v || /^(nan|null|undefined|-)$/i.test(v)) return null
  if (['true', '1', 'ya', 'yes', 'y', 'induk'].includes(v)) return true
  if (['false', '0', 'tidak', 'no', 'n', 'non induk', 'non-induk'].includes(v)) return false
  return null
}

export function coerceGender(raw: string): 'L' | 'P' | null {
  const v = raw.trim().toUpperCase()
  if (['L', 'LAKI-LAKI', 'LAKI LAKI', 'M', 'MALE'].includes(v)) return 'L'
  if (['P', 'PEREMPUAN', 'F', 'FEMALE'].includes(v)) return 'P'
  return null
}

export function cleanText(raw: string): string {
  const v = raw.replace(/\u00a0/g, ' ').trim()
  if (/^(nan|null|undefined|-)$/i.test(v)) return ''
  return v
}

/** Bangun objek baris sesuai field entity + mapping; sekaligus validasi tipe. */
export function buildMappedRows(
  entity: EntityDef,
  table: ParsedTable,
  mapping: Record<string, string>,
): { rows: Record<string, unknown>[]; issues: CellIssue[] } {
  const issues: CellIssue[] = []
  const rows: Record<string, unknown>[] = []

  table.rows.forEach((raw, idx) => {
    const rowNo = idx + 1
    const out: Record<string, unknown> = {}
    let rowHasError = false

    for (const field of entity.fields) {
      const header = mapping[field.key]
      const rawValue = header ? (raw[header] ?? '') : ''
      let value: unknown = ''

      switch (field.type) {
        case 'int': {
          if (cleanText(rawValue) === '') break
          const n = coerceInt(rawValue)
          if (n === null) {
            if (field.required) {
              issues.push({
                row: rowNo,
                field: field.key,
                severity: 'error',
                code: 'invalid_int',
                message: `${field.label} bukan angka: "${rawValue}"`,
              })
              rowHasError = true
            } else {
              issues.push({
                row: rowNo,
                field: field.key,
                severity: 'warning',
                code: 'invalid_int_optional',
                message: `${field.label} diabaikan (bukan angka): "${rawValue}"`,
              })
            }
          } else value = n
          break
        }
        case 'date': {
          if (cleanText(rawValue) === '') break
          const d = coerceDate(rawValue)
          if (d === null) {
            issues.push({
              row: rowNo,
              field: field.key,
              severity: field.required ? 'error' : 'warning',
              code: 'invalid_date',
              message: `${field.label} bukan tanggal valid: "${rawValue}"`,
            })
            if (field.required) rowHasError = true
          } else value = d
          break
        }
        case 'bool': {
          if (cleanText(rawValue) === '') break
          const b = coerceBool(rawValue)
          if (b === null) {
            issues.push({
              row: rowNo,
              field: field.key,
              severity: 'warning',
              code: 'invalid_bool',
              message: `${field.label} diabaikan (tidak dikenali): "${rawValue}"`,
            })
          } else value = b
          break
        }
        case 'gender': {
          const g = coerceGender(rawValue)
          if (g) value = g
          break
        }
        default: {
          value = cleanText(rawValue)
        }
      }

      if (field.required && (value === '' || value === null || value === undefined)) {
        if (!issues.some((i) => i.row === rowNo && i.field === field.key && i.severity === 'error')) {
          issues.push({
            row: rowNo,
            field: field.key,
            severity: 'error',
            code: 'required_missing',
            message: `${field.label} wajib diisi.`,
          })
          rowHasError = true
        }
      }

      out[field.key] = value
    }

    if (!rowHasError) rows.push(out)
  })

  return { rows, issues }
}

/** Kunci duplikasi per entitas (di dalam file). */
export function duplicateKey(entityKey: string, row: Record<string, unknown>): string | null {
  const s = (v: unknown) => String(v ?? '').trim().toLowerCase()
  switch (entityKey) {
    case 'school':
      return s(row.npsn) || null
    case 'academic_period':
      return `${s(row.academic_year_code)}|${s(row.semester_code)}`
    case 'teacher':
      return s(row.nuptk) || `${s(row.full_name)}|${s(row.gender)}`
    case 'student':
      return s(row.nisd) || null
    case 'classroom':
      return `${s(row.academic_year_code)}|${s(row.grade_level)}|${s(row.parallel)}`
    case 'class_membership':
      return `${s(row.student_nisd)}|${s(row.classroom_name)}|${s(row.academic_year_code)}`
    case 'subject':
      return s(row.code) || null
    case 'teaching_assignment':
      return `${s(row.semester_code)}|${s(row.classroom_name)}|${s(row.subject_code)}|${
        s(row.teacher_nuptk) || s(row.teacher_name)
      }`
    default:
      return null
  }
}

export function findDuplicates(
  entityKey: string,
  rows: Record<string, unknown>[],
): CellIssue[] {
  const seen = new Map<string, number>()
  const issues: CellIssue[] = []
  rows.forEach((row, idx) => {
    const key = duplicateKey(entityKey, row)
    if (!key) return
    const first = seen.get(key)
    if (first !== undefined) {
      issues.push({
        row: idx + 1,
        field: 'duplicate',
        severity: 'warning',
        code: 'duplicate_in_file',
        message: `Duplikat dengan baris ${first} (kunci: ${key}). Baris tetap diproses sebagai upsert.`,
      })
    } else {
      seen.set(key, idx + 1)
    }
  })
  return issues
}

/** Buat file template XLSX berisi header + 1 baris contoh. */
export function downloadTemplate(entity: EntityDef) {
  const wb = XLSX.utils.book_new()
  const headers = entity.fields.map((f) => f.aliases[0])
  const sample = entity.fields.map((f) => sampleValue(entity.key, f.key))
  const ws = XLSX.utils.aoa_to_sheet([headers, sample])
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 2) }))
  let sheetName = entity.short.slice(0, 31)
  // Sanitize sheet name: replace characters forbidden by Excel/SheetJS with hyphen
  sheetName = sheetName.replace(/[\\/\\?\\*\\[\]]/g, '-')
  // Ensure sheet name is not empty and not exceeding 31 chars
  sheetName = sheetName || 'Sheet1'
  sheetName = sheetName.slice(0, 31)
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, `template-import-${entity.key}.xlsx`)
}

function sampleValue(entityKey: string, fieldKey: string): string {
  const samples: Record<string, Record<string, string>> = {
    school: {
      npsn: '00000000',
      name: 'SMP Contoh Digital',
      level: 'SMP',
      status: 'Negeri',
      address: 'Jalan Contoh No. 1',
      kelurahan: 'Contoh',
      kecamatan: 'Contoh',
      kabupaten: 'Contoh',
      provinsi: 'Jawa Barat',
      kode_pos: '40000',
      phone: '0267000000',
      email: 'sekolah@contoh.sch.id',
    },
    academic_period: {
      academic_year_code: '2026/2027',
      academic_year_name: 'Tahun Pelajaran 2026/2027',
      academic_year_start: '2026-07-01',
      academic_year_end: '2027-06-30',
      semester_code: '20261',
      semester_no: '1',
      semester_name: 'Ganjil',
      semester_start: '2026-07-01',
      semester_end: '2026-12-31',
      is_active: 'true',
    },
    teacher: {
      full_name: 'Nama Guru Contoh',
      nuptk: '1111222233334444',
      nip: '198001012005011001',
      gender: 'L',
      employment_type: 'PNS',
      ptk_type: 'Guru Mata Pelajaran',
      email: 'guru@contoh.sch.id',
    },
    student: {
      full_name: 'Nama Siswa Contoh',
      nisd: '2400000099',
      nisn: '',
      gender: 'P',
      birth_place: 'Karawang',
      birth_date: '2012-01-01',
      religion: 'Islam',
    },
    classroom: {
      academic_year_code: '2026/2027',
      grade_level: '7',
      parallel: 'A',
      name: '7.A',
      class_type: 'Kelas',
      curriculum: 'Kurikulum SMP Merdeka',
      student_count: '32',
    },
    class_membership: {
      student_nisd: '2400000099',
      classroom_name: '7.A',
      academic_year_code: '2026/2027',
      is_active: 'true',
    },
    subject: {
      code: '401000000',
      name: 'Matematika (Umum)',
      curriculum: 'Kurikulum SMP Merdeka',
    },
    teaching_assignment: {
      semester_code: '20261',
      classroom_name: '7.A',
      subject_code: '401000000',
      subject_name: 'Matematika (Umum)',
      teacher_nuptk: '1111222233334444',
      teacher_name: 'Nama Guru Contoh',
      teacher_gender: 'L',
      employment_type: 'PNS',
      is_homeroom: 'Induk',
      jjm: '5',
      sk_number: 'SK/DEMO/001',
      sk_date: '2026-07-13',
      curriculum_status: 'Matpel Wajib',
    },
  }
  return samples[entityKey]?.[fieldKey] ?? ''
}

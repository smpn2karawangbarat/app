import { REF_PEKERJAAN } from './sync-package'

export const REF_PEKERJAAN_OPTIONS: { code: string; label: string }[] = [
  { code: '1', label: 'Tidak bekerja' },
  { code: '2', label: 'Nelayan' },
  { code: '3', label: 'Petani' },
  { code: '4', label: 'Peternak' },
  { code: '5', label: 'PNS/TNI/Polri' },
  { code: '6', label: 'Karyawan Swasta' },
  { code: '7', label: 'Pedagang Kecil' },
  { code: '8', label: 'Pedagang Besar' },
  { code: '9', label: 'Wiraswasta' },
  { code: '10', label: 'Wirausaha' },
  { code: '11', label: 'Buruh' },
  { code: '12', label: 'Pensiunan' },
  { code: '13', label: 'Tenaga Kerja Indonesia' },
  { code: '14', label: 'Karyawan BUMN' },
  { code: '90', label: 'Tidak dapat diterapkan' },
  { code: '98', label: 'Sudah Meninggal' },
  { code: '99', label: 'Lainnya' },
]

export const DECEASED_OCCUPATION_CODE = '98'
export const DECEASED_OCCUPATION_LABEL = REF_PEKERJAAN[DECEASED_OCCUPATION_CODE] ?? 'Sudah Meninggal'

export const STATUS_KELUARGA_OPTIONS = ['Anak Kandung', 'Anak Tiri', 'Anak Angkat'] as const
export type StatusKeluarga = (typeof STATUS_KELUARGA_OPTIONS)[number]

export const JENIS_TINGGAL_OPTIONS = [
  'Bersama Orang Tua',
  'Wali',
  'Kos',
  'Asrama',
  'Panti Asuhan',
  'Lainnya',
] as const
export type JenisTinggal = (typeof JENIS_TINGGAL_OPTIONS)[number]

export const HUBUNGAN_WALI_OPTIONS = [
  'Kakek / Nenek',
  'Paman / Bibi',
  'Kakak',
  'Saudara Kandung/Kerabat',
  'Orang Tua Asuh',
  'Lainnya',
] as const
export type HubunganWali = (typeof HUBUNGAN_WALI_OPTIONS)[number]

export const ACRONYMS = new Set([
  'SD', 'SDN', 'SDS', 'SDIT', 'SMP', 'SMPN', 'SMPS', 'SMPIT', 'SMA', 'SMAN', 'SMK', 'SMKN',
  'MI', 'MIN', 'MIS', 'MTS', 'MTSN', 'MTSS', 'MA', 'MAN', 'TK', 'PAUD', 'RA',
  'RT', 'RW', 'PT', 'CV', 'UD', 'BTN', 'KPR', 'DKI', 'TNI', 'POLRI', 'PNS', 'BUMN', 'BUMD',
  'ASN', 'PPPK', 'TKI', 'TKW', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
])

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export interface RegionReferenceItem {
  id?: string
  kecamatan: string
  name: string
  type: 'Kelurahan' | 'Desa'
}

export function cleanOptionalText(val: unknown): string | null {
  if (val === null || val === undefined) return null
  const s = String(val).replace(/\s+/g, ' ').trim()
  if (!s || /^[-–—]+$/.test(s)) return null
  return s
}

/** Proper case yang mempertahankan singkatan (SDN, SMPN, RT, RW, PNS, TNI, BUMN, Romawi II-XII). */
export function properCase(input: string | null | undefined): string {
  const s = cleanOptionalText(input)
  if (!s) return ''
  return s
    .split(' ')
    .map((word) => {
      // Pisahkan kata ber-slash seperti PNS/TNI/Polri atau tanda baca pinggir
      if (word.includes('/')) {
        return word
          .split('/')
          .map((part) => formatSingleWord(part))
          .join('/')
      }
      return formatSingleWord(word)
    })
    .join(' ')
}

function formatSingleWord(word: string): string {
  const match = word.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9]+)([^a-zA-Z0-9]*)$/)
  if (!match) return word
  const [, pre, core, post] = match
  const upper = core.toUpperCase()
  if (ACRONYMS.has(upper)) return `${pre}${upper}${post}`
  if (/^\d+$/.test(core)) return `${pre}${core}${post}`
  const lower = core.toLowerCase()
  return `${pre}${lower.charAt(0).toUpperCase()}${lower.slice(1)}${post}`
}

/** Format tanggal YYYY-MM-DD (atau ISO) -> "17 Juli 2014". Mengembalikan "-" bila tidak valid. */
export function formatTanggalId(dateStr: string | null | undefined): string {
  const s = cleanOptionalText(dateStr)
  if (!s) return '-'
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return '-'
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return '-'
  // Validasi tanggal kalender nyata (mis. tolak 2012-02-30)
  const dt = new Date(Date.UTC(year, month - 1, day))
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return '-'
  }
  return `${day} ${MONTHS_ID[month - 1]} ${year}`
}

export function formatJenisKelamin(gender: string | null | undefined): string {
  const g = cleanOptionalText(gender)?.toUpperCase()
  if (g === 'L') return 'Laki-Laki'
  if (g === 'P') return 'Perempuan'
  return '-'
}

export function toRomanNumeral(num: number): string {
  if (!Number.isInteger(num) || num <= 0 || num > 39) return String(num)
  const map: [number, string][] = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ]
  let n = num
  let out = ''
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym
      n -= val
    }
  }
  return out
}

/** Konversi "7.A" / "7A" / "Kelas 8 B" -> "VII A" / "VIII B". */
export function formatKelasRomawi(className: string | null | undefined): string {
  const s = cleanOptionalText(className)
  if (!s) return '-'
  const stripped = s.replace(/^kelas\s+/i, '')
  const m = stripped.match(/^(\d{1,2})\s*[.\-\s]?\s*([a-zA-Z0-9]*)$/)
  if (!m) return properCase(stripped)
  const grade = Number(m[1])
  const parallel = m[2] ? m[2].toUpperCase() : ''
  const roman = toRomanNumeral(grade)
  return parallel ? `${roman} ${parallel}` : roman
}

/** RT/RW satu digit diberi nol ("5" -> "05"). Nilai kosong, "-", atau "0" -> null. */
export function padRtRw(val: string | null | undefined): string | null {
  const s = cleanOptionalText(val)
  if (!s) return null
  if (/^0+$/.test(s)) return null
  const m = s.match(/^(?:rt|rw)?\.?\s*0*(\d+)$/i)
  if (m) {
    const n = Number(m[1])
    if (n <= 0) return null
    return String(n).padStart(2, '0')
  }
  return s
}

function stripPrefix(name: string, prefixes: RegExp): string {
  let prev = name.trim()
  while (true) {
    const next = prev.replace(prefixes, '').trim()
    if (next === prev) break
    prev = next
  }
  return prev
}

/** Levenshtein similarity ratio (0..1) setara difflib.SequenceMatcher kasar untuk pencocokan wilayah >= 0.8. */
export function similarityRatio(a: string, b: string): number {
  const sa = a.toLowerCase().replace(/\s+/g, ' ').trim()
  const sb = b.toLowerCase().replace(/\s+/g, ' ').trim()
  if (!sa && !sb) return 1
  if (!sa || !sb) return 0
  if (sa === sb) return 1

  const lenA = sa.length
  const lenB = sb.length
  const dp: number[] = Array.from({ length: lenB + 1 }, (_, j) => j)
  for (let i = 1; i <= lenA; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= lenB; j++) {
      const temp = dp[j]
      if (sa[i - 1] === sb[j - 1]) {
        dp[j] = prev
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1])
      }
      prev = temp
    }
  }
  const dist = dp[lenB]
  return 1 - dist / Math.max(lenA, lenB)
}

export function matchRegionRef(
  kelurahan: string,
  kecamatan: string | null | undefined,
  regionRefs: RegionReferenceItem[] = [],
): RegionReferenceItem | null {
  if (!kelurahan || regionRefs.length === 0) return null
  const cleanKel = stripPrefix(kelurahan, /^(kelurahan|kel\.?|desa|ds\.?)\s+/i)
  const cleanKec = kecamatan ? stripPrefix(kecamatan, /^(kecamatan|kec\.?)\s+/i) : ''

  let best: { item: RegionReferenceItem; score: number } | null = null
  for (const item of regionRefs) {
    const itemName = stripPrefix(item.name, /^(kelurahan|kel\.?|desa|ds\.?)\s+/i)
    const nameScore = similarityRatio(cleanKel, itemName)
    if (nameScore < 0.8) continue

    let totalScore = nameScore
    if (cleanKec) {
      const kecScore = similarityRatio(cleanKec, stripPrefix(item.kecamatan, /^(kecamatan|kec\.?)\s+/i))
      if (kecScore >= 0.8) {
        totalScore += kecScore * 0.2
      }
    }
    if (!best || totalScore > best.score) {
      best = { item, score: totalScore }
    }
  }
  return best?.item ?? null
}

export interface AlamatInput {
  address?: string | null
  rt?: string | null
  rw?: string | null
  kelurahan?: string | null
  kecamatan?: string | null
}

export interface FormattedAlamat {
  text: string
  regionUnlisted: boolean
}

/**
 * Format alamat standar Biodata Rapor:
 * `<Alamat> RT.nn RW.nn <Kel./Desa> <Nama> Kec. <Kecamatan>`
 * Dusun tidak dicetak. RT/RW satu digit diberi nol. Nilai kosong/"-"/"0" dilewati.
 * Awalan ganda ("Desa Desa ...") dibersihkan.
 */
export function formatAlamat(
  input: AlamatInput,
  regionRefs: RegionReferenceItem[] = [],
): FormattedAlamat {
  const parts: string[] = []

  const addr = cleanOptionalText(input.address)
  if (addr && addr !== '0') {
    parts.push(properCase(addr))
  }

  const rt = padRtRw(input.rt)
  const rw = padRtRw(input.rw)
  if (rt) parts.push(`RT.${rt}`)
  if (rw) parts.push(`RW.${rw}`)

  let regionUnlisted = false
  const rawKel = cleanOptionalText(input.kelurahan)
  const rawKec = cleanOptionalText(input.kecamatan)
  const cleanKec = rawKec && rawKec !== '0'
    ? stripPrefix(rawKec, /^(kecamatan|kec\.?)\s+/i)
    : ''

  if (rawKel && rawKel !== '0') {
    const cleanKel = stripPrefix(rawKel, /^(kelurahan|kel\.?|desa|ds\.?)\s+/i)
    if (cleanKel) {
      if (regionRefs.length > 0) {
        const matched = matchRegionRef(cleanKel, cleanKec, regionRefs)
        if (matched) {
          const prefix = matched.type === 'Kelurahan' ? 'Kel.' : 'Desa'
          parts.push(`${prefix} ${properCase(matched.name)}`)
        } else {
          // Wilayah di luar daftar dicetak tanpa awalan
          parts.push(properCase(cleanKel))
          regionUnlisted = true
        }
      } else {
        // Tanpa referensi wilayah, cetak tanpa awalan ganda
        parts.push(properCase(cleanKel))
      }
    }
  }

  if (cleanKec) {
    parts.push(`Kec. ${properCase(cleanKec)}`)
  }

  return {
    text: parts.length > 0 ? parts.join(' ') : '-',
    regionUnlisted,
  }
}

export function formatPekerjaan(val: string | null | undefined): string {
  const s = cleanOptionalText(val)
  if (!s || s === '0') return '-'
  if (/^\d+$/.test(s)) {
    const found = REF_PEKERJAAN[String(Number(s))]
    if (found) return found
  }
  return properCase(s)
}

export function isDeceasedOccupation(val: string | null | undefined): boolean {
  const s = cleanOptionalText(val)
  if (!s) return false
  return s === DECEASED_OCCUPATION_CODE || s.toLowerCase() === DECEASED_OCCUPATION_LABEL.toLowerCase()
}

/**
 * Menentukan apakah blok Wali ditampilkan pada cetakan (aturan blueprint 4.1 no. 17 & 1B.3):
 * - Jika hasGuardian === false dan jenisTinggal !== 'Wali' -> sembunyikan.
 * - Jika hasGuardian === true atau jenisTinggal === 'Wali' -> tampil bila nama wali ada.
 * - Jika hasGuardian null/undefined: tampil hanya bila nama wali ada dan berbeda dari nama ayah/ibu.
 */
export function shouldShowWali(params: {
  waliName?: string | null
  ayahName?: string | null
  ibuName?: string | null
  hasGuardian?: boolean | null
  jenisTinggal?: string | null
}): boolean {
  const wali = cleanOptionalText(params.waliName)
  if (!wali || wali === '0') return false

  if (params.jenisTinggal === 'Wali' || params.hasGuardian === true) return true
  if (params.hasGuardian === false) return false

  const waliNorm = wali.toLowerCase()
  const ayahNorm = cleanOptionalText(params.ayahName)?.toLowerCase()
  const ibuNorm = cleanOptionalText(params.ibuName)?.toLowerCase()
  if (waliNorm === ayahNorm || waliNorm === ibuNorm) return false
  return true
}

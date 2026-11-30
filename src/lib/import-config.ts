import type { ImportEntity } from './types'

export type FieldType = 'text' | 'int' | 'date' | 'bool' | 'gender'

export interface FieldDef {
  key: string
  label: string
  required?: boolean
  type?: FieldType
  aliases: string[]
  help?: string
}

export interface EntityDef {
  key: ImportEntity
  label: string
  short: string
  description: string
  fields: FieldDef[]
  /** Urutan import yang disarankan */
  order: number
}

const f = (
  key: string,
  label: string,
  aliases: string[],
  opts: Partial<FieldDef> = {},
): FieldDef => ({ key, label, aliases, ...opts })

export const ENTITIES: EntityDef[] = [
  {
    key: 'school',
    label: 'Profil Sekolah',
    short: 'Sekolah',
    description: 'Identitas sekolah (NPSN, nama, alamat). Tidak memuat data pribadi.',
    order: 1,
    fields: [
      f('npsn', 'NPSN', ['NPSN', 'Npsn'], { required: true }),
      f('name', 'Nama Sekolah', ['Nama Sekolah', 'Nama', 'Sekolah'], { required: true }),
      f('level', 'Jenjang', ['Jenjang Pendidikan', 'Jenjang']),
      f('status', 'Status Sekolah', ['Status Sekolah', 'Status']),
      f('address', 'Alamat', ['Alamat Sekolah', 'Alamat']),
      f('kelurahan', 'Kelurahan', ['Kelurahan', 'Desa/Kelurahan', 'Desa']),
      f('kecamatan', 'Kecamatan', ['Kecamatan']),
      f('kabupaten', 'Kabupaten', ['Kabupaten', 'Kabupaten/Kota']),
      f('provinsi', 'Provinsi', ['Provinsi']),
      f('kode_pos', 'Kode Pos', ['Kode Pos']),
      f('phone', 'Telepon Sekolah', ['Telepon', 'Telepon Sekolah']),
      f('email', 'Email Sekolah', ['Email', 'E-Mail', 'Email Sekolah']),
    ],
  },
  {
    key: 'academic_period',
    label: 'Tahun Pelajaran & Semester',
    short: 'Tahun/Semester',
    description: 'Dimensi waktu. Kode semester Dapodik berformat YYYYS (contoh 20261).',
    order: 2,
    fields: [
      f('academic_year_code', 'Kode Tahun Pelajaran', ['Tahun Pelajaran', 'Tahun Ajaran', 'TP', 'Kode TP'], { required: true }),
      f('academic_year_name', 'Nama Tahun Pelajaran', ['Nama Tahun Pelajaran']),
      f('academic_year_start', 'Mulai TP', ['Tanggal Mulai TP', 'Mulai TP'], { type: 'date' }),
      f('academic_year_end', 'Selesai TP', ['Tanggal Selesai TP', 'Selesai TP'], { type: 'date' }),
      f('semester_code', 'Kode Semester', ['Semester', 'Kode Semester'], { required: true }),
      f('semester_no', 'Semester Ke', ['Semester Ke', 'Smt'], { type: 'int' }),
      f('semester_name', 'Nama Semester', ['Nama Semester']),
      f('semester_start', 'Mulai Semester', ['Tanggal Mulai Semester', 'Mulai Semester'], { type: 'date' }),
      f('semester_end', 'Selesai Semester', ['Tanggal Selesai Semester', 'Selesai Semester'], { type: 'date' }),
      f('is_active', 'Aktif', ['Aktif', 'Status Aktif'], { type: 'bool' }),
    ],
  },
  {
    key: 'teacher',
    label: 'Guru / PTK',
    short: 'Guru',
    description: 'Nama, NUPTK, NIP, JK, kepegawaian. Kolom sensitif tidak dipetakan.',
    order: 3,
    fields: [
      f('full_name', 'Nama Guru', ['Nama', 'Nama PTK', 'Nama Guru'], { required: true }),
      f('nuptk', 'NUPTK', ['NUPTK']),
      f('nip', 'NIP', ['NIP']),
      f('gender', 'Jenis Kelamin', ['JK', 'Jenis Kelamin'], { type: 'gender' }),
      f('employment_type', 'Kepegawaian', ['Kepegawaian', 'Status Kepegawaian']),
      f('ptk_type', 'Jenis PTK', ['Jenis PTK']),
      f('email', 'Email Sekolah', ['Email', 'E-Mail']),
    ],
  },
  {
    key: 'student',
    label: 'Peserta Didik',
    short: 'Siswa',
    description: 'Kunci NIPD. NISN opsional (kosong di file audit).',
    order: 4,
    fields: [
      f('full_name', 'Nama Siswa', ['Nama', 'Nama Peserta Didik', 'Nama Siswa'], { required: true }),
      f('nisd', 'NIPD', ['NIPD', 'Nomor Induk', 'NIS Lokal'], { required: true }),
      f('nisn', 'NISN', ['NISN']),
      f('gender', 'Jenis Kelamin', ['JK', 'Jenis Kelamin'], { type: 'gender' }),
      f('birth_place', 'Tempat Lahir', ['Tempat Lahir']),
      f('birth_date', 'Tanggal Lahir', ['Tanggal Lahir'], { type: 'date' }),
      f('religion', 'Agama', ['Agama']),
    ],
  },
  {
    key: 'classroom',
    label: 'Rombel',
    short: 'Rombel',
    description: 'Rombongan belajar per tahun pelajaran. Kunci: TP + tingkat + paralel.',
    order: 5,
    fields: [
      f('academic_year_code', 'Kode Tahun Pelajaran', ['Tahun Pelajaran', 'Tahun Ajaran', 'TP'], { required: true }),
      f('grade_level', 'Tingkat', ['Tingkat', 'Kelas'], { required: true, type: 'int' }),
      f('parallel', 'Paralel', ['Paralel', 'Huruf Rombel'], { required: true }),
      f('name', 'Nama Rombel', ['Nama Rombel', 'Rombel']),
      f('class_type', 'Jenis Rombel', ['Jenis Rombel']),
      f('curriculum', 'Kurikulum', ['Kurikulum']),
      f('student_count', 'Jumlah Siswa', ['Jml Siswa', 'Jumlah Siswa'], { type: 'int' }),
    ],
  },
  {
    key: 'class_membership',
    label: 'Anggota Rombel',
    short: 'Anggota Rombel',
    description: 'Relasi siswa–rombel. Butuh file anggota rombel dari Dapodik.',
    order: 6,
    fields: [
      f('student_nisd', 'NIPD / NISN Siswa', ['NIPD', 'NISN', 'Nomor Induk'], { required: true }),
      f('classroom_name', 'Nama Rombel', ['Nama Rombel', 'Rombel'], { required: true }),
      f('academic_year_code', 'Kode Tahun Pelajaran', ['Tahun Pelajaran', 'Tahun Ajaran', 'TP'], { required: true }),
      f('is_active', 'Aktif', ['Aktif', 'Status Aktif'], { type: 'bool' }),
    ],
  },
  {
    key: 'subject',
    label: 'Mata Pelajaran',
    short: 'Mapel',
    description: 'Kode & nama mapel standar Dapodik.',
    order: 7,
    fields: [
      f('code', 'Kode Mapel', ['Kode Matpel', 'Kode Mapel', 'Kode'], { required: true }),
      f('name', 'Nama Mapel', ['Nama Matpel', 'Nama Mapel', 'Mata Pelajaran'], { required: true }),
      f('curriculum', 'Kurikulum', ['Kurikulum']),
    ],
  },
  {
    key: 'teaching_assignment',
    label: 'Pembelajaran',
    short: 'Pembelajaran',
    description: 'Relasi rombel–mapel–guru. Guru tanpa NUPTK dicocokkan lewat nama + JK.',
    order: 8,
    fields: [
      f('semester_code', 'Kode Semester', ['Semester', 'Kode Semester'], { required: true }),
      f('classroom_name', 'Nama Rombel', ['Nama Rombel', 'Rombel'], { required: true }),
      f('subject_code', 'Kode Mapel', ['Kode Matpel', 'Kode Mapel'], { required: true }),
      f('subject_name', 'Nama Mapel', ['Nama Matpel', 'Nama Mapel']),
      f('teacher_nuptk', 'NUPTK Guru', ['NUPTK']),
      f('teacher_name', 'Nama Guru', ['Nama PTK', 'Nama Guru'], { required: true }),
      f('teacher_gender', 'JK Guru', ['JK', 'Jenis Kelamin'], { type: 'gender' }),
      f('employment_type', 'Kepegawaian', ['Kepegawaian']),
      f('is_homeroom', 'Wali Kelas (Induk)', ['PTK Induk'], { type: 'bool' }),
      f('jjm', 'JJM', ['JJM', 'Jumlah Jam Mengajar'], { type: 'int' }),
      f('sk_number', 'SK Mengajar', ['SK Mengajar']),
      f('sk_date', 'Tanggal SK', ['Tgl SK Mengajar'], { type: 'date' }),
      f('curriculum_status', 'Status Kurikulum', ['Status di Kurikulum']),
    ],
  },
]

export const ENTITY_BY_KEY: Record<string, EntityDef> = Object.fromEntries(
  ENTITIES.map((e) => [e.key, e]),
)

/** Kolom yang tidak boleh diimpor. */
export const SENSITIVE_PATTERNS: RegExp[] = [
  /^nik$/i,
  /no\.?\s*kk/i,
  /npwp/i,
  /bank/i,
  /rekening/i,
  /nama ibu kandung/i,
  /suami\s*\/\s*istri/i,
  /pekerjaan suami/i,
  /karpeg/i,
  /karis/i,
  /lintang/i,
  /bujur/i,
  /nuks/i,
  /no\.?\s*kps/i,
  /nomor kip/i,
  /nomor kks/i,
  /akta lahir/i,
  /kebutuhan khusus/i,
  /alamat jalan/i,
  /^rt$/i,
  /^rw$/i,
  /dusun/i,
  /^hp$/i,
  /telepon/i,
]

export function isSensitiveHeader(header: string): boolean {
  return SENSITIVE_PATTERNS.some((re) => re.test(header.trim()))
}

export function normalizeHeader(h: string): string {
  return h.replace(/\s+/g, ' ').replace(/[\n\r]+/g, ' ').trim().toLowerCase()
}

export function autoMap(entity: EntityDef, headers: string[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const field of entity.fields) {
    const aliases = field.aliases.map(normalizeHeader)
    const found = headers.find((h) => aliases.includes(normalizeHeader(h)))
    map[field.key] = found ?? ''
  }
  return map
}

export function templateHeaders(entity: EntityDef): string[] {
  return entity.fields.map((fld) => fld.aliases[0])
}

import DataPage, { type DataPageConfig } from './DataPage'
import { Badge } from '../components/ui'

type Row = Record<string, unknown>

const str = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))

const schoolConfig: DataPageConfig<Row> = {
  title: 'Profil Sekolah',
  description: 'Identitas sekolah yang aktif pada instalasi ini. Dipakai sebagai konteks seluruh data.',
  table: 'schools',
  select: '*',
  orderBy: { column: 'name' },
  searchKeys: ['name', 'npsn'],
  note: (
    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
      Profil ini bersifat publik (NPSN/nama/alamat). Untuk clone ke sekolah lain, ganti profil lewat
      env/migrasi — jangan menyalin data personal sekolah ini.
    </div>
  ),
  columns: [
    { key: 'npsn', label: 'NPSN' },
    { key: 'name', label: 'Nama Sekolah' },
    { key: 'level', label: 'Jenjang' },
    { key: 'status', label: 'Status' },
    { key: 'address', label: 'Alamat' },
    { key: 'kecamatan', label: 'Kecamatan' },
    { key: 'provinsi', label: 'Provinsi' },
  ],
}

const yearConfig: DataPageConfig<Row> = {
  title: 'Tahun Pelajaran & Semester',
  description: 'Dimensi waktu untuk seluruh relasi akademik.',
  table: 'semesters',
  select: 'id, code, semester_no, name, is_active, academic_year:academic_years(code,name,is_active)',
  orderBy: { column: 'code', ascending: false },
  searchKeys: ['code', 'name', 'academic_year.code'],
  columns: [
    { key: 'academic_year.code', label: 'Tahun Pelajaran' },
    { key: 'code', label: 'Kode Semester' },
    {
      key: 'semester_no',
      label: 'Semester',
      render: (r) => (Number(r.semester_no) === 2 ? 'Genap' : 'Ganjil'),
    },
    { key: 'name', label: 'Nama' },
    {
      key: 'is_active',
      label: 'Status',
      render: (r) => (r.is_active ? <Badge tone="green">Aktif</Badge> : <Badge>Nonaktif</Badge>),
    },
  ],
}

const teacherConfig: DataPageConfig<Row> = {
  title: 'Guru / PTK',
  description: 'Data guru hasil import Dapodik. Guru tanpa NUPTK ditandai untuk pelengkapan manual.',
  table: 'teachers',
  select: '*',
  orderBy: { column: 'full_name' },
  searchKeys: ['full_name', 'nuptk', 'nip', 'employment_type'],
  note: (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
      Audit sumber: kolom NUPTK pada sheet “Daftar Guru” kosong. NUPTK hanya tersedia dari sheet
      pembelajaran. Guru GTY/PTY dapat tampil tanpa NUPTK dan berstatus “Perlu Review”.
    </div>
  ),
  columns: [
    { key: 'full_name', label: 'Nama' },
    {
      key: 'nuptk',
      label: 'NUPTK',
      render: (r) =>
        r.nuptk ? str(r.nuptk) : <Badge tone="amber">Belum ada</Badge>,
    },
    { key: 'nip', label: 'NIP' },
    { key: 'gender', label: 'JK' },
    { key: 'employment_type', label: 'Kepegawaian' },
    {
      key: 'needs_review',
      label: 'Status',
      render: (r) =>
        r.needs_review ? <Badge tone="amber">Perlu Review</Badge> : <Badge tone="green">Lengkap</Badge>,
    },
  ],
}

const studentConfig: DataPageConfig<Row> = {
  title: 'Peserta Didik',
  description: 'Data siswa hasil import. Kunci praktis: NIPD; NISN opsional (kosong di file audit).',
  table: 'students',
  select: '*',
  orderBy: { column: 'full_name' },
  searchKeys: ['full_name', 'nisd', 'nisn'],
  note: (
    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
      Sumber audit memuat 1.285 siswa dengan NIPD terisi, tetapi NISN dan Rombel kosong. Keanggotaan
      rombel diisi dari file “Anggota Rombel” terpisah.
    </div>
  ),
  columns: [
    { key: 'nisd', label: 'NIPD' },
    {
      key: 'nisn',
      label: 'NISN',
      render: (r) => (r.nisn ? str(r.nisn) : <Badge tone="amber">Belum ada</Badge>),
    },
    { key: 'full_name', label: 'Nama' },
    { key: 'gender', label: 'JK' },
    { key: 'status', label: 'Status' },
  ],
}

const classroomConfig: DataPageConfig<Row> = {
  title: 'Rombel & Anggota',
  description: 'Rombongan belajar per tahun pelajaran. Audit sumber: 30 rombel (7–9, A–J).',
  table: 'classrooms',
  select: 'id, name, grade_level, parallel, student_count, curriculum, academic_year:academic_years(code)',
  orderBy: { column: 'name' },
  searchKeys: ['name', 'parallel', 'curriculum'],
  columns: [
    { key: 'name', label: 'Rombel' },
    { key: 'grade_level', label: 'Tingkat' },
    { key: 'parallel', label: 'Paralel' },
    { key: 'academic_year.code', label: 'Tahun Pelajaran' },
    { key: 'student_count', label: 'Jml Siswa' },
    { key: 'curriculum', label: 'Kurikulum' },
  ],
}

const subjectConfig: DataPageConfig<Row> = {
  title: 'Mata Pelajaran',
  description: '13 mapel unik berdasarkan audit sumber (kode standar Dapodik).',
  table: 'subjects',
  select: '*',
  orderBy: { column: 'code' },
  searchKeys: ['code', 'name'],
  columns: [
    { key: 'code', label: 'Kode' },
    { key: 'name', label: 'Nama Mapel' },
    { key: 'curriculum', label: 'Kurikulum' },
  ],
}

const assignmentConfig: DataPageConfig<Row> = {
  title: 'Pembelajaran',
  description: 'Relasi rombel–mapel–guru per semester. Kunci: semester + rombel + mapel + guru.',
  table: 'teaching_assignments',
  select:
    'id, jjm, is_homeroom, curriculum_status, teacher_nuptk_raw, teacher_name_raw, ' +
    'classroom:classrooms(name), subject:subjects(code,name), teacher:teachers(full_name,nuptk), semester:semesters(code,name)',
  orderBy: { column: 'id' },
  searchKeys: ['classroom.name', 'subject.name', 'teacher.full_name', 'semester.code'],
  columns: [
    { key: 'semester.code', label: 'Semester' },
    { key: 'classroom.name', label: 'Rombel' },
    { key: 'subject.name', label: 'Mapel' },
    { key: 'subject.code', label: 'Kode' },
    { key: 'teacher.full_name', label: 'Guru' },
    {
      key: 'is_homeroom',
      label: 'Wali Kelas',
      render: (r) => (r.is_homeroom ? <Badge tone="green">Induk</Badge> : <Badge>—</Badge>),
    },
    { key: 'jjm', label: 'JJM' },
  ],
}

export function SekolahPage() {
  return <DataPage config={schoolConfig} />
}
export function TahunPelajaranPage() {
  return <DataPage config={yearConfig} />
}
export function GuruPage() {
  return <DataPage config={teacherConfig} />
}
export function SiswaPage() {
  return <DataPage config={studentConfig} />
}
export function RombelPage() {
  return <DataPage config={classroomConfig} />
}
export function MapelPage() {
  return <DataPage config={subjectConfig} />
}
export function PembelajaranPage() {
  return <DataPage config={assignmentConfig} />
}
